"""Lean, view-scoped Data Transfer Object (DTO) builders for GrowAsist OS.

Each builder produces only the exact fields required by its target UI view,
never leaking internal SQLite structures (circuit_id, environment_id,
stale_after_seconds, connection_candidates, or static catalogs).
"""

from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime, timezone
from typing import Any

from custom_components.hydroponic_system.journal import active_cultivation

from .areas import workspace
from .storage import static_nutrient_catalog
from .targets import _area_timezone, active_stage_targets, evaluate_ec_probes, evaluate_targets

STAGE_LABELS = {
    "clone": "Klon / Köklendirme",
    "germination": "Çimlenme",
    "early_veg": "Erken Veg",
    "veg": "Ana Veg (Gelişim)",
    "pre_flower": "Ön Çiçeklenme (Stretch)",
    "early_bloom": "Erken Bloom",
    "bloom": "Ana Bloom (Peak)",
    "late_bloom": "Geç Bloom (Olgunlaşma)",
    "flush": "Flush (Temizlik)",
    "darkness": "Karanlık (48s)",
    "harvest": "Hasat / Kurutma",
}

_SLOT_LABELS = {
    "nw": "Kuzey-Batı (KB)",
    "ne": "Kuzey-Doğu (KD)",
    "sw": "Güney-Batı (GB)",
    "se": "Güney-Doğu (GD)",
}

_SKIP_SENSOR_CHANNELS = {
    "mode",
    "fan_speed",
    "target_temperature",
    "target_humidity",
    "mist_level",
    "salinity",
    "specific_gravity",
}

_METRIC_LABELS_TR = {
    "air_temperature": "Hava Sıcaklığı",
    "humidity": "Bağıl Nem",
    "vpd": "VPD",
    "co2": "CO₂",
    "water_temperature": "Su Sıcaklığı",
    "dissolved_oxygen": "Çözünmüş Oksijen",
    "ph": "pH",
    "ec": "EC",
}

_EVENT_TITLES_TR = {
    "user_note": "Kullanıcı Notu",
    "reservoir_volume": "Rezervuar Ölçümü",
    "cultivation_started": "Döngü Başlatıldı",
    "cultivation_finished": "Döngü Tamamlandı",
    "stage_transition": "Aşama Geçişi",
    "profile_linked": "Profil Bağlandı",
    "dosing": "Dozaj İşlemi",
    "alarm_triggered": "Alarm Tetiklendi",
    "alarm_cleared": "Alarm Temizlendi",
}


def _is_truthy_switch(val: Any) -> bool:
    if val is True or val == 1:
        return True
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        return val > 0
    s = str(val if val is not None else "").strip().lower()
    return s in {"on", "true", "1", "open", "active"}


def _area_and_cycle_header(state: dict[str, Any], targets: dict[str, Any] | None = None) -> dict[str, Any]:
    tracking = state.get("tracking") if isinstance(state.get("tracking"), dict) else {}
    area_obj = workspace(tracking) if tracking else {}
    area_map = tracking.get("areas") if isinstance(tracking.get("areas"), dict) else {}
    single_area_id = str(tracking.get("single_area_id") or "")
    if not area_obj and area_map:
        first_id = single_area_id if single_area_id in area_map else next(iter(area_map), "")
        area_obj = area_map.get(first_id, {}) if first_id else {}

    single_env_id = str(tracking.get("single_environment_id") or area_obj.get("selected_environment_id") or "")
    circuits_map = tracking.get("circuits") if isinstance(tracking.get("circuits"), dict) else {}
    circuit_obj = circuits_map.get(single_env_id, {}) if single_env_id else {}
    dims = area_obj.get("dimensions") if isinstance(area_obj.get("dimensions"), dict) else {}
    growing = area_obj.get("growing") if isinstance(area_obj.get("growing"), dict) and area_obj.get("growing") else circuit_obj
    w_cm = float(dims.get("width_cm") or area_obj.get("width_cm") or 150.0)
    d_cm = float(dims.get("depth_cm") or area_obj.get("depth_cm") or 150.0)
    h_cm = float(dims.get("height_cm") or area_obj.get("height_cm") or 200.0)
    if dims.get("width_cm"):
        dimensions = f"{dims.get('width_cm'):g} × {dims.get('depth_cm'):g} × {dims.get('height_cm'):g} cm"
    elif area_obj.get("width_cm"):
        dimensions = f"{area_obj.get('width_cm')} × {area_obj.get('depth_cm')} × {area_obj.get('height_cm')} cm"
    else:
        dimensions = "Alan tanımlı"

    g_method = str(growing.get("growing_method") or (state.get("system_profile") or {}).get("system", {}).get("growing_method") or "RDWC")
    g_medium = str(growing.get("growing_medium") or "Expanded clay")
    g_vol = float(growing.get("working_volume_l") or 0.0)
    if growing.get("growing_method"):
        vol = growing.get("working_volume_l")
        method = f"{growing['growing_method']}{' · ' + f'{float(vol):g}' + ' L' if vol else ''}"
    else:
        sys_prof = (state.get("system_profile") or {}).get("system") or {}
        method = str(area_obj.get("method") or sys_prof.get("growing_method") or "Standalone")

    active = active_cultivation(state)
    start_date = ""
    computed_day = 0
    if active:
        start_date = str(active.get("start_date") or str(active.get("started_at") or "")[:10])
        if start_date:
            try:
                d0 = date.fromisoformat(start_date[:10])
                today = datetime.now(_area_timezone(state)).date()
                computed_day = max(1, (today - d0).days + 1)
            except ValueError:
                computed_day = 1

    if active:
        genetics = active.get("genetics") if isinstance(active.get("genetics"), dict) else {}
        plant_snap = active.get("plant_snapshot") if isinstance(active.get("plant_snapshot"), dict) else {}
        cultivar = str(
            genetics.get("strain_name")
            or plant_snap.get("name")
            or active.get("plant_species")
            or active.get("plant_name")
            or "Tür belirtilmedi"
        )
    else:
        cultivar = "Henüz döngü başlatılmadı"

    stage_code = str((active or {}).get("active_stage") or state.get("active_stage") or "")
    if active:
        if active.get("tracking_mode") == "journal" and not stage_code:
            stage_label = "Günlük Modu (Aktif)"
        else:
            stage_label = STAGE_LABELS.get(stage_code, stage_code or "Aktif Döngü")
    else:
        stage_label = "Hazır · Döngü Bekleniyor"

    identity = (active or {}).get("identity") if isinstance((active or {}).get("identity"), dict) else {}
    prof_snap = (
        (active or {}).get("grow_profile_snapshot")
        if isinstance((active or {}).get("grow_profile_snapshot"), dict)
        else {}
    )
    active_profile_id = str(identity.get("grow_profile_id") or prof_snap.get("id") or "")
    active_profile_name = str(prof_snap.get("name") or "")
    plan_stages = [
        {
            "stage": str(s["stage"]),
            "label": str(s.get("label") or STAGE_LABELS.get(str(s["stage"]), str(s["stage"]))),
        }
        for s in ((active or {}).get("plan") or [])
        if isinstance(s, dict) and s.get("stage")
    ]

    photo = (targets or {}).get("photoperiod") if isinstance((targets or {}).get("photoperiod"), dict) else {}
    photoperiod_text = (
        f"{photo.get('photoperiod_hours')}s · {photo.get('on_time')} – {photo.get('off_time')}"
        if active and photo.get("photoperiod_hours") is not None
        else "Profil Bekleniyor"
    )

    out: dict[str, Any] = {
        "areaName": str(area_obj.get("name") or "Yetiştirme Alanı"),
        "dimensions": dimensions,
        "method": method,
        "areaConfig": {
            "location": str(area_obj.get("location") or ""),
            "timezone": str(area_obj.get("timezone") or "Europe/Istanbul"),
            "widthCm": w_cm,
            "depthCm": d_cm,
            "heightCm": h_cm,
            "growingMethod": g_method,
            "growingMedium": g_medium,
            "workingVolumeL": g_vol,
        },
        "hasActiveCycle": bool(active),
        "cycleName": str(
            (active.get("title") or active.get("name") or start_date or active.get("id"))
            if active
            else "Aktif döngü yok"
        ),
        "activePlanStages": plan_stages,
        "cultivar": cultivar,
        "stageLabel": stage_label,
        "dayNumber": int((active or {}).get("day") or computed_day or 0),
        "totalDays": int((active or {}).get("planned_days") or 70),
        "isDay": bool(photo.get("is_day", True)),
        "photoperiodText": photoperiod_text,
    }
    if active and active.get("id"):
        out["cycleId"] = str(active["id"])
    if start_date:
        out["cycleStartDate"] = start_date
    if active and active.get("tracking_mode"):
        out["trackingMode"] = str(active["tracking_mode"])
    if stage_code:
        out["activeStageCode"] = stage_code
    if active_profile_id:
        out["activeProfileId"] = active_profile_id
    if active_profile_name:
        out["activeProfileName"] = active_profile_name
    return out


