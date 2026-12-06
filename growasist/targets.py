"""Live environmental evaluation, VPD calculation, and stage target comparison."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import math
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from custom_components.hydroponic_system.journal import active_cultivation


def compute_vpd(air_temp_c: float, humidity_percent: float) -> float:
    """Calculate vapor pressure deficit (kPa) from air temperature (°C) and RH (%)."""
    svp = 0.61078 * math.exp((17.27 * float(air_temp_c)) / (float(air_temp_c) + 237.3))
    rh = max(0.0, min(100.0, float(humidity_percent)))
    return round(max(0.0, svp * (1.0 - rh / 100.0)), 2)


def _area_timezone(state: dict[str, Any]) -> ZoneInfo:
    tracking = state.get("tracking", {})
    area_id = tracking.get("single_area_id") or tracking.get("selected_area_id") or ""
    area = tracking.get("areas", {}).get(area_id, {})
    name = str(area.get("timezone") or "Europe/Istanbul")
    try:
        return ZoneInfo(name)
    except ZoneInfoNotFoundError:
        return ZoneInfo("Europe/Istanbul")


def active_stage_targets(state: dict[str, Any], now_utc: datetime | None = None) -> dict[str, Any]:
    """Return target bounds for the active cultivation stage, with optional daily linear ramping."""
    active = active_cultivation(state)
    if not isinstance(active, dict):
        return {}
    transitions = active.get("transitions") if isinstance(active.get("transitions"), list) and active.get("transitions") else []
    stage = str(
        (transitions[-1].get("stage") if transitions and isinstance(transitions[-1], dict) else "")
        or active.get("active_stage")
        or state.get("active_stage")
        or ""
    )
    snapshot = active.get("grow_profile_snapshot") or {}
    stages = snapshot.get("stages") if isinstance(snapshot, dict) else {}
    target = stages.get(stage) if isinstance(stages, dict) else None
    if not isinstance(target, dict) or not target:
        return {}
    out = dict(target)
    pol = snapshot.get("automation_policy") if isinstance(snapshot.get("automation_policy"), dict) else {}
    if pol.get("ec_ramp_mode") == "linear_ramp":
        raw_order = snapshot.get("stage_order")
        order = [str(s) for s in raw_order if str(s) in stages] if isinstance(raw_order, list) and raw_order else list(stages.keys())
        enabled_order = [s for s in order if isinstance(stages.get(s), dict) and stages[s].get("enabled", True)]
        if stage in enabled_order:
            idx = enabled_order.index(stage)
            if idx + 1 < len(enabled_order):
                nxt = stages.get(enabled_order[idx + 1]) or {}
                stage_start_str = str(
                    (transitions[-1].get("date") if transitions and isinstance(transitions[-1], dict) else "")
                    or active.get("start_date")
                    or ""
                )[:10]
                try:
                    from datetime import date as _date
                    st_date = _date.fromisoformat(stage_start_str)
                    tz = _area_timezone(state)
                    today_dt = (now_utc or datetime.now(timezone.utc)).astimezone(tz).date()
                    days_in_stage = max(0, (today_dt - st_date).days)
                    planned = max(1, int(out.get("planned_days") or 1))
                    frac = min(0.85, max(0.0, days_in_stage / planned))
                    if frac > 0:
                        for k, digits in (
                            ("day_temperature", 1),
                            ("night_temperature", 1),
                            ("humidity", 1),
                            ("vpd", 2),
                            ("light_intensity", 0),
                        ):
                            if isinstance(out.get(k), (int, float)) and isinstance(nxt.get(k), (int, float)) and float(nxt.get(k, 0)) > 0:
                                out[k] = round(float(out[k]) + (float(nxt[k]) - float(out[k])) * frac, digits)
                        # Only interpolate EC toward next stage if next stage is still a feeding stage (ec_max > 0.4)
                        if float(nxt.get("ec_max") or 0) > 0.4 and float(out.get("ec_max") or 0) > 0:
                            out["ec_min"] = round(float(out["ec_min"]) + (float(nxt["ec_min"]) - float(out["ec_min"])) * frac, 2)
                            out["ec_max"] = round(float(out["ec_max"]) + (float(nxt["ec_max"]) - float(out["ec_max"])) * frac, 2)
                except ValueError:
                    pass
    return out


def compute_effective_dimmer(
    state: dict[str, Any],
    window: dict[str, Any],
    stage_targets: dict[str, Any],
    now_utc: datetime | None = None,
) -> int | None:
    """Compute target LED dimmer % including sunrise/sunset soft ramp when lights are ON."""
    if not window.get("is_day"):
        return 0
    raw_intensity = stage_targets.get("light_intensity")
    if not isinstance(raw_intensity, (int, float)):
        return None
    target_pct = max(0, min(100, int(round(float(raw_intensity)))))
    if target_pct <= 0:
        return 0
    active = active_cultivation(state)
    snap = (active or {}).get("grow_profile_snapshot") if isinstance(active, dict) else {}
    pol = (snap or {}).get("automation_policy") if isinstance(snap, dict) else {}
    ramp_min = int((pol or {}).get("sunrise_sunset_minutes") or 0)
    hours = float(window.get("photoperiod_hours") or 18.0)
    if ramp_min <= 0 or hours >= 24.0 or hours * 60 <= ramp_min * 2:
        return target_pct
    tz = _area_timezone(state)
    cur = (now_utc or datetime.now(timezone.utc)).astimezone(tz)
    try:
        oh, om = str(window.get("on_time") or "06:00").split(":", 1)
        start_min = int(oh) * 60 + int(om)
    except (ValueError, TypeError):
        return target_pct
    now_min = cur.hour * 60 + cur.minute + cur.second / 60.0
    elapsed = (now_min - start_min) % 1440.0
    dur = hours * 60.0
    floor_pct = min(15, target_pct)
    if elapsed < ramp_min:
        return max(floor_pct, int(round(floor_pct + (target_pct - floor_pct) * (elapsed / ramp_min))))
    if dur - elapsed < ramp_min and dur - elapsed >= 0:
        rem = dur - elapsed
        return max(floor_pct, int(round(floor_pct + (target_pct - floor_pct) * (rem / ramp_min))))
    return target_pct


def photoperiod_window(state: dict[str, Any], now_utc: datetime | None = None) -> dict[str, Any]:
    """Resolve current day/night state from area timezone, schedule, and stage targets."""
    tz = _area_timezone(state)
    current = (now_utc or datetime.now(timezone.utc)).astimezone(tz)
    schedule = state.get("automation", {}).get("light_schedule", {})
    on_text = str(schedule.get("on_time") or "06:00").strip()
    try:
        hour_s, min_s = on_text.split(":", 1)
        on_hour = max(0, min(23, int(hour_s)))
        on_minute = max(0, min(59, int(min_s)))
    except (ValueError, TypeError):
        on_hour, on_minute = 6, 0
    on_text = f"{on_hour:02d}:{on_minute:02d}"

    stage_targets = active_stage_targets(state, now_utc)
    use_profile = bool(schedule.get("use_profile_photoperiod", True))
    if use_profile and isinstance(stage_targets.get("photoperiod"), (int, float)):
        hours = float(stage_targets["photoperiod"])
        source = "profile"
    else:
        try:
            hours = float(schedule.get("photoperiod_hours", 18.0))
        except (TypeError, ValueError):
            hours = 18.0
        source = "schedule"
    hours = max(0.0, min(24.0, hours))

    now_minutes = current.hour * 60 + current.minute + current.second / 60.0
    start_minutes = on_hour * 60 + on_minute
    duration_minutes = hours * 60.0

    if hours <= 0.0:
        is_day = False
        off_text = on_text
    elif hours >= 24.0:
        is_day = True
        off_text = on_text
    else:
        elapsed = (now_minutes - start_minutes) % 1440.0
        is_day = elapsed < duration_minutes
        off_dt = current.replace(hour=on_hour, minute=on_minute, second=0, microsecond=0) + timedelta(minutes=duration_minutes)
        off_text = off_dt.strftime("%H:%M")

    return {
        "is_day": is_day,
        "mode": "day" if is_day else "night",
        "on_time": on_text,
        "off_time": off_text,
        "photoperiod_hours": round(hours, 2),
        "timezone": str(tz),
        "local_time": current.strftime("%H:%M"),
        "source": source,
    }


def _is_usable_number(reading: dict[str, Any]) -> bool:
    if reading.get("kind", "sensor") != "sensor":
        return False
    if reading.get("quality") != "valid":
        return False
    value = reading.get("value")
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(float(value))


def _pick_metric(readings: list[dict[str, Any]], predicate) -> dict[str, Any] | None:
    matching = [row for row in readings if predicate(row)]
    if not matching:
        return None
    valid = [row for row in matching if _is_usable_number(row)]
    if valid:
        # Prefer freshest valid reading
        return min(valid, key=lambda row: float(row.get("age_seconds") or 0.0))
    return matching[0]


def _average_metric(readings: list[dict[str, Any]], predicate, *, decimals: int = 1) -> dict[str, Any] | None:
    """Average the freshest valid reading per distinct device matching predicate."""
    matching = [row for row in readings if predicate(row)]
    if not matching:
        return None
    valid = [row for row in matching if _is_usable_number(row)]
    if not valid:
        return matching[0]
    valid.sort(key=lambda r: float(r.get("age_seconds") or 0.0))
    by_device: dict[str, dict[str, Any]] = {}
    for row in valid:
        dev_id = str(row.get("device_id") or "")
        if dev_id not in by_device:
            by_device[dev_id] = row
    rows = list(by_device.values())
    avg_val = round(sum(float(r["value"]) for r in rows) / len(rows), decimals)
    rep = dict(rows[0])
    rep["value"] = avg_val
    rep["sensor_count"] = len(rows)
    return rep


def _ec_to_ms(value: float, unit: str) -> float:
    text = str(unit or "").lower()
    if "µs" in text or "us" in text:
        return float(value) / 1000.0
    return float(value)


def evaluate_ec_probes(readings: list[dict[str, Any]], max_drift_ms: float = 0.35) -> dict[str, Any]:
    """Cross-validate multiple EC probes (e.g. dual EZO EC in RDWC) and compute consensus EC."""
    valid_by_dev: dict[str, float] = {}
    ordered = sorted(
        (r for r in readings if r.get("channel_id") == "ec" and _is_usable_number(r)),
        key=lambda r: float(r.get("age_seconds") or 0.0),
    )
    for row in ordered:
        dev_id = str(row.get("device_id") or "")
        if dev_id and dev_id not in valid_by_dev:
            valid_by_dev[dev_id] = round(_ec_to_ms(float(row["value"]), str(row.get("unit") or "")), 3)
    vals = list(valid_by_dev.values())
    if not vals:
        return {"probeCount": 0, "ok": True, "consensusMs": None, "driftMs": 0.0, "probes": {}, "reason": ""}
    if len(vals) == 1:
        return {"probeCount": 1, "ok": True, "consensusMs": vals[0], "driftMs": 0.0, "probes": valid_by_dev, "reason": ""}
    drift = round(max(vals) - min(vals), 3)
    mean_ec = round(sum(vals) / len(vals), 3)
    ok = drift <= float(max_drift_ms)
    reason = "" if ok else f"Çift EC probu sapması yüksek ({drift:.2f} mS/cm > {max_drift_ms:.2f} mS/cm)"
    return {
        "probeCount": len(vals),
        "ok": ok,
        "consensusMs": mean_ec,
        "driftMs": drift,
        "probes": valid_by_dev,
        "reason": reason,
    }


_ACTUATOR_ROLES = {"humidifier", "dehumidifier", "heater", "cooler", "fan", "actuator", "climate_actuator"}
_ACTUATOR_ADAPTERS = {"dreo", "acfreedom"}


def _is_external_env_sensor(row: dict[str, Any], devices: dict[str, Any]) -> bool:
    """Return True if reading comes from an external environment sensor, not an actuator (e.g. Dreo)."""
    dev = devices.get(row.get("device_id", ""), {}) if isinstance(devices, dict) else {}
    role = str(dev.get("role") or row.get("role") or "").strip().lower()
    adapter = str(dev.get("adapter") or dev.get("type") or dev.get("driver") or row.get("adapter") or "").strip().lower()
    dev_name = str(dev.get("name") or row.get("device_name") or row.get("name") or "").strip().lower()
    if role in _ACTUATOR_ROLES:
        return False
    if adapter in _ACTUATOR_ADAPTERS or "dreo" in dev_name:
        return False
    return True


def evaluate_environment_coverage(
    readings: list[dict[str, Any]], state: dict[str, Any]
) -> dict[str, Any]:
    """Check external environment sensor coverage (min 1, recommended 4 corners: Temp + RH + CO2)."""
    devices = state.get("device_registry", {}).get("devices", {})
    external_devices: dict[str, dict[str, Any]] = {}
    ignored_actuators: list[str] = []
    seen_ignored: set[str] = set()

    def _classify_channel(row: dict[str, Any]) -> str | None:
        ch = str(row.get("channel_id") or "").lower()
        unit = str(row.get("unit") or "").lower()
        name = str(row.get("name") or "").lower()
        if ch in {"air_temperature", "temperature"} or ch.endswith(".tc") or (unit == "°c" and ch not in {"water_temperature", "internal_temperature"}):
            return "temperature"
        if ch in {"humidity", "rh", "hum"} or ch.endswith(".rh") or (unit == "%" and ("humidity" in name or "nem" in name)):
            return "humidity"
        if ch == "co2" or "co2" in ch:
            return "co2"
        return None

    for row in readings:
        if row.get("kind", "sensor") != "sensor":
            continue
        metric_type = _classify_channel(row)
        if not metric_type:
            continue
        dev_id = str(row.get("device_id") or row.get("name") or "unknown")
        if not _is_external_env_sensor(row, devices):
            if dev_id not in seen_ignored:
                seen_ignored.add(dev_id)
                dev = devices.get(dev_id, {}) if isinstance(devices, dict) else {}
                label = str(dev.get("name") or row.get("name") or dev_id)
                ignored_actuators.append(label)
            continue
        dev = devices.get(dev_id, {}) if isinstance(devices, dict) else {}
        entry = external_devices.setdefault(
            dev_id,
            {
                "device_id": dev_id,
                "name": str(dev.get("name") or row.get("name") or dev_id),
                "corner": str(dev.get("corner") or dev.get("zone") or ""),
                "metrics": {},
                "quality": row.get("quality", "unavailable"),
            },
        )
        if _is_usable_number(row):
            entry["metrics"][metric_type] = float(row["value"])
            entry["quality"] = "valid"

    ext_list = list(external_devices.values())
    has_temp = any("temperature" in d["metrics"] for d in ext_list)
    has_hum = any("humidity" in d["metrics"] for d in ext_list)
    has_co2 = any("co2" in d["metrics"] for d in ext_list)
    temp_count = sum(1 for d in ext_list if "temperature" in d["metrics"])
    hum_count = sum(1 for d in ext_list if "humidity" in d["metrics"])
    co2_count = sum(1 for d in ext_list if "co2" in d["metrics"])
    active_count = len(ext_list)

    return {
        "minimum_required": 1,
        "recommended_corners": 4,
        "external_device_count": active_count,
        "has_minimum_external": active_count >= 1 and has_temp and has_hum,
        "has_recommended_corners": temp_count >= 4 and hum_count >= 4 and co2_count >= 4,
        "coverage_by_metric": {
            "temperature": temp_count,
            "humidity": hum_count,
            "co2": co2_count,
        },
        "has_temperature": has_temp,
        "has_humidity": has_hum,
        "has_co2": has_co2,
        "ignored_actuator_sources": ignored_actuators,
        "devices": ext_list,
    }


def extract_live_metrics(readings: list[dict[str, Any]], state: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Build canonical sensor metrics from latest telemetry, including computed VPD."""
    devices = state.get("device_registry", {}).get("devices", {})

    def role_of(row: dict[str, Any]) -> str:
        return str(devices.get(row.get("device_id", ""), {}).get("role") or "")

    ph_row = _pick_metric(readings, lambda r: r.get("channel_id") == "ph" or str(r.get("unit") or "").lower() == "ph")
    ec_row = _pick_metric(readings, lambda r: r.get("channel_id") == "ec")
    tds_row = _pick_metric(readings, lambda r: r.get("channel_id") == "tds")
    water_temp_row = _pick_metric(readings, lambda r: r.get("channel_id") == "water_temperature")
    do_row = _pick_metric(readings, lambda r: r.get("channel_id") == "dissolved_oxygen")
    co2_row = _average_metric(readings, lambda r: _is_external_env_sensor(r, devices) and (r.get("channel_id") == "co2" or "co2" in str(r.get("channel_id") or "").lower()), decimals=0)
    air_temp_row = _average_metric(
        readings,
        lambda r: _is_external_env_sensor(r, devices) and (
            r.get("channel_id") in {"air_temperature", "temperature"}
            or str(r.get("channel_id") or "").endswith(".tC")
            or (r.get("unit") == "°C" and r.get("channel_id") not in {"water_temperature", "internal_temperature"} and role_of(r) in {"", "environment_sensor", "sensor"})
        ),
        decimals=1,
    )
    hum_row = _average_metric(
        readings,
        lambda r: _is_external_env_sensor(r, devices) and (
            r.get("channel_id") in {"humidity", "rh"}
            or str(r.get("channel_id") or "").endswith(".rh")
            or str(r.get("channel_id") or "") == "hum"
            or (r.get("unit") == "%" and ("humidity" in str(r.get("name") or "").lower() or "nem" in str(r.get("name") or "").lower()))
        ),
        decimals=1,
    )
    vpd_row = _pick_metric(readings, lambda r: r.get("channel_id") == "vpd")

    metrics: dict[str, dict[str, Any]] = {}

    def pack(key: str, row: dict[str, Any] | None, *, transform=None, unit_override: str | None = None) -> None:
        if row is None:
            return
        usable = _is_usable_number(row)
        raw_val = float(row["value"]) if usable else None
        val = round(transform(raw_val, row), 3) if (usable and transform and raw_val is not None) else raw_val
        metrics[key] = {
            "device_id": row.get("device_id", ""),
            "channel_id": row.get("channel_id", ""),
            "name": row.get("name", key),
            "value": val,
            "raw_value": raw_val,
            "unit": unit_override if unit_override is not None else str(row.get("unit") or ""),
            "quality": row.get("quality", "unavailable"),
            "error": row.get("error", ""),
            "observed_at": row.get("observed_at", ""),
            "age_seconds": row.get("age_seconds"),
            "computed": False,
        }

    pack("ph", ph_row, unit_override="pH")
    pack("ec", ec_row, transform=lambda v, r: _ec_to_ms(v, r.get("unit", "")), unit_override="mS/cm")
    pack("tds", tds_row, unit_override="ppm")
    pack("water_temperature", water_temp_row, unit_override="°C")
    pack("dissolved_oxygen", do_row, unit_override="mg/L")
    pack("co2", co2_row, unit_override="ppm")
    pack("air_temperature", air_temp_row, unit_override="°C")
    pack("humidity", hum_row, unit_override="%")

    if vpd_row is not None and _is_usable_number(vpd_row):
        pack("vpd", vpd_row, unit_override="kPa")
    elif (
        "air_temperature" in metrics and "humidity" in metrics
        and metrics["air_temperature"]["quality"] == "valid"
        and metrics["humidity"]["quality"] == "valid"
        and metrics["air_temperature"]["value"] is not None
        and metrics["humidity"]["value"] is not None
    ):
        vpd_val = compute_vpd(metrics["air_temperature"]["value"], metrics["humidity"]["value"])
        metrics["vpd"] = {
            "device_id": metrics["air_temperature"]["device_id"],
            "channel_id": "vpd_computed",
            "name": "Hesaplanan VPD",
            "value": vpd_val,
            "raw_value": vpd_val,
            "unit": "kPa",
            "quality": "valid",
            "error": "",
            "observed_at": metrics["air_temperature"]["observed_at"],
            "age_seconds": max(
                float(metrics["air_temperature"].get("age_seconds") or 0),
                float(metrics["humidity"].get("age_seconds") or 0),
            ),
            "computed": True,
        }
    return metrics


