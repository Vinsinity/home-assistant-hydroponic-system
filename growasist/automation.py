"""Deterministic, safety-locked autonomous control for lighting, climate, and RDWC dosing."""

from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
import math
import time
from typing import Any
from uuid import uuid4

from custom_components.hydroponic_system.journal import (
    active_cultivation,
    append_event,
    make_event,
    select_stage,
)

from .hardware_gateway import I2CHardwareGateway, cancel_active_operations
from .iot import set_control, set_switch
from .targets import (
    _area_timezone,
    active_stage_targets,
    compute_effective_dimmer,
    evaluate_ec_probes,
    extract_live_metrics,
    photoperiod_window,
)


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
        if payload.get("reset_ph_lock") is True:
            auto.setdefault("dosing_runtime", {})["last_ph_direction"] = ""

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
            existing_ls = auto.get("light_schedule") if isinstance(auto.get("light_schedule"), dict) else {}
            raw_lids = ls.get("light_device_ids", existing_ls.get("light_device_ids", []))
            light_device_ids = [
                str(item).strip()[:120]
                for item in (raw_lids if isinstance(raw_lids, list) else [])
                if str(item).strip()
            ][:32]
            auto["light_schedule"] = {
                "on_time": f"{h_i:02d}:{m_i:02d}",
                "use_profile_photoperiod": bool(ls.get("use_profile_photoperiod", existing_ls.get("use_profile_photoperiod", True))),
                "photoperiod_hours": round(_finite(ls.get("photoperiod_hours", existing_ls.get("photoperiod_hours", 18.0)), "Işık süresi", 0, 24), 2),
                "manual_override_minutes": int(round(_finite(ls.get("manual_override_minutes", existing_ls.get("manual_override_minutes", 15)), "Manuel bekleme", 0, 240))),
                "light_device_ids": light_device_ids,
            }

        if "climate_rules" in payload:
            auto["climate_rules"] = normalize_climate_rules(payload["climate_rules"], state)

        if "dosing_config" in payload:
            dc = payload["dosing_config"]
            if not isinstance(dc, dict):
                raise ValueError("Dozaj otomasyon ayarları bir nesne olmalı")
            existing_dc = auto.get("dosing_config") if isinstance(auto.get("dosing_config"), dict) else {}
            merged_dc = {**existing_dc, **dc}
            target_source = str(merged_dc.get("target_source") or "profile")
            if target_source not in {"profile", "custom"}:
                raise ValueError("Hedef kaynağı profile veya custom olmalı")
            ph_min = _finite(merged_dc.get("ph_min", 5.6), "pH alt sınırı", 2.0, 11.0)
            ph_max = _finite(merged_dc.get("ph_max", 6.2), "pH üst sınırı", 2.0, 11.0)
            if ph_min >= ph_max:
                raise ValueError("pH alt sınırı üst sınırdan küçük olmalı")
            ec_min = _finite(merged_dc.get("ec_min", 1.0), "EC alt sınırı", 0.05, 10.0)
            ec_max = _finite(merged_dc.get("ec_max", 2.0), "EC üst sınırı", 0.05, 10.0)
            if ec_min >= ec_max:
                raise ValueError("EC alt sınırı üst sınırdan küçük olmalı")
            auto["dosing_config"] = {
                "target_source": target_source,
                "ph_min": round(ph_min, 2),
                "ph_max": round(ph_max, 2),
                "ec_min": round(ec_min, 2),
                "ec_max": round(ec_max, 2),
                "max_daily_nutrient_ml": round(_finite(merged_dc.get("max_daily_nutrient_ml", 50.0), "Günlük maks besin", 0, 5000), 2),
                "max_daily_ph_ml": round(_finite(merged_dc.get("max_daily_ph_ml", 10.0), "Günlük maks pH", 0, 1000), 2),
                "water_level_device_id": str(merged_dc.get("water_level_device_id") or "")[:120],
                "water_level_channel_id": str(merged_dc.get("water_level_channel_id") or "")[:120],
                "water_level_ok_value": bool(merged_dc.get("water_level_ok_value", True)),
                "auto_stage_progression": bool(merged_dc.get("auto_stage_progression", True)),
                "force_auto_stage": bool(merged_dc.get("force_auto_stage", False)),
                "ph_lock_hours": round(_finite(merged_dc.get("ph_lock_hours", 12.0), "pH salınım kilidi saati", 0, 72), 1),
                "max_ec_probe_drift": round(_finite(merged_dc.get("max_ec_probe_drift", 0.35), "Maks EC prob sapması", 0.05, 2.0), 2),
                "inter_pump_delay_seconds": round(_finite(merged_dc.get("inter_pump_delay_seconds", 2.0), "Kanal arası bekleme", 0.0, 30.0), 1),
                "ro_enabled": bool(merged_dc.get("ro_enabled", False)),
                "ro_device_id": str(merged_dc.get("ro_device_id") or "")[:120],
                "ro_channel_id": str(merged_dc.get("ro_channel_id") or "")[:120],
                "ro_ec_deadband": round(_finite(merged_dc.get("ro_ec_deadband", 0.15), "RO EC toleransı", 0.02, 2.0), 2),
            }

        if "dosing_policy" in payload and isinstance(payload["dosing_policy"], dict):
            hw = state.setdefault("hardware", {})
            cur_pol = hw.get("dosing_policy") if isinstance(hw.get("dosing_policy"), dict) else {}
            hw["dosing_policy"] = service._normalize_dosing_policy({**cur_pol, **payload["dosing_policy"]})

        for flag in ("lighting_enabled", "climate_enabled", "dosing_enabled"):
            if flag in payload:
                auto[flag] = bool(payload[flag])

        any_sub_enabled = bool(
            auto.get("lighting_enabled")
            or auto.get("climate_enabled")
            or auto.get("dosing_enabled")
        )
        engine_enabled = bool(state.get("engine_enabled", False))
        if "engine_enabled" in payload:
            engine_enabled = bool(payload["engine_enabled"])
        elif any(flag in payload for flag in ("lighting_enabled", "climate_enabled", "dosing_enabled")):
            engine_enabled = any_sub_enabled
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


