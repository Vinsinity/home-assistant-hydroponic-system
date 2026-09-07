"""Cross-layer tests for durable readings, plant media and real API boundaries."""

import base64
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path

import pytest

from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.telemetry import TelemetryStore


def service_at(tmp_path):
    return GrowAsistService(GrowAsistStore(tmp_path / "growasist.db"))


def start_grow(service):
    return service.start_cultivation({
        "cultivation_id": "grow_a", "name": "Marul denemesi", "plant_id": "lettuce",
        "grow_profile_id": "extended_fruiting", "start_date": datetime.now().date().isoformat(),
        "plant_count": 1, "growing_method": "RDWC", "growing_medium": "Expanded clay",
    })


def test_telemetry_never_amplifies_journal_revisions(tmp_path):
    service = service_at(tmp_path)
    before = service.store.health()["revision_count"]
    service.telemetry.record([{"device_id": "rtd", "channel_id": "temperature", "value": 22.4, "unit": "°C"} for _ in range(30)])
    assert service.store.health()["revision_count"] == before
    assert len(service.telemetry.history(device_id="rtd")) == 30
    backup = service.store.backup(tmp_path / "copied.db")
    assert TelemetryStore(backup).latest()[0]["value"] == 22.4


def test_invalid_and_stale_values_cannot_be_presented_as_live(tmp_path):
    telemetry = TelemetryStore(tmp_path / "samples.db")
    old = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    telemetry.record([
        {"device_id": "ph", "channel_id": "ph", "value": 6.1, "observed_at": old},
        {"device_id": "rtd", "channel_id": "temperature", "value": -1023, "quality": "invalid", "error": "Prob yok"},
        {"device_id": "ec", "channel_id": "ec", "value": float("nan")},
    ])
    rows = {item["device_id"]: item for item in telemetry.latest()}
    assert rows["ph"]["quality"] == "stale" and rows["ph"]["value"] is None
    assert rows["rtd"]["value"] is None and rows["rtd"]["quality"] == "invalid"
    assert rows["ec"]["value"] is None
    assert telemetry.latest(device_ids=set()) == []


def test_daily_average_preserves_real_time_and_outage_gap(tmp_path):
    telemetry = TelemetryStore(tmp_path / "samples.db")
    yesterday = datetime.now(timezone.utc).date() - timedelta(days=1)
    beginning = datetime.combine(yesterday, datetime.min.time(), timezone.utc)
    readings = []
    for minute, value in [(0, 10), (1, 20), (60, 30)]:
        readings.append({"device_id": "water", "channel_id": "temperature", "unit": "°C",
                         "value": value, "observed_at": (beginning + timedelta(minutes=minute)).isoformat(),
                         "stale_after_seconds": 60, "circuit_id": "reservoir"})
    telemetry.record(readings)
    summary = telemetry.daily_summary(yesterday.isoformat(), timezone_name="UTC", circuit_id="reservoir")
    metric = summary["metrics"][0]
    assert metric["mean"] == 20
    assert metric["covered_seconds"] == 180
    assert metric["coverage_percent"] < 1


def test_connection_secrets_never_enter_bootstrap_or_state(tmp_path):
    service = service_at(tmp_path)
    saved = service.save_connection({"type": "home_assistant", "url": "http://localhost:8123",
                                     "token": "private-example-token", "name": "Ev"})
    serialized = json.dumps(service.bootstrap())
    assert "private-example-token" not in serialized
    assert saved["token_configured"] is True
    assert "private-example-token" not in json.dumps(service.store.load_state())
    assert service.store.database_path.stat().st_mode & 0o077 == 0
    service.save_connection({"id": saved["id"], "token": "", "name": "Yeni ad"})
    assert service.connections.get(saved["id"])["token"] == "private-example-token"
    with pytest.raises(ValueError):
        service.save_connection({"type": "home_assistant", "url": "http://user:password@localhost"})


def test_connection_enrolment_uses_server_discovery_not_client_claims(tmp_path, monkeypatch):
    service = service_at(tmp_path)
    connection = service.save_connection({"type": "home_assistant", "url": "http://localhost", "token": "secret"})
    monkeypatch.setattr("growasist.iot.list_devices", lambda c: [
        {"id": "sensor.water", "entity_id": "sensor.water", "name": "Su", "kind": "sensor"},
    ])
    found = service.discover_connection({"connection_id": connection["id"]})
    with pytest.raises(ValueError):
        service.enroll_connection_devices({"connection_id": connection["id"], "device_ids": ["switch.guessed"]})
    device_id = found["devices"][0]["id"]
    service.enroll_connection_devices({"connection_id": connection["id"], "device_ids": [device_id]})
    assert service.store.load_state()["device_registry"]["devices"][device_id]["entity_id"] == "sensor.water"


