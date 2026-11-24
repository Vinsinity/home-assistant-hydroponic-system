"""One physical workspace without rewriting events, photos or sensor history."""
from copy import deepcopy

import pytest

from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.journal_workflows import scope_for, task_projection


def service(tmp_path, name='single'):
    return GrowAsistService(GrowAsistStore(tmp_path / f'{name}.db'))


def area(app, key):
    return app.tracking.upsert_area({'area_id': key, 'name': key,
        'dimensions': {'width_cm': 150 if key == 'main' else 100},
        'lights': [{'id': 'same_id', 'model': key + ' LED', 'fixture_count': 1}],
        'environment': {'name': key + ' RDWC'}, 'select_after_save': True})


def test_consolidation_preserves_journal_and_physical_references(tmp_path):
    app = service(tmp_path)
    primary = area(app, 'main')
    secondary = area(app, 'test')
    env = secondary['selected_environment_id']
    app.journal_operation({'operation': 'entry', 'area_id': 'test', 'environment_id': env,
                           'type': 'user_note', 'note': 'Eski alandaki gözlem'})
    app.journal_operation({'operation': 'task', 'area_id': 'test', 'environment_id': env,
                           'title': 'Suyu kontrol et', 'due_date': '2026-12-01'})
    app.tracking.upsert_plant({'plant_id': 'plant', 'label': 'Domates', 'circuit_id': env})
    app.tracking.select_area({'area_id': 'main'})
    before = deepcopy(app.store.load_state())
    chosen = app.tracking.use_single_area()
    after = app.store.load_state()
    tracking = after['tracking']
    assert set(tracking['areas']) == {'main'}
    assert chosen['dimensions'] == primary['dimensions']
    assert {l['model'] for l in chosen['lights']} == {'main LED', 'test LED'}
    assert len({l['id'] for l in chosen['lights']}) == 2
    assert tracking['area_archive'] == before['tracking']['areas']
    assert {e['area_id'] for e in tracking['circuits'].values()} == {'main'}
    assert tracking['selected_environment_id'] == primary['selected_environment_id']
    for key in ('plants', 'placements', 'memberships'):
        assert tracking[key] == before['tracking'][key]
    for key in ('events', 'hardware', 'channel_bindings', 'probe_setups', 'device_registry'):
        assert after[key] == before[key]
    assert task_projection(after)[0]['area_id'] == 'main'
    # An already saved browser draft may still carry the former area id.
    scope, _ = scope_for(after, {'area_id': 'test', 'environment_id': env})
    assert scope['area_id'] == 'main'
    app.tracking.use_single_area()
    assert app.store.load_state() == after
    restarted = service(tmp_path)
    assert restarted.store.load_state() == after
    app.tracking.select_area({'area_id': 'test'})
    assert app.tracking.overview()['selected_area_id'] == 'main'


def test_single_area_is_immediately_usable_and_cannot_be_duplicated(tmp_path):
    app = service(tmp_path)
    selected = app.tracking.use_single_area()
    assert selected['name'] == 'Yetiştirme alanım'
    env = app.tracking.upsert_circuit({'name': 'Coco', 'growing_method': 'Coco'})
    assert env['area_id'] == selected['id']
    app.journal_operation({'operation': 'entry', 'type': 'user_note', 'note': 'Hazırlıklar başladı'})
    before = app.store.load_state()
    for payload in ({'name': 'İkinci alan'}, {'area_id': selected['id'], 'status': 'archived'}):
        with pytest.raises(ValueError):
            app.tracking.upsert_area(payload)
        assert app.store.load_state() == before
    app.tracking.upsert_area({'area_id': selected['id'], 'name': 'GrowRoom'})
    assert app.tracking.overview()['circuits'][env['id']]['area'] == 'GrowRoom'


def test_cycles_keep_start_snapshots_and_active_cycle_after_merge(tmp_path):
    app = service(tmp_path)
    area(app, 'main')
    old = app.start_cultivation({'cultivation_id': 'old', 'name': 'Önceki dönem', 'plant_id': 'tomato', 'grow_profile_id': 'extended_fruiting'})
    app.finish_cultivation({'cultivation_id': 'old'})
    area(app, 'test')
    active = app.start_cultivation({'cultivation_id': 'current', 'name': 'Devam eden', 'plant_id': 'tomato', 'grow_profile_id': 'extended_fruiting'})
    app.tracking.select_area({'area_id': 'main'})
    before = app.store.load_state()
    app.tracking.use_single_area()
    data = app.bootstrap()
    assert data['active_cultivation']['id'] == active['id']
    for grow in app.store.load_state()['cultivations']['records'].values():
        original = before['cultivations']['records'][grow['id']]
        assert grow['area_id'] == 'main'
        assert grow['area_snapshot'] == original['area_snapshot']
        assert grow['environment_snapshot'] == original['environment_snapshot']
        assert grow['transitions'] == original['transitions']
    assert app.store.load_state()['events'] == before['events']
    app.finish_cultivation({'cultivation_id': active['id'], 'expected_area_id': 'main'})
    assert app.bootstrap()['active_cultivation'] is None


def test_conflicting_running_cycles_are_never_closed_or_lost(tmp_path):
    app = service(tmp_path)
    for key in ('main', 'test'):
        area(app, key)
        app.start_cultivation({'cultivation_id': key, 'name': key, 'plant_id': 'tomato', 'grow_profile_id': 'extended_fruiting'})
    before = app.store.load_state()
    with pytest.raises(ValueError, match='eşzamanlı'):
        app.tracking.use_single_area()
    assert app.store.load_state() == before


def test_single_area_export_roundtrip_and_multi_area_import_guard(tmp_path):
    app = service(tmp_path)
    area(app, 'main'); area(app, 'test')
    legacy = app.store.export_journal()
    app.tracking.select_area({'area_id': 'main'})
    app.tracking.use_single_area()
    exported = app.store.export_journal()
    target = service(tmp_path, 'import')
    target.store.import_home_assistant_export(exported)
    assert target.store.load_state()['tracking'] == app.store.load_state()['tracking']
    before = target.store.load_state()
    with pytest.raises(ValueError):
        target.store.import_home_assistant_export(legacy)
    assert target.store.load_state() == before