def _default_mix_order(fluid: dict[str, Any], lab: dict[str, Any]) -> int:
    if lab.get("mix_order") is not None:
        try:
            return max(1, min(10, int(lab["mix_order"])))
        except (TypeError, ValueError):
            pass
    cat = str(fluid.get("category") or "").lower()
    part = str(fluid.get("part") or "").upper()
    name = str(fluid.get("name") or "").lower()
    if "silic" in cat or "silic" in name or "rhino" in name:
        return 1
    if "cal" in cat or "cal-mag" in name or "calmag" in name:
        return 2
    if cat in {"base", "base_nutrient"}:
        return 3 if part in {"", "A", "1"} else 4
    if cat in {"booster", "bloom_booster", "supplement", "additive"}:
        return 5
    if cat in {"biostimulant", "conditioner", "enzyme", "root_enhancer"}:
        return 6
    return 5


def _find_calibrated_pumps(state: dict[str, Any], rt: dict[str, Any] | None = None) -> dict[str, list[dict[str, Any]]]:
    """Collect verified, fluid-mapped Waveshare Motor HAT channels and Atlas EZO-PMP pumps."""
    inventory = state.get("nutrient_inventory", {}).get("records", {})
    lab_profiles = state.get("nutrient_lab_profiles") if isinstance(state.get("nutrient_lab_profiles"), dict) else {}
    ch_daily = (rt or {}).get("channel_daily_ml") if isinstance((rt or {}).get("channel_daily_ml"), dict) else {}
    pumps: dict[str, list[dict[str, Any]]] = {"ph_down": [], "ph_up": [], "nutrient": []}
    for assignment in state.get("hardware", {}).get("device_assignments", []):
        driver = str(assignment.get("driver") or "")
        addr = int(assignment["address"])
        if driver == "waveshare_motor_hat":
            for ch in assignment.get("channels", []):
                fluid_id = str(ch.get("fluid_id") or "unassigned")
                fluid = inventory.get(fluid_id)
                cal = ch.get("calibration") or {}
                if not fluid or ch.get("calibration_status") != "measured" or not cal.get("flow_ml_s"):
                    continue
                ch_id = str(ch["id"])
                pkey = f"{addr}:{ch_id}"
                role = _ph_role(fluid) or "nutrient"
                cap = float(ch.get("bottle_capacity_ml") or 0.0)
                rem = float(ch["bottle_remaining_ml"]) if ch.get("bottle_remaining_ml") is not None else None
                daily_limit = float(ch.get("daily_limit_ml") or 50.0)
                daily_used = float(ch_daily.get(pkey, 0.0))
                lab = lab_profiles.get(fluid_id) or lab_profiles.get(str(fluid.get("catalog_id") or "")) or {}
                pumps[role].append({
                    "kind": "waveshare",
                    "pump_key": pkey,
                    "address": addr,
                    "channel": ch_id,
                    "speed": int(cal.get("speed") or 100),
                    "flow_ml_s": float(cal["flow_ml_s"]),
                    "fluid": fluid,
                    "mix_order": _default_mix_order(fluid, lab),
                    "daily_limit_ml": daily_limit,
                    "daily_used_ml": daily_used,
                    "bottle_capacity_ml": cap,
                    "bottle_remaining_ml": rem,
                    "empty": bool(cap > 0 and rem is not None and rem < 0.5),
                })
        elif driver in {"atlas_pmp", "atlas_pmpl"}:
            fluid_id = str(assignment.get("fluid_id") or "unassigned")
            fluid = inventory.get(fluid_id)
            if not fluid:
                continue
            pkey = f"{addr}:atlas"
            role = _ph_role(fluid) or "nutrient"
            cap = float(assignment.get("bottle_capacity_ml") or 0.0)
            rem = float(assignment["bottle_remaining_ml"]) if assignment.get("bottle_remaining_ml") is not None else None
            daily_limit = float(assignment.get("daily_limit_ml") or 50.0)
            daily_used = float(ch_daily.get(pkey, 0.0))
            lab = lab_profiles.get(fluid_id) or lab_profiles.get(str(fluid.get("catalog_id") or "")) or {}
            pumps[role].append({
                "kind": "atlas",
                "pump_key": pkey,
                "driver": driver,
                "address": addr,
                "assignment": assignment,
                "fluid": fluid,
                "mix_order": _default_mix_order(fluid, lab),
                "daily_limit_ml": daily_limit,
                "daily_used_ml": daily_used,
                "bottle_capacity_ml": cap,
                "bottle_remaining_ml": rem,
                "empty": bool(cap > 0 and rem is not None and rem < 0.5),
            })
    pumps["nutrient"].sort(key=lambda p: (p["mix_order"], p["address"], p.get("channel", "")))
    return pumps


