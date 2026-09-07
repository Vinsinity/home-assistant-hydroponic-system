"""Human-review regressions: independent plants, retained environment, honest reads."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import ipaddress

import pytest

from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.monitoring import MonitoringWorker
from growasist.discovery import NetworkDiscovery, _tplink_candidate
from growasist.probe_diagnostics import interpret
from test_atlas_capabilities import read


def service(tmp_path):
    return GrowAsistService(GrowAsistStore(tmp_path / 'review.db'))


def start(app, **values):
    return app.start_cultivation({'plant_id': 'tomato', 'grow_profile_id': 'extended_fruiting', **values})


def test_selected_environment_survives_restart_and_two_cycles(tmp_path):
    app = service(tmp_path)
    plant = app.tracking.upsert_plant({'label': 'Independent', 'species': 'Tomato'})
    assert plant['cultivation_id'] == '' and plant['circuit_id'] == ''
    environment = app.tracking.upsert_circuit({'name': 'Coco tent', 'growing_method': 'Coco', 'growing_medium': 'Coco coir'})
    other = app.tracking.upsert_circuit({'name': 'Soil pots', 'growing_method': 'Soil', 'growing_medium': 'Soil'})
    app.tracking.select_environment({'environment_id': other['id']})
    app.tracking.select_environment({'environment_id': environment['id']})
    app = GrowAsistService(GrowAsistStore(app.store.database_path))
    first = start(app, cultivation_id='first', tracked_plant_ids=[plant['id']])
    assert first['environment_id'] == environment['id']
    assert first['identity']['growing_method'] == 'Coco'
    snapshot = deepcopy(first['environment_snapshot'])
    app.tracking.upsert_circuit({'circuit_id': environment['id'], 'growing_medium': 'Mixed'})
    app.finish_cultivation({})
    view = app.tracking.overview()
    assert view['plants'][plant['id']]['status'] == 'active'
    assert view['plants'][plant['id']]['cultivation_id'] == ''
    assert app.tracking.overview('first')['plants'][plant['id']]['id'] == plant['id']
    second = start(app, cultivation_id='second', tracked_plant_ids=[plant['id']])
    assert second['environment_id'] == first['environment_id']
    assert second['environment_snapshot']['growing_medium'] == 'Mixed'
    assert app.cultivation_detail('first')['cultivation']['environment_snapshot'] == snapshot
    assert len(app.tracking.overview()['plants']) == 1
    assert len(app.tracking.overview()['memberships']) == 2
    fresh = GrowAsistStore(tmp_path / 'import.db')
    fresh.import_home_assistant_export(app.store.export_journal())
    assert fresh.load_state()['tracking']['selected_environment_id'] == environment['id']
    assert len(fresh.load_state()['tracking']['memberships']) == 2


def test_environment_change_between_dialog_and_start_is_atomic(tmp_path):
    app = service(tmp_path)
    first = app.tracking.upsert_circuit({'name': 'First'})
    second = app.tracking.upsert_circuit({'name': 'Second'})
    app.tracking.select_environment({'environment_id': second['id']})
    before = app.store.load_state()
    with pytest.raises(ValueError, match='Seçili ortam değişti'):
        start(app, expected_environment_id=first['id'])
    assert app.store.load_state() == before


def test_cycle_environment_collects_telemetry_without_individual_plants(tmp_path):
    app = service(tmp_path)
    env = app.tracking.upsert_circuit({'name': 'Reservoir'})
    grow = start(app)
    state = app.store.load_state()
    state['channel_bindings'] = {'probe/ph': {'circuit_id': env['id']}}
    row = MonitoringWorker._context({'device_id': 'probe', 'channel_id': 'ph'}, state, 30)
    assert row['cultivation_id'] == grow['id']
    assert row['environment_id'] == env['id']


def test_general_note_and_independent_observation_before_first_cycle(tmp_path):
    app = service(tmp_path)
    note = app.append_journal_event({'cultivation_id': '', 'type': 'user_note', 'note': 'Setting up'})
    plant = app.tracking.upsert_plant({'label': 'First seedling'})
    observation = app.tracking.record_observation({'plant_id': plant['id'], 'note': 'Two leaves'})
    assert not note['cultivation_id'] and not observation['cultivation_id']
    assert observation['data']['plant_id'] == plant['id']


def test_ph_boundary_is_suspect_without_inventing_probe_disconnect():
    rows, calls = read({0x63: {'model': 'pH', 'R': '0.000', 'pHext,?': '?pHext,0'}},
                       [{'address': 0x63, 'driver': 'atlas_ph'}])
    assert rows[0]['quality'] == 'suspect' and rows[0]['value'] is None
    assert rows[0]['metadata']['probe_state'] == 'unknown'
    assert rows[0]['metadata']['raw_response'] == '0.000'
    assert rows[0]['metadata']['transport_state'] == 'responding'
    assert (0x63, 'pHext,?') in calls
    extended, _ = read({0x63: {'model': 'pH', 'R': '0.000', 'pHext,?': '?pHext,1'}},
                       [{'address': 0x63, 'driver': 'atlas_ph'}])
    assert extended[0]['value'] == 0 and extended[0]['quality'] == 'valid'
    metadata = {}
    assert interpret('RTD', -1023, metadata)[0] == 'invalid'
    assert metadata['probe_state'] == 'absent'


def test_all_days_includes_invalid_reads_and_honors_plant_placement(tmp_path):
    app = service(tmp_path)
    today = datetime.now(timezone.utc).replace(hour=9, minute=0, second=0, microsecond=0) - timedelta(days=2)
    outside = today - timedelta(days=1)
    placement = {'circuit_id': 'water', 'started_at': today.isoformat(), 'ended_at': (today + timedelta(hours=1)).isoformat()}
    rows = [{'device_id': 'probe', 'channel_id': 'ph', 'kind': 'sensor', 'circuit_id': 'water',
             'value': None, 'quality': 'suspect', 'observed_at': stamp.isoformat()} for stamp in (outside, today)]
    app.telemetry.record(rows)
    all_days = app.telemetry.days()
    assert len(all_days['days']) == 2
    assert all(day['valid_samples'] == 0 for day in all_days['days'])
    assert len(app.telemetry.days(placements=[placement])['days']) == 1
    assert app.telemetry.days(placements=[])['days'] == []
    assert app.telemetry.daily_summary(today.date().isoformat(), placements=[])['metrics'] == []


def test_default_discovery_never_walks_subnet(monkeypatch):
    discovery = NetworkDiscovery(timeout=0.1)
    discovery.network = ipaddress.ip_network('10.1.1.0/24')
    discovery.local_ip = '10.1.1.127'
    calls = []
    for name in ('_discover_mdns', '_discover_ssdp', '_discover_onvif', '_discover_tuya'):
        monkeypatch.setattr(discovery, name, lambda: [])
    monkeypatch.setattr(discovery, '_arp_table', lambda: {})
    monkeypatch.setattr(discovery, '_discover_tplink', lambda: [_tplink_candidate('10.1.1.40', {'device_model': 'P300(EU)'}, port=20002)])
    monkeypatch.setattr(discovery, '_scan_subnet', lambda: calls.append('sweep') or [])
    result = discovery.scan()
    assert not calls and not result['port_sweep']
    assert result['candidates'][0]['identity_source'] == 'device_response'
    assert result['candidates'][0]['model'] == 'P300(EU)'
    discovery.scan(mode='inventory')
    assert calls == ['sweep']


def test_legacy_ph_boundary_quality_migration_keeps_raw_history(tmp_path):
    from growasist.telemetry import TelemetryStore
    app = service(tmp_path)
    sample_time = datetime.now(timezone.utc).isoformat()
    app.telemetry.record([{'device_id':'i2c_1_63','channel_id':'ph','value':0,'quality':'valid',
        'observed_at':sample_time,'kind':'sensor','metadata':{'model':'PH','driver':'atlas_ph','raw_response':'0.000'}}])
    # Model an existing dev1 database, which predates this migration marker.
    with app.telemetry.connection() as db:
        db.execute('DELETE FROM telemetry_migrations')
    revised = TelemetryStore(app.store.database_path)
    row = revised.latest()[0]
    assert row['quality'] == 'suspect' and row['value'] is None
    assert row['metadata']['raw_response'] == '0.000'
    assert row['metadata']['raw_value'] == 0
    assert row['metadata']['previous_quality'] == 'valid'
    assert row['observed_at'] == sample_time
    assert revised.days()['days'][0]['valid_samples'] == 0
    assert revised.history()[0]['quality'] == 'suspect'
    assert TelemetryStore(app.store.database_path).history() == revised.history()
