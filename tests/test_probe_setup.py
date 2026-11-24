"""Retired operator reports cannot override new readings or rewrite history."""
from datetime import datetime, timedelta, timezone

import pytest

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


def legacy_report(app, status):
    state = app.store.load_state()
    state['probe_setups'] = {'i2c_1_63': {'device_id': 'i2c_1_63', 'driver': 'atlas_ph',
        'status': status, 'source': 'user', 'updated_at': utc_now()}}
    app.store.save_state(state)
    return state['probe_setups']


@pytest.mark.parametrize('status', ['test', 'disconnected', 'idle', 'measuring', 'unknown'])
def test_legacy_modes_cannot_mask_new_values_or_detach_their_environment(app, monkeypatch, status):
    area = app.tracking.upsert_area({'area_id': 'main', 'name': 'GrowRoom',
        'environment': {'name': 'RDWC'}, 'select_after_save': True})
    environment_id = area['selected_environment_id']
    app.save_channel_binding({'device_id': 'i2c_1_63', 'circuit_id': environment_id})
    reports = legacy_report(app, status)
    before = app.store.load_state()
    monkeypatch.setattr('growasist.monitoring.I2CHardwareGateway.read_devices', lambda *args: [sample()])
    app.monitoring.poll_once()
    row = app.latest_readings()[0]
    assert row['quality'] == 'valid' and row['value'] == 6.7
    assert row['circuit_id'] == row['environment_id'] == environment_id
    assert row['area_id'] == 'main'
    assert row['metadata']['calibration_state'] == 'uncalibrated'
    assert 'operator_setup' not in row['metadata']
    assert app.bootstrap()['telemetry'][0]['quality'] == 'valid'
    after = app.store.load_state()
    for key in ['hardware', 'events', 'probe_setups', 'channel_bindings']:
        assert after[key] == before[key]
    assert after['probe_setups'] == reports
    summary = app.telemetry.daily_summary(datetime.now(timezone.utc).date().isoformat(),
        circuit_id=environment_id, timezone_name='UTC')
    assert summary['metrics'][0]['valid_samples'] == 1
    assert summary['metrics'][0]['mean'] == 6.7


@pytest.mark.parametrize('status', ['test', 'disconnected', 'measuring'])
@pytest.mark.parametrize('quality', ['invalid', 'suspect', 'unavailable', 'stale'])
def test_driver_faults_and_missing_values_are_preserved(app, monkeypatch, status, quality):
    legacy_report(app, status)
    monkeypatch.setattr('growasist.monitoring.I2CHardwareGateway.read_devices',
        lambda *args: [sample(quality=quality, value=None, error='instrument fault')])
    app.monitoring.poll_once()
    row = app.latest_readings()[0]
    assert row['quality'] == quality and row['value'] is None
    assert row['error'] == 'instrument fault'


def test_archived_readings_are_never_reclassified_and_expire_normally(app, monkeypatch, tmp_path):
    reports = legacy_report(app, 'test')
    old = (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat()
    app.telemetry.record([sample(quality='test', observed_at=old,
        error='Deneme kabı; yetiştirme ortalamalarına katılmaz',
        metadata={'operator_setup': reports['i2c_1_63']})])
    archived = app.telemetry.history()
    assert app.latest_readings()[0]['quality'] == 'stale'
    day = datetime.now(timezone.utc).date().isoformat()
    summary = app.telemetry.daily_summary(day, timezone_name='UTC')
    assert all(m['valid_samples'] == 0 and m['mean'] is None for m in summary['metrics'])
    monkeypatch.setattr('growasist.monitoring.I2CHardwareGateway.read_devices', lambda *args: [sample()])
    app.monitoring.poll_once()
    assert app.latest_readings()[0]['quality'] == 'valid'
    assert app.telemetry.history()[0] == archived[0]
    restored = GrowAsistService(GrowAsistStore(app.store.backup(tmp_path / 'backup.db')))
    assert restored.telemetry.history()[0] == archived[0]
    assert restored.store.load_state()['probe_setups'] == reports


def test_old_browser_cannot_reenable_manual_measurement_modes(app):
    before = app.store.health()['revision_count']
    with pytest.raises(ValueError, match='kaldırıldı'):
        app.save_probe_setup({'device_id': 'i2c_1_63', 'status': 'test'})
    assert app.store.health()['revision_count'] == before