def _dosing_targets(state: dict[str, Any], now_utc: datetime | None = None) -> tuple[dict[str, float] | None, str]:
    dc = state.get("automation", {}).get("dosing_config", {})
    stage = active_stage_targets(state, now_utc)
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


def _maybe_advance_stage(state: dict[str, Any], now_utc: datetime, tz) -> bool:
    """Automatically advance active cultivation stage by planned_days when enabled."""
    active = active_cultivation(state)
    if not isinstance(active, dict):
        return False
    dc = state.get("automation", {}).get("dosing_config", {})
    gen_snap = active.get("genetics_snapshot") if isinstance(active.get("genetics_snapshot"), dict) else {}
    cultivar = gen_snap.get("cultivar") if isinstance(gen_snap.get("cultivar"), dict) else {}
    ident = active.get("identity") if isinstance(active.get("identity"), dict) else {}
    prof_snap = active.get("grow_profile_snapshot") if isinstance(active.get("grow_profile_snapshot"), dict) else {}
    prof_pol = prof_snap.get("automation_policy") if isinstance(prof_snap.get("automation_policy"), dict) else {}
    is_auto_cultivar = bool(
        prof_pol.get("auto_stage_advance")
        or cultivar.get("auto_stage_progression")
        or ident.get("growth_type") == "autoflower"
        or gen_snap.get("growth_type") == "autoflower"
    )
    allow_auto = bool(dc.get("force_auto_stage", False)) or (
        bool(dc.get("auto_stage_progression", True)) and is_auto_cultivar
    )
    if not allow_auto:
        return False
    start_str = str(active.get("start_date") or "").strip()[:10]
    try:
        start_dt = date.fromisoformat(start_str)
    except ValueError:
        return False
    today_local = now_utc.astimezone(tz).date()
    elapsed_days = (today_local - start_dt).days
    if elapsed_days < 0:
        return False

    snapshot = active.get("grow_profile_snapshot")
    if not isinstance(snapshot, dict):
        return False
    stages = snapshot.get("stages")
    if not isinstance(stages, dict) or not stages:
        return False
    raw_order = snapshot.get("stage_order")
    order = [str(s) for s in raw_order if str(s) in stages] if isinstance(raw_order, list) and raw_order else list(stages.keys())
    enabled_order = [s for s in order if isinstance(stages.get(s), dict) and stages[s].get("enabled", True)]
    if len(enabled_order) < 2:
        return False

    cum = 0
    expected_stage = enabled_order[-1]
    for sk in enabled_order:
        days = max(1, int(stages[sk].get("planned_days") or 1))
        if elapsed_days < cum + days:
            expected_stage = sk
            break
        cum += days

    transitions = active.get("transitions") if isinstance(active.get("transitions"), list) and active.get("transitions") else []
    cur_stage = str(
        (transitions[-1].get("stage") if transitions and isinstance(transitions[-1], dict) else "")
        or active.get("active_stage")
        or state.get("active_stage")
        or ""
    )
    if cur_stage not in enabled_order:
        return False
    if enabled_order.index(expected_stage) <= enabled_order.index(cur_stage):
        return False

    select_stage(
        state,
        expected_stage,
        local_date=today_local.isoformat(),
        created_by="automation_engine",
    )
    return True


def record_pump_dispense_in_state(state: dict[str, Any], address: int, channel_id: str | None, volume_ml: float, local_day: str) -> None:
    """Update per-channel daily counter and decrement bottle remaining mL in state."""
    if volume_ml <= 0:
        return
    auto = state.setdefault("automation", {})
    rt = auto.setdefault("dosing_runtime", {})
    if rt.get("daily_date") != local_day:
        rt.update(daily_date=local_day, daily_nutrient_ml=0.0, daily_ph_ml=0.0, channel_daily_ml={}, supplement_daily_ml={})
    ch_daily = rt.setdefault("channel_daily_ml", {})
    pkey = f"{int(address)}:{str(channel_id).upper()}" if channel_id else f"{int(address)}:atlas"
    ch_daily[pkey] = round(float(ch_daily.get(pkey, 0.0)) + float(volume_ml), 3)

    for assignment in state.get("hardware", {}).get("device_assignments", []):
        if int(assignment.get("address", -1)) != int(address):
            continue
        if channel_id and isinstance(assignment.get("channels"), list):
            for ch in assignment["channels"]:
                if str(ch.get("id") or "").upper() == str(channel_id).upper():
                    if ch.get("bottle_remaining_ml") is not None:
                        ch["bottle_remaining_ml"] = round(max(0.0, float(ch["bottle_remaining_ml"]) - float(volume_ml)), 2)
                    break
        else:
            if assignment.get("bottle_remaining_ml") is not None:
                assignment["bottle_remaining_ml"] = round(max(0.0, float(assignment["bottle_remaining_ml"]) - float(volume_ml)), 2)
        break


def _pump_available_ml(pump: dict[str, Any], max_once: float, global_budget: float) -> float:
    rem_daily = max(0.0, float(pump.get("daily_limit_ml", 50.0)) - float(pump.get("daily_used_ml", 0.0)))
    rem_bottle = float("inf")
    if float(pump.get("bottle_capacity_ml") or 0.0) > 0 and pump.get("bottle_remaining_ml") is not None:
        rem_bottle = max(0.0, float(pump["bottle_remaining_ml"]))
    return min(float(max_once), float(global_budget), rem_daily, rem_bottle)


