"""Probe placement must not turn board responses or bench tests into grow data."""
from datetime import datetime, timedelta, timezone

import pytest

from growasist.probe_setup import apply_setup
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.telemetry import utc_now


@pytest.fixture
def app(tmp_path):
    service = GrowAsistService(GrowAsistStore(tmp_path / "growasist.db"))
    service.update_hardware({"device_assignments": [
        {"address": 99, "driver": "atlas_ph", "name": "pH"},
        {"address": 102, "driver": "atlas_rtd", "name": "Sıcaklık"},
    ]})
    return service


def sample(**changes):
    return {"device_id": "i2c_1_63", "channel_id": "ph", "kind": "sensor", "quality": "valid",
            "value": 6.7, "unit": "pH", "observed_at": utc_now(),
            "metadata": {"probe_state": "unknown", "calibration_state": "uncalibrated",
                         "raw_response": "6.700", "transport_state": "responding"}, **changes}


def report(app, status):
    return app.save_probe_setup({"device_id": "i2c_1_63", "status": status})


@pytest.mark.parametrize("status", ["disconnected", "idle"])
def test_operator_report_suppresses_plausible_numbers_without_claiming_detection(app, status):
    report(app, status)
    reading = apply_setup(sample(), app.store.load_state())
    assert reading["quality"] == "not_ready" and reading["value"] is None
    assert reading["metadata"]["raw_value"] == 6.7
    assert reading["metadata"]["probe_state"] == "unknown"
    assert reading["metadata"]["operator_setup"]["source"] == "user"
    app.telemetry.record([reading])
    assert app.telemetry.latest()[0]["value"] is None


@pytest.mark.parametrize("status", ["test", "measuring", "unknown"])
@pytest.mark.parametrize("quality", ["invalid", "suspect", "unavailable", "stale"])
def test_reports_never_upgrade_instrument_faults_or_stale_values(app, status, quality):
    report(app, status)
    reading = apply_setup(sample(quality=quality, value=None, error="instrument fault"), app.store.load_state())
    assert reading["quality"] == quality and reading["value"] is None
    assert reading["error"] == "instrument fault"
    assert reading["metadata"]["calibration_state"] == "uncalibrated"


def test_bench_samples_keep_numbers_but_never_join_area_cycle_or_daily_average(app, monkeypatch):
    environment = app.tracking.upsert_circuit({"name": "RDWC", "working_volume_l": 125})
    app.save_channel_binding({"device_id": "i2c_1_63", "circuit_id": environment["id"]})
    report(app, "test")
    monkeypatch.setattr("growasist.monitoring.I2CHardwareGateway.read_devices", lambda *args: [sample()])
    app.monitoring.poll_once()
    row = app.latest_readings()[0]
    assert row["quality"] == "test" and row["value"] == 6.7
    assert all(not row[key] for key in ("circuit_id", "environment_id", "area_id", "cultivation_id"))
    day = datetime.now(timezone.utc).date().isoformat()
    general = app.telemetry.daily_summary(day, timezone_name="UTC")
    assert all(metric["mean"] is None and metric["valid_samples"] == 0 for metric in general["metrics"])
    assert app.telemetry.daily_summary(day, timezone_name="UTC", circuit_id=environment["id"])["metrics"] == []
    assert app.telemetry.history()[0]["quality"] == "test"
    assert app.store.load_state()["channel_bindings"]["i2c_1_63"]["circuit_id"] == environment["id"]


def test_changed_setup_waits_for_new_measurement_and_preserves_history(app):
    app.telemetry.record([sample()])
    old = app.telemetry.history()
    report(app, "disconnected")
    assert app.bootstrap()["telemetry"][0]["value"] is None
    report(app, "measuring")
    assert app.latest_readings()[0]["quality"] == "not_ready"
    assert app.telemetry.history() == old
    app.telemetry.record([apply_setup(sample(), app.store.load_state())])
    assert app.latest_readings()[0]["quality"] == "valid"


def test_setup_edited_during_poll_is_used_before_storage(app, monkeypatch):
    def read(*args):
        reading = sample()
        report(app, "disconnected")
        return [reading]
    monkeypatch.setattr("growasist.monitoring.I2CHardwareGateway.read_devices", read)
    app.monitoring.poll_once()
    assert app.telemetry.history()[0]["quality"] == "not_ready"


def test_bench_reading_expires_and_cannot_be_relabelled_as_production(app):
    report(app, "test")
    row = apply_setup(sample(), app.store.load_state())
    row["observed_at"] = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    app.telemetry.record([row])
    assert app.latest_readings()[0]["quality"] == "stale"
    report(app, "measuring")
    assert app.latest_readings()[0]["quality"] == "stale"


def test_persistence_backup_and_append_only_report_history(app, tmp_path):
    first = report(app, "test")
    count = len(app.store.load_state()["events"])
    assert report(app, "test") == first
    assert len(app.store.load_state()["events"]) == count
    report(app, "measuring")
    restored = GrowAsistService(GrowAsistStore(app.store.backup(tmp_path / "backup.db")))
    assert restored.bootstrap()["probe_setups"]["i2c_1_63"]["status"] == "measuring"
    events = restored.store.export_journal()["events"]
    assert [e["data"]["setup"]["status"] for e in events if e["type"] == "probe_setup_changed"] == ["test", "measuring"]
    assert all(not e["cultivation_id"] for e in events if e["type"] == "probe_setup_changed")


def test_removed_or_replaced_board_does_not_inherit_old_setup(app):
    report(app, "measuring")
    app.remove_i2c_device({"address": 99})
    assert "i2c_1_63" not in app.store.load_state()["probe_setups"]
    app.update_hardware({"device_assignments": [{"address": 99, "driver": "atlas_ec", "name": "EC"}]})
    assert app.bootstrap()["probe_setups"]["i2c_1_63"] == {}


@pytest.mark.parametrize("payload", [{"device_id": "other", "status": "test"},
                                    {"device_id": "i2c_1_63", "status": "calibrated"}])
def test_unknown_devices_and_fabricated_calibration_rejected(app, payload):
    before = app.store.health()["revision_count"]
    with pytest.raises(ValueError):
        app.save_probe_setup(payload)
    assert app.store.health()["revision_count"] == before