def _band(value: float | None, quality: str, low: float | None, high: float | None) -> str:
    if value is None or quality != "valid":
        return "missing" if quality == "unavailable" and value is None else "attention"
    if low is not None and value < low:
        return "low"
    if high is not None and value > high:
        return "high"
    return "ok"


def evaluate_targets(
    state: dict[str, Any],
    readings: list[dict[str, Any]],
    now_utc: datetime | None = None,
) -> dict[str, Any]:
    """Compare live sensor readings & VPD against active stage or dosing targets."""
    window = photoperiod_window(state, now_utc)
    live = extract_live_metrics(readings, state)
    stage = active_stage_targets(state)
    dosing_cfg = state.get("automation", {}).get("dosing_config", {})
    use_dosing_fallback = not stage and dosing_cfg.get("target_source") == "custom"

    temp_ideal = stage.get("day_temperature") if window["is_day"] else stage.get("night_temperature")
    specs = [
        ("ph", "pH", "pH",
         stage.get("ph_min") if stage else (dosing_cfg.get("ph_min") if use_dosing_fallback else None),
         stage.get("ph_max") if stage else (dosing_cfg.get("ph_max") if use_dosing_fallback else None),
         None),
        ("ec", "EC", "mS/cm",
         stage.get("ec_min") if stage else (dosing_cfg.get("ec_min") if use_dosing_fallback else None),
         stage.get("ec_max") if stage else (dosing_cfg.get("ec_max") if use_dosing_fallback else None),
         None),
        ("tds", "TDS", "ppm", None, None, None),
        ("water_temperature", "Su sıcaklığı", "°C",
         round(float(stage["water_temperature"]) - 2.0, 1) if isinstance(stage.get("water_temperature"), (int, float)) else None,
         round(float(stage["water_temperature"]) + 2.0, 1) if isinstance(stage.get("water_temperature"), (int, float)) else None,
         stage.get("water_temperature")),
        ("air_temperature", "Hava sıcaklığı" + (" (Gündüz)" if window["is_day"] else " (Gece)"), "°C",
         round(float(temp_ideal) - 2.5, 1) if isinstance(temp_ideal, (int, float)) else None,
         round(float(temp_ideal) + 2.5, 1) if isinstance(temp_ideal, (int, float)) else None,
         temp_ideal),
        ("humidity", "Bağıl nem", "%",
         max(0.0, round(float(stage["humidity"]) - 8.0, 1)) if isinstance(stage.get("humidity"), (int, float)) else None,
         min(100.0, round(float(stage["humidity"]) + 8.0, 1)) if isinstance(stage.get("humidity"), (int, float)) else None,
         stage.get("humidity")),
        ("vpd", "VPD", "kPa",
         max(0.1, round(float(stage["vpd"]) - 0.25, 2)) if isinstance(stage.get("vpd"), (int, float)) else None,
         round(float(stage["vpd"]) + 0.25, 2) if isinstance(stage.get("vpd"), (int, float)) else None,
         stage.get("vpd")),
        ("co2", "CO₂", "ppm",
         max(250.0, round(float(stage["co2"]) - 150.0, 0)) if isinstance(stage.get("co2"), (int, float)) and window["is_day"] else None,
         round(float(stage["co2"]) + 200.0, 0) if isinstance(stage.get("co2"), (int, float)) and window["is_day"] else None,
         stage.get("co2") if window["is_day"] else None),
        ("dissolved_oxygen", "Çözünmüş oksijen", "mg/L",
         stage.get("do_minimum") if isinstance(stage.get("do_minimum"), (int, float)) else None,
         None,
         stage.get("do_minimum")),
    ]

    items = []
    for key, label, unit, t_min, t_max, t_ideal in specs:
        metric = live.get(key)
        if metric is None and t_min is None and t_max is None:
            continue
        value = metric.get("value") if metric else None
        quality = metric.get("quality", "unavailable") if metric else "unavailable"
        status = _band(value, quality, t_min, t_max) if metric else "missing"
        items.append({
            "key": key,
            "label": label,
            "unit": metric.get("unit", unit) if metric else unit,
            "value": value,
            "quality": quality,
            "status": status,
            "target_min": t_min,
            "target_max": t_max,
            "target_ideal": t_ideal,
            "device_id": metric.get("device_id", "") if metric else "",
            "channel_id": metric.get("channel_id", "") if metric else "",
            "observed_at": metric.get("observed_at", "") if metric else "",
            "age_seconds": metric.get("age_seconds") if metric else None,
            "computed": bool(metric.get("computed")) if metric else False,
            "error": metric.get("error", "") if metric else "",
        })
    return {
        "photoperiod": window,
        "has_stage_targets": bool(stage),
        "metrics": items,
        "live_map": live,
        "environment_coverage": evaluate_environment_coverage(readings, state),
    }
