"""Deterministic, safety-locked autonomous control for lighting, climate, and dosing."""

from __future__ import annotations

from copy import deepcopy
from datetime import datetime, timedelta, timezone
import math
from typing import Any
from uuid import uuid4

from custom_components.hydroponic_system.journal import active_cultivation, append_event, make_event

from .hardware_gateway import I2CHardwareGateway, cancel_active_operations
from .iot import set_switch
from .targets import _area_timezone, active_stage_targets, extract_live_metrics, photoperiod_window
from .telemetry import utc_now


def _parse_iso(text: str) -> datetime | None:
    if not text:
        return None
    try:
        dt = datetime.fromisoformat(str(text).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _finite(value: Any, field: str, low: float, high: float) -> float:
    if isinstance(value, bool):
        raise ValueError(f"{field} sayı olmalı")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field} sayı olmalı") from exc
    if not math.isfinite(num) or not low <= num <= high:
        raise ValueError(f"{field} {low:g}–{high:g} arasında olmalı")
    return num


def normalize_climate_rules(rules: Any, state: dict[str, Any]) -> list[dict[str, Any]]:
    if rules is None:
        return []
    if not isinstance(rules, list) or len(rules) > 32:
        raise ValueError("İklim kuralları en fazla 32 adet olabilir")
    devices = state.get("device_registry", {}).get("devices", {})
    allowed_metrics = {"air_temperature", "humidity", "vpd", "co2", "water_temperature", "dissolved_oxygen", "ph", "ec"}
    normalized: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for raw in rules:
        if not isinstance(raw, dict):
            raise ValueError("İklim kuralı bir nesne olmalı")
        rule_id = str(raw.get("id") or uuid4().hex)[:64]
        if rule_id in seen_ids:
            raise ValueError("Yinelenen kural kimliği")
        seen_ids.add(rule_id)
        name = str(raw.get("name") or "").strip()[:80]
        if not name:
            raise ValueError("Kural adı gerekli")
        mode = str(raw.get("mode") or "")
        if mode not in {"above_on", "below_on"}:
            raise ValueError("Kural modu above_on veya below_on olmalı")
        on_th = _finite(raw.get("on_threshold"), "Açma eşiği", -50, 20000)
        off_th = _finite(raw.get("off_threshold"), "Kapatma eşiği", -50, 20000)
        if mode == "above_on" and on_th <= off_th:
            raise ValueError("Üstten açma kuralında açma eşiği kapatma eşiğinden büyük olmalı (histerezis)")
        if mode == "below_on" and on_th >= off_th:
            raise ValueError("Alttan açma kuralında açma eşiği kapatma eşiğinden küçük olmalı (histerezis)")
        target_device_id = str(raw.get("target_device_id") or "")
        target_channel_id = str(raw.get("target_channel_id") or "")
        if target_device_id not in devices or not target_channel_id:
            raise ValueError(f"{name}: geçerli bir hedef anahtar cihaz ve kanalı seçin")
        source_metric = str(raw.get("source_metric") or "")
        sensor_device_id = str(raw.get("sensor_device_id") or "")
        sensor_channel_id = str(raw.get("sensor_channel_id") or "")
        if source_metric and source_metric not in allowed_metrics:
            raise ValueError(f"{name}: geçersiz sensör metriği")
        if not source_metric and (not sensor_device_id or not sensor_channel_id):
            raise ValueError(f"{name}: kaynak metrik veya sensör kanalı seçin")
        min_dwell = int(round(_finite(raw.get("min_dwell_seconds", 60), "Minimum bekleme süresi", 10, 3600)))
        fail_safe = str(raw.get("fail_safe") or "off")
        if fail_safe not in {"off", "keep"}:
            raise ValueError("Arıza davranışı off veya keep olmalı")
        respect = str(raw.get("respect_photoperiod") or "always")
        if respect not in {"always", "day_only", "night_only"}:
            raise ValueError("Fotoperyot kuralı always, day_only veya night_only olmalı")
        normalized.append({
            "id": rule_id,
            "name": name,
            "enabled": bool(raw.get("enabled", True)),
            "source_metric": source_metric,
            "sensor_device_id": sensor_device_id,
            "sensor_channel_id": sensor_channel_id,
            "mode": mode,
            "on_threshold": round(on_th, 3),
            "off_threshold": round(off_th, 3),
            "target_device_id": target_device_id,
            "target_channel_id": target_channel_id,
            "min_dwell_seconds": min_dwell,
            "fail_safe": fail_safe,
            "respect_photoperiod": respect,
        })
    return normalized