def _match_pump_for_fluid(nutrient_pumps: list[dict[str, Any]], fluid_id: str) -> dict[str, Any] | None:
    fid = fluid_id.strip().lower()
    for p in nutrient_pumps:
        fl = p["fluid"]
        if str(fl.get("id") or "").lower() == fid or str(fl.get("catalog_id") or "").lower() == fid:
            return p
    return None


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
    """Run one deterministic evaluation pass for lighting, climate, and RDWC dosing."""
    now = now_utc or datetime.now(timezone.utc)
    now_iso = now.isoformat().replace("+00:00", "Z")

    with service._mutation_lock:
        state = service.store.load_state()
        if not state.get("engine_enabled"):
            return {"running": False, "reason": "Otomasyon kapalı"}
        auto = state.get("automation", {})
        if auto.get("emergency_stopped"):
            return {"running": False, "reason": "Acil durdurma etkin"}

        tz = _area_timezone(state)
        local_day = now.astimezone(tz).date().isoformat()
        state_dirty = _maybe_advance_stage(state, now, tz)

        window = photoperiod_window(state, now)
        live_metrics = extract_live_metrics(readings, state)
        devices = deepcopy(state.get("device_registry", {}).get("devices", {}))
        tracking = state.get("tracking", {})
        area = tracking.get("areas", {}).get(tracking.get("single_area_id", ""), {})
        env = tracking.get("circuits", {}).get(tracking.get("single_environment_id", ""), {})

        # 1. Plan Light Schedule switches & Dimmer % (with Sunrise/Sunset soft-ramp)
        switch_actions: list[tuple[dict[str, Any], str, bool, str]] = []
        control_actions: list[tuple[dict[str, Any], dict[str, Any], str]] = []
        active_cycle = active_cultivation(state)
        prof_snap = (active_cycle or {}).get("grow_profile_snapshot") if isinstance(active_cycle, dict) else {}
        prof_pol = (prof_snap or {}).get("automation_policy") if isinstance(prof_snap, dict) else {}
        stage_now = active_stage_targets(state, now)

        if auto.get("lighting_enabled"):
            desired_light = bool(window["is_day"])
            desired_dimmer = (
                compute_effective_dimmer(state, window, stage_now, now)
                if stage_now and prof_pol.get("auto_dimmer_control", False)
                else None
            )
            ls_cfg = auto.get("light_schedule") if isinstance(auto.get("light_schedule"), dict) else {}
            explicit_lids = [str(x).strip() for x in (ls_cfg.get("light_device_ids") or []) if str(x).strip()]
            area_lids = [str(l.get("device_id") or "").strip() for l in area.get("lights", []) if isinstance(l, dict) and str(l.get("device_id") or "").strip()]
            if explicit_lids:
                candidate_light_ids = list(dict.fromkeys(explicit_lids))
            elif area_lids:
                candidate_light_ids = list(dict.fromkeys(area_lids))
            else:
                # Auto-discover enrolled light controllers (role light_* or controllable light:* channel)
                light_ch_devs = {
                    str(r.get("device_id") or "")
                    for r in readings
                    if r.get("kind") == "switch"
                    and r.get("controllable")
                    and str(r.get("channel_id") or "").startswith("light:")
                }
                candidate_light_ids = [
                    did
                    for did, dv in devices.items()
                    if isinstance(dv, dict)
                    and dv.get("status") == "enrolled"
                    and (str(dv.get("role") or "").lower() in {"light_dimmer", "light_power"} or did in light_ch_devs)
                ]

            for dev_id in candidate_light_ids:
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
                if desired_light and desired_dimmer is not None and desired_dimmer > 0:
                    br_row = next(
                        (
                            r for r in readings
                            if r.get("device_id") == dev_id
                            and str(r.get("channel_id") or "").endswith("brightness")
                            and r.get("quality") == "valid"
                            and isinstance(r.get("value"), (int, float))
                        ),
                        None,
                    )
                    if br_row and abs(float(br_row["value"]) - desired_dimmer) >= 3:
                        control_actions.append(
                            (dev, {"brightness": desired_dimmer, "power": True}, f"Profil dimmer hedefi uygulandı: %{desired_dimmer}")
                        )

        # 1b. Plan Profile-Driven Climate Setpoints (Day/Night AC °C & Humidifier %RH)
        setpoint_rt = auto.setdefault("setpoint_runtime", {})
        if auto.get("climate_enabled") and stage_now and prof_pol.get("auto_climate_setpoints", False):
            target_t = stage_now.get("day_temperature") if window["is_day"] else stage_now.get("night_temperature")
            target_rh = stage_now.get("humidity")
            for dev_id, dev in devices.items():
                if not isinstance(dev, dict) or not dev.get("connection_id") or dev.get("status") != "enrolled":
                    continue
                adp = str(dev.get("adapter") or "").lower()
                last_sp = _parse_iso(str(setpoint_rt.get(dev_id) or ""))
                if last_sp and (now - last_sp).total_seconds() < 300:
                    continue
                if adp == "acfreedom" and isinstance(target_t, (int, float)) and 16 <= float(target_t) <= 32:
                    t_row = next(
                        (
                            r for r in readings
                            if r.get("device_id") == dev_id
                            and r.get("channel_id") == "target_temperature"
                            and r.get("quality") == "valid"
                            and isinstance(r.get("value"), (int, float))
                        ),
                        None,
                    )
                    if t_row and abs(float(t_row["value"]) - float(target_t)) >= 0.5:
                        control_actions.append(
                            (
                                dev,
                                {"target_temperature": round(float(target_t), 1)},
                                f"Profil {'gündüz' if window['is_day'] else 'gece'} klima hedefi: {float(target_t):.1f}°C",
                            )
                        )
                        setpoint_rt[dev_id] = now_iso
                        state_dirty = True
                elif adp == "dreo" and isinstance(target_rh, (int, float)) and 30 <= float(target_rh) <= 90:
                    rh_row = next(
                        (
                            r for r in readings
                            if r.get("device_id") == dev_id
                            and r.get("channel_id") == "target_humidity"
                            and r.get("quality") == "valid"
                            and isinstance(r.get("value"), (int, float))
                        ),
                        None,
                    )
                    if rh_row and abs(float(rh_row["value"]) - round(float(target_rh))) >= 2:
                        control_actions.append(
                            (
                                dev,
                                {"target_humidity": int(round(float(target_rh)))},
                                f"Profil evre nem hedefi: %{int(round(float(target_rh)))}",
                            )
                        )
                        setpoint_rt[dev_id] = now_iso
                        state_dirty = True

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

                rt_rule = rule_runtime.setdefault(rule["id"], {"last_changed_at": ""})
                last_change = _parse_iso(rt_rule.get("last_changed_at", ""))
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
                    rt_rule["last_changed_at"] = now_iso
                    state_dirty = True

        # 3. Plan Safety-Locked RDWC Dosing & RO Dilution
        dosing_plan: dict[str, Any] | None = None
        rt = auto.setdefault("dosing_runtime", {})
        if rt.get("daily_date") != local_day:
            rt.update(
                daily_date=local_day,
                daily_nutrient_ml=0.0,
                daily_ph_ml=0.0,
                channel_daily_ml={},
                supplement_daily_ml={},
            )
            state_dirty = True

        if auto.get("dosing_enabled"):
            decision = ""
            dc = auto.get("dosing_config", {})
            policy = state.get("hardware", {}).get("dosing_policy", {})
            max_ec_drift = float(dc.get("max_ec_probe_drift", 0.35))
            dual_ec = evaluate_ec_probes(readings, max_drift_ms=max_ec_drift)

            # Fail-safe: ensure RO valve is turned OFF if dosing is faulted or interlock fails
            ro_dev_id = str(dc.get("ro_device_id") or "")
            ro_ch_id = str(dc.get("ro_channel_id") or "")
            ro_dev = devices.get(ro_dev_id) if ro_dev_id else None
            ro_row = _switch_reading(readings, ro_dev_id, ro_ch_id) if (ro_dev and ro_dev.get("connection_id")) else None

            def _ensure_ro_off(reason_note: str) -> None:
                if ro_dev and ro_row and ro_row.get("quality") == "valid" and bool(ro_row.get("value")) is True:
                    if not _is_overridden(auto, f"{ro_dev_id}:{ro_row['channel_id']}", now):
                        switch_actions.append((ro_dev, ro_row["channel_id"], False, reason_note))

            if auto.get("fault_locked"):
                decision = f"Kilitli: {auto.get('fault_reason') or 'önceki pompa hatası'}"
                _ensure_ro_off("RO su valfi güvenlik kilidi nedeniyle kapatıldı")
            else:
                vol_l = float(env.get("working_volume_l") or 0)
                targets, target_err = _dosing_targets(state, now)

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
                    _ensure_ro_off("RO su valfi seviye/kaçak kilidi nedeniyle kapatıldı")
                elif vol_l <= 0:
                    decision = "Alan ayarlarında çalışma hacmi (L) girilmemiş"
                    _ensure_ro_off("RO su valfi kapatıldı")
                elif targets is None:
                    decision = target_err
                    _ensure_ro_off("RO su valfi kapatıldı")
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

                        pumps = _find_calibrated_pumps(state, rt)
                        ec_metric = live_metrics.get("ec")
                        ph_metric = live_metrics.get("ph")
                        ec_uncal = any(
                            r.get("channel_id") == "ec"
                            and (r.get("metadata") or {}).get("calibration_state") == "uncalibrated"
                            for r in readings
                        )
                        ph_uncal = any(
                            r.get("channel_id") == "ph"
                            and (r.get("metadata") or {}).get("calibration_state") == "uncalibrated"
                            for r in readings
                        )
                        ec_valid = bool(
                            not ec_uncal and ec_metric and ec_metric.get("quality") == "valid" and ec_metric.get("value") is not None
                        )
                        ec_val = float(dual_ec["consensusMs"]) if (dual_ec["consensusMs"] is not None and ec_valid) else (
                            float(ec_metric["value"]) if ec_valid else None
                        )

                        # Check Dual-EC Sanity Lock & Calibration Lock before any EC/RO action
                        if ec_uncal:
                            decision = "Güvenlik kilidi: EZO EC probu kalibre edilmemiş (?CAL,0)"
                            _ensure_ro_off("EC probu kalibrasyonsuz; RO valfi kapatıldı")
                        elif not dual_ec["ok"]:
                            decision = f"Güvenlik kilidi: {dual_ec['reason']}"
                            _ensure_ro_off("Çift EC prob sapması nedeniyle RO valfi kapatıldı")
                        else:
                            # Priority 0: High-EC Dilution via RO Solenoid / Fresh Water Switch
                            ro_enabled = bool(dc.get("ro_enabled", False))
                            ro_deadband = float(dc.get("ro_ec_deadband", 0.15))
                            if ro_enabled and ro_dev and ro_row and ro_row.get("quality") == "valid":
                                ro_is_on = bool(ro_row.get("value"))
                                ro_override = _is_overridden(auto, f"{ro_dev_id}:{ro_row['channel_id']}", now)
                                if ec_val is None:
                                    if ro_is_on and not ro_override:
                                        switch_actions.append((ro_dev, ro_row["channel_id"], False, "EC okuması kayboldu; RO seyreltme kapatıldı"))
                                elif ec_val > targets["ec_max"] + ro_deadband:
                                    if not ro_is_on and not ro_override:
                                        switch_actions.append((
                                            ro_dev,
                                            ro_row["channel_id"],
                                            True,
                                            f"Yüksek EC seyreltme ({ec_val:.2f} > {targets['ec_max']:.2f} mS/cm): RO su açıldı",
                                        ))
                                    decision = f"Yüksek EC seyreltiliyor ({ec_val:.2f} mS/cm)"
                                elif ro_is_on and ec_val <= targets["ec_max"] and not ro_override:
                                    switch_actions.append((
                                        ro_dev,
                                        ro_row["channel_id"],
                                        False,
                                        f"EC hedefe indi ({ec_val:.2f} mS/cm): RO su kapatıldı",
                                    ))

                            # Priority 1: Multi-Part Proportional EC Nutrient Dosing
                            stage_data = active_stage_targets(state)
                            stage_recipe = stage_data.get("nutrient_recipe") if isinstance(stage_data.get("nutrient_recipe"), list) else []
                            ec_recipe = [r for r in stage_recipe if isinstance(r, dict) and r.get("mode", "ec_proportional") == "ec_proportional" and float(r.get("ml_per_l") or 0) > 0]
                            sched_recipe = [r for r in stage_recipe if isinstance(r, dict) and r.get("mode") in {"daily_schedule", "weekly_schedule"} and float(r.get("ml_per_l") or 0) > 0]

                            last_nut = _parse_iso(rt.get("last_nutrient_dose_at", ""))
                            nut_interval = int(policy.get("nutrient_interval_minutes", 360)) * 60
                            nut_budget = max(0.0, float(dc.get("max_daily_nutrient_ml", 50.0)) - float(rt.get("daily_nutrient_ml", 0.0)))
                            max_once = float(policy.get("max_nutrient_dose_ml", 10.0))

                            if (
                                not decision.startswith("Yüksek EC")
                                and ec_val is not None
                                and ec_val < targets["ec_min"]
                                and pumps["nutrient"]
                                and (not last_nut or (now - last_nut).total_seconds() >= nut_interval)
                                and nut_budget >= 0.5
                            ):
                                steps: list[dict[str, Any]] = []
                                if ec_recipe:
                                    matched_pairs: list[tuple[dict[str, Any], dict[str, Any]]] = []
                                    missing_or_empty = ""
                                    for r_item in sorted(ec_recipe, key=lambda x: int(x.get("mix_order", 3))):
                                        p_match = _match_pump_for_fluid(pumps["nutrient"], str(r_item.get("fluid_id") or ""))
                                        if not p_match:
                                            missing_or_empty = f"Reçetedeki ürün için kalibreli pompa yok ({r_item.get('fluid_id')})"
                                            break
                                        if p_match.get("empty"):
                                            missing_or_empty = f"Stok bitti: {p_match['fluid']['name']}"
                                            break
                                        matched_pairs.append((r_item, p_match))
                                    if missing_or_empty:
                                        decision = missing_or_empty
                                    elif matched_pairs:
                                        sum_ratio = sum(float(r["ml_per_l"]) for r, _ in matched_pairs)
                                        raw_total = max(0.5 * len(matched_pairs), (targets["ec_min"] - ec_val) * vol_l * 0.25)
                                        total_ml = min(nut_budget, max_once * len(matched_pairs), raw_total)
                                        rem_budget = nut_budget
                                        for r_item, p_match in matched_pairs:
                                            share = total_ml * (float(r_item["ml_per_l"]) / sum_ratio)
                                            avail = _pump_available_ml(p_match, max_once, rem_budget)
                                            d_ml = round(min(avail, max(0.3, share)), 2)
                                            if p_match["kind"] == "atlas" and p_match.get("driver") == "atlas_pmpl":
                                                d_ml = float(max(10, int(d_ml)))
                                            if d_ml <= avail and d_ml >= 0.3:
                                                steps.append({"pump": p_match, "dose_ml": d_ml})
                                                rem_budget = round(max(0.0, rem_budget - d_ml), 3)
                                else:
                                    # Fallback when no explicit stage recipe: support multi-base (A+B) or single pump
                                    non_empty = [p for p in pumps["nutrient"] if not p.get("empty")]
                                    if not non_empty:
                                        decision = "Besin şişelerinde stok kalmadı"
                                    else:
                                        base_pumps = [p for p in non_empty if str(p["fluid"].get("category") or "") in {"base", "base_nutrient"}]
                                        chosen = base_pumps if len(base_pumps) >= 2 else [non_empty[0]]
                                        raw_total = max(0.5 * len(chosen), (targets["ec_min"] - ec_val) * vol_l * 0.25)
                                        per_pump = round(min(max_once, nut_budget / len(chosen), raw_total / len(chosen)), 2)
                                        rem_budget = nut_budget
                                        for p_match in chosen:
                                            avail = _pump_available_ml(p_match, max_once, rem_budget)
                                            d_ml = min(per_pump, round(avail, 2))
                                            if p_match["kind"] == "atlas" and p_match.get("driver") == "atlas_pmpl":
                                                d_ml = float(max(10, int(d_ml)))
                                            if d_ml <= avail and d_ml >= 0.5:
                                                steps.append({"pump": p_match, "dose_ml": d_ml})
                                                rem_budget = round(max(0.0, rem_budget - d_ml), 3)

                                if steps:
                                    total_planned = round(sum(s["dose_ml"] for s in steps), 2)
                                    dosing_plan = {
                                        "kind": "nutrient_dose",
                                        "steps": steps,
                                        "before": ec_val,
                                        "unit": "mS/cm",
                                    }
                                    decision = f"Çoklu besin dozu planlandı: {len(steps)} kanal · {total_planned} ml"

                            # Priority 2: Scheduled Non-EC Supplements (Biostimulants / Microbes / Vitamins)
                            if (
                                dosing_plan is None
                                and not decision.startswith("Yüksek EC")
                                and sched_recipe
                                and (ec_val is None or ec_val <= targets["ec_max"])
                                and (not last_nut or (now - last_nut).total_seconds() >= nut_interval)
                                and nut_budget >= 0.5
                            ):
                                sup_daily = rt.setdefault("supplement_daily_ml", {})
                                sup_steps: list[dict[str, Any]] = []
                                rem_budget = nut_budget
                                for r_item in sorted(sched_recipe, key=lambda x: int(x.get("mix_order", 6))):
                                    fid = str(r_item.get("fluid_id") or "")
                                    p_match = _match_pump_for_fluid(pumps["nutrient"], fid)
                                    if not p_match or p_match.get("empty"):
                                        continue
                                    daily_target = float(r_item["ml_per_l"]) * vol_l
                                    if r_item.get("mode") == "weekly_schedule":
                                        daily_target = daily_target / 7.0
                                    already = float(sup_daily.get(fid, 0.0))
                                    needed = round(daily_target - already, 2)
                                    if needed < 0.5:
                                        continue
                                    avail = _pump_available_ml(p_match, max_once, rem_budget)
                                    d_ml = round(min(avail, needed), 2)
                                    if d_ml >= 0.5:
                                        sup_steps.append({"pump": p_match, "dose_ml": d_ml, "supplement_fid": fid})
                                        rem_budget = round(max(0.0, rem_budget - d_ml), 3)
                                if sup_steps:
                                    dosing_plan = {
                                        "kind": "nutrient_dose",
                                        "steps": sup_steps,
                                        "before": ec_val if ec_val is not None else 0.0,
                                        "unit": "mS/cm",
                                    }
                                    decision = f"Takvim bazlı takviye planlandı: {len(sup_steps)} kanal"

                        # Priority 3: pH Correction with Ping-Pong Lock
                        if dosing_plan is None and not decision.startswith("Güvenlik kilidi"):
                            last_ph = _parse_iso(rt.get("last_ph_dose_at", ""))
                            ph_interval = int(policy.get("ph_interval_minutes", 30)) * 60
                            deadband = float(policy.get("ph_deadband", 0.1))
                            ph_lock_hours = float(dc.get("ph_lock_hours", 12.0))
                            last_ph_dir = str(rt.get("last_ph_direction") or "")
                            ph_budget = max(0.0, float(dc.get("max_daily_ph_ml", 10.0)) - float(rt.get("daily_ph_ml", 0.0)))
                            if ph_uncal:
                                decision = "Güvenlik kilidi: EZO pH probu kalibre edilmemiş (?CAL,0)"
                            elif ph_metric and ph_metric.get("quality") == "valid" and ph_metric.get("value") is not None:
                                ph_val = float(ph_metric["value"])
                                if not last_ph or (now - last_ph).total_seconds() >= ph_interval:
                                    role = ""
                                    if ph_val > targets["ph_max"] + deadband and pumps["ph_down"]:
                                        role = "ph_down"
                                    elif ph_val < targets["ph_min"] - deadband and pumps["ph_up"]:
                                        role = "ph_up"
                                    if role:
                                        if (
                                            ph_lock_hours > 0
                                            and last_ph_dir in {"ph_up", "ph_down"}
                                            and last_ph_dir != role
                                            and last_ph
                                            and (now - last_ph).total_seconds() < ph_lock_hours * 3600
                                        ):
                                            decision = f"pH salınım kilidi aktif ({last_ph_dir} sonrası {ph_lock_hours:g}s ters yön engelli)"
                                        else:
                                            avail_pumps = [p for p in pumps[role] if not p.get("empty")]
                                            if not avail_pumps:
                                                decision = f"{role} şişesinde stok kalmadı"
                                            elif ph_budget >= 0.2:
                                                pump = avail_pumps[0]
                                                max_ph_once = float(policy.get("max_ph_dose_ml", 1.0))
                                                avail = _pump_available_ml(pump, max_ph_once, ph_budget)
                                                dose_ml = round(min(avail, max(0.2, vol_l * 0.01)), 2)
                                                if pump["kind"] == "atlas":
                                                    min_v = 10.0 if pump.get("driver") == "atlas_pmpl" else 0.5
                                                    dose_ml = max(min_v, dose_ml)
                                                if dose_ml <= avail and dose_ml >= 0.2:
                                                    dosing_plan = {
                                                        "kind": "ph_dose",
                                                        "ph_role": role,
                                                        "steps": [{"pump": pump, "dose_ml": dose_ml}],
                                                        "before": ph_val,
                                                        "unit": "pH",
                                                    }
                                                    decision = f"pH dozu planlandı ({role}): {dose_ml} ml"
                                                elif not decision:
                                                    decision = "pH kanal günlük limiti veya kotası doldu"
                                            elif not decision:
                                                decision = "Günlük pH kotası doldu"
                                    elif not decision:
                                        decision = "pH ve EC hedef aralıkta" if targets["ph_min"] <= ph_val <= targets["ph_max"] else "Uygun kalibreli pompa yok"
                            elif not decision:
                                decision = "Geçerli canlı pH/EC sensörü bekleniyor"

            if decision and rt.get("last_decision") != decision:
                rt["last_decision"] = decision
                state_dirty = True

        auto["last_evaluated_at"] = now_iso
        if state_dirty:
            service.store.save_state(state)

    # Execute network switch & setpoint/dimmer control plans outside _mutation_lock
    executed_switches = 0
    for dev, ch_id, desired, note in switch_actions:
        try:
            if _execute_switch_plan(service, dev, ch_id, desired, note, now):
                executed_switches += 1
        except Exception:
            pass

    for dev, ctrl_vals, note in control_actions:
        try:
            conn = service.connections.get(dev["connection_id"])
            set_control(dev, conn, ctrl_vals)
            executed_switches += 1
        except Exception:
            pass

    # Execute multi-step dosing plan outside _mutation_lock (shares I2CHardwareGateway bus lock)
    dosed = False
    if dosing_plan is not None:
        bus = int(state.get("hardware", {}).get("i2c_bus", 1))
        inter_delay = float(state.get("automation", {}).get("dosing_config", {}).get("inter_pump_delay_seconds", 0.0))
        steps = dosing_plan["steps"]
        completed_steps: list[tuple[dict[str, Any], dict[str, Any], str, str]] = []
        batch_error: Exception | None = None

        for idx, step in enumerate(steps):
            if idx > 0 and inter_delay > 0:
                time.sleep(min(inter_delay, 10.0))
            pump = step["pump"]
            request_id = f"auto_{uuid4().hex[:20]}"
            try:
                res = _run_dosing_pump(service, bus, pump, float(step["dose_ml"]), request_id)
                completed_steps.append((pump, res, request_id, str(step.get("supplement_fid") or "")))
            except Exception as exc:
                batch_error = exc
                break

        with service._mutation_lock:
            st = service.store.load_state()
            au = st.setdefault("automation", {})
            drt = au.setdefault("dosing_runtime", {})
            pol = st.get("hardware", {}).get("dosing_policy", {})
            tz_area = _area_timezone(st)
            today_iso = now.astimezone(tz_area).date().isoformat()

            if completed_steps:
                wait_min = int(pol.get("mixing_wait_minutes", 20)) + int(pol.get("remeasure_wait_minutes", 10))
                drt["phase"] = "mixing"
                drt["phase_until"] = (now + timedelta(minutes=wait_min)).isoformat().replace("+00:00", "Z")
                act = active_cultivation(st)
                summary_parts: list[str] = []

                for pump, res, request_id, sup_fid in completed_steps:
                    record_pump_dispense_in_state(
                        st,
                        pump["address"],
                        pump.get("channel"),
                        res["volume_ml"],
                        today_iso,
                    )
                    if dosing_plan["kind"] == "nutrient_dose":
                        drt["last_nutrient_dose_at"] = now_iso
                        drt["daily_nutrient_ml"] = round(float(drt.get("daily_nutrient_ml", 0.0)) + res["volume_ml"], 3)
                        if sup_fid:
                            sup_map = drt.setdefault("supplement_daily_ml", {})
                            sup_map[sup_fid] = round(float(sup_map.get(sup_fid, 0.0)) + res["volume_ml"], 3)
                    else:
                        drt["last_ph_dose_at"] = now_iso
                        drt["last_ph_direction"] = str(dosing_plan.get("ph_role") or "")
                        drt["daily_ph_ml"] = round(float(drt.get("daily_ph_ml", 0.0)) + res["volume_ml"], 3)

                    summary_parts.append(f"{pump['fluid']['name']} ({res['volume_ml']} ml)")
                    append_event(
                        st,
                        make_event(
                            event_type=dosing_plan["kind"],
                            cultivation_id=act["id"] if act else None,
                            local_date=today_iso,
                            note=f"Otomatik dozaj: {pump['fluid']['name']} · {res['volume_ml']} ml (önceki: {dosing_plan['before']} {dosing_plan['unit']})",
                            data={
                                "amount": res["volume_ml"],
                                "unit": "ml",
                                "seconds": res["seconds"],
                                "product_name": pump["fluid"]["name"],
                                "fluid_id": pump["fluid"]["id"],
                                "address": pump["address"],
                                "channel": pump.get("channel", ""),
                                "request_id": request_id,
                                "automation": True,
                            },
                            source="automation",
                            created_by="automation_engine",
                        ),
                    )
                drt["last_decision"] = "Uygulandı: " + ", ".join(summary_parts)
                dosed = True

            if batch_error is not None:
                au["fault_locked"] = True
                au["dosing_enabled"] = False
                au["fault_reason"] = f"Otomatik pompa doğrulanamadı ({type(batch_error).__name__})"

            service.store.save_state(st)

    return {"running": True, "switches_changed": executed_switches, "dosed": dosed}
