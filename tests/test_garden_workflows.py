"""Journal-first journeys retain history and isolate each physical area."""
from copy import deepcopy

import pytest

from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore


def garden(tmp_path):
    service = GrowAsistService(GrowAsistStore(tmp_path / 'garden.db'))
    area = service.tracking.upsert_area({
        'area_id': 'a', 'name': 'Çadır A', 'select_after_save': True,
        'environment': {'name': 'Toprak saksılar', 'growing_method': 'Soil', 'growing_medium': 'Soil'},
    })
    return service, area


def start(service, **extra):
    return service.start_cultivation({
        'name': 'İlk dönem', 'plant_species': 'Domates', 'tracking_mode': 'journal',
        'register_plants': True, 'plant_count': 2, 'tracked_plant_ids': [],
        'initial_stage': 'veg', **extra,
    })


def test_journal_cycle_needs_no_profile_and_survives_restart_export(tmp_path):
    s, a = garden(tmp_path)
    state = s.store.load_state()
    state['grow_profiles'] = {'records': {}, 'order': []}
    s.store.save_state(state)
    cycle = start(s)
    assert cycle['area_id'] == 'a'
    assert cycle['environment_id'] == a['selected_environment_id']
    assert cycle['grow_profile_snapshot'] == {}
    assert cycle['identity']['grow_profile_id'] == ''
    assert all(set(stage) == {'stage'} for stage in cycle['plan'])
    assert len(s.tracking.overview()['plants']) == 2
    s.select_stage({'stage': 'bloom', 'cultivation_id': cycle['id'], 'expected_area_id': 'a'})
    reopened = GrowAsistService(GrowAsistStore(s.store.database_path))
    assert reopened.bootstrap()['active_cultivation']['tracking_mode'] == 'journal'
    assert reopened.bootstrap()['active_stage'] == 'bloom'
    restored = GrowAsistStore(tmp_path / 'restored.db')
    restored.import_home_assistant_export(s.store.export_journal())
    assert restored.load_state()['cultivations']['records'][cycle['id']]['grow_profile_snapshot'] == {}
    assert restored.load_state()['tracking']['plants'] == s.store.load_state()['tracking']['plants']


def test_independent_plant_joins_cycle_and_continues_with_history(tmp_path):
    s, a = garden(tmp_path)
    p = s.tracking.upsert_plant({'label': 'D-01', 'species': 'Domates', 'circuit_id': a['selected_environment_id'], 'slot': 'Saksı 3'})
    assert not p['cultivation_id']
    before = deepcopy(s.store.load_state()['events'])
    cycle = start(s, register_plants=False, tracked_plant_ids=[p['id']])
    assert s.tracking.overview()['plants'][p['id']]['slot'] == 'Saksı 3'
    p2 = s.tracking.upsert_plant({'label': 'D-02', 'circuit_id': a['selected_environment_id'], 'cultivation_id': cycle['id']})
    assert p2['cultivation_id'] == cycle['id']
    s.journal_operation({'operation': 'entry', 'type': 'plant_observation', 'plant_id': p['id'], 'note': 'Yeni yaprak', 'values': {'health': 'healthy'}})
    s.finish_cultivation({'cultivation_id': cycle['id'], 'expected_area_id': 'a', 'plant_outcomes': [
        {'plant_id': p['id'], 'outcome': 'continue'}, {'plant_id': p2['id'], 'outcome': 'continue'},
    ]})
    assert s.store.load_state()['events'][:len(before)] == before
    plants = s.tracking.overview()['plants']
    assert all(p['circuit_id'] == a['selected_environment_id'] and not p['cultivation_id'] for p in plants.values())
    start(s, register_plants=False, tracked_plant_ids=[p['id']])
    assert s.tracking.overview()['plants'][p['id']]['slot'] == 'Saksı 3'
    assert len([m for m in s.tracking.overview()['memberships'] if m['plant_id'] == p['id']]) == 2


def test_cross_area_plant_selection_is_atomic_and_requires_explicit_transfer(tmp_path):
    s, a = garden(tmp_path)
    p = s.tracking.upsert_plant({'label': 'A-01', 'circuit_id': a['selected_environment_id']})
    s.tracking.upsert_area({'area_id': 'b', 'name': 'Çadır B', 'select_after_save': True, 'environment': {'name': 'B ortamı'}})
    before = deepcopy(s.store.load_state())
    with pytest.raises(ValueError, match='Başka alandaki'):
        start(s, register_plants=False, tracked_plant_ids=[p['id']])
    assert s.store.load_state() == before


def test_completed_cycle_cannot_accept_new_plants(tmp_path):
    s, a = garden(tmp_path)
    cycle = start(s)
    s.finish_cultivation({'cultivation_id': cycle['id']})
    before = deepcopy(s.store.load_state())
    with pytest.raises(ValueError, match='tamamlanmış'):
        s.tracking.upsert_plant({'label': 'Late', 'cultivation_id': cycle['id'], 'circuit_id': a['selected_environment_id']})
    assert s.store.load_state() == before


def test_profile_mode_keeps_existing_contract_and_snapshots(tmp_path):
    s, _ = garden(tmp_path)
    before = deepcopy(s.store.load_state())
    with pytest.raises(ValueError, match='profili seçin'):
        start(s, tracking_mode='profile')
    assert s.store.load_state() == before
    cycle = start(s, tracking_mode='profile', grow_profile_id='extended_fruiting')
    assert cycle['grow_profile_snapshot']['id'] == 'extended_fruiting'
    assert all('planned_days' in stage for stage in cycle['plan'])


def test_structured_water_entry_needs_no_redundant_note_but_keeps_validation(tmp_path):
    s, _ = garden(tmp_path)
    event = s.journal_operation({'operation': 'entry', 'type': 'water_added', 'values': {'amount': 2, 'unit': 'L'}})
    assert event['note'] == 'Su eklendi'
    assert event['data']['amount'] == 2
    for payload in [{'type': 'water_added', 'values': {'amount': -1}},
                    {'type': 'nutrient_dose', 'values': {'amount': 2}}, {'type': 'user_note'}]:
        with pytest.raises(ValueError):
            s.journal_operation({'operation': 'entry', **payload})


def test_area_only_photo_uses_selected_days_timezone_and_precision(tmp_path):
    s, _ = garden(tmp_path)
    s.tracking.upsert_area({'area_id': 'a', 'timezone': 'Pacific/Auckland'})
    photo = s.upload_photo({
        'data': 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBVUAAAAASUVORK5CYII=',
        'area_id': 'a', 'environment_id': '', 'cultivation_id': '', 'local_date': '2026-01-01',
    })
    event = next(e for e in s.store.load_state()['events'] if e['data'].get('media_id') == photo['id'])
    assert photo['local_date'] == '2026-01-01'
    assert event['local_date'] == '2026-01-01'
    assert event['data']['timezone'] == 'Pacific/Auckland'
    assert event['data']['time_precision'] == 'day'
