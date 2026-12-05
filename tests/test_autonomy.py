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
