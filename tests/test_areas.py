"""Physical-area isolation through persistence, lifecycle and telemetry paths."""
from copy import deepcopy

import pytest

from growasist.storage import GrowAsistStore
from growasist.service import GrowAsistService
from growasist.tracking import TrackingService
from growasist.monitoring import MonitoringWorker
from custom_components.hydroponic_system.journal import migrate_journal, journal_checksum


def setup(tmp_path):
    store = GrowAsistStore(tmp_path / 'areas.db')
    return store, TrackingService(store), GrowAsistService(store)


def add_area(tracking, key, width=120, **extra):
    return tracking.upsert_area({'area_id': key, 'name': key, 'kind': 'tent',
        'dimensions': {'width_cm': width, 'depth_cm': 100, 'height_cm': 200},
        'lights': [{'model': key + ' light', 'fixture_count': 2, 'power_w_each': 100}],
        'environment': {'name': key + ' RDWC', 'growing_method': 'RDWC', 'growing_medium': 'Water only'},
        'select_after_save': True, **extra})


def start(service, key, **extra):
    return service.start_cultivation({'cultivation_id':key, 'name':key, 'plant_id':'tomato',
        'grow_profile_id':'extended_fruiting', 'register_plants':True, 'plant_count':1, **extra})


def test_two_areas_cycle_restart_stage_finish_and_snapshot_isolation(tmp_path):
    store, tracking, service = setup(tmp_path)
    a = add_area(tracking, 'a', 120)
    ga = start(service, 'grow_a', expected_area_id='a', expected_environment_id=a['selected_environment_id'])
    b = add_area(tracking, 'b', 80)
    gb = start(service, 'grow_b', expected_area_id='b')
    assert ga['area_id'] == 'a' and gb['area_id'] == 'b'
    assert ga['system_snapshot']['cabin']['width_cm'] == 120
    assert gb['system_snapshot']['cabin']['width_cm'] == 80
    assert ga['area_snapshot']['lights'][0]['model'] == 'a light'
    restarted = GrowAsistService(GrowAsistStore(store.database_path))
    assert {g['id'] for g in restarted.bootstrap()['cultivations'] if g['active']} == {'grow_a', 'grow_b'}
    tracking.select_area({'area_id':'a'})
    assert restarted.bootstrap()['active_cultivation']['id'] == 'grow_a'
    next_stage = ga['plan'][1]['stage']
    service.select_stage({'stage':next_stage, 'cultivation_id':'grow_a', 'expected_area_id':'a'})
    records = store.load_state()['cultivations']['records']
    assert records['grow_a']['transitions'][-1]['stage'] == next_stage
    assert records['grow_b']['transitions'] == gb['transitions']
    tracking.upsert_area({'area_id':'a', 'name':'Renamed a', 'dimensions':{'width_cm':150}})
    assert store.load_state()['tracking']['areas']['b'] == b
    assert store.load_state()['cultivations']['records']['grow_a']['area_snapshot'] == ga['area_snapshot']
    service.finish_cultivation({'cultivation_id':'grow_a','expected_area_id':'a'})
    assert service.bootstrap()['active_cultivation'] is None
    records = store.load_state()['cultivations']['records']
    assert not records['grow_a']['active'] and records['grow_b']['active']
    assert records['grow_b']['transitions'] == gb['transitions']
    plants = tracking.overview()['plants'].values()
    assert len([p for p in plants if p['cultivation_id'] == 'grow_b']) == 1
    tracking.select_area({'area_id':'b'})
    assert service.bootstrap()['active_cultivation']['id'] == 'grow_b'
    tracking.select_area({'area_id':'a'})
    assert tracking.overview()['selected_environment_id'] == a['selected_environment_id']
    start(service, 'grow_a2')
    assert len([g for g in service.bootstrap()['cultivations'] if g['active']]) == 2


def test_same_area_duplicate_and_stale_browser_actions_are_atomic(tmp_path):
    store, tracking, service = setup(tmp_path)
    add_area(tracking, 'a'); start(service, 'ga')
    with pytest.raises(ValueError, match='aktif'):
        start(service, 'duplicate')
    add_area(tracking, 'b'); start(service, 'gb')
    before = deepcopy(store.load_state())
    for action, payload in [(service.finish_cultivation, {'cultivation_id':'ga', 'expected_area_id':'a'}),
                             (service.select_stage, {'cultivation_id':'ga', 'stage':'vegetative'}),
                             (service.start_cultivation, {'expected_area_id':'a'})]:
        with pytest.raises(ValueError, match='değişti'):
            action(payload)
        assert store.load_state() == before


def test_monitoring_keeps_recording_both_areas_regardless_of_selection(tmp_path):
    store, tracking, service = setup(tmp_path)
    a = add_area(tracking, 'a'); start(service, 'ga')
    b = add_area(tracking, 'b'); start(service, 'gb')
    state = store.load_state()
    state['channel_bindings'] = {'sensor_a/ph':{'circuit_id':a['selected_environment_id']},
                                'sensor_b/ph':{'circuit_id':b['selected_environment_id']}}
    store.save_state(state)
    for selected in ['a','b']:
        tracking.select_area({'area_id':selected})
        state = store.load_state()
        for area, grow in [('a','ga'),('b','gb')]:
            sample = MonitoringWorker._context({'device_id':'sensor_' + area, 'channel_id':'ph'},state,30)
            assert (sample['area_id'],sample['cultivation_id']) == (area,grow)