def test_switch_requires_live_capability_and_explicit_confirmation(tmp_path, monkeypatch):
    service = service_at(tmp_path)
    connection = service.save_connection({"type": "shelly", "host": "localhost"})
    state = service.store.load_state()
    state["device_registry"]["devices"]["relay"] = {"id": "relay", "connection_id": connection["id"]}
    service.store.save_state(state)
    calls = []
    monkeypatch.setattr("growasist.iot.set_switch", lambda *args: calls.append(args) or {"ok": True})
    for confirmed in [False, True]:
        with pytest.raises(ValueError):
            service.switch_device({"device_id": "relay", "channel_id": "switch:0", "on": True, "confirmed": confirmed})
    assert not calls
    service.telemetry.record([{"device_id": "relay", "channel_id": "switch:0", "kind": "switch",
                              "value": False, "controllable": True}])
    monkeypatch.setattr(service.monitoring, "_poll_network", lambda d: [])
    service.switch_device({"device_id": "relay", "channel_id": "switch:0", "on": True, "confirmed": True})
    assert len(calls) == 1


def test_photo_is_private_file_and_survives_a_new_cultivation(tmp_path):
    service = service_at(tmp_path)
    grow = start_grow(service)
    png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr8sAAAAASUVORK5CYII=")
    photo = service.upload_photo({"cultivation_id": grow["id"], "data": base64.b64encode(png).decode(), "note": "İlk gün"})
    assert "filename" not in photo
    assert service.media.read(photo["id"]) == (png, "image/png")
    assert service.store.load_state()["events"][-1]["type"] == "media_attachment"
    assert not any("data" in entry and isinstance(entry["data"], str) for entry in service.store.load_state()["events"])
    service.finish_cultivation({})
    assert service.cultivation_detail(grow["id"])["media"][0]["id"] == photo["id"]
    service.append_journal_event({"cultivation_id": grow["id"], "type": "user_note", "note": "Sonradan gözlem"})
    assert service.cultivation_detail(grow["id"])["events"][-1]["note"] == "Sonradan gözlem"
    with pytest.raises(ValueError):
        service.media.read("../growasist.db")


def test_sample_binding_keeps_shared_reservoir_scope(tmp_path):
    service = service_at(tmp_path)
    grow = start_grow(service)
    circuit = service.tracking_operation("upsert_circuit", {"name": "RDWC", "working_volume_l": 40, "timezone": "Europe/Istanbul"})
    service.tracking_operation("upsert_plant", {"label": "A1", "cultivation_id": grow["id"], "circuit_id": circuit["id"], "slot": "1"})
    state = service.store.load_state()
    state["device_registry"]["devices"]["water"] = {"id": "water"}
    service.store.save_state(state)
    service.save_channel_binding({"device_id": "water", "channel_id": "ph", "circuit_id": circuit["id"]})
    sample = service.monitoring._context({"device_id": "water", "channel_id": "ph", "value": 6.0}, service.store.load_state(), 30)
    assert sample["circuit_id"] == circuit["id"]
    assert sample["cultivation_id"] == grow["id"]


def test_photo_uses_historical_placement_not_current_bucket(tmp_path):
    service = service_at(tmp_path)
    grow = start_grow(service)
    first = service.tracking_operation("upsert_circuit", {"name": "Birinci devre", "working_volume_l": 40})
    second = service.tracking_operation("upsert_circuit", {"name": "İkinci devre", "working_volume_l": 40})
    plant = service.tracking_operation("upsert_plant", {
        "label": "A1", "cultivation_id": grow["id"], "circuit_id": first["id"], "slot": "1",
    })
    occurred_at = datetime.now(timezone.utc).isoformat()
    service.tracking_operation("move_plant", {"plant_id": plant["id"], "circuit_id": second["id"], "slot": "2"})
    payload = {"cultivation_id": grow["id"], "plant_id": plant["id"], "occurred_at": occurred_at,
               "data": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr8sAAAAASUVORK5CYII="}
    photo = service.upload_photo(payload)
    assert photo["circuit_id"] == first["id"]
    with pytest.raises(ValueError, match="o tarihteki"):
        service.upload_photo({**payload, "circuit_id": second["id"]})


def test_general_hardware_form_cannot_manufacture_measured_calibration(tmp_path):
    service = service_at(tmp_path)
    hardware = service.update_hardware({"device_assignments": [{
        "address": 64, "driver": "waveshare_motor_hat", "name": "Motor kartı",
        "channels": [{"id": "A", "calibration_status": "measured", "calibration": {
            "seconds": 10, "volume_ml": 4, "speed": 100,
        }}],
    }]})
    assert hardware["device_assignments"][0]["channels"][0]["calibration_status"] == "configured"
