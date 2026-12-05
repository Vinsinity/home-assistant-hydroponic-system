"""Time-series storage kept separate from immutable cultivation revisions."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import date, datetime, time, timedelta, timezone
import json
import math
from pathlib import Path
import sqlite3
import threading
import time as _clock
from typing import Any
from zoneinfo import ZoneInfo

from .atlas_catalog import ATLAS_DRIVERS


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _timestamp(value: str) -> float:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("Ölçüm zamanı saat dilimi içermeli")
    return parsed.timestamp()


class TelemetryStore:
    """Store samples and durable daily summaries in the main backed-up database."""

    def __init__(self, database_path: str | Path) -> None:
        self.database_path = Path(database_path)
        self._batch_cache_lock = threading.Lock()
        self._batch_cache: dict[tuple, tuple[float, dict[str, list[dict[str, float]]]]] = {}
        self.database_path.parent.mkdir(parents=True, exist_ok=True)
        self.database_path.touch(mode=0o600, exist_ok=True)
        self.database_path.chmod(0o600)
        for suffix in ("-wal", "-shm"):
            sidecar = Path(str(self.database_path) + suffix)
            if sidecar.exists():
                sidecar.chmod(0o600)
        with self.connection() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS telemetry_samples (
                    sequence INTEGER PRIMARY KEY,
                    device_id TEXT NOT NULL, channel_id TEXT NOT NULL,
                    observed_epoch REAL NOT NULL, received_at TEXT NOT NULL,
                    circuit_id TEXT NOT NULL DEFAULT '',
                    cultivation_id TEXT NOT NULL DEFAULT '',
                    quality TEXT NOT NULL, payload TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS telemetry_time
                    ON telemetry_samples(observed_epoch);
                CREATE INDEX IF NOT EXISTS telemetry_channel_time
                    ON telemetry_samples(device_id, channel_id, observed_epoch);
                CREATE INDEX IF NOT EXISTS telemetry_circuit_time
                    ON telemetry_samples(circuit_id, observed_epoch);
                CREATE TABLE IF NOT EXISTS telemetry_latest (
                    device_id TEXT NOT NULL, channel_id TEXT NOT NULL,
                    observed_epoch REAL NOT NULL, payload TEXT NOT NULL,
                    PRIMARY KEY(device_id,channel_id)
                );
                CREATE TABLE IF NOT EXISTS telemetry_channel_sets (
                    device_id TEXT PRIMARY KEY,
                    observed_epoch REAL NOT NULL, payload TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS telemetry_daily (
                    day TEXT NOT NULL, timezone TEXT NOT NULL,
                    circuit_id TEXT NOT NULL, cultivation_id TEXT NOT NULL,
                    payload TEXT NOT NULL,
                    PRIMARY KEY(day,timezone,circuit_id,cultivation_id)
                );
                CREATE TABLE IF NOT EXISTS integration_connections (
                    id TEXT PRIMARY KEY, payload TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS media_assets (
                    id TEXT PRIMARY KEY, cultivation_id TEXT NOT NULL DEFAULT '',
                    plant_id TEXT NOT NULL DEFAULT '', circuit_id TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL, payload TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS telemetry_migrations (
                    version TEXT PRIMARY KEY, applied_at TEXT NOT NULL
                );
            """)
            self._migrate_probe_quality(db)

    @staticmethod
    def _migrate_probe_quality(db):
        """Reassess legacy boundary readings, retaining their original response.

        This is an atomic, one-time interpretation change, not a fabricated new
        sample. Unknown historical pHext settings stay unknown.
        """
        version = "atlas-probe-quality-v2"
        if db.execute("SELECT 1 FROM telemetry_migrations WHERE version=?", (version,)).fetchone():
            return
        from .probe_diagnostics import interpret
        changed = False
        for table in ("telemetry_samples", "telemetry_latest"):
            rows = db.execute("SELECT rowid AS row_key,payload FROM " + table + " WHERE "
                "json_extract(payload,'$.metadata.model')='PH' AND "
                "json_extract(payload,'$.quality')='valid' AND json_extract(payload,'$.value') IN (0,14)")
            for row in rows:
                item = json.loads(row["payload"])
                meta = item.setdefault("metadata", {})
                quality, error = interpret("PH", item["value"], meta)
                if quality == "valid":
                    continue
                meta.update(previous_quality=item["quality"], quality_reassessed_at=utc_now(), interpretation_version=version)
                item.update(quality=quality, error=error, value=None)
                encoded = json.dumps(item, ensure_ascii=False)
                if table == "telemetry_samples":
                    db.execute("UPDATE telemetry_samples SET quality=?,payload=? WHERE rowid=?", (quality, encoded, row["row_key"]))
                else:
                    db.execute("UPDATE telemetry_latest SET payload=? WHERE rowid=?", (encoded, row["row_key"]))
                changed = True
        if changed:
            db.execute("DELETE FROM telemetry_daily")
        db.execute("INSERT INTO telemetry_migrations VALUES(?,?)", (version, utc_now()))

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.database_path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA busy_timeout=10000")
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def record(self, readings: list[dict[str, Any]]) -> int:
        now = datetime.now(timezone.utc).timestamp()
        rows = []
        for original in readings[:2000]:
            item = dict(original)
            if not item.get("device_id") or not item.get("channel_id"):
                continue
            item["device_id"] = str(item["device_id"])[:180]
            item["channel_id"] = str(item["channel_id"])[:180]
            item.setdefault("observed_at", utc_now())
            item["received_at"] = utc_now()
            item.setdefault("quality", "valid")
            item.setdefault("kind", "sensor")
            item.setdefault("error", "")
            valid_timestamp = True
            try:
                stamp = _timestamp(str(item["observed_at"]))
                if stamp > now + 300:
                    raise ValueError("future timestamp")
            except (ValueError, TypeError, OverflowError):
                valid_timestamp = False
                stamp = now
                item.update(quality="invalid", error="Ölçüm zamanı geçersiz", value=None)
                item["observed_at"] = utc_now()
            value = item.get("value")
            if isinstance(value, float) and not math.isfinite(value):
                item.update(quality="invalid", value=None, error="Sonlu bir ölçüm alınamadı")
            if item["quality"] not in {"valid", "test"}:
                item["value"] = None
            item["stale_after_seconds"] = max(10, min(86400, int(item.get("stale_after_seconds") or 90)))
            payload = json.dumps(item, ensure_ascii=False, allow_nan=False)
            rows.append((item, stamp, payload, self._channel_set(item) if valid_timestamp else None))
        with self.connection() as db:
            for item, stamp, payload, channel_set in rows:
                if channel_set is not None:
                    db.execute(
                        """INSERT INTO telemetry_channel_sets VALUES(?,?,?)
                        ON CONFLICT(device_id) DO UPDATE SET
                          observed_epoch=excluded.observed_epoch,payload=excluded.payload
                        WHERE excluded.observed_epoch >= telemetry_channel_sets.observed_epoch""",
                        (item["device_id"], stamp, json.dumps(channel_set)),
                    )
                db.execute(
                    "INSERT INTO telemetry_samples(device_id,channel_id,observed_epoch,received_at,circuit_id,cultivation_id,quality,payload) VALUES(?,?,?,?,?,?,?,?)",
                    (item["device_id"], item["channel_id"], stamp, item["received_at"],
                     item.get("circuit_id") or "", item.get("cultivation_id") or "", item["quality"], payload),
                )
                db.execute(
                    """INSERT INTO telemetry_latest VALUES(?,?,?,?)
                    ON CONFLICT(device_id,channel_id) DO UPDATE SET
                      observed_epoch=excluded.observed_epoch,payload=excluded.payload
                    WHERE excluded.observed_epoch >= telemetry_latest.observed_epoch""",
                    (item["device_id"], item["channel_id"], stamp, payload),
                )
        return len(rows)

    @staticmethod
    def _channel_set(item: dict) -> dict | None:
        """Only a verified output query establishes the device's channel set.

        A failed read or a missing value must never imply a disabled channel.
        Keep this separately from latest samples so outages/restarts cannot
        resurrect disabled outputs or erase the last known configuration.
        """
        metadata = item.get("metadata") or {}
        model = ATLAS_DRIVERS.get(metadata.get("driver"))
        outputs = metadata.get("output_parameters")
        if not model or not model.outputs or not isinstance(outputs, list) or not outputs:
            return None
        if not all(isinstance(value, str) for value in outputs):
            return None
        if not set(outputs) <= {parameter for parameter, _ in model.outputs}:
            return None
        return {"driver": model.driver, "channels": [
            channel for parameter, channels in model.outputs if parameter in outputs
            for channel in channels
        ]}

    def latest(self, *, device_ids: set[str] | None = None) -> list[dict[str, Any]]:
        with self.connection() as db:
            rows = db.execute("SELECT observed_epoch,payload FROM telemetry_latest ORDER BY device_id,channel_id").fetchall()
            channel_sets = {row["device_id"]: json.loads(row["payload"]) for row in
                            db.execute("SELECT device_id,payload FROM telemetry_channel_sets")}
        result = []
        now = datetime.now(timezone.utc).timestamp()
        for row in rows:
            item = json.loads(row["payload"])
            if device_ids is not None and item["device_id"] not in device_ids:
                continue
            channel_set = channel_sets.get(item["device_id"])
            if (channel_set and channel_set["driver"] == (item.get("metadata") or {}).get("driver")
                    and item["channel_id"] not in channel_set["channels"]):
                continue
            age = max(0, now - row["observed_epoch"])
            item["age_seconds"] = round(age, 1)
            if item["quality"] in {"valid", "test"} and age > item.get("stale_after_seconds", 90):
                item.update(quality="stale", last_value=item.get("value"), value=None, error="Yeni ölçüm bekleniyor")
            result.append(item)
        return result

    def history(self, *, device_id: str = "", channel_id: str = "",
                circuit_id: str = "", cultivation_id: str = "",
                hours: float = 24, limit: int = 1600) -> list[dict[str, Any]]:
        hours = max(0.1, min(24 * 90, float(hours)))
        conditions = ["observed_epoch >= ?"]
        args: list[Any] = [datetime.now(timezone.utc).timestamp() - hours * 3600]
        for key, value in (("device_id", device_id), ("channel_id", channel_id),
                           ("circuit_id", circuit_id), ("cultivation_id", cultivation_id)):
            if value:
                conditions.append(key + " = ?")
                args.append(value)
        limit = max(10, min(10000, int(limit)))
        with self.connection() as db:
            rows = db.execute(
                "SELECT payload FROM telemetry_samples WHERE " + " AND ".join(conditions)
                + " ORDER BY observed_epoch DESC,sequence DESC LIMIT ?", (*args, limit)
            ).fetchall()
        return [json.loads(row["payload"]) for row in reversed(rows)]

    @staticmethod
    def _placement_conditions(placements):
        if placements is None:
            return "", []
        clauses, args = [], []
        for item in placements:
            start = datetime.fromisoformat(item["started_at"].replace("Z", "+00:00")).timestamp()
            end = datetime.fromisoformat(item["ended_at"].replace("Z", "+00:00")).timestamp() if item.get("ended_at") else 1e12
            clauses.append("(circuit_id=? AND observed_epoch>=? AND observed_epoch<?)")
            args.extend([item["circuit_id"], start, end])
        return "(" + " OR ".join(clauses) + ")" if clauses else "0", args

    def chart(self, *, device_id: str, channel_id: str, hours: float = 24,
              points: int = 480, unit: str | None = None) -> dict[str, Any]:
        """Read the whole interval with bounded output, retaining extrema and gaps."""
        if not device_id or not channel_id:
            raise ValueError('Grafik için cihaz ve ölçüm seçin')
        hours = float(hours)
        if not math.isfinite(hours) or not 0.1 <= hours <= 2160:
            raise ValueError('Grafik aralığı 0,1–2160 saat olmalı')
        points = max(60, min(1000, int(points)))
        end = datetime.now(timezone.utc).timestamp()
        start, width = end - hours * 3600, hours * 3600 / points
        buckets: dict[int, dict[str, Any]] = {}
        count = invalid = excluded = 0
        total = 0.0
        low = high = last = previous = None
        interrupted = True
        with self.connection() as db:
            if unit is None:
                latest = db.execute('SELECT payload FROM telemetry_samples WHERE device_id=? AND channel_id=? ORDER BY observed_epoch DESC,sequence DESC LIMIT 1', (device_id, channel_id)).fetchone()
                unit = str(json.loads(latest['payload']).get('unit', '')) if latest else ''
            rows = db.execute('SELECT observed_epoch,payload FROM telemetry_samples WHERE device_id=? AND channel_id=? AND observed_epoch>=? AND observed_epoch<=? ORDER BY observed_epoch,sequence', (device_id, channel_id, start, end))
            for row in rows:
                sample, stamp = json.loads(row['payload']), row['observed_epoch']
                index = min(points - 1, int((stamp - start) / width))
                value = sample.get('value')
                valid = (sample.get('kind', 'sensor') == 'sensor' and
                         sample.get('quality') in {'valid', 'test'} and
                         isinstance(value, (float, int)) and not isinstance(value, bool) and math.isfinite(value))
                if str(sample.get('unit', '')) != unit:
                    excluded += 1
                    valid = False
                elif not valid:
                    invalid += 1
                if not valid:
                    interrupted = True
                    if index in buckets:
                        buckets[index]['break_after'] = True
                    continue
                gap = interrupted or (previous is not None and stamp - previous[0] > previous[1])
                bucket = buckets.get(index)
                if bucket is None:
                    bucket = buckets[index] = {'from': start + index * width, 'to': start + (index + 1) * width,
                        'timestamp': stamp, 'first_timestamp': stamp, 'min': value, 'max': value,
                        'sum': 0.0, 'count': 0, 'break_before': gap, 'break_after': False}
                elif gap:
                    # A gap inside a reduced bucket must not become a continuous line.
                    bucket.update(break_before=True, break_after=True)
                bucket.update(timestamp=stamp, min=min(bucket['min'], value), max=max(bucket['max'], value))
                bucket['sum'] += value
                bucket['count'] += 1
                count += 1
                total += value
                low = value if low is None else min(low, value)
                high = value if high is None else max(high, value)
                last = {'value': value, 'timestamp': stamp}
                previous = (stamp, sample.get('stale_after_seconds') or 90)
                interrupted = False
        for bucket in buckets.values():
            bucket['value'] = bucket.pop('sum') / bucket['count']
        return {'device_id': device_id, 'channel_id': channel_id, 'unit': unit,
                'from': start, 'to': end, 'bucket_seconds': width, 'points': list(buckets.values()),
                'summary': {'count': count, 'invalid_count': invalid, 'excluded_unit_count': excluded,
                            'min': low, 'max': high, 'mean': total / count if count else None, 'last': last}}

    def batch_charts(
        self,
        pairs: list[tuple[str, str]],
        *,
        hours: float = 24.0,
        points: int = 48,
        ttl_seconds: float = 10.0,
    ) -> dict[str, list[dict[str, float]]]:
        """Aggregate 24h chart series for multiple channels in one C-level SQL query."""
        unique_pairs = sorted({(str(d), str(c)) for d, c in pairs if d and c})
        if not unique_pairs:
            return {}
        hours = max(0.1, min(2160.0, float(hours)))
        points = max(12, min(480, int(points)))
        cache_key = (tuple(unique_pairs), round(hours, 2), points)
        now_mono = _clock.monotonic()
        if ttl_seconds > 0:
            with self._batch_cache_lock:
                cached = self._batch_cache.get(cache_key)
                if cached is not None and (now_mono - cached[0]) < ttl_seconds:
                    return {k: list(v) for k, v in cached[1].items()}

        end = datetime.now(timezone.utc).timestamp()
        start = end - hours * 3600.0
        width = (hours * 3600.0) / points
        max_bucket = points - 1

        values_sql = ",".join("(?,?)" for _ in unique_pairs)
        sql = f"""
            WITH targets(dev, ch) AS (VALUES {values_sql})
            SELECT
                s.device_id AS dev,
                s.channel_id AS ch,
                MIN(?, MAX(0, CAST((s.observed_epoch - ?) / ? AS INTEGER))) AS bucket,
                MAX(s.observed_epoch) AS ts,
                AVG(CAST(json_extract(s.payload, '$.value') AS REAL)) AS val
            FROM targets
            JOIN telemetry_samples s
              ON s.device_id = targets.dev
             AND s.channel_id = targets.ch
             AND s.observed_epoch >= ?
             AND s.observed_epoch <= ?
            WHERE s.quality IN ('valid', 'test')
              AND json_type(s.payload, '$.value') IN ('integer', 'real')
            GROUP BY s.device_id, s.channel_id, bucket
            ORDER BY s.device_id, s.channel_id, bucket ASC
        """
        params: list[Any] = []
        for dev, ch in unique_pairs:
            params.extend((dev, ch))
        params.extend((max_bucket, start, width, start, end))

        result: dict[str, list[dict[str, float]]] = {
            f"{dev}:{ch}": [] for dev, ch in unique_pairs
        }
        with self.connection() as db:
            rows = db.execute(sql, params).fetchall()
        for row in rows:
            val = row["val"]
            ts = row["ts"]
            if val is None or ts is None or not math.isfinite(float(val)):
                continue
            result[f"{row['dev']}:{row['ch']}"].append(
                {"timestamp": round(float(ts), 3), "value": round(float(val), 4)}
            )

        if ttl_seconds > 0:
            with self._batch_cache_lock:
                if len(self._batch_cache) > 16:
                    self._batch_cache.clear()
                self._batch_cache[cache_key] = (_clock.monotonic(), result)
        return {k: list(v) for k, v in result.items()}

    def days(self, *, timezone_name="Europe/Istanbul", cultivation_id="", before="", placements=None, area_id=""):
        tz = ZoneInfo(timezone_name)
        conditions, args = ["1"], []
        if area_id:
            conditions.append("json_extract(payload, '$.area_id')=?")
            args.append(area_id)
        if cultivation_id:
            conditions.append("cultivation_id=?")
            args.append(cultivation_id)
        if before:
            conditions.append("observed_epoch<?")
            args.append(datetime.combine(date.fromisoformat(before), time.min, tz).timestamp())
        scope, scope_args = self._placement_conditions(placements)
        if scope:
            conditions.append(scope)
            args.extend(scope_args)
        with self.connection() as db:
            db.create_function("local_day", 1, lambda epoch: datetime.fromtimestamp(epoch, tz).date().isoformat(), deterministic=True)
            rows = db.execute("SELECT local_day(observed_epoch) AS day, COUNT(*) AS samples, "
                "SUM(CASE WHEN quality='valid' THEN 1 ELSE 0 END) AS valid_samples FROM telemetry_samples WHERE "
                + " AND ".join(conditions) + " GROUP BY day ORDER BY day DESC LIMIT 61", args).fetchall()
        days = [dict(row) for row in rows[:60]]
        return {"days": days, "timezone": timezone_name, "next_before": days[-1]["day"] if len(rows) > 60 else ""}

    def daily_summary(self, day: str, *, timezone_name: str = "Europe/Istanbul",
                      circuit_id: str = "", cultivation_id: str = "", placements=None, area_id="") -> dict[str, Any]:
        selected = date.fromisoformat(day)
        tz = ZoneInfo(timezone_name)
        start = datetime.combine(selected, time.min, tz).timestamp()
        end = datetime.combine(selected + timedelta(days=1), time.min, tz).timestamp()
        now = datetime.now(timezone.utc).timestamp()
        effective_end = max(start, min(now, end))
        conditions = ["observed_epoch >= ?", "observed_epoch < ?"]
        args: list[Any] = [start - 86400, end]
        if area_id:
            conditions.append("json_extract(payload, '$.area_id')=?")
            args.append(area_id)
        for key, value in (("circuit_id", circuit_id), ("cultivation_id", cultivation_id)):
            if value:
                conditions.append(key + " = ?")
                args.append(value)
        scope, scope_args = self._placement_conditions(placements)
        if scope:
            conditions.append(scope)
            args.extend(scope_args)
        with self.connection() as db:
            rows = db.execute(
                "SELECT observed_epoch,payload FROM telemetry_samples WHERE "
                + " AND ".join(conditions) + " ORDER BY observed_epoch,sequence", args
            ).fetchall()
            cached = db.execute(
                "SELECT payload FROM telemetry_daily WHERE day=? AND timezone=? AND circuit_id=? AND cultivation_id=?",
                (day, timezone_name, circuit_id, cultivation_id),
            ).fetchone()
        if not rows and cached and placements is None and not area_id:
            return json.loads(cached["payload"])
        groups: dict[tuple, list] = {}
        for row in rows:
            item = json.loads(row["payload"])
            if item.get("kind") != "sensor":
                continue
            key = (item["device_id"], item["channel_id"], item.get("unit"), item.get("circuit_id"), item.get("cultivation_id"))
            groups.setdefault(key, []).append((row["observed_epoch"], item))
        metrics = []
        for (device_id, channel_id, unit, sample_circuit, sample_grow), samples in groups.items():
            weighted, coverage = 0.0, 0.0
            values = []
            valid_count = 0
            for index, (stamp, item) in enumerate(samples):
                value = item.get("value")
                if item.get("quality") != "valid" or isinstance(value, bool) or not isinstance(value, (int, float)):
                    continue
                if start <= stamp < effective_end:
                    valid_count += 1
                    values.append(value)
                next_time = samples[index + 1][0] if index + 1 < len(samples) else effective_end
                placement_end = effective_end
                if placements is not None:
                    matching_ends = [datetime.fromisoformat(p["ended_at"].replace("Z", "+00:00")).timestamp() if p.get("ended_at") else effective_end
                        for p in placements if p["circuit_id"] == sample_circuit and datetime.fromisoformat(p["started_at"].replace("Z", "+00:00")).timestamp() <= stamp
                        and (not p.get("ended_at") or stamp < datetime.fromisoformat(p["ended_at"].replace("Z", "+00:00")).timestamp())]
                    placement_end = max(matching_ends, default=stamp)
                interval = max(0, min(next_time, stamp + item.get("stale_after_seconds", 90), effective_end, placement_end) - max(start, stamp))
                if interval:
                    coverage += interval
                    weighted += value * interval
                    if stamp < start:
                        values.append(value)
            if not values and not any(start <= t < effective_end for t, _ in samples):
                continue
            metrics.append({
                "device_id": device_id, "channel_id": channel_id, "name": samples[-1][1].get("name", channel_id),
                "unit": unit, "circuit_id": sample_circuit, "cultivation_id": sample_grow,
                "min": min(values) if values else None, "max": max(values) if values else None,
                "mean": round(weighted / coverage, 4) if coverage else None,
                "valid_samples": valid_count, "covered_seconds": round(coverage),
                "coverage_percent": round(100 * coverage / max(1, effective_end - start), 1),
            })
        result = {"day": day, "timezone": timezone_name, "circuit_id": circuit_id,
                  "cultivation_id": cultivation_id, "generated_at": utc_now(),
                  "elapsed_seconds": round(effective_end - start), "metrics": metrics}
        if placements is not None or area_id:
            return result
        with self.connection() as db:
            db.execute("INSERT OR REPLACE INTO telemetry_daily VALUES(?,?,?,?,?)",
                       (day, timezone_name, circuit_id, cultivation_id, json.dumps(result, ensure_ascii=False)))
        return result

    def mark_unavailable(self, device_id: str, message: str) -> list[dict]:
        current = self.latest(device_ids={device_id})
        if not current:
            current = [{"device_id": device_id, "channel_id": "connection", "name": "Bağlantı", "kind": "sensor"}]
        for item in current:
            item.update(quality="unavailable", value=None, error=message[:240], observed_at=utc_now())
            item.pop("last_value", None)
        return current

    def prune_old_samples(self, retention_days: int = 90) -> int:
        """Delete raw telemetry older than retention_days; daily summaries stay forever."""
        days = max(7, min(3650, int(retention_days)))
        cutoff = datetime.now(timezone.utc).timestamp() - days * 86400
        with self.connection() as db:
            cursor = db.execute("DELETE FROM telemetry_samples WHERE observed_epoch < ?", (cutoff,))
            return int(cursor.rowcount or 0)