def update_automation_config(service, payload: dict[str, Any]) -> dict[str, Any]:
    """Validate and persist automation configuration without silent arming."""
    if not isinstance(payload, dict):
        raise ValueError("Otomasyon ayarları bir JSON nesnesi olmalı")
    with service._mutation_lock:
        state = service.store.load_state()
        auto = deepcopy(state.get("automation", {}))

        if payload.get("clear_estop") is True:
            auto["emergency_stopped"] = False
            auto["emergency_stopped_at"] = ""
        if payload.get("clear_fault") is True:
            auto["fault_locked"] = False
            auto["fault_reason"] = ""
            auto.setdefault("dosing_runtime", {})["phase"] = "idle"
            auto["dosing_runtime"]["phase_until"] = ""

        if "light_schedule" in payload:
            ls = payload["light_schedule"]
            if not isinstance(ls, dict):
                raise ValueError("Işık programı bir nesne olmalı")
            on_time = str(ls.get("on_time") or "06:00").strip()
            try:
                hh, mm = on_time.split(":", 1)
                h_i, m_i = int(hh), int(mm)
                if not (0 <= h_i <= 23 and 0 <= m_i <= 59):
                    raise ValueError
            except (ValueError, TypeError):
                raise ValueError("Açılış saati SS:DD biçiminde olmalı (örn. 06:00)") from None
            auto["light_schedule"] = {
                "on_time": f"{h_i:02d}:{m_i:02d}",
                "use_profile_photoperiod": bool(ls.get("use_profile_photoperiod", True)),
                "photoperiod_hours": round(_finite(ls.get("photoperiod_hours", 18.0), "Işık süresi", 0, 24), 2),
                "manual_override_minutes": int(round(_finite(ls.get("manual_override_minutes", 15), "Manuel bekleme", 0, 240))),
            }

        if "climate_rules" in payload:
            auto["climate_rules"] = normalize_climate_rules(payload["climate_rules"], state)

        if "dosing_config" in payload:
            dc = payload["dosing_config"]
            if not isinstance(dc, dict):
                raise ValueError("Dozaj otomasyon ayarları bir nesne olmalı")
            target_source = str(dc.get("target_source") or "profile")
            if target_source not in {"profile", "custom"}:
                raise ValueError("Hedef kaynağı profile veya custom olmalı")
            ph_min = _finite(dc.get("ph_min", 5.6), "pH alt sınırı", 2.0, 11.0)
            ph_max = _finite(dc.get("ph_max", 6.2), "pH üst sınırı", 2.0, 11.0)
            if ph_min >= ph_max:
                raise ValueError("pH alt sınırı üst sınırdan küçük olmalı")
            ec_min = _finite(dc.get("ec_min", 1.0), "EC alt sınırı", 0.05, 10.0)
            ec_max = _finite(dc.get("ec_max", 2.0), "EC üst sınırı", 0.05, 10.0)
            if ec_min >= ec_max:
                raise ValueError("EC alt sınırı üst sınırdan küçük olmalı")
            auto["dosing_config"] = {
                "target_source": target_source,
                "ph_min": round(ph_min, 2),
                "ph_max": round(ph_max, 2),
                "ec_min": round(ec_min, 2),
                "ec_max": round(ec_max, 2),
                "max_daily_nutrient_ml": round(_finite(dc.get("max_daily_nutrient_ml", 50.0), "Günlük maks besin", 0, 2000), 2),
                "max_daily_ph_ml": round(_finite(dc.get("max_daily_ph_ml", 10.0), "Günlük maks pH", 0, 500), 2),
                "water_level_device_id": str(dc.get("water_level_device_id") or "")[:120],
                "water_level_channel_id": str(dc.get("water_level_channel_id") or "")[:120],
                "water_level_ok_value": bool(dc.get("water_level_ok_value", True)),
            }

        for flag in ("lighting_enabled", "climate_enabled", "dosing_enabled"):
            if flag in payload:
                auto[flag] = bool(payload[flag])

        engine_enabled = bool(state.get("engine_enabled", False))
        if "engine_enabled" in payload:
            engine_enabled = bool(payload["engine_enabled"])
        if engine_enabled and auto.get("emergency_stopped"):
            raise ValueError("Acil durdurma etkin; önce acil durdurmayı temizleyin")
        if auto.get("dosing_enabled") and auto.get("fault_locked"):
            raise ValueError("Dozaj güvenlik kilidinde; önce hatayı inceleyip kilidi sıfırlayın")

        state["engine_enabled"] = engine_enabled
        state["automation"] = auto
        saved = service.store.save_state(state)
        return {"engine_enabled": saved["engine_enabled"], "automation": deepcopy(saved["automation"])}


