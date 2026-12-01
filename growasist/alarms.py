"""Persistent alarm state machine and bounded external notification delivery."""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
from typing import Any
from urllib import request

from custom_components.hydroponic_system.journal import active_cultivation, append_event, make_event

from .targets import _area_timezone, evaluate_targets
from .telemetry import NotificationStore, utc_now


def _parse_iso(text: str) -> datetime | None:
    if not text:
        return None
    try:
        dt = datetime.fromisoformat(str(text).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _deliver_notification(channel: dict[str, Any], title: str, message: str, severity: str) -> tuple[bool, str]:
    ctype = channel.get("type")
    try:
        if ctype == "webhook":
            body = json.dumps({"title": title, "message": message, "severity": severity, "source": "growasist"}).encode("utf-8")
            headers = {"Content-Type": "application/json", "User-Agent": "GrowAsist"}
            if channel.get("auth_header"):
                headers["Authorization"] = str(channel["auth_header"])
            req = request.Request(str(channel["url"]), data=body, method="POST", headers=headers)
            with request.urlopen(req, timeout=5) as resp:
                return 200 <= resp.status < 300, f"HTTP {resp.status}"
        if ctype == "ntfy":
            headers = {
                "Title": title[:120],
                "Priority": "high" if severity == "critical" else "default",
                "User-Agent": "GrowAsist",
            }
            if channel.get("auth_header"):
                headers["Authorization"] = str(channel["auth_header"])
            req = request.Request(str(channel["url"]), data=message.encode("utf-8"), method="POST", headers=headers)
            with request.urlopen(req, timeout=5) as resp:
                return 200 <= resp.status < 300, f"HTTP {resp.status}"
        if ctype == "telegram":
            token = str(channel["bot_token"])
            chat_id = str(channel["chat_id"])
            url = f"https://api.telegram.org/bot{token}/sendMessage"
            body = json.dumps({"chat_id": chat_id, "text": f"[{severity.upper()}] {title}\n{message}"}).encode("utf-8")
            req = request.Request(url, data=body, method="POST", headers={"Content-Type": "application/json", "User-Agent": "GrowAsist"})
            with request.urlopen(req, timeout=5) as resp:
                return 200 <= resp.status < 300, f"HTTP {resp.status}"
    except Exception as exc:
        return False, type(exc).__name__
    return False, "unsupported"


def send_test_notification(channel: dict[str, Any]) -> dict[str, Any]:
    ok, detail = _deliver_notification(
        channel,
        "GrowAsist Test Bildirimi",
        "Alarm ve otonom bildirim kanalı başarıyla doğrulandı.",
        "warning",
    )
    if not ok:
        raise ValueError(f"Test bildirimi gönderilemedi ({detail})")
    return {"ok": True, "detail": detail}


def _collect_conditions(state: dict[str, Any], readings: list[dict[str, Any]], now_utc: datetime) -> dict[str, dict[str, Any]]:
    conditions: dict[str, dict[str, Any]] = {}
    evaluation = evaluate_targets(state, readings, now_utc)
    for item in evaluation["metrics"]:
        if item["status"] in {"low", "high"}:
            bound = item["target_min"] if item["status"] == "low" else item["target_max"]
            direction = "altında" if item["status"] == "low" else "üstünde"
            conditions[f"target:{item['key']}"] = {
                "id": f"target:{item['key']}",
                "kind": "target",
                "severity": "critical" if item["key"] in {"ph", "ec", "water_temperature"} else "warning",
                "title": f"{item['label']} hedefin {direction}",
                "message": f"{item['label']}: {item['value']} {item['unit']} (hedef {bound} {item['unit']}).",
                "metric": item["key"],
                "value": item["value"],
                "target_min": item["target_min"],
                "target_max": item["target_max"],
            }

    # Check enrolled physical & network sensors for outages/faults
    devices_by_id = state.get("device_registry", {}).get("devices", {})
    configured_ids = set(devices_by_id)
    for item in state.get("hardware", {}).get("device_assignments", []):
        if str(item.get("driver", "")).startswith("atlas_"):
            configured_ids.add(f"i2c_{int(state.get('hardware', {}).get('i2c_bus', 1))}_{int(item['address']):02x}")

    _ACTUATOR_ROLES = {
        "switch",
        "light_dimmer",
        "light_power",
        "humidifier",
        "outlet_bank",
        "pump",
        "dosing_pump",
        "chiller",
        "heater",
        "fan",
    }
    for row in readings:
        dev_id = row.get("device_id")
        if dev_id not in configured_ids:
            continue
        dev = devices_by_id.get(dev_id) or {}
        is_actuator = dev.get("kind") == "switch" or str(dev.get("role") or "").lower() in _ACTUATOR_ROLES
        if row.get("quality") in {"unavailable", "invalid", "stale"}:
            dev_name = str(dev.get("name") or dev_id).strip()
            if is_actuator:
                key = f"device:{dev_id}"
                if key not in conditions:
                    conditions[key] = {
                        "id": key,
                        "kind": "device_health",
                        "severity": "warning" if row["quality"] == "stale" else "critical",
                        "title": f"Cihaza erişilemiyor: {dev_name}",
                        "message": row.get("error") or f"Cihaz durumu: {row['quality']}",
                        "device_id": dev_id,
                    }
                continue
            if row.get("kind") != "sensor":
                continue
            key = f"sensor:{dev_id}:{row['channel_id']}"
            ch_name = str(row.get("name") or dev_id).strip()
            title_label = f"{dev_name} · {ch_name}" if dev_name and dev_name.lower() not in ch_name.lower() else ch_name
            conditions[key] = {
                "id": key,
                "kind": "sensor_health",
                "severity": "warning" if row["quality"] == "stale" else "critical",
                "title": f"Sensör sorunu: {title_label}",
                "message": row.get("error") or f"Ölçüm durumu: {row['quality']}",
                "device_id": dev_id,
                "channel_id": row["channel_id"],
            }

    for dev_id, dev in devices_by_id.items():
        if not isinstance(dev, dict) or dev.get("online") is not False:
            continue
        is_actuator = dev.get("kind") == "switch" or str(dev.get("role") or "").lower() in _ACTUATOR_ROLES
        if not is_actuator:
            continue
        key = f"device:{dev_id}"
        if key not in conditions:
            dev_name = str(dev.get("name") or dev_id).strip()
            conditions[key] = {
                "id": key,
                "kind": "device_health",
                "severity": "critical",
                "title": f"Cihaza erişilemiyor: {dev_name}",
                "message": "Cihaz çevrimdışı / ulaşılamıyor",
                "device_id": dev_id,
            }

    auto = state.get("automation", {})
    if auto.get("fault_locked"):
        conditions["automation:fault_lock"] = {
            "id": "automation:fault_lock",
            "kind": "automation",
            "severity": "critical",
            "title": "Dozaj otomasyonu güvenlik kilidinde",
            "message": auto.get("fault_reason") or "Doğrulanamayan pompa işlemi sonrası kilitlendi.",
        }
    return conditions


def evaluate_alarms(
    state: dict[str, Any],
    readings: list[dict[str, Any]],
    notifications: NotificationStore | None = None,
    now_utc: datetime | None = None,
) -> tuple[bool, list[dict[str, Any]]]:
    """Advance alarm state machine, append journal events, return (state_changed, notifications_to_send)."""
    now = now_utc or datetime.now(timezone.utc)
    now_iso = now.isoformat().replace("+00:00", "Z")
    alarms_state = state.setdefault("alarms", {"schema_version": 1, "enabled": True, "hold_seconds": 120, "active": {}, "silenced_until": {}, "custom_limits": {}})
    if not alarms_state.get("enabled", True):
        return False, []

    hold_seconds = max(0, min(3600, int(alarms_state.get("hold_seconds", 120))))
    active_map: dict[str, dict[str, Any]] = alarms_state.setdefault("active", {})
    silenced_until: dict[str, str] = alarms_state.setdefault("silenced_until", {})
    conditions = _collect_conditions(state, readings, now)

    tz = _area_timezone(state)
    local_day = now.astimezone(tz).date().isoformat()
    active_grow = active_cultivation(state)
    grow_id = active_grow["id"] if active_grow else None

    changed = False
    outgoing: list[dict[str, Any]] = []

    # Clear resolved alarms
    for alarm_id in list(active_map):
        if alarm_id in conditions:
            continue
        existing = active_map.pop(alarm_id)
        changed = True
        if existing.get("status") == "triggered":
            event = make_event(
                event_type="alarm",
                cultivation_id=grow_id,
                local_date=local_day,
                note=f"Düzeldi: {existing.get('title', alarm_id)}",
                data={"alarm_id": alarm_id, "state": "resolved", "severity": existing.get("severity", "warning")},
                source="automation",
                created_by="alarm_engine",
            )
            append_event(state, event)

    # Track active/pending alarms
    for alarm_id, cond in conditions.items():
        record = active_map.get(alarm_id)
        if record is None:
            record = {
                **cond,
                "status": "pending" if hold_seconds > 0 and cond["kind"] == "target" else "triggered",
                "first_seen_at": now_iso,
                "last_seen_at": now_iso,
                "triggered_at": "" if (hold_seconds > 0 and cond["kind"] == "target") else now_iso,
                "acknowledged_at": "",
                "notified_at": "",
            }
            active_map[alarm_id] = record
            changed = True
        else:
            record.update(
                title=cond["title"],
                message=cond["message"],
                severity=cond["severity"],
                last_seen_at=now_iso,
            )
            if "value" in cond:
                record["value"] = cond["value"]
            if record.get("status") == "pending":
                first = _parse_iso(record.get("first_seen_at", "")) or now
                if (now - first).total_seconds() >= hold_seconds:
                    record["status"] = "triggered"
                    record["triggered_at"] = now_iso
                    changed = True

        if record.get("status") == "triggered" and not record.get("notified_at"):
            silenced_dt = _parse_iso(silenced_until.get(alarm_id, ""))
            if not (silenced_dt and silenced_dt > now):
                record["notified_at"] = now_iso
                changed = True
                event = make_event(
                    event_type="alarm",
                    cultivation_id=grow_id,
                    local_date=local_day,
                    note=f"{record['title']} — {record['message']}",
                    data={"alarm_id": alarm_id, "state": "triggered", "severity": record["severity"], "metric": record.get("metric", "")},
                    source="automation",
                    created_by="alarm_engine",
                )
                append_event(state, event)
                if notifications is not None:
                    outgoing.append(deepcopy(record))

    return changed, outgoing


def dispatch_notifications(notifications: NotificationStore, records: list[dict[str, Any]]) -> None:
    if not records:
        return
    channels = [c for c in notifications.list(include_secrets=True) if c.get("enabled")]
    if not channels:
        return
    for record in records:
        severity = str(record.get("severity") or "warning")
        for channel in channels:
            if channel.get("min_severity") == "critical" and severity != "critical":
                continue
            _deliver_notification(channel, str(record.get("title") or "GrowAsist Alarm"), str(record.get("message") or ""), severity)