class ConnectionStore:
    """Keep credentials out of application state, bootstrap payloads and logs."""

    TYPES = {"shelly", "kasa", "home_assistant", "mqtt", "camera", "dreo", "acfreedom", "tuya"}
    SECRET_FIELDS = {"password", "token", "snapshot_url", "rtsp_url", "onvif_url"}

    def __init__(self, telemetry: TelemetryStore) -> None:
        self.db = telemetry

    def get(self, connection_id: str) -> dict[str, Any]:
        with self.db.connection() as db:
            row = db.execute("SELECT payload FROM integration_connections WHERE id=?", (connection_id,)).fetchone()
        if row is None:
            raise ValueError("Bağlantı bulunamadı")
        return json.loads(row["payload"])

    @classmethod
    def public(cls, item: dict) -> dict:
        safe = {key: value for key, value in item.items() if key not in cls.SECRET_FIELDS}
        for key in cls.SECRET_FIELDS:
            safe[key + "_configured"] = bool(item.get(key))
        return safe

    def list(self) -> list[dict]:
        with self.db.connection() as db:
            rows = db.execute("SELECT payload FROM integration_connections ORDER BY id").fetchall()
        return [self.public(json.loads(row["payload"])) for row in rows]

    def save(self, value: dict) -> dict:
        from uuid import uuid4
        connection_id = str(value.get("id") or uuid4().hex)
        previous = {}
        if value.get("id"):
            previous = self.get(connection_id)
        allowed = {
            "type", "name", "host", "device_host", "port", "url", "timeout", "username", "password", "token",
            "entity_ids", "tls", "channels", "snapshot_url", "rtsp_url", "onvif_url", "profile_token", "region",
        }
        item = {**previous, **{k: v for k, v in value.items() if k in allowed}}
        for key in self.SECRET_FIELDS:
            if value.get(key) == "" and previous.get(key):
                item[key] = previous[key]
        if item.get("type") not in self.TYPES:
            raise ValueError("Bağlantı türü desteklenmiyor")
        item["id"] = connection_id
        item["name"] = str(item.get("name") or item["type"])[:96]
        item["timeout"] = max(1, min(15, float(item.get("timeout") or 5)))
        item["updated_at"] = utc_now()
        # Endpoints must not carry embedded credentials; camera URLs are secret
        # because RTSP devices often require userinfo.
        from urllib.parse import urlsplit
        if item.get("url"):
            parsed = urlsplit(str(item["url"]))
            if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
                raise ValueError("Bağlantı adresi http(s) olmalı; bilgileri şifre alanına girin")
        encoded = json.dumps(item, ensure_ascii=False, allow_nan=False)
        if len(encoded) > 131072:
            raise ValueError("Bağlantı yapılandırması çok büyük")
        with self.db.connection() as db:
            db.execute("INSERT OR REPLACE INTO integration_connections VALUES(?,?)", (connection_id, encoded))
        return self.public(item)

    def delete(self, connection_id: str) -> None:
        with self.db.connection() as db:
            db.execute("DELETE FROM integration_connections WHERE id=?", (connection_id,))