def record_manual_override(service, device_id: str, channel_id: str) -> None:
    """Pause automated toggling on a switch briefly after a manual user action."""
    with service._mutation_lock:
        state = service.store.load_state()
        minutes = int(state.get("automation", {}).get("light_schedule", {}).get("manual_override_minutes", 15))
        if minutes <= 0:
            return
        until = (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat().replace("+00:00", "Z")
        state.setdefault("automation", {}).setdefault("manual_overrides", {})[f"{device_id}:{channel_id}"] = until
        service.store.save_state(state)


def emergency_stop(service, *, turn_off_switches: bool = False) -> dict[str, Any]:
    """Immediately disarm all automation, cancel active pumps, and log an audit event."""
    cancelled = cancel_active_operations(shutdown=False)
    now = datetime.now(timezone.utc)
    now_iso = now.isoformat().replace("+00:00", "Z")
    turned_off: list[str] = []

    with service._mutation_lock:
        state = service.store.load_state()
        auto = state.setdefault("automation", {})
        auto.update(
            lighting_enabled=False,
            climate_enabled=False,
            dosing_enabled=False,
            emergency_stopped=True,
            emergency_stopped_at=now_iso,
        )
        state["engine_enabled"] = False
        tz = _area_timezone(state)
        active = active_cultivation(state)
        append_event(
            state,
            make_event(
                event_type="alarm",
                cultivation_id=active["id"] if active else None,
                local_date=now.astimezone(tz).date().isoformat(),
                note="Acil durdurma (E-STOP) etkinleştirildi; tüm otomasyon kapatıldı.",
                data={"alarm_id": "automation:estop", "state": "triggered", "severity": "critical", "cancelled_pumps": cancelled},
                source="user",
                created_by="standalone_ui",
            ),
        )
        service.store.save_state(state)
        devices = deepcopy(state.get("device_registry", {}).get("devices", {}))

    if turn_off_switches:
        readings = service.latest_readings()
        for row in readings:
            if row.get("kind") == "switch" and row.get("controllable") and row.get("quality") == "valid" and row.get("value") is True:
                dev = devices.get(row["device_id"])
                if not dev or not dev.get("connection_id"):
                    continue
                try:
                    conn = service.connections.get(dev["connection_id"])
                    set_switch(dev, conn, row["channel_id"], False)
                    turned_off.append(f"{row['device_id']}:{row['channel_id']}")
                except Exception:
                    pass
        if turned_off:
            try:
                service.monitoring.poll_once()
            except Exception:
                pass

    return {
        "engine_enabled": False,
        "emergency_stopped": True,
        "cancelled_pumps": cancelled,
        "turned_off": turned_off,
    }


def _switch_reading(readings: list[dict[str, Any]], device_id: str, channel_id: str = "") -> dict[str, Any] | None:
    candidates = [
        r for r in readings
        if r.get("device_id") == device_id
        and r.get("kind") == "switch"
        and r.get("controllable")
        and (not channel_id or r.get("channel_id") == channel_id)
    ]
    return candidates[0] if candidates else None


def _is_overridden(auto: dict[str, Any], key: str, now_utc: datetime) -> bool:
    until = _parse_iso(auto.get("manual_overrides", {}).get(key, ""))
    return bool(until and until > now_utc)


def _execute_switch_plan(service, device: dict[str, Any], channel_id: str, desired: bool, note: str, now_utc: datetime) -> bool:
    if not device.get("connection_id"):
        return False
    connection = service.connections.get(device["connection_id"])
    set_switch(device, connection, channel_id, desired)
    # Refresh device telemetry and audit event
    polled = service.monitoring._poll_network(device)
    with service._mutation_lock:
        state = service.store.load_state()
        interval = int(state.get("hardware", {}).get("poll_interval") or 30)
        service.telemetry.record([service.monitoring._context(row, state, interval) for row in polled])
        tz = _area_timezone(state)
        active = active_cultivation(state)
        append_event(
            state,
            make_event(
                event_type="maintenance",
                cultivation_id=active["id"] if active else None,
                local_date=now_utc.astimezone(tz).date().isoformat(),
                note=note,
                data={"device_id": device["id"], "channel_id": channel_id, "on": desired, "automation": True},
                source="automation",
                created_by="automation_engine",
            ),
        )
        service.store.save_state(state)
    return True


def _ph_role(fluid: dict[str, Any]) -> str:
    if fluid.get("category") not in {"ph", "ph_up", "ph_down"} and not fluid.get("ph_direction"):
        return ""
    direction = str(fluid.get("ph_direction") or "").lower()
    if direction in {"up", "down"}:
        return f"ph_{direction}"
    name = str(fluid.get("name") or "").lower()
    if any(tok in name for tok in ("down", "minus", "eksilt", "düşür", "-")):
        return "ph_down"
    return "ph_up"


def _find_calibrated_pumps(state: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """Collect verified, fluid-mapped Waveshare Motor HAT channels and Atlas EZO-PMP pumps."""
    inventory = state.get("nutrient_inventory", {}).get("records", {})
    pumps: dict[str, list[dict[str, Any]]] = {"ph_down": [], "ph_up": [], "nutrient": []}
    for assignment in state.get("hardware", {}).get("device_assignments", []):
        driver = str(assignment.get("driver") or "")
        if driver == "waveshare_motor_hat":
            for ch in assignment.get("channels", []):
                fluid_id = str(ch.get("fluid_id") or "unassigned")
                fluid = inventory.get(fluid_id)
                cal = ch.get("calibration") or {}
                if not fluid or ch.get("calibration_status") != "measured" or not cal.get("flow_ml_s"):
                    continue
                role = _ph_role(fluid) or "nutrient"
                pumps[role].append({
                    "kind": "waveshare",
                    "address": int(assignment["address"]),
                    "channel": str(ch["id"]),
                    "speed": int(cal.get("speed") or 100),
                    "flow_ml_s": float(cal["flow_ml_s"]),
                    "fluid": fluid,
                })
        elif driver in {"atlas_pmp", "atlas_pmpl"}:
            fluid_id = str(assignment.get("fluid_id") or "unassigned")
            fluid = inventory.get(fluid_id)
            if not fluid:
                continue
            role = _ph_role(fluid) or "nutrient"
            pumps[role].append({
                "kind": "atlas",
                "driver": driver,
                "address": int(assignment["address"]),
                "assignment": assignment,
                "fluid": fluid,
            })
    return pumps


def _dosing_targets(state: dict[str, Any]) -> tuple[dict[str, float] | None, str]:
    dc = state.get("automation", {}).get("dosing_config", {})
    stage = active_stage_targets(state)
    if dc.get("target_source", "profile") == "profile" and stage:
        ph_min, ph_max = stage.get("ph_min"), stage.get("ph_max")
        ec_min, ec_max = stage.get("ec_min"), stage.get("ec_max")
        if all(isinstance(v, (int, float)) for v in (ph_min, ph_max, ec_min, ec_max)) and ph_min < ph_max and ec_min < ec_max:
            return {"ph_min": float(ph_min), "ph_max": float(ph_max), "ec_min": float(ec_min), "ec_max": float(ec_max)}, ""
        return None, "Aktif aşama profilinde geçerli pH/EC hedefi bulunamadı"
    if dc.get("target_source") == "custom":
        return {
            "ph_min": float(dc.get("ph_min", 5.6)),
            "ph_max": float(dc.get("ph_max", 6.2)),
            "ec_min": float(dc.get("ec_min", 1.0)),
            "ec_max": float(dc.get("ec_max", 2.0)),
        }, ""
    return None, "Dozaj için hedef profili olan aktif bir döngü gerekli (veya özel aralık seçin)"


def _run_dosing_pump(service, bus: int, pump: dict[str, Any], volume_ml: float, request_id: str) -> dict[str, Any]:
    with service.telemetry.connection() as db:
        db.execute("CREATE TABLE IF NOT EXISTS command_receipts (id TEXT PRIMARY KEY, status TEXT NOT NULL)")
        if db.execute("SELECT id FROM command_receipts WHERE id=?", (request_id,)).fetchone():
            raise ValueError("Yinelenen otomatik dozaj kimliği; işlem atlandı")
        db.execute("INSERT INTO command_receipts VALUES(?,?)", (request_id, "pending"))

    gateway = I2CHardwareGateway(bus)
    try:
        if pump["kind"] == "waveshare":
            seconds = round(max(0.5, min(30.0, volume_ml / pump["flow_ml_s"])), 2)
            actual_ml = round(seconds * pump["flow_ml_s"], 3)
            gateway.run_pump(pump["address"], pump["channel"], seconds, pump["speed"])
            result = {"volume_ml": actual_ml, "seconds": seconds}
        else:
            seconds = round(max(2.0, min(30.0, volume_ml * 2.0)), 1)
            res = gateway.run_atlas_pump(pump["assignment"], volume_ml, seconds, confirmed=True)
            result = {"volume_ml": float(res["requested_volume_ml"]), "seconds": float(res["seconds"])}
        with service.telemetry.connection() as db:
            db.execute("UPDATE command_receipts SET status='completed' WHERE id=?", (request_id,))
        return result
    except Exception:
        with service.telemetry.connection() as db:
            db.execute("UPDATE command_receipts SET status='failed_or_uncertain' WHERE id=?", (request_id,))
        raise


def evaluate_automation(service, readings: list[dict[str, Any]], now_utc: datetime | None = None) -> dict[str, Any]:
    """Run one deterministic evaluation pass for lighting, climate, and dosing."""
    now = now_utc or datetime.now(timezone.utc)
    now_iso = now.isoformat().replace("+00:00", "Z")

    with service._mutation_lock:
        state = service.store.load_state()
        if not state.get("engine_enabled"):
            return {"running": False, "reason": "Otomasyon kapalı"}
        auto = state.get("automation", {})
        if auto.get("emergency_stopped"):
            return {"running": False, "reason": "Acil durdurma etkin"}

        window = photoperiod_window(state, now)
        live_metrics = extract_live_metrics(readings, state)
        devices = deepcopy(state.get("device_registry", {}).get("devices", {}))
        tracking = state.get("tracking", {})
        area = tracking.get("areas", {}).get(tracking.get("single_area_id", ""), {})
        env = tracking.get("circuits", {}).get(tracking.get("single_environment_id", ""), {})
        tz = _area_timezone(state)
        local_day = now.astimezone(tz).date().isoformat()
        state_dirty = False

        # 1. Plan Light Schedule switches
        switch_actions: list[tuple[dict[str, Any], str, bool, str]] = []
        if auto.get("lighting_enabled"):
            desired_light = bool(window["is_day"])
            for light in area.get("lights", []):
                dev_id = str(light.get("device_id") or "")
                dev = devices.get(dev_id)
                if not dev or not dev.get("connection_id"):
                    continue
                row = _switch_reading(readings, dev_id)
                if not row or row.get("quality") != "valid":
                    continue
                override_key = f"{dev_id}:{row['channel_id']}"
                if _is_overridden(auto, override_key, now):
                    continue
                if bool(row.get("value")) != desired_light:
                    note = f"Işık programı ({window['on_time']}–{window['off_time']}): {'Açıldı' if desired_light else 'Kapatıldı'}"
                    switch_actions.append((dev, row["channel_id"], desired_light, note))

        # 2. Plan Climate Rules
        rule_runtime = auto.setdefault("rule_runtime", {})
        if auto.get("climate_enabled"):
            for rule in auto.get("climate_rules", []):
                if not rule.get("enabled"):
                    continue
                dev_id = rule["target_device_id"]
                ch_id = rule["target_channel_id"]
                dev = devices.get(dev_id)
                if not dev or not dev.get("connection_id"):
                    continue
                target_row = _switch_reading(readings, dev_id, ch_id)
                if not target_row or target_row.get("quality") != "valid":
                    continue
                override_key = f"{dev_id}:{ch_id}"
                if _is_overridden(auto, override_key, now):
                    continue

                rt = rule_runtime.setdefault(rule["id"], {"last_changed_at": ""})
                last_change = _parse_iso(rt.get("last_changed_at", ""))
                if last_change and (now - last_change).total_seconds() < int(rule.get("min_dwell_seconds", 60)):
                    continue

                respect = rule.get("respect_photoperiod", "always")
                desired: bool | None = None
                if respect == "day_only" and not window["is_day"]:
                    desired = False
                elif respect == "night_only" and window["is_day"]:
                    desired = False
                else:
                    src_val: float | None = None
                    src_metric = rule.get("source_metric")
                    if src_metric and src_metric in live_metrics and live_metrics[src_metric].get("quality") == "valid":
                        src_val = live_metrics[src_metric].get("value")
                    elif rule.get("sensor_device_id") and rule.get("sensor_channel_id"):
                        s_row = next((
                            r for r in readings
                            if r.get("device_id") == rule["sensor_device_id"]
                            and r.get("channel_id") == rule["sensor_channel_id"]
                            and r.get("quality") == "valid"
                        ), None)
                        if s_row and isinstance(s_row.get("value"), (int, float)) and not isinstance(s_row.get("value"), bool):
                            src_val = float(s_row["value"])

                    if src_val is None:
                        if rule.get("fail_safe", "off") == "off":
                            desired = False
                    else:
                        on_th = float(rule["on_threshold"])
                        off_th = float(rule["off_threshold"])
                        if rule["mode"] == "above_on":
                            if src_val >= on_th:
                                desired = True
                            elif src_val <= off_th:
                                desired = False
                        else:
                            if src_val <= on_th:
                                desired = True
                            elif src_val >= off_th:
                                desired = False

                if desired is not None and bool(target_row.get("value")) != desired:
                    note = f"İklim kuralı ({rule['name']}): {'Açıldı' if desired else 'Kapatıldı'}"
                    switch_actions.append((dev, ch_id, desired, note))
                    rt["last_changed_at"] = now_iso
                    state_dirty = True

        # 3. Plan Safety-Locked Dosing
        dosing_plan: dict[str, Any] | None = None
        rt = auto.setdefault("dosing_runtime", {})
        if rt.get("daily_date") != local_day:
            rt.update(daily_date=local_day, daily_nutrient_ml=0.0, daily_ph_ml=0.0)
            state_dirty = True

        if auto.get("dosing_enabled"):
            decision = ""
            if auto.get("fault_locked"):
                decision = f"Kilitli: {auto.get('fault_reason') or 'önceki pompa hatası'}"
            else:
                dc = auto.get("dosing_config", {})
                policy = state.get("hardware", {}).get("dosing_policy", {})
                vol_l = float(env.get("working_volume_l") or 0)
                targets, target_err = _dosing_targets(state)

                # Water level / leak interlock if configured
                interlock_ok = True
                wl_dev = dc.get("water_level_device_id")
                wl_ch = dc.get("water_level_channel_id")
                if wl_dev and wl_ch:
                    wl_row = next((r for r in readings if r.get("device_id") == wl_dev and r.get("channel_id") == wl_ch), None)
                    if not wl_row or wl_row.get("quality") != "valid" or bool(wl_row.get("value")) != bool(dc.get("water_level_ok_value", True)):
                        interlock_ok = False
                        decision = "Güvenlik kilidi: su seviyesi/kaçak sensörü uygun değil"

                if not interlock_ok:
                    pass
                elif vol_l <= 0:
                    decision = "Alan ayarlarında çalışma hacmi (L) girilmemiş"
                elif targets is None:
                    decision = target_err
                else:
                    phase_until = _parse_iso(rt.get("phase_until", ""))
                    if rt.get("phase") in {"mixing", "remeasuring"} and phase_until and now < phase_until:
                        rem = int((phase_until - now).total_seconds() // 60) + 1
                        decision = f"Karışım ve yeniden ölçüm bekleniyor (~{rem} dk)"
                    else:
                        if rt.get("phase") != "idle":
                            rt["phase"] = "idle"
                            rt["phase_until"] = ""
                            state_dirty = True

                        pumps = _find_calibrated_pumps(state)
                        ec_metric = live_metrics.get("ec")
                        ph_metric = live_metrics.get("ph")

                        # Priority 1: Nutrients (if EC below ec_min)
                        last_nut = _parse_iso(rt.get("last_nutrient_dose_at", ""))
                        nut_interval = int(policy.get("nutrient_interval_minutes", 360)) * 60
                        nut_budget = max(0.0, float(dc.get("max_daily_nutrient_ml", 50.0)) - float(rt.get("daily_nutrient_ml", 0.0)))
                        if (
                            ec_metric and ec_metric.get("quality") == "valid" and ec_metric.get("value") is not None
                            and float(ec_metric["value"]) < targets["ec_min"]
                            and pumps["nutrient"]
                            and (not last_nut or (now - last_nut).total_seconds() >= nut_interval)
                            and nut_budget >= 0.5
                        ):
                            pump = pumps["nutrient"][0]
                            max_once = float(policy.get("max_nutrient_dose_ml", 10.0))
                            dose_ml = round(min(max_once, nut_budget, max(0.5, (targets["ec_min"] - float(ec_metric["value"])) * vol_l * 0.25)), 2)
                            if pump["kind"] == "atlas" and pump["driver"] == "atlas_pmpl":
                                dose_ml = float(max(10, int(dose_ml)))
                            if dose_ml <= min(max_once, nut_budget):
                                dosing_plan = {"kind": "nutrient_dose", "pump": pump, "dose_ml": dose_ml, "before": ec_metric["value"], "unit": "mS/cm"}
                                decision = f"Besin dozu planlandı: {dose_ml} ml"
                        # Priority 2: pH correction
                        if dosing_plan is None:
                            last_ph = _parse_iso(rt.get("last_ph_dose_at", ""))
                            ph_interval = int(policy.get("ph_interval_minutes", 30)) * 60
                            deadband = float(policy.get("ph_deadband", 0.1))
                            ph_budget = max(0.0, float(dc.get("max_daily_ph_ml", 10.0)) - float(rt.get("daily_ph_ml", 0.0)))
                            if ph_metric and ph_metric.get("quality") == "valid" and ph_metric.get("value") is not None:
                                ph_val = float(ph_metric["value"])
                                if not last_ph or (now - last_ph).total_seconds() >= ph_interval:
                                    role = ""
                                    if ph_val > targets["ph_max"] + deadband and pumps["ph_down"]:
                                        role = "ph_down"
                                    elif ph_val < targets["ph_min"] - deadband and pumps["ph_up"]:
                                        role = "ph_up"
                                    if role and ph_budget >= 0.2:
                                        pump = pumps[role][0]
                                        max_once = float(policy.get("max_ph_dose_ml", 1.0))
                                        dose_ml = round(min(max_once, ph_budget, max(0.2, vol_l * 0.01)), 2)
                                        if pump["kind"] == "atlas":
                                            min_v = 10.0 if pump["driver"] == "atlas_pmpl" else 0.5
                                            dose_ml = max(min_v, dose_ml)
                                        if dose_ml <= min(max_once, ph_budget):
                                            dosing_plan = {"kind": "ph_dose", "pump": pump, "dose_ml": dose_ml, "before": ph_val, "unit": "pH"}
                                            decision = f"pH dozu planlandı: {dose_ml} ml"
                                    elif not decision:
                                        decision = "pH ve EC hedef aralıkta" if targets["ph_min"] <= ph_val <= targets["ph_max"] else "Uygun kalibreli pompa veya günlük kota yok"
                            elif not decision:
                                decision = "Geçerli canlı pH/EC sensörü bekleniyor"

            if decision and rt.get("last_decision") != decision:
                rt["last_decision"] = decision
                state_dirty = True

        auto["last_evaluated_at"] = now_iso
        if state_dirty:
            service.store.save_state(state)

    # Execute network switch plans outside _mutation_lock
    executed_switches = 0
    for dev, ch_id, desired, note in switch_actions:
        try:
            if _execute_switch_plan(service, dev, ch_id, desired, note, now):
                executed_switches += 1
        except Exception:
            pass

    # Execute dosing plan outside _mutation_lock (shares I2CHardwareGateway bus lock)
    dosed = False
    if dosing_plan is not None:
        pump = dosing_plan["pump"]
        request_id = f"auto_{uuid4().hex[:20]}"
        bus = int(state.get("hardware", {}).get("i2c_bus", 1))
        try:
            res = _run_dosing_pump(service, bus, pump, float(dosing_plan["dose_ml"]), request_id)
            with service._mutation_lock:
                st = service.store.load_state()
                au = st.setdefault("automation", {})
                drt = au.setdefault("dosing_runtime", {})
                pol = st.get("hardware", {}).get("dosing_policy", {})
                wait_min = int(pol.get("mixing_wait_minutes", 20)) + int(pol.get("remeasure_wait_minutes", 10))
                drt["phase"] = "mixing"
                drt["phase_until"] = (datetime.now(timezone.utc) + timedelta(minutes=wait_min)).isoformat().replace("+00:00", "Z")
                if dosing_plan["kind"] == "nutrient_dose":
                    drt["last_nutrient_dose_at"] = now_iso
                    drt["daily_nutrient_ml"] = round(float(drt.get("daily_nutrient_ml", 0.0)) + res["volume_ml"], 3)
                else:
                    drt["last_ph_dose_at"] = now_iso
                    drt["daily_ph_ml"] = round(float(drt.get("daily_ph_ml", 0.0)) + res["volume_ml"], 3)
                drt["last_decision"] = f"Uygulandı: {pump['fluid']['name']} ({res['volume_ml']} ml)"
                act = active_cultivation(st)
                tz_area = _area_timezone(st)
                append_event(
                    st,
                    make_event(
                        event_type=dosing_plan["kind"],
                        cultivation_id=act["id"] if act else None,
                        local_date=datetime.now(tz_area).date().isoformat(),
                        note=f"Otomatik dozaj: {pump['fluid']['name']} · {res['volume_ml']} ml (önceki: {dosing_plan['before']} {dosing_plan['unit']})",
                        data={
                            "amount": res["volume_ml"],
                            "unit": "ml",
                            "seconds": res["seconds"],
                            "product_name": pump["fluid"]["name"],
                            "fluid_id": pump["fluid"]["id"],
                            "address": pump["address"],
                            "request_id": request_id,
                            "automation": True,
                        },
                        source="automation",
                        created_by="automation_engine",
                    ),
                )
                service.store.save_state(st)
            dosed = True
        except Exception as exc:
            with service._mutation_lock:
                st = service.store.load_state()
                au = st.setdefault("automation", {})
                au["fault_locked"] = True
                au["dosing_enabled"] = False
                au["fault_reason"] = f"Otomatik pompa doğrulanamadı ({type(exc).__name__})"
                service.store.save_state(st)

    return {"running": True, "switches_changed": executed_switches, "dosed": dosed}