def test_area_and_nested_environment_creation_rollback_on_error(tmp_path):
    store, tracking, service = setup(tmp_path)
    before = store.load_state()
    for payload in [{'environment':{'working_volume_l':-1}}, {'dimensions':{'width_cm':-1}},
                    {'lights':[{'model':'LED','fixture_count':0}]}, {'name':''}]:
        with pytest.raises(ValueError):
            add_area(tracking,'bad',**payload)
        assert store.load_state() == before
    assert service.bootstrap()['tracking']['areas'] == {}


def test_multiple_environments_remember_each_areas_default(tmp_path):
    store, tracking, service = setup(tmp_path)
    a = add_area(tracking,'a')
    second = tracking.upsert_circuit({'area_id':'a','name':'Coco','growing_method':'Coco','growing_medium':'Coco coir'})
    tracking.select_environment({'environment_id':second['id']})
    add_area(tracking,'b')
    tracking.select_area({'area_id':'a'})
    assert service.bootstrap()['tracking']['selected_environment_id'] == second['id']
    grow = start(service,'a_coco')
    assert grow['environment_id'] != a['selected_environment_id']
    assert grow['environment_snapshot']['growing_method'] == 'Coco'


def test_multi_area_export_roundtrip_and_conflicting_active_cycles_rejected(tmp_path):
    store, tracking, service = setup(tmp_path)
    add_area(tracking,'a'); start(service,'ga')
    add_area(tracking,'b'); start(service,'gb')
    exported = store.export_journal()
    target = GrowAsistStore(tmp_path / 'imported.db')
    imported = target.import_home_assistant_export(exported)
    assert {g['id'] for g in imported['cultivations']['records'].values() if g['active']} == {'ga','gb'}
    assert imported['tracking'] == exported['tracking']
    assert target.import_home_assistant_export(exported)['tracking'] == imported['tracking']
    damaged = deepcopy(exported)
    damaged['cultivations']['records']['gb']['area_id'] = 'a'
    with pytest.raises(ValueError, match='birden fazla aktif'):
        migrate_journal(damaged)


def test_legacy_dimensions_migrate_once_without_invented_lights(tmp_path):
    store, tracking, service = setup(tmp_path)
    # Simulate the previous release on disk, before the additive area migration.
    state = store.load_state()
    state['tracking'].pop('areas_migrated',None)
    state['system_profile']['cabin'].update(width_cm=150, depth_cm=150, height_cm=200)
    store.save_state(state)
    first = service.bootstrap()['tracking']
    area = next(iter(first['areas'].values()))
    assert area['dimensions'] == {'width_cm':150,'depth_cm':150,'height_cm':200}
    assert area['lights'] == []
    assert area['name'] == 'Mevcut alan'
    b = add_area(tracking,'new',environment=None,dimensions={})
    assert all(value is None for value in b['dimensions'].values())
    assert len(service.bootstrap()['tracking']['areas']) == 2


def test_light_device_cannot_be_shared_between_independent_areas(tmp_path):
    store, tracking, service = setup(tmp_path)
    state = store.load_state()
    state['device_registry']['devices']['light'] = {'id':'light','role':'light_power'}
    store.save_state(state)
    add_area(tracking,'a',lights=[{'device_id':'light'}])
    with pytest.raises(ValueError,match='başka bir alana'):
        add_area(tracking,'b',lights=[{'device_id':'light'}])
    assert 'b' not in tracking.overview()['areas']


def test_legacy_active_cycle_stays_accessible_when_first_new_area_is_added(tmp_path):
    store, tracking, service = setup(tmp_path)
    old = start(service,'legacy_cycle')
    add_area(tracking,'new_area')
    start(service,'new_cycle')
    areas = tracking.overview()['areas']
    legacy_area = next(a for a in areas.values() if a.get('source') == 'legacy_cultivation')
    tracking.select_area({'area_id':legacy_area['id']})
    assert service.bootstrap()['active_cultivation']['id'] == old['id']
    service.finish_cultivation({'cultivation_id':old['id']})
    tracking.select_area({'area_id':'new_area'})
    assert service.bootstrap()['active_cultivation']['id'] == 'new_cycle'


def test_active_plant_cannot_mix_another_areas_cycle_context(tmp_path):
    store, tracking, service = setup(tmp_path)
    add_area(tracking,'a'); start(service,'ga')
    plant = next(iter(tracking.overview()['plants'].values()))
    b = add_area(tracking,'b'); start(service,'gb')
    before = store.load_state()
    with pytest.raises(ValueError,match='başka bir alana'):
        tracking.move_plant({'plant_id':plant['id'],'circuit_id':b['selected_environment_id']})
    assert store.load_state() == before


def test_import_missing_area_is_rejected_without_changing_local_state(tmp_path):
    store, tracking, service = setup(tmp_path)
    add_area(tracking,'a'); start(service,'ga')
    exported = store.export_journal()
    exported['cultivations']['records']['ga']['area_id'] = 'missing'
    exported.pop('checksum')
    exported['checksum'] = journal_checksum(exported)
    target = GrowAsistStore(tmp_path/'target.db')
    before = target.load_state()
    with pytest.raises(ValueError,match='alanı bulunamadı'):
        target.import_home_assistant_export(exported)
    assert target.load_state() == before