class NotificationStore:
    """Store optional alert delivery endpoints outside journal exports and state."""

    TYPES = {"webhook", "ntfy", "telegram"}
    SECRET_FIELDS = {"bot_token", "auth_header", "url"}

    def __init__(self, telemetry: TelemetryStore) -> None:
        self.db = telemetry
        with self.db.connection() as db:
            db.execute(
                "CREATE TABLE IF NOT EXISTS notification_channels (id TEXT PRIMARY KEY, payload TEXT NOT NULL)"
            )

    @classmethod
    def public(cls, item: dict) -> dict:
        safe = {k: v for k, v in item.items() if k not in cls.SECRET_FIELDS}
        for key in cls.SECRET_FIELDS:
            safe[key + "_configured"] = bool(item.get(key))
        return safe

    def list(self, *, include_secrets: bool = False) -> list[dict]:
        with self.db.connection() as db:
            rows = db.execute("SELECT payload FROM notification_channels ORDER BY id").fetchall()
        items = [json.loads(row["payload"]) for row in rows]
        return items if include_secrets else [self.public(item) for item in items]

    def get(self, channel_id: str) -> dict[str, Any]:
        with self.db.connection() as db:
            row = db.execute("SELECT payload FROM notification_channels WHERE id=?", (channel_id,)).fetchone()
        if row is None:
            raise ValueError("Bildirim kanalı bulunamadı")
        return json.loads(row["payload"])

    def save(self, value: dict) -> dict:
        from urllib.parse import urlsplit
        from uuid import uuid4
        channel_id = str(value.get("id") or uuid4().hex)
        previous = self.get(channel_id) if value.get("id") else {}
        allowed = {"type", "name", "enabled", "url", "topic", "bot_token", "chat_id", "auth_header", "min_severity"}
        item = {**previous, **{k: v for k, v in value.items() if k in allowed}}
        for key in self.SECRET_FIELDS:
            if value.get(key) == "" and previous.get(key):
                item[key] = previous[key]
        if item.get("type") not in self.TYPES:
            raise ValueError("Bildirim kanalı türü webhook, ntfy veya telegram olmalı")
        item["id"] = channel_id
        item["name"] = str(item.get("name") or item["type"])[:80]
        item["enabled"] = bool(item.get("enabled", True))
        item["min_severity"] = item.get("min_severity") if item.get("min_severity") in {"warning", "critical"} else "warning"
        if item["type"] in {"webhook", "ntfy"}:
            target = str(item.get("url") or "").strip()
            if item["type"] == "ntfy" and not target and item.get("topic"):
                target = f"https://ntfy.sh/{str(item['topic']).strip().lstrip('/')}"
                item["url"] = target
            parsed = urlsplit(target)
            if parsed.scheme not in {"http", "https"} or not parsed.hostname:
                raise ValueError("Geçerli bir http(s) bildirim adresi girin")
        if item["type"] == "telegram":
            if not str(item.get("bot_token") or "").strip() or not str(item.get("chat_id") or "").strip():
                raise ValueError("Telegram için bot token ve chat_id gerekli")
        item["updated_at"] = utc_now()
        encoded = json.dumps(item, ensure_ascii=False, allow_nan=False)
        if len(encoded) > 32768:
            raise ValueError("Bildirim yapılandırması çok büyük")
        with self.db.connection() as db:
            db.execute("INSERT OR REPLACE INTO notification_channels VALUES(?,?)", (channel_id, encoded))
        return self.public(item)

    def delete(self, channel_id: str) -> None:
        with self.db.connection() as db:
            db.execute("DELETE FROM notification_channels WHERE id=?", (channel_id,))
