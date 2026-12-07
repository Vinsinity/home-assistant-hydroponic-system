"""Tests for VPD/target evaluation, alarms, and safety-locked automation."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from growasist.alarms import evaluate_alarms
from growasist.automation import emergency_stop, evaluate_automation, record_manual_override, update_automation_config
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.targets import compute_vpd, evaluate_targets, photoperiod_window


def _setup_service(tmp_path):
    service = GrowAsistService(GrowAsistStore(tmp_path / "autonomy.db"))
    service.tracking.save_settings({
        "name": "Ana Çadır",
        "timezone": "Europe/Istanbul",
        "growing": {"growing_method": "RDWC", "growing_medium": "Water only", "working_volume_l": 100},
    })
    return service


def test_vpd_and_target_evaluation_handles_ec_units_and_photoperiod(tmp_path):
    service = _setup_service(tmp_path)
    service.start_cultivation({
        "plant_id": "cannabis",
        "growth_type": "photoperiod",
        "grow_profile_id": "photoperiod_18_12",
        "initial_stage": "veg",
        "register_plants": True,
        "plant_count": 1,
    })
    state = service.store.load_state()
    readings = [
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "name": "pH", "value": 5.9, "unit": "pH", "quality": "valid", "age_seconds": 5},
        {"device_id": "i2c_1_64", "channel_id": "ec", "kind": "sensor", "name": "EC", "value": 2000.0, "unit": "µS/cm", "quality": "valid", "age_seconds": 5},
        {"device_id": "shelly_1", "channel_id": "temperature:0.tC", "kind": "sensor", "name": "Temp", "value": 25.0, "unit": "°C", "quality": "valid", "age_seconds": 5},
        {"device_id": "shelly_1", "channel_id": "humidity:0.rh", "kind": "sensor", "name": "RH", "value": 60.0, "unit": "%", "quality": "valid", "age_seconds": 5},
    ]
    # 12:00 Istanbul (09:00 UTC) -> inside 06:00 + 16h day window
    day_now = datetime(2026, 11, 25, 9, 0, tzinfo=timezone.utc)
    result = evaluate_targets(state, readings, day_now)
    assert result["photoperiod"]["is_day"] is True
    by_key = {m["key"]: m for m in result["metrics"]}
    assert by_key["ec"]["value"] == 2.0
    assert by_key["ec"]["unit"] == "mS/cm"
    assert by_key["ec"]["status"] == "ok"
    assert by_key["vpd"]["computed"] is True
    assert by_key["vpd"]["value"] == compute_vpd(25.0, 60.0)

    # Midnight wrap-around test: on_time 20:00, 12h -> 02:00 local is day
    state["automation"]["light_schedule"] = {"on_time": "20:00", "use_profile_photoperiod": False, "photoperiod_hours": 12}
    night_local = datetime(2026, 11, 24, 23, 0, tzinfo=timezone.utc)  # 02:00 Istanbul
    assert photoperiod_window(state, night_local)["is_day"] is True


def test_alarm_state_machine_hold_silence_and_resolve(tmp_path):
    service = _setup_service(tmp_path)
    service.start_cultivation({
        "plant_id": "cannabis",
        "growth_type": "photoperiod",
        "grow_profile_id": "photoperiod_18_12",
        "initial_stage": "veg",
        "register_plants": True,
        "plant_count": 1,
    })
    state = service.store.load_state()
    state["alarms"]["hold_seconds"] = 60
    high_ph = [{"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "name": "pH", "value": 7.8, "unit": "pH", "quality": "valid", "age_seconds": 5}]

    t0 = datetime(2026, 11, 25, 10, 0, 0, tzinfo=timezone.utc)
    changed, outgoing = evaluate_alarms(state, high_ph, now_utc=t0)
    assert changed is True and outgoing == []
    assert state["alarms"]["active"]["target:ph"]["status"] == "pending"

    t1 = t0 + timedelta(seconds=65)
    changed, outgoing = evaluate_alarms(state, high_ph, service.notifications, now_utc=t1)
    assert changed is True and len(outgoing) == 1
    assert state["alarms"]["active"]["target:ph"]["status"] == "triggered"
    assert any(e["type"] == "alarm" and e["data"]["state"] == "triggered" for e in state["events"])

    # Resolve when pH returns to normal
    ok_ph = [{"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "name": "pH", "value": 6.0, "unit": "pH", "quality": "valid", "age_seconds": 5}]
    changed, _ = evaluate_alarms(state, ok_ph, service.notifications, now_utc=t1 + timedelta(seconds=30))
    assert changed is True
    assert "target:ph" not in state["alarms"]["active"]
    assert any(e["type"] == "alarm" and e["data"]["state"] == "resolved" for e in state["events"])


def test_light_and_climate_automation_hysteresis_and_manual_override(tmp_path, monkeypatch):
    service = _setup_service(tmp_path)
    conn = service.connections.save({"type": "shelly", "name": "Shelly", "host": "192.0.2.50"})
    state = service.store.load_state()
    state["device_registry"]["devices"]["light_dev"] = {
        "id": "light_dev", "name": "LED", "adapter": "shelly", "connection_id": conn["id"], "role": "light_power", "status": "enrolled",
    }
    state["device_registry"]["devices"]["fan_dev"] = {
        "id": "fan_dev", "name": "Egzoz", "adapter": "shelly", "connection_id": conn["id"], "role": "switch", "status": "enrolled",
    }
    area_id = state["tracking"]["single_area_id"]
    state["tracking"]["areas"][area_id]["lights"] = [{"id": "l1", "model": "LED", "fixture_count": 1, "device_id": "light_dev"}]
    service.store.save_state(state)

    calls = []
    monkeypatch.setattr("growasist.automation.set_switch", lambda dev, c, ch, on: calls.append((dev["id"], ch, on)) or {"ok": True})
    monkeypatch.setattr(service.monitoring, "_poll_network", lambda dev: [])

    update_automation_config(service, {
        "engine_enabled": True,
        "lighting_enabled": True,
        "climate_enabled": True,
        "light_schedule": {"on_time": "06:00", "use_profile_photoperiod": False, "photoperiod_hours": 18, "manual_override_minutes": 15},
        "climate_rules": [{
            "id": "fan_rule", "name": "Egzoz Fanı", "enabled": True,
            "source_metric": "air_temperature", "mode": "above_on",
            "on_threshold": 28.0, "off_threshold": 25.0,
            "target_device_id": "fan_dev", "target_channel_id": "switch:0",
            "min_dwell_seconds": 10, "fail_safe": "off", "respect_photoperiod": "always",
        }],
    })

    readings = [
        {"device_id": "light_dev", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
        {"device_id": "fan_dev", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
        {"device_id": "env_1", "channel_id": "air_temperature", "kind": "sensor", "value": 29.0, "unit": "°C", "quality": "valid", "age_seconds": 5},
    ]
    now = datetime(2026, 11, 25, 9, 0, tzinfo=timezone.utc)  # 12:00 Istanbul (day)
    res = evaluate_automation(service, readings, now)
    assert res["switches_changed"] == 2
    assert ("light_dev", "switch:0", True) in calls
    assert ("fan_dev", "switch:0", True) in calls

    # Manual override blocks automation briefly on fan_dev
    calls.clear()
    record_manual_override(service, "fan_dev", "switch:0")
    readings[0]["value"] = True
    readings[1]["value"] = True
    readings[2]["value"] = 20.0  # Below off_threshold, but overridden
    res2 = evaluate_automation(service, readings, now + timedelta(minutes=1))
    assert res2["switches_changed"] == 0


def test_dosing_automation_interlocks_budget_and_estop(tmp_path, monkeypatch):
    service = _setup_service(tmp_path)
    state = service.store.load_state()
    records = state["nutrient_inventory"]["records"]
    ph_down_id = "ph_down" if "ph_down" in records else next(iter(records))
    records[ph_down_id].update({"category": "ph", "ph_direction": "down", "name": "pH Down"})
    state["hardware"]["device_assignments"] = [{
        "address": 0x40,
        "driver": "waveshare_motor_hat",
        "name": "Motor HAT",
        "channels": [{
            "id": "A", "name": "pH-", "fluid_id": ph_down_id,
            "calibration_status": "measured",
            "calibration": {"seconds": 10, "volume_ml": 10.0, "speed": 100, "flow_ml_s": 1.0},
            "pump": {},
        }],
    }]
    service.store.save_state(state)

    pumps_run = []
    monkeypatch.setattr("growasist.automation.I2CHardwareGateway.run_pump", lambda self, addr, ch, sec, spd: pumps_run.append((addr, ch, sec, spd)))

    update_automation_config(service, {
        "engine_enabled": True,
        "dosing_enabled": True,
        "dosing_config": {"target_source": "custom", "ph_min": 5.6, "ph_max": 6.2, "ec_min": 1.0, "ec_max": 2.0, "max_daily_nutrient_ml": 50, "max_daily_ph_ml": 5},
    })

    # Stale or test pH reading must NEVER dose
    test_readings = [{"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 7.5, "unit": "pH", "quality": "test", "age_seconds": 5}]
    assert evaluate_automation(service, test_readings)["dosed"] is False
    assert pumps_run == []

    # Valid high pH triggers bounded dose & mixing phase
    valid_readings = [{"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 7.2, "unit": "pH", "quality": "valid", "age_seconds": 5}]
    assert evaluate_automation(service, valid_readings)["dosed"] is True
    assert len(pumps_run) == 1
    after = service.store.load_state()
    assert after["automation"]["dosing_runtime"]["phase"] == "mixing"
    assert after["automation"]["dosing_runtime"]["daily_ph_ml"] > 0

    # Emergency stop disarms everything
    estop = emergency_stop(service)
    assert estop["emergency_stopped"] is True
    assert service.store.load_state()["engine_enabled"] is False
    with pytest.raises(ValueError, match="Acil durdurma"):
        update_automation_config(service, {"engine_enabled": True})


def test_telemetry_pruning_and_notification_secret_isolation(tmp_path):
    service = _setup_service(tmp_path)
    old_ts = (datetime.now(timezone.utc) - timedelta(days=120)).isoformat()
    new_ts = datetime.now(timezone.utc).isoformat()
    service.telemetry.record([
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 6.0, "unit": "pH", "quality": "valid", "observed_at": old_ts},
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 6.1, "unit": "pH", "quality": "valid", "observed_at": new_ts},
    ])
    deleted = service.telemetry.prune_old_samples(90)
    assert deleted == 1
    assert len(service.telemetry.history(hours=24)) == 1

    saved = service.save_notification({"type": "telegram", "name": "Telefon", "bot_token": "123:secret", "chat_id": "999"})
    assert saved["bot_token_configured"] is True
    assert "123:secret" not in str(saved)
    assert "123:secret" not in str(service.store.export_journal())


def test_rdwc_multipart_recipe_dual_ec_ph_lock_ro_dilution_and_auto_stage(tmp_path, monkeypatch):
    service = _setup_service(tmp_path)
    # Add Part A, Part B, and a Biostimulant to inventory
    service.update_nutrient_inventory({
        "products": [
            {"id": "sensi_grow_a", "name": "Sensi Grow A", "brand": "AN", "category": "base", "part": "A"},
            {"id": "sensi_grow_b", "name": "Sensi Grow B", "brand": "AN", "category": "base", "part": "B"},
            {"id": "b52_bio", "name": "B-52", "brand": "AN", "category": "biostimulant"},
        ]
    })

    # Create a custom RDWC profile with stage recipe and short germination_days for auto stage advance
    service.update_grow_profile({
        "profile_id": "rdwc_auto_master",
        "values": {
            "name": "RDWC Master",
            "stage_order": ["germination", "veg", "bloom"],
            "stages": {
                "germination": {
                    "enabled": True,
                    "planned_days": 5,
                    "photoperiod": 18,
                    "ec_min": 0.6,
                    "ec_max": 1.0,
                    "ph_min": 5.6,
                    "ph_max": 6.1,
                },
                "veg": {
                    "enabled": True,
                    "planned_days": 21,
                    "photoperiod": 18,
                    "ec_min": 1.4,
                    "ec_max": 1.8,
                    "ph_min": 5.7,
                    "ph_max": 6.1,
                    "nutrient_recipe": [
                        {"fluid_id": "sensi_grow_b", "ml_per_l": 2.0, "mode": "ec_proportional", "mix_order": 4},
                        {"fluid_id": "sensi_grow_a", "ml_per_l": 2.0, "mode": "ec_proportional", "mix_order": 3},
                        {"fluid_id": "b52_bio", "ml_per_l": 0.1, "mode": "daily_schedule", "mix_order": 6},
                    ],
                },
                "bloom": {"enabled": True, "planned_days": 56, "photoperiod": 12, "ec_min": 1.8, "ec_max": 2.2, "ph_min": 5.8, "ph_max": 6.2},
            },
        },
    })

    # Start cultivation 7 days ago in germination -> force_auto_stage should advance to 'veg'!
    start_dt = date(2026, 11, 18) if "date" in globals() else datetime(2026, 11, 18, tzinfo=timezone.utc).date()
    service.start_cultivation({
        "plant_id": "cannabis",
        "growth_type": "autoflower",
        "grow_profile_id": "rdwc_auto_master",
        "initial_stage": "germination",
        "start_date": start_dt.isoformat(),
        "register_plants": True,
        "plant_count": 4,
    })

    # Enroll EZO RTD + pH + 2x EC + 3 Motor HAT channels + RO solenoid switch
    conn = service.connections.save({"type": "shelly", "name": "RO Valve", "host": "192.0.2.88"})
    state = service.store.load_state()
    state["device_registry"]["devices"]["ro_valve"] = {
        "id": "ro_valve", "name": "RO Solenoid", "adapter": "shelly", "connection_id": conn["id"], "role": "switch", "status": "enrolled",
    }
    state["hardware"]["device_assignments"] = [
        {"address": 0x66, "driver": "atlas_rtd", "name": "EZO RTD"},
        {"address": 0x63, "driver": "atlas_ph", "name": "EZO PH"},
        {"address": 0x65, "driver": "atlas_ec", "name": "EZO EC 1"},
        {"address": 0x6B, "driver": "atlas_ec", "name": "EZO EC 2"},
        {
            "address": 0x40,
            "driver": "waveshare_motor_hat",
            "name": "HAT 1",
            "channels": [
                {
                    "id": "A", "name": "Grow A", "fluid_id": "sensi_grow_a",
                    "daily_limit_ml": 50.0, "bottle_capacity_ml": 1000.0, "bottle_remaining_ml": 500.0,
                    "calibration_status": "measured",
                    "calibration": {"seconds": 10, "volume_ml": 10.0, "speed": 100, "flow_ml_s": 1.0},
                    "pump": {},
                },
                {
                    "id": "B", "name": "Grow B", "fluid_id": "sensi_grow_b",
                    "daily_limit_ml": 50.0, "bottle_capacity_ml": 1000.0, "bottle_remaining_ml": 500.0,
                    "calibration_status": "measured",
                    "calibration": {"seconds": 10, "volume_ml": 10.0, "speed": 100, "flow_ml_s": 1.0},
                    "pump": {},
                },
            ],
        },
        {
            "address": 0x41,
            "driver": "waveshare_motor_hat",
            "name": "HAT 2",
            "channels": [
                {
                    "id": "A", "name": "B-52", "fluid_id": "b52_bio",
                    "daily_limit_ml": 50.0, "bottle_capacity_ml": 500.0, "bottle_remaining_ml": 250.0,
                    "calibration_status": "measured",
                    "calibration": {"seconds": 10, "volume_ml": 10.0, "speed": 100, "flow_ml_s": 1.0},
                    "pump": {},
                },
                {
                    "id": "B", "name": "pH Down", "fluid_id": "ph_down",
                    "daily_limit_ml": 20.0, "bottle_capacity_ml": 500.0, "bottle_remaining_ml": 200.0,
                    "calibration_status": "measured",
                    "calibration": {"seconds": 10, "volume_ml": 10.0, "speed": 100, "flow_ml_s": 1.0},
                    "pump": {},
                },
            ],
        },
        {
            "address": 0x42,
            "driver": "waveshare_motor_hat",
            "name": "HAT 3",
            "channels": [
                {
                    "id": "A", "name": "pH Up", "fluid_id": "ph_up",
                    "daily_limit_ml": 20.0,
                    "calibration_status": "measured",
                    "calibration": {"seconds": 10, "volume_ml": 10.0, "speed": 100, "flow_ml_s": 1.0},
                    "pump": {},
                },
                {"id": "B", "name": "Boş", "fluid_id": "unassigned", "calibration_status": "unverified", "calibration": None, "pump": {}},
            ],
        },
    ]
    service.store.save_state(state)

    # Link RTD temperature compensation to pH/EC probes
    rtd_res = service.link_rtd_compensation({"enabled": True})
    assert rtd_res["enabled"] is True and rtd_res["updated_probes"] == 3 and rtd_res["rtd_device_id"] == "i2c_1_66"

    pumps_run = []
    switches_run = []
    monkeypatch.setattr("growasist.automation.I2CHardwareGateway.run_pump", lambda self, addr, ch, sec, spd: pumps_run.append((addr, ch, sec)))
    monkeypatch.setattr("growasist.automation.set_switch", lambda dev, c, ch, on: switches_run.append((dev["id"], ch, on)) or {"ok": True})
    monkeypatch.setattr(service.monitoring, "_poll_network", lambda dev: [])

    update_automation_config(service, {
        "engine_enabled": True,
        "dosing_enabled": True,
        "dosing_config": {
            "target_source": "profile",
            "max_daily_nutrient_ml": 100,
            "max_daily_ph_ml": 20,
            "force_auto_stage": True,
            "ph_lock_hours": 12,
            "max_ec_probe_drift": 0.30,
            "inter_pump_delay_seconds": 0.0,
            "ro_enabled": True,
            "ro_device_id": "ro_valve",
            "ro_channel_id": "switch:0",
            "ro_ec_deadband": 0.15,
        },
    })

    t0 = datetime(2026, 11, 25, 9, 0, tzinfo=timezone.utc)  # Day 8 -> advances germination(5d) -> veg!

    # 1) Dual-EC drift > 0.30 mS/cm MUST lock out dosing (while still advancing stage)
    drift_readings = [
        {"device_id": "i2c_1_65", "channel_id": "ec", "kind": "sensor", "value": 1.00, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_6b", "channel_id": "ec", "kind": "sensor", "value": 1.55, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 5.9, "unit": "pH", "quality": "valid", "age_seconds": 3},
        {"device_id": "ro_valve", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
    ]
    res_drift = evaluate_automation(service, drift_readings, t0)
    assert res_drift["dosed"] is False
    assert service.store.load_state()["active_stage"] == "veg"

    # 2) Agreeing Dual-EC below veg ec_min (1.0 < 1.4) triggers multi-part Grow A then Grow B in mix_order (3 -> 4)!
    low_ec_readings = [
        {"device_id": "i2c_1_65", "channel_id": "ec", "kind": "sensor", "value": 1.00, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_6b", "channel_id": "ec", "kind": "sensor", "value": 1.04, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 5.9, "unit": "pH", "quality": "valid", "age_seconds": 3},
        {"device_id": "ro_valve", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
    ]
    res_mp = evaluate_automation(service, low_ec_readings, t0 + timedelta(minutes=1))
    assert res_mp["dosed"] is True
    assert [(a, c) for a, c, _ in pumps_run] == [(0x40, "A"), (0x40, "B")]
    st_after = service.store.load_state()
    hat0_chs = {c["id"]: c for c in st_after["hardware"]["device_assignments"][4]["channels"]}
    assert hat0_chs["A"]["bottle_remaining_ml"] < 500.0
    assert hat0_chs["B"]["bottle_remaining_ml"] < 500.0

    # 3) After mixing + nutrient_interval, when EC is inside [1.4, 1.8], scheduled non-EC B-52 doses!
    pumps_run.clear()
    ok_ec_readings = [
        {"device_id": "i2c_1_65", "channel_id": "ec", "kind": "sensor", "value": 1.55, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_6b", "channel_id": "ec", "kind": "sensor", "value": 1.57, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 5.9, "unit": "pH", "quality": "valid", "age_seconds": 3},
        {"device_id": "ro_valve", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
    ]
    res_sup = evaluate_automation(service, ok_ec_readings, t0 + timedelta(hours=7))
    assert res_sup["dosed"] is True
    assert [(a, c) for a, c, _ in pumps_run] == [(0x41, "A")]

    # 4) High EC (> 1.8 + 0.15 = 1.95) opens RO dilution switch
    high_ec_readings = [
        {"device_id": "i2c_1_65", "channel_id": "ec", "kind": "sensor", "value": 2.15, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_6b", "channel_id": "ec", "kind": "sensor", "value": 2.18, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 5.9, "unit": "pH", "quality": "valid", "age_seconds": 3},
        {"device_id": "ro_valve", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
    ]
    res_ro = evaluate_automation(service, high_ec_readings, t0 + timedelta(hours=8))
    assert res_ro["switches_changed"] == 1
    assert ("ro_valve", "switch:0", True) in switches_run

    # 5) pH Ping-Pong lock: high pH doses ph_down, then sudden low pH within 12h is blocked from dosing ph_up!
    pumps_run.clear()
    ph_high = [
        {"device_id": "i2c_1_65", "channel_id": "ec", "kind": "sensor", "value": 1.60, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_6b", "channel_id": "ec", "kind": "sensor", "value": 1.60, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 6.60, "unit": "pH", "quality": "valid", "age_seconds": 3},
        {"device_id": "ro_valve", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
    ]
    assert evaluate_automation(service, ph_high, t0 + timedelta(hours=9))["dosed"] is True
    assert [(a, c) for a, c, _ in pumps_run] == [(0x41, "B")]  # pH Down

    pumps_run.clear()
    ph_low_soon = [
        {"device_id": "i2c_1_65", "channel_id": "ec", "kind": "sensor", "value": 1.60, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_6b", "channel_id": "ec", "kind": "sensor", "value": 1.60, "unit": "mS/cm", "quality": "valid", "age_seconds": 3},
        {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "value": 5.20, "unit": "pH", "quality": "valid", "age_seconds": 3},
        {"device_id": "ro_valve", "channel_id": "switch:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"},
    ]
    assert evaluate_automation(service, ph_low_soon, t0 + timedelta(hours=10))["dosed"] is False
    assert pumps_run == []
    assert "pH salınım kilidi" in service.store.load_state()["automation"]["dosing_runtime"]["last_decision"]


def test_master_profile_linear_ramp_dimmer_and_climate_setpoints(tmp_path, monkeypatch):
    from custom_components.hydroponic_system.grow_profile_catalog import grow_profile_plan
    from growasist.targets import active_stage_targets

    service = _setup_service(tmp_path)
    service.update_grow_profile({
        "profile_id": "grand_master_test",
        "values": {
            "name": "Grand Master Test",
            "profile_type": "photoperiod",
            "target_method": "RDWC",
            "automation_policy": {
                "auto_stage_advance": False,
                "ec_ramp_mode": "linear_ramp",
                "auto_dimmer_control": True,
                "sunrise_sunset_minutes": 30,
                "auto_climate_setpoints": True,
            },
            "stage_order": ["early_veg", "veg", "flush"],
            "stages": {
                "early_veg": {
                    "enabled": True,
                    "label": "Erken Veg",
                    "planned_days": 10,
                    "photoperiod": 18,
                    "light_intensity": 50,
                    "ppfd_target": 400,
                    "day_temperature": 25.0,
                    "night_temperature": 21.0,
                    "humidity": 65,
                    "vpd": 1.0,
                    "ph_min": 5.6,
                    "ph_max": 6.0,
                    "ec_min": 1.0,
                    "ec_max": 1.4,
                },
                "veg": {
                    "enabled": True,
                    "label": "Ana Veg",
                    "planned_days": 10,
                    "photoperiod": 18,
                    "light_intensity": 80,
                    "ppfd_target": 650,
                    "day_temperature": 24.0,
                    "night_temperature": 19.0,
                    "humidity": 55,
                    "vpd": 1.2,
                    "ph_min": 5.7,
                    "ph_max": 6.1,
                    "ec_min": 1.6,
                    "ec_max": 2.0,
                },
                "flush": {
                    "enabled": True,
                    "label": "Flush",
                    "planned_days": 7,
                    "photoperiod": 12,
                    "light_intensity": 70,
                    "day_temperature": 21.0,
                    "night_temperature": 17.5,
                    "humidity": 45,
                    "vpd": 1.35,
                    "ph_min": 5.8,
                    "ph_max": 6.2,
                    "ec_min": 0.0,
                    "ec_max": 0.3,
                },
            },
        },
    })

    state0 = service.store.load_state()
    prof_rec = state0["grow_profiles"]["records"]["grand_master_test"]
    plan = grow_profile_plan(prof_rec)
    # Omitted fallback stages (germination, bloom, harvest) must stay disabled
    assert [p["stage"] for p in plan] == ["early_veg", "veg", "flush"]
    assert sum(p["planned_days"] for p in plan) == 27

    service.start_cultivation({
        "name": "Master Run",
        "plant_species": "Cannabis",
        "growth_type": "photoperiod",
        "grow_profile_id": "grand_master_test",
        "start_date": "2026-11-10",
    })

    # Enroll LED dimmer (shelly), AC (acfreedom), and Humidifier (dreo)
    state = service.store.load_state()
    area_id = state["tracking"]["single_area_id"]
    state["tracking"]["areas"][area_id]["timezone"] = "UTC"
    state["tracking"]["areas"][area_id]["lights"] = [{"id": "l1", "name": "Quantum LED", "device_id": "led_dim"}]
    state["device_registry"]["devices"] = {
        "led_dim": {"id": "led_dim", "name": "Quantum LED", "adapter": "shelly", "connection_id": "c_led", "status": "enrolled"},
        "ac_unit": {"id": "ac_unit", "name": "Baymak Klima", "adapter": "acfreedom", "connection_id": "c_ac", "status": "enrolled"},
        "hum_unit": {"id": "hum_unit", "name": "Dreo Nemlendirici", "adapter": "dreo", "connection_id": "c_hum", "status": "enrolled"},
    }
    service.store.save_state(state)

    # Halfway through early_veg (Day 5 of 10 -> frac = 0.5):
    # EC ramps halfway from [1.0, 1.4] -> [1.6, 2.0] => [1.3, 1.7]
    # Light intensity ramps halfway from 50 -> 80 => 65%
    # Day temp ramps halfway from 25.0 -> 24.0 => 24.5°C, Humidity 65 -> 55 => 60%
    t_sunrise = datetime(2026, 11, 15, 6, 15, tzinfo=timezone.utc)  # 15m into 30m sunrise ramp (on_time=06:00)
    st_mid = active_stage_targets(service.store.load_state(), t_sunrise)
    assert st_mid["ec_min"] == 1.3
    assert st_mid["ec_max"] == 1.7
    assert st_mid["light_intensity"] == 65
    assert st_mid["day_temperature"] == 24.5
    assert st_mid["humidity"] == 60.0

    controls_sent = []
    monkeypatch.setattr(service.connections, "get", lambda cid: {"id": cid})
    monkeypatch.setattr("growasist.automation.set_control", lambda dev, conn, vals: controls_sent.append((dev["id"], vals)))
    monkeypatch.setattr("growasist.automation.set_switch", lambda dev, conn, ch, val: None)
    monkeypatch.setattr(service.monitoring, "_poll_network", lambda dev: [])

    update_automation_config(service, {
        "engine_enabled": True,
        "lighting_enabled": True,
        "climate_enabled": True,
        "light_schedule": {"on_time": "06:00", "use_profile_photoperiod": True, "photoperiod_hours": 18, "manual_override_minutes": 15},
    })

    readings_sunrise = [
        {"device_id": "led_dim", "channel_id": "light:0", "kind": "switch", "controllable": True, "value": True, "quality": "valid"},
        {"device_id": "led_dim", "channel_id": "light:0:brightness", "kind": "sensor", "value": 100, "quality": "valid"},
        {"device_id": "ac_unit", "channel_id": "target_temperature", "kind": "sensor", "value": 22.0, "quality": "valid"},
        {"device_id": "hum_unit", "channel_id": "target_humidity", "kind": "sensor", "value": 50, "quality": "valid"},
    ]
    evaluate_automation(service, readings_sunrise, t_sunrise)
    sent_map = dict(controls_sent)
    # 15m into 30m sunrise from floor 15% to 65% => 40%
    assert sent_map["led_dim"]["brightness"] == 40
    assert sent_map["ac_unit"]["target_temperature"] == 24.5
    assert sent_map["hum_unit"]["target_humidity"] == 60

    # Nighttime (01:00 UTC on Nov 16 -> Day 6 -> night_temp = 21.0 + (19.0 - 21.0)*0.6 = 19.8°C)
    controls_sent.clear()
    t_night = datetime(2026, 11, 16, 1, 0, tzinfo=timezone.utc)
    evaluate_automation(service, readings_sunrise, t_night)
    night_map = dict(controls_sent)
    assert night_map["ac_unit"]["target_temperature"] == 19.8


def test_multi_shelly_light_autodiscovery_and_engine_sync(tmp_path, monkeypatch):
    service = _setup_service(tmp_path)
    service.start_cultivation({
        "name": "Multi Light Run",
        "plant_species": "Cannabis",
        "growth_type": "photoperiod",
        "grow_profile_id": "photoperiod_18_12",
        "initial_stage": "veg",
        "start_date": "2026-11-20",
    })

    # Area light has empty device_id (just like default setup), while 4 Shelly lights are enrolled
    state = service.store.load_state()
    area_id = state["tracking"]["single_area_id"]
    state["tracking"]["areas"][area_id]["lights"] = [{"id": "l0", "model": "LM301h", "device_id": ""}]
    state["device_registry"]["devices"] = {
        f"shelly_light_{i}": {
            "id": f"shelly_light_{i}",
            "name": f"Shelly Işık {i}",
            "adapter": "shelly",
            "connection_id": "c_shelly",
            "status": "enrolled",
        }
        for i in range(1, 5)
    }
    service.store.save_state(state)

    switched = []
    dimmed = []
    monkeypatch.setattr(service.connections, "get", lambda cid: {"id": cid})
    monkeypatch.setattr("growasist.automation.set_switch", lambda dev, conn, ch, val: switched.append((dev["id"], ch, val)))
    monkeypatch.setattr("growasist.automation.set_control", lambda dev, conn, vals: dimmed.append((dev["id"], vals)))
    monkeypatch.setattr(service.monitoring, "_poll_network", lambda dev: [])

    # Toggling lighting_enabled=True without explicit engine_enabled automatically arms engine_enabled!
    cfg = update_automation_config(service, {"lighting_enabled": True})
    assert cfg["engine_enabled"] is True

    readings = []
    for i in range(1, 5):
        readings.append({"device_id": f"shelly_light_{i}", "channel_id": "light:0", "kind": "switch", "controllable": True, "value": False, "quality": "valid"})
        readings.append({"device_id": f"shelly_light_{i}", "channel_id": "light:0.brightness", "kind": "sensor", "value": 3, "quality": "valid"})

    t_day = datetime(2026, 11, 25, 9, 0, tzinfo=timezone.utc)  # 12:00 Istanbul -> day
    evaluate_automation(service, readings, t_day)
    assert len(switched) == 4
    assert len(dimmed) == 4
    assert {d[0] for d in dimmed} == {"shelly_light_1", "shelly_light_2", "shelly_light_3", "shelly_light_4"}