def _build_switches(devices_map: dict[str, Any], readings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_device: dict[str, list[dict[str, Any]]] = {}
    for r in readings:
        dev_id = str(r.get("device_id") or "")
        if dev_id:
            by_device.setdefault(dev_id, []).append(r)

    switches: list[dict[str, Any]] = []
    switch_roles = {"switch", "light_dimmer", "light_power", "humidifier", "outlet_bank"}
    for d in devices_map.values():
        if not isinstance(d, dict):
            continue
        channels = d.get("channels") if isinstance(d.get("channels"), list) else []
        if not (
            d.get("kind") == "switch"
            or d.get("role") in switch_roles
            or any(isinstance(c, dict) and c.get("kind") in {"switch", "light"} for c in channels)
        ):
            continue
        dev_id = str(d.get("id") or "")
        dev_readings = by_device.get(dev_id, [])
        switch_reading = next(
            (
                r
                for r in dev_readings
                if r.get("kind") == "switch"
                or str(r.get("channel_id") or "").lower() in {"switch", "state", "power", "on", "output"}
                or str(r.get("channel_id") or "").lower().endswith(".output")
            ),
            None,
        )
        dimmer_reading = next(
            (
                r
                for r in dev_readings
                if str(r.get("channel_id") or "").lower() in {"brightness", "dimmer", "level"}
                or str(r.get("channel_id") or "").lower().endswith(".brightness")
            ),
            None,
        )
        power_reading = next(
            (
                r
                for r in dev_readings
                if str(r.get("unit") or "").upper() == "W"
                or "apower" in str(r.get("channel_id") or "").lower()
            ),
            None,
        )
        sw_ch = next(
            (c for c in channels if isinstance(c, dict) and c.get("kind") in {"switch", "light"}),
            None,
        )
        raw_val = (
            switch_reading.get("value")
            if switch_reading is not None
            else (dimmer_reading.get("value") if dimmer_reading is not None else d.get("state"))
        )
        item: dict[str, Any] = {
            "id": dev_id,
            "channelId": str(
                (switch_reading or {}).get("channel_id")
                or (sw_ch or {}).get("id")
                or "switch"
            ),
            "name": str(d.get("name") or dev_id),
            "adapter": str(d.get("adapter") or d.get("type") or "IoT"),
            "role": str(d.get("role") or "Anahtar"),
            "state": _is_truthy_switch(raw_val),
        }
        if dimmer_reading is not None and isinstance(dimmer_reading.get("value"), (int, float)) and not isinstance(dimmer_reading.get("value"), bool):
            item["level"] = dimmer_reading["value"]
        if power_reading is not None and isinstance(power_reading.get("value"), (int, float)) and not isinstance(power_reading.get("value"), bool):
            item["powerWatts"] = round(float(power_reading["value"]))
        switches.append(item)
    return switches


def _build_cameras(devices_map: dict[str, Any]) -> list[dict[str, Any]]:
    cameras: list[dict[str, Any]] = []
    for d in devices_map.values():
        if not isinstance(d, dict):
            continue
        channels = d.get("channels") if isinstance(d.get("channels"), list) else []
        if not (
            d.get("kind") == "camera"
            or d.get("role") == "camera"
            or d.get("adapter") == "camera"
            or any(isinstance(c, dict) and c.get("kind") == "camera" for c in channels)
        ):
            continue
        cam_ch = next(
            (c for c in channels if isinstance(c, dict) and c.get("kind") == "camera"),
            channels[0] if channels and isinstance(channels[0], dict) else {},
        )
        dev_id = str(d.get("id") or "")
        cameras.append(
            {
                "id": dev_id,
                "name": str(d.get("name") or cam_ch.get("name") or "Kamera"),
                "channelId": str(cam_ch.get("id") or "snapshot"),
                "adapter": str(d.get("protocol") or d.get("adapter") or "ONVIF/HTTP"),
                "online": bool(d.get("online") if d.get("online") is not None else d.get("verified", True)),
            }
        )
    return cameras


def _build_i2c_enrolled_map(state: dict[str, Any]) -> tuple[dict[int, dict[str, Any]], dict[str, Any]]:
    i2c_reg = state.get("i2c_registry") if isinstance(state.get("i2c_registry"), dict) else {}
    i2c_enrolled = i2c_reg.get("devices") if isinstance(i2c_reg.get("devices"), dict) else {}
    i2c_candidates = i2c_reg.get("candidates") if isinstance(i2c_reg.get("candidates"), dict) else {}
    hw_assigns = (state.get("hardware") or {}).get("device_assignments") or []

    cand_by_addr: dict[int, dict[str, Any]] = {}
    for c in i2c_candidates.values():
        if isinstance(c, dict) and c.get("address") is not None:
            cand_by_addr[int(c["address"])] = c

    enrolled_by_addr: dict[int, dict[str, Any]] = {}
    for d in i2c_enrolled.values():
        if isinstance(d, dict) and d.get("address") is not None:
            enrolled_by_addr[int(d["address"])] = d

    for a in hw_assigns:
        if not isinstance(a, dict) or a.get("address") is None:
            continue
        addr = int(a["address"])
        if addr not in enrolled_by_addr:
            cand = cand_by_addr.get(addr)
            enrolled_by_addr[addr] = {
                "id": (cand or {}).get("id") or f"hw_{addr}",
                "address": addr,
                "hex_address": (cand or {}).get("address_hex") or f"0x{addr:02x}",
                "model": a.get("name") or a.get("model") or (cand or {}).get("model") or a.get("driver") or "Atanmış I²C",
                "driver": a.get("driver") or (cand or {}).get("driver") or "",
                "online": bool(cand.get("online")) if cand is not None else True,
                "supported": bool(cand.get("supported", True)) if cand is not None else True,
            }

    for c in i2c_candidates.values():
        if isinstance(c, dict) and c.get("enrolled") and c.get("address") is not None:
            addr = int(c["address"])
            if addr not in enrolled_by_addr:
                enrolled_by_addr[addr] = c

    return enrolled_by_addr, i2c_candidates


def _build_profiles_list(state: dict[str, Any]) -> list[dict[str, Any]]:
    active = active_cultivation(state)
    stage_code = str((active or {}).get("active_stage") or state.get("active_stage") or "")
    identity = (active or {}).get("identity") if isinstance((active or {}).get("identity"), dict) else {}
    prof_snap = (
        (active or {}).get("grow_profile_snapshot")
        if isinstance((active or {}).get("grow_profile_snapshot"), dict)
        else {}
    )
    active_profile_id = str(identity.get("grow_profile_id") or prof_snap.get("id") or "")

    records = (state.get("grow_profiles") or {}).get("records") or {}
    out: list[dict[str, Any]] = []
    for pr in records.values():
        if not isinstance(pr, dict):
            continue
        stages = pr.get("stages") if isinstance(pr.get("stages"), dict) else {}
        first_stage = next(iter(stages.values()), {}) if stages else {}
        veg_st = stages.get("veg") or stages.get("early_veg") or first_stage or {}
        bloom_st = stages.get("bloom") or veg_st or {}
        sample = (stages.get(stage_code) if stage_code and stage_code in stages else bloom_st) or {}

        def _fmt(lbl: str, s: dict[str, Any]) -> str:
            return (
                f"{lbl}: {s.get('day_temperature', '—')}°C · %{s.get('humidity', '—')} · "
                f"VPD {s.get('vpd', '—')} · EC {s.get('ec_min', '—')}–{s.get('ec_max', '—')} · "
                f"{s.get('photoperiod', '—')}s"
            )

        pid = str(pr.get("id") or "")
        out.append(
            {
                "id": pid,
                "name": str(pr.get("name") or pid),
                "method": f"{_fmt('Veg', veg_st)}  |  {_fmt('Bloom', bloom_st)}",
                "vpdTarget": f"{sample['vpd']} kPa" if sample.get("vpd") is not None else "—",
                "tempTarget": f"{sample['day_temperature']} °C" if sample.get("day_temperature") is not None else "—",
                "rhTarget": f"%{sample['humidity']}" if sample.get("humidity") is not None else "—",
                "phTarget": f"{sample['ph_min']}–{sample['ph_max']}" if sample.get("ph_min") is not None else "—",
                "ecTarget": f"{sample['ec_min']}–{sample['ec_max']}" if sample.get("ec_min") is not None else "—",
                "stages": deepcopy(stages),
                "raw": deepcopy(pr),
                "inUse": bool(active_profile_id and active_profile_id == pid),
            }
        )
    return out


def _build_inventory_fluids(state: dict[str, Any]) -> list[dict[str, Any]]:
    inv_records = (state.get("nutrient_inventory") or {}).get("records") or {}
    fluids: list[dict[str, Any]] = []
    for r in inv_records.values():
        if not isinstance(r, dict) or not r.get("id"):
            continue
        rid = str(r["id"])
        if rid in {"ph_up", "ph_down"}:
            continue
        item: dict[str, Any] = {
            "id": rid,
            "name": str(r.get("name") or rid),
        }
        if r.get("brand"):
            item["brand"] = str(r["brand"])
        if r.get("phase"):
            item["phase"] = str(r["phase"])
        if r.get("category"):
            item["category"] = str(r["category"])
        fluids.append(item)
    fluids.sort(key=lambda x: x["name"].casefold())
    return fluids


def build_cockpit_dto(
    service: Any,
    state: dict[str, Any] | None = None,
    readings: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Build lean ~4.5 KB Cockpit + shell header DTO."""
    st = service.store.peek_state() if state is None else state
    rows = service.latest_readings(st) if readings is None else readings
    targets = evaluate_targets(st, rows)
    header = _area_and_cycle_header(st, targets)

    cov_raw = targets.get("environment_coverage") or {
        "minimum_required": 1,
        "recommended_corners": 4,
        "external_device_count": 0,
        "has_minimum_external": False,
        "has_recommended_corners": False,
        "coverage_by_metric": {"temperature": 0, "humidity": 0, "co2": 0},
        "ignored_actuator_sources": [],
        "devices": [],
    }
    raw_cov_devices: list[dict[str, Any]] = cov_raw.get("devices") or []
    corners: list[dict[str, Any]] = []
    for idx, slot in enumerate(("nw", "ne", "sw", "se")):
        matched = next(
            (d for d in raw_cov_devices if str(d.get("corner") or "").lower() == slot),
            None,
        )
        if matched is None and idx < len(raw_cov_devices) and not raw_cov_devices[idx].get("corner"):
            matched = raw_cov_devices[idx]
        if matched is None:
            corners.append(
                {
                    "corner": slot,
                    "cornerLabel": _SLOT_LABELS[slot],
                    "deviceName": "Atanmadı",
                    "connectionType": "Combo (T+RH+CO₂)",
                    "temperature": None,
                    "humidity": None,
                    "co2": None,
                    "quality": "missing",
                }
            )
        else:
            m = matched.get("metrics") or {}
            corners.append(
                {
                    "corner": slot,
                    "cornerLabel": _SLOT_LABELS[slot],
                    "deviceName": str(matched.get("name") or matched.get("device_id") or slot.upper()),
                    "connectionType": "Combo (T+RH+CO₂)" if m.get("co2") is not None else "T+RH",
                    "temperature": m.get("temperature"),
                    "humidity": m.get("humidity"),
                    "co2": m.get("co2"),
                    "quality": "valid" if matched.get("quality") == "valid" else "missing",
                }
            )

    coverage = {
        "minimum_required": int(cov_raw.get("minimum_required", 1)),
        "recommended_corners": int(cov_raw.get("recommended_corners", 4)),
        "external_device_count": int(cov_raw.get("external_device_count", 0)),
        "has_minimum_external": bool(cov_raw.get("has_minimum_external", False)),
        "has_recommended_corners": bool(cov_raw.get("has_recommended_corners", False)),
        "coverage_by_metric": dict(cov_raw.get("coverage_by_metric") or {"temperature": 0, "humidity": 0, "co2": 0}),
        "ignored_actuator_sources": list(cov_raw.get("ignored_actuator_sources") or []),
        "corners": corners,
    }

    active_alarms = [
        {
            "id": str(a.get("id") or ""),
            "severity": str(a.get("severity") or "warning"),
            "title": str(a.get("title") or a.get("code") or "Alarm"),
            "detail": str(a.get("message") or ""),
            "since": str(a.get("triggered_at") or ""),
            "acknowledged": bool(a.get("acknowledged_at")),
        }
        for a in ((st.get("alarms") or {}).get("active") or {}).values()
        if isinstance(a, dict)
    ]
    if not coverage["has_minimum_external"]:
        ignored = coverage["ignored_actuator_sources"]
        detail = (
            f"{', '.join(ignored)} aktüatör kaynaklı olduğu için referans dışı bırakıldı. En az 1 harici Sıcaklık+Nem+CO₂ sensörü bağlayın."
            if ignored
            else "Çadır içi iklim/VPD ölçümü için en az 1 (önerilen 4 köşe) harici Sıcaklık+Nem+CO₂ sensörü bağlayın."
        )
        active_alarms.insert(
            0,
            {
                "id": "ext-env-missing",
                "severity": "critical",
                "title": "Minimum 1 harici ortam sensörü gerekli",
                "detail": detail,
                "since": "Canlı denetim",
                "acknowledged": False,
            },
        )

    devices_map = (st.get("device_registry") or {}).get("devices") or {}
    dev_names: dict[str, str] = {
        str(d.get("id")): str(d.get("name") or d.get("id"))
        for d in devices_map.values()
        if isinstance(d, dict) and d.get("id")
    }
    hw = st.get("hardware") or {}
    bus = int(hw.get("i2c_bus", 1))
    for a in hw.get("device_assignments") or []:
        if isinstance(a, dict) and a.get("address") is not None:
            i2c_id = f"i2c_{bus}_{int(a['address']):02x}"
            dev_names.setdefault(i2c_id, str(a.get("name") or a.get("driver") or i2c_id))

    sensor_channels: list[dict[str, Any]] = []
    for r in rows:
        if r.get("kind", "sensor") != "sensor":
            continue
        ch_id = str(r.get("channel_id") or "")
        ch_low = ch_id.lower()
        if not ch_id or ch_low in _SKIP_SENSOR_CHANNELS or ch_low == "brightness" or ch_low.endswith(".brightness"):
            continue
        dev_id = str(r.get("device_id") or "")
        val = r.get("value")
        sensor_channels.append(
            {
                "deviceId": dev_id,
                "deviceName": dev_names.get(dev_id, dev_id),
                "channelId": ch_id,
                "channelName": str(r.get("name") or ch_id),
                "unit": str(r.get("unit") or ""),
                "value": val if isinstance(val, (int, float)) and not isinstance(val, bool) else None,
            }
        )

    auto = st.get("automation") or {}
    engine_on = bool(st.get("engine_enabled"))
    enrolled_by_addr, _ = _build_i2c_enrolled_map(st)
    iot_count = sum(
        1
        for d in devices_map.values()
        if isinstance(d, dict) and str(d.get("adapter") or d.get("transport") or "").lower() != "i2c"
    )

    return {
        **header,
        "engineEnabled": engine_on,
        "estopActive": bool(auto.get("estop_active") or auto.get("emergency_stopped")),
        "metrics": list(targets.get("metrics") or []),
        "coverage": coverage,
        "alarms": active_alarms,
        "switches": _build_switches(devices_map, rows),
        "cameras": _build_cameras(devices_map),
        "sensorChannels": sensor_channels,
        "counts": {
            "i2cEnrolled": len(enrolled_by_addr),
            "iotEnrolled": iot_count,
        },
    }


def build_grow_dto(service: Any, state: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build lean Cultivation / Plants / Photos DTO."""
    st = service.store.peek_state() if state is None else state
    header = _area_and_cycle_header(st)
    active = active_cultivation(st)
    plants_map = ((st.get("tracking") or {}).get("plants")) or {}
    plants: list[dict[str, Any]] = []
    for p in plants_map.values():
        if not isinstance(p, dict) or p.get("status") == "archived":
            continue
        raw_stage = str(p.get("stage") or (active or {}).get("active_stage") or "")
        pid = str(p.get("id") or "")
        plants.append(
            {
                "id": pid,
                "name": str(p.get("name") or p.get("label") or pid),
                "cultivar": str(p.get("cultivar") or p.get("species") or "Belirtilmedi"),
                "slot": str(p.get("slot") or "Alan"),
                "stage": STAGE_LABELS.get(raw_stage, raw_stage or "—"),
                "health": "optimal",
            }
        )

    plant_name_by_id = {p["id"]: p["name"] for p in plants}
    active_cid = str((active or {}).get("id") or "")
    media_items = service.media.list(cultivation_id=active_cid) if active_cid else service.media.list()
    photos: list[dict[str, Any]] = []
    for m in media_items[:60]:
        if not isinstance(m, dict) or not m.get("id"):
            continue
        mid = str(m["id"])
        pid = str(m.get("plant_id") or "")
        photos.append(
            {
                "id": mid,
                "title": str(m.get("caption") or m.get("note") or "Gözlem Fotoğrafı"),
                "plantName": plant_name_by_id.get(pid, "Tüm Alan"),
                "stage": STAGE_LABELS.get(str(m.get("stage") or ""), str(m.get("stage") or header["stageLabel"])),
                "date": str(m.get("created_at") or "")[:16].replace("T", " "),
                "url": f"/api/v1/media/{mid}",
            }
        )

    return {
        **header,
        "plants": plants,
        "photos": photos,
        "profiles": _build_profiles_list(st),
    }


def build_journal_entries_dto(
    state: dict[str, Any],
    *,
    category: str = "all",
    limit: int = 30,
    offset: int = 0,
) -> dict[str, Any]:
    """Return paginated, categorized journal entries (newest first)."""
    limit = max(1, min(200, int(limit)))
    offset = max(0, int(offset))
    events = state.get("events") if isinstance(state.get("events"), list) else []

    mapped: list[dict[str, Any]] = []
    for e in reversed(events):
        if not isinstance(e, dict):
            continue
        ev_type = str(e.get("type") or "note")
        low_type = ev_type.lower()
        is_alarm = "alarm" in low_type or "fault" in low_type or "estop" in low_type
        if category == "cultivation" and is_alarm:
            continue
        if category == "alarm" and not is_alarm:
            continue

        if is_alarm:
            ui_type = "alarm"
        elif "dose" in low_type or "dosing" in low_type:
            ui_type = "dose"
        elif "stage" in low_type or "cultivation" in low_type:
            ui_type = "stage"
        elif "volume" in low_type or "measure" in low_type:
            ui_type = "measurement"
        elif "photo" in low_type:
            ui_type = "photo"
        else:
            ui_type = "note"

        title = _EVENT_TITLES_TR.get(ev_type, ev_type)
        detail = str(e.get("note") or e.get("summary") or "")
        date_str = str(e.get("local_date") or e.get("date") or e.get("created_at") or e.get("timestamp") or "")
        mapped.append(
            {
                "id": str(e.get("id") or ""),
                "date": date_str[:19].replace("T", " "),
                "type": ui_type,
                "title": title,
                "detail": detail,
                "author": "Sistem" if is_alarm or ui_type == "dose" else "Kayıt",
            }
        )

    total = len(mapped)
    sliced = mapped[offset : offset + limit]
    return {
        "journal": sliced,
        "total": total,
        "hasMore": (offset + limit) < total,
    }


def build_automation_dto(
    service: Any,
    state: dict[str, Any] | None = None,
    readings: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Build lean Automation & Dosing DTO (~5 KB)."""
    st = service.store.peek_state() if state is None else state
    rows = service.latest_readings(st) if readings is None else readings
    targets = evaluate_targets(st, rows)
    header = _area_and_cycle_header(st, targets)

    devices_map = (st.get("device_registry") or {}).get("devices") or {}
    enrolled_by_addr, _ = _build_i2c_enrolled_map(st)
    hw_assigns = (st.get("hardware") or {}).get("device_assignments") or []
    i2c_enrolled = ((st.get("i2c_registry") or {}).get("devices")) or {}
    inv_map = ((st.get("nutrient_inventory") or {}).get("records")) or {}

    def _format_fluid(fid: str | None) -> str:
        if not fid or fid == "unassigned":
            return "Atanmamış Kanal"
        rec = inv_map.get(fid)
        if isinstance(rec, dict) and rec.get("name"):
            return str(rec["name"])
        if fid == "ph_up":
            return "pH Up"
        if fid == "ph_down":
            return "pH Down"
        words = [w.capitalize() for w in fid.removeprefix("fluid_").split("_") if w]
        return " ".join(words) or "Atanmamış Kanal"

    auto_pre = st.get("automation") or {}
    rt_pre = auto_pre.get("dosing_runtime") if isinstance(auto_pre.get("dosing_runtime"), dict) else {}
    today_local = datetime.now(_area_timezone(st)).date().isoformat()
    ch_daily_map: dict[str, float] = (
        dict(rt_pre.get("channel_daily_ml") or {})
        if rt_pre.get("daily_date") == today_local and isinstance(rt_pre.get("channel_daily_ml"), dict)
        else {}
    )

    pumps: list[dict[str, Any]] = []
    seen_pumps: set[str] = set()
    for d in [*hw_assigns, *i2c_enrolled.values()]:
        if not isinstance(d, dict):
            continue
        drv = str(d.get("driver") or d.get("kind") or d.get("role") or d.get("type") or "").lower()
        mdl = str(d.get("model") or d.get("name") or "").lower()
        if not ("pump" in drv or "pmp" in drv or "motor_hat" in drv or "pmp" in mdl):
            continue
        addr_raw = d.get("address")
        addr_num = int(addr_raw) if addr_raw is not None else None
        addr_hex = f"0x{addr_num:02x}" if addr_num is not None else str(d.get("address_hex") or "")
        cand = enrolled_by_addr.get(addr_num) if addr_num is not None else None
        is_online = bool(cand.get("online")) if cand is not None else bool(d.get("online", False))
        chs = d.get("channels") if isinstance(d.get("channels"), list) and d.get("channels") else None

        if chs and "motor_hat" in drv:
            for idx, ch in enumerate(chs):
                if not isinstance(ch, dict):
                    continue
                ch_id = str(ch.get("id") or ch.get("channel") or (idx + 1))
                pid = f"{d.get('id') or addr_hex or 'hat'}_{ch_id}"
                if pid in seen_pumps:
                    continue
                seen_pumps.add(pid)
                cal = ch.get("calibration") if isinstance(ch.get("calibration"), dict) else {}
                flow = cal.get("flow_ml_s")
                pkey = f"{addr_num}:{ch_id.upper()}" if addr_num is not None else pid
                ch_used = float(ch_daily_map.get(pkey, ch.get("daily_used_ml") or 0.0))
                cap_ml = float(ch.get("bottle_capacity_ml") or 0.0)
                rem_raw = ch.get("bottle_remaining_ml")
                rem_ml = float(rem_raw) if isinstance(rem_raw, (int, float)) and not isinstance(rem_raw, bool) else None
                pumps.append(
                    {
                        "id": pid,
                        "name": f"{d.get('name') or addr_hex or 'Motor HAT'} · {ch.get('name') or ('Kanal ' + ch_id)}",
                        "nutrientName": str(ch.get("nutrient_name") or ch.get("label") or _format_fluid(ch.get("fluid_id"))),
                        "dailyUsedMl": round(ch_used, 2),
                        "dailyLimitMl": float(ch.get("daily_limit_ml") or 50.0),
                        "bottleCapacityMl": cap_ml,
                        "bottleRemainingMl": round(rem_ml, 1) if rem_ml is not None else None,
                        "calibrated": bool(
                            ch.get("calibrated")
                            if ch.get("calibrated") is not None
                            else ch.get("calibration_status") in {"measured", "verified"}
                        ),
                        "locked": bool(ch.get("locked", False)),
                        "online": is_online,
                        "address": addr_num,
                        "channelId": ch_id,
                        "bottleNumber": ch.get("bottle_number"),
                        "fluidId": str(ch.get("fluid_id") or "unassigned"),
                        "flowMlS": float(flow) if isinstance(flow, (int, float)) and not isinstance(flow, bool) else None,
                        "suctionHoseCm": float(cal["suction_hose_cm"]) if isinstance(cal.get("suction_hose_cm"), (int, float)) else None,
                        "dischargeHoseCm": float(cal["discharge_hose_cm"]) if isinstance(cal.get("discharge_hose_cm"), (int, float)) else None,
                    }
                )
        else:
            pid = str(d.get("id") or addr_hex or f"pmp-{len(pumps)}")
            if pid in seen_pumps:
                continue
            seen_pumps.add(pid)
            pkey = f"{addr_num}:atlas" if addr_num is not None else pid
            ch_used = float(ch_daily_map.get(pkey, d.get("daily_used_ml") or 0.0))
            cap_ml = float(d.get("bottle_capacity_ml") or 0.0)
            rem_raw = d.get("bottle_remaining_ml")
            rem_ml = float(rem_raw) if isinstance(rem_raw, (int, float)) and not isinstance(rem_raw, bool) else None
            pumps.append(
                {
                    "id": pid,
                    "name": str(d.get("name") or d.get("model") or addr_hex or f"Pompa {len(pumps) + 1}"),
                    "nutrientName": str(d.get("nutrient_name") or d.get("label") or _format_fluid(d.get("fluid_id"))),
                    "dailyUsedMl": round(ch_used, 2),
                    "dailyLimitMl": float(d.get("daily_limit_ml") or 50.0),
                    "bottleCapacityMl": cap_ml,
                    "bottleRemainingMl": round(rem_ml, 1) if rem_ml is not None else None,
                    "calibrated": bool(d.get("calibrated", True)),
                    "locked": bool(d.get("locked", False)),
                    "online": is_online,
                    "address": addr_num,
                    "fluidId": str(d.get("fluid_id") or "unassigned"),
                }
            )

    auto = st.get("automation") or {}
    raw_rules = [deepcopy(r) for r in (auto.get("climate_rules") or []) if isinstance(r, dict)]
    rules: list[dict[str, Any]] = []
    for r in raw_rules:
        metric_lbl = _METRIC_LABELS_TR.get(str(r.get("source_metric") or ""), str(r.get("source_metric") or "Sensör"))
        tdev = devices_map.get(str(r.get("target_device_id") or ""))
        tname = str(tdev.get("name")) if isinstance(tdev, dict) and tdev.get("name") else str(r.get("target_device_id") or "")
        mode = str(r.get("mode") or "")
        dir_lbl = "Altında Aç" if mode == "below_on" else "Üstünde Aç"
        rules.append(
            {
                "id": str(r.get("id") or ""),
                "title": str(r.get("name") or metric_lbl),
                "detail": f"{metric_lbl} · {dir_lbl} ({r.get('on_threshold')} → {r.get('off_threshold')}) · Hedef: {tname}",
                "badge": f"< {r.get('on_threshold')}" if mode == "below_on" else f"> {r.get('on_threshold')}",
                "enabled": bool(r.get("enabled", True)),
            }
        )

    ls = auto.get("light_schedule") or {}
    dc_obj = deepcopy(auto.get("dosing_config") or {})
    rt_obj = auto.get("dosing_runtime") if isinstance(auto.get("dosing_runtime"), dict) else {}
    pol_obj = deepcopy((st.get("hardware") or {}).get("dosing_policy") or {})
    dual_ec = evaluate_ec_probes(rows, max_drift_ms=float(dc_obj.get("max_ec_probe_drift", 0.35)))

    bus_num = int((st.get("hardware") or {}).get("i2c_bus", 1))
    rtd_assign = next((a for a in hw_assigns if isinstance(a, dict) and str(a.get("driver") or "") == "atlas_rtd"), None)
    rtd_dev_id = f"i2c_{bus_num}_{int(rtd_assign['address']):02x}" if rtd_assign and rtd_assign.get("address") is not None else ""
    comp_probes = [a for a in hw_assigns if isinstance(a, dict) and str(a.get("driver") or "") in {"atlas_ph", "atlas_ec", "atlas_do"}]
    linked_probes = [a for a in comp_probes if rtd_dev_id and str(a.get("temperature_source_id") or "") == rtd_dev_id]

    stg_targets = active_stage_targets(st)
    stage_recipe = deepcopy(stg_targets.get("nutrient_recipe") or []) if isinstance(stg_targets.get("nutrient_recipe"), list) else []

    engine_on = bool(st.get("engine_enabled"))

    return {
        "hasActiveCycle": header["hasActiveCycle"],
        "photoperiodText": header["photoperiodText"],
        "engineEnabled": engine_on,
        "estopActive": bool(auto.get("estop_active") or auto.get("emergency_stopped")),
        "metrics": list(targets.get("metrics") or []),
        "switches": _build_switches(devices_map, rows),
        "pumps": pumps,
        "inventoryFluids": _build_inventory_fluids(st),
        "rules": rules,
        "profiles": _build_profiles_list(st),
        "automationConfig": {
            "lightingEnabled": bool(auto.get("lighting_enabled")),
            "climateEnabled": bool(auto.get("climate_enabled")),
            "dosingEnabled": bool(auto.get("dosing_enabled")),
            "faultLocked": bool(auto.get("fault_locked")),
            "faultReason": str(auto.get("fault_reason") or ""),
            "lightSchedule": {
                "onTime": str(ls.get("on_time") or "06:00"),
                "useProfilePhotoperiod": bool(ls.get("use_profile_photoperiod", True)),
                "photoperiodHours": float(ls.get("photoperiod_hours", 18)),
                "manualOverrideMinutes": int(ls.get("manual_override_minutes", 15)),
                "lightDeviceIds": list(ls.get("light_device_ids") or []),
            },
            "rawRules": raw_rules,
            "dosingConfig": dc_obj,
            "dosingPolicy": pol_obj,
            "dosingRuntime": {
                "phase": str(rt_obj.get("phase") or "idle"),
                "phaseUntil": str(rt_obj.get("phase_until") or ""),
                "dailyNutrientMl": float(rt_obj.get("daily_nutrient_ml", 0.0)) if rt_obj.get("daily_date") == today_local else 0.0,
                "dailyPhMl": float(rt_obj.get("daily_ph_ml", 0.0)) if rt_obj.get("daily_date") == today_local else 0.0,
                "lastDecision": str(rt_obj.get("last_decision") or ""),
                "lastPhDirection": str(rt_obj.get("last_ph_direction") or ""),
            },
            "dualEc": dual_ec,
            "rtdCompensation": {
                "available": bool(rtd_dev_id),
                "rtdDeviceId": rtd_dev_id,
                "linkedCount": len(linked_probes),
                "totalProbes": len(comp_probes),
                "active": bool(rtd_dev_id and comp_probes and len(linked_probes) == len(comp_probes)),
            },
            "activeStageRecipe": stage_recipe,
        },
    }


def build_local_devices_dto(service: Any, state: dict[str, Any] | None = None) -> dict[str, Any]:
    """Build lean Local I2C Devices DTO (~2 KB)."""
    st = service.store.peek_state() if state is None else state
    rows = service.latest_readings()
    bus_num = int((st.get("hardware") or {}).get("i2c_bus", 1))
    primary_channels = {"ph", "ec", "dissolved_oxygen", "water_temperature", "co2", "air_temperature", "humidity"}
    probe_by_dev: dict[str, dict[str, Any]] = {}
    for r in rows:
        dev_id = str(r.get("device_id") or "")
        if not dev_id.startswith("i2c_"):
            continue
        ch = str(r.get("channel_id") or "")
        if dev_id not in probe_by_dev or ch in primary_channels:
            if dev_id in probe_by_dev and probe_by_dev[dev_id].get("channel_id") in {"ph", "ec", "dissolved_oxygen", "water_temperature"} and ch not in {"ph", "ec", "dissolved_oxygen", "water_temperature"}:
                continue
            probe_by_dev[dev_id] = r

    enrolled_by_addr, i2c_candidates = _build_i2c_enrolled_map(st)
    hw_assign_by_addr = {
        int(a["address"]): a
        for a in ((st.get("hardware") or {}).get("device_assignments") or [])
        if isinstance(a, dict) and a.get("address") is not None
    }
    inv_records = ((st.get("nutrient_inventory") or {}).get("records")) or {}
    items: list[dict[str, Any]] = []
    for addr in sorted(enrolled_by_addr):
        d = enrolled_by_addr[addr]
        dev_key = f"i2c_{bus_num}_{addr:02x}"
        prow = probe_by_dev.get(dev_key) or {}
        meta = prow.get("metadata") if isinstance(prow.get("metadata"), dict) else {}
        item_obj: dict[str, Any] = {
            "id": str(d.get("id") or dev_key),
            "address": addr,
            "hexAddress": str(d.get("address_hex") or d.get("hex_address") or f"0x{addr:02x}"),
            "model": str(d.get("name") or d.get("model") or d.get("driver") or "I²C Cihaz"),
            "driver": str(d.get("driver") or d.get("suggested_driver") or ""),
            "status": "enrolled",
            "online": bool(d.get("online", True)),
            "supported": bool(d.get("supported", True)),
        }
        if prow:
            item_obj["liveValue"] = prow.get("value")
            item_obj["liveUnit"] = str(prow.get("unit") or "")
            item_obj["liveQuality"] = str(prow.get("quality") or "")
            if meta.get("calibration_status") is not None:
                item_obj["calibrationStatus"] = str(meta["calibration_status"])
            if meta.get("calibration_state"):
                item_obj["calibrationState"] = str(meta["calibration_state"])
            if meta.get("compensation_temperature_c") is not None:
                item_obj["compensationTempC"] = round(float(meta["compensation_temperature_c"]), 2)
            if meta.get("probe_k"):
                item_obj["probeK"] = str(meta["probe_k"])
        hw_assign = hw_assign_by_addr.get(addr) or {}
        if isinstance(hw_assign.get("channels"), list) and "motor_hat" in item_obj["driver"]:
            m_channels: list[dict[str, Any]] = []
            for ch in hw_assign["channels"]:
                if not isinstance(ch, dict):
                    continue
                cal = ch.get("calibration") if isinstance(ch.get("calibration"), dict) else {}
                fid = str(ch.get("fluid_id") or "unassigned")
                f_rec = inv_records.get(fid) if isinstance(inv_records, dict) else None
                f_name = (
                    str(f_rec["name"])
                    if isinstance(f_rec, dict) and f_rec.get("name")
                    else ("pH Up" if fid == "ph_up" else "pH Down" if fid == "ph_down" else "")
                )
                m_channels.append(
                    {
                        "id": str(ch.get("id") or ""),
                        "name": str(ch.get("name") or f"Motor {ch.get('id')}"),
                        "calibrated": ch.get("calibration_status") in {"measured", "verified"},
                        "calibrationStatus": str(ch.get("calibration_status") or "unverified"),
                        "flowMlS": float(cal["flow_ml_s"]) if isinstance(cal.get("flow_ml_s"), (int, float)) else None,
                        "speed": int(cal["speed"]) if isinstance(cal.get("speed"), (int, float)) else 80,
                        "seconds": float(cal["seconds"]) if isinstance(cal.get("seconds"), (int, float)) else None,
                        "volumeMl": float(cal["volume_ml"]) if isinstance(cal.get("volume_ml"), (int, float)) else None,
                        "suctionHoseCm": float(cal["suction_hose_cm"]) if isinstance(cal.get("suction_hose_cm"), (int, float)) else None,
                        "dischargeHoseCm": float(cal["discharge_hose_cm"]) if isinstance(cal.get("discharge_hose_cm"), (int, float)) else None,
                        "fluidName": f_name,
                    }
                )
            item_obj["motorChannels"] = m_channels
        items.append(item_obj)
    for c in i2c_candidates.values():
        if not isinstance(c, dict) or c.get("enrolled"):
            continue
        addr = int(c.get("address") or 0)
        if addr in enrolled_by_addr:
            continue
        items.append(
            {
                "id": str(c.get("id") or f"cand_{addr}"),
                "address": addr,
                "hexAddress": str(c.get("address_hex") or c.get("hex_address") or f"0x{addr:02x}"),
                "model": str(c.get("name") or c.get("model") or c.get("suggested_driver") or "Bulunan I²C Adayı"),
                "driver": str(c.get("suggested_driver") or c.get("driver") or ""),
                "status": "candidate",
                "online": bool(c.get("online", True)),
                "supported": bool(c.get("supported", True)),
            }
        )
    return {
        "i2cDevices": items,
        "counts": {"i2cEnrolled": len(enrolled_by_addr)},
    }


def build_iot_devices_dto(
    service: Any,
    state: dict[str, Any] | None = None,
    readings: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Build lean IoT Devices & Connections DTO (~5 KB, zero connection_candidates bloat)."""
    st = service.store.peek_state() if state is None else state
    rows = service.latest_readings(st) if readings is None else readings
    reg = st.get("device_registry") or {}
    devices_map = reg.get("devices") or {}
    candidates_map = reg.get("candidates") or {}

    conns_raw = service.connections.list()
    conn_by_id = {str(c.get("id")): c for c in conns_raw if isinstance(c, dict) and c.get("id")}
    connections = [
        {
            "id": str(c.get("id")),
            "type": str(c.get("type") or ""),
            "name": str(c.get("name") or c.get("host") or c.get("id")),
            "host": str(c.get("device_host") or c.get("host") or c.get("url") or ""),
        }
        for c in conns_raw
        if isinstance(c, dict) and c.get("id")
    ]

    by_dev: dict[str, list[dict[str, Any]]] = {}
    for r in rows:
        did = str(r.get("device_id") or "")
        if did:
            by_dev.setdefault(did, []).append(r)

    iot_devices: list[dict[str, Any]] = []
    env_sensors: list[dict[str, Any]] = []
    actuator_roles = {"switch", "light_dimmer", "light_power", "humidifier", "outlet_bank", "camera", "ac"}

    for d in devices_map.values():
        if not isinstance(d, dict):
            continue
        if str(d.get("adapter") or d.get("transport") or "").lower() == "i2c":
            continue
        did = str(d.get("id") or "")
        dev_readings = [
            {
                "channelId": str(r.get("channel_id") or ""),
                "name": str(r.get("name") or r.get("channel_id") or ""),
                "value": r.get("value"),
                "unit": str(r.get("unit") or ""),
                "kind": str(r.get("kind") or "sensor"),
                "controllable": bool(r.get("controllable")),
                "quality": str(r.get("quality") or "unavailable"),
            }
            for r in by_dev.get(did, [])
        ]
        conn_id = str(d.get("connection_id") or "")
        conn = conn_by_id.get(conn_id) or {}
        online = (
            any(r["quality"] == "valid" for r in dev_readings)
            if dev_readings
            else bool(d.get("verified"))
        )
        host = str(d.get("host") or conn.get("device_host") or conn.get("host") or "")
        role = str(d.get("role") or "unassigned")
        corner = str(d.get("corner") or d.get("zone") or "")

        iot_devices.append(
            {
                "id": did,
                "name": str(d.get("name") or did),
                "adapter": str(d.get("adapter") or conn.get("type") or "iot"),
                "model": str(d.get("model") or ""),
                "host": host,
                "role": role,
                "corner": corner,
                "connectionId": conn_id,
                "online": online,
                "readings": dev_readings,
            }
        )

        channels = d.get("channels") if isinstance(d.get("channels"), list) else []
        if role == "environment_sensor" or (
            role not in actuator_roles
            and any(
                isinstance(ch, dict) and str(ch.get("id") or "") in {"air_temperature", "temperature", "humidity", "co2"}
                for ch in channels
            )
        ):
            env_sensors.append(
                {
                    "id": did,
                    "name": str(d.get("name") or did),
                    "host": host,
                    "corner": corner,
                }
            )

    def _vendor_score(v: str) -> int:
        if v == "Shelly":
            return 0
        if "TP-Link" in v or v in {"Dreo", "ONVIF", "Camera"}:
            return 1
        if v == "Unknown":
            return 3
        return 2

    iot_candidates = [
        {
            "id": str(c.get("id") or ""),
            "name": str(c.get("name") or c.get("host") or c.get("id") or ""),
            "vendor": str(c.get("vendor") or "Bilinmeyen"),
            "model": str(c.get("model") or ""),
            "host": str(c.get("host") or c.get("ip") or ""),
            "role": str(c.get("suggested_role") or c.get("role") or "unassigned"),
            "protocols": [str(p) for p in (c.get("protocols") or [])],
        }
        for c in candidates_map.values()
        if isinstance(c, dict) and c.get("id")
    ]
    iot_candidates.sort(key=lambda x: (_vendor_score(x["vendor"]), x["host"]))

    return {
        "iotDevices": iot_devices,
        "iotCandidates": iot_candidates,
        "connections": connections,
        "envSensors": env_sensors,
        "counts": {"iotEnrolled": len(iot_devices)},
    }


def build_plants_catalog_dto(state: dict[str, Any]) -> dict[str, Any]:
    """Build Genetics Library DTO (loaded only when Genetics tab or Start Cycle modal opens)."""
    active = active_cultivation(state)
    active_gen = (active or {}).get("genetics") if isinstance((active or {}).get("genetics"), dict) else {}
    active_snap = (active or {}).get("plant_snapshot") if isinstance((active or {}).get("plant_snapshot"), dict) else {}
    active_ident = (active or {}).get("identity") if isinstance((active or {}).get("identity"), dict) else {}

    pcat = state.get("plant_catalog") or {}
    breeders = pcat.get("breeders") or {}
    records = pcat.get("records") or {}
    genetics: list[dict[str, Any]] = []

    for p in records.values():
        if not isinstance(p, dict):
            continue
        cultivars = p.get("cultivars") if isinstance(p.get("cultivars"), list) else []
        if cultivars:
            for c in cultivars:
                if not isinstance(c, dict) or c.get("active") is False:
                    continue
                bid = str(c.get("breeder_id") or "")
                bobj = breeders.get(bid) if isinstance(breeders.get(bid), dict) else {}
                cname = str(c.get("name") or c.get("id") or "")
                is_auto = c.get("growth_type") == "autoflower"
                veg_days = int(c.get("veg_days") if c.get("veg_days") is not None else (14 if is_auto else 28))
                flw_days = int(c.get("flowering_days") if c.get("flowering_days") is not None else (45 if is_auto else 56))
                tot_days = int(c.get("total_days") if c.get("total_days") is not None else (75 if is_auto else 90))
                ec_sens = str(c.get("ec_sensitivity") or "medium")
                stretch = str(c.get("stretch_factor") or "medium")
                cid = str(c.get("id") or "")
                item: dict[str, Any] = {
                    "id": cid,
                    "name": cname,
                    "breeder": str(bobj.get("name") or bid or p.get("name") or "GrowAsist Katalog"),
                    "breederId": bid,
                    "type": "Autoflower" if is_auto else "Photoperiod",
                    "duration": f"{tot_days}g toplam ({flw_days}g çiçek)",
                    "dominance": str(c.get("dominance") or ""),
                    "ecSensitivity": ec_sens if ec_sens in {"low", "medium", "high"} else "medium",
                    "stretchFactor": stretch if stretch in {"low", "medium", "high"} else "medium",
                    "autoStageProgression": bool(c["auto_stage_progression"]) if "auto_stage_progression" in c else is_auto,
                    "vegDays": veg_days,
                    "floweringDays": flw_days,
                    "totalDays": tot_days,
                    "recommendedProfileId": str(
                        c.get("recommended_profile_id") or ("cannabis_auto_rdwc" if is_auto else "cannabis_photo_rdwc")
                    ),
                    "notes": str(c.get("notes") or ""),
                    "inUse": bool(
                        active
                        and (
                            active_gen.get("cultivar_id") == cid
                            or str(active_gen.get("cultivar") or "").casefold() == cname.casefold()
                        )
                    ),
                    "raw": deepcopy(c),
                }
                if c.get("reference_url"):
                    item["referenceUrl"] = str(c["reference_url"])
                genetics.append(item)
        else:
            pid = str(p.get("id") or "")
            gtype = (
                "Autoflower"
                if p.get("default_growth_type") == "autoflower"
                else ("Photoperiod" if pid == "cannabis" else "Sebze")
            )
            genetics.append(
                {
                    "id": pid,
                    "name": str(p.get("name") or p.get("english_name") or pid),
                    "breeder": str(p.get("botanical_name") or "GrowAsist Katalog"),
                    "type": gtype,
                    "duration": "Standart",
                    "inUse": bool(active and (active_snap.get("id") == pid or active_ident.get("plant_id") == pid)),
                }
            )

    genetics.sort(key=lambda g: (g["breeder"].casefold(), g["name"].casefold()))
    return {"genetics": genetics}


def build_nutrients_catalog_dto(state: dict[str, Any]) -> dict[str, Any]:
    """Build Nutrient Catalog & Programs DTO (loaded only when Nutrient Library tab opens)."""
    inv_records = ((state.get("nutrient_inventory") or {}).get("records")) or {}
    inv_catalog_ids = {
        str(r.get("catalog_id") or r.get("id") or "")
        for r in inv_records.values()
        if isinstance(r, dict)
    } - {""}

    ncat = state.get("nutrient_catalog")
    if not isinstance(ncat, dict) or "products" not in ncat:
        ncat = static_nutrient_catalog()

    products = ncat.get("products") or {}
    programs = ncat.get("programs") or {}
    lab_profiles = state.get("nutrient_lab_profiles") if isinstance(state.get("nutrient_lab_profiles"), dict) else {}

    nutrients: list[dict[str, Any]] = []
    for n in products.values():
        if not isinstance(n, dict) or not n.get("id"):
            continue
        nid = str(n["id"])
        item: dict[str, Any] = {
            "id": nid,
            "brand": str(n.get("brand") or n.get("manufacturer") or "Üretici"),
            "name": str(n.get("name") or nid),
            "category": str(n.get("category") or n.get("role") or "Besin"),
            "inInventory": (nid in inv_catalog_ids) or (nid in inv_records),
        }
        for key in ("line", "phase", "medium", "form", "npk", "description", "part", "input_type", "source_url", "verified_on"):
            if n.get(key):
                item[key] = str(n[key])
        if "official" in n:
            item["official"] = bool(n["official"])
        lab = lab_profiles.get(nid)
        if isinstance(lab, dict) and lab:
            item["lab"] = deepcopy(lab)
            if lab.get("npk"):
                item["npk"] = str(lab["npk"])
        nutrients.append(item)

    nutrients.sort(
        key=lambda x: (
            x["brand"].casefold(),
            str(x.get("line") or "").casefold(),
            x["name"].casefold(),
        )
    )

    nutrient_programs: list[dict[str, Any]] = []
    for pr in programs.values():
        if not isinstance(pr, dict) or not pr.get("id"):
            continue
        core_ids = [str(pid) for pid in (pr.get("core_product_ids") or [])]
        opt_ids = [str(pid) for pid in (pr.get("optional_product_ids") or [])]
        pitem: dict[str, Any] = {
            "id": str(pr["id"]),
            "name": str(pr.get("name") or pr.get("line") or pr["id"]),
            "brand": str(pr.get("brand") or "Üretici"),
            "line": str(pr.get("line") or ""),
            "mediumClass": str(pr.get("medium_class") or "all"),
            "coreProductIds": core_ids,
            "optionalProductIds": opt_ids,
            "coreProductNames": [str((products.get(pid) or {}).get("name") or pid) for pid in core_ids],
            "optionalProductNames": [str((products.get(pid) or {}).get("name") or pid) for pid in opt_ids],
        }
        if pr.get("disclaimer"):
            pitem["disclaimer"] = str(pr["disclaimer"])
        nutrient_programs.append(pitem)

    nutrient_programs.sort(key=lambda x: (x["brand"].casefold(), x["name"].casefold()))

    return {
        "nutrients": nutrients,
        "nutrientPrograms": nutrient_programs,
        "inventoryFluids": _build_inventory_fluids(state),
    }


def build_profiles_dto(state: dict[str, Any]) -> dict[str, Any]:
    """Build Grow Profiles DTO."""
    return {
        "profiles": _build_profiles_list(state),
        "inventoryFluids": _build_inventory_fluids(state),
    }
