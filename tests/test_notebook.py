from copy import deepcopy
import sqlite3

import pytest

from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.journal_workflows import effective_events

PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBVUAAAAASUVORK5CYII='


@pytest.fixture
def service(tmp_path):
    s = GrowAsistService(GrowAsistStore(tmp_path / 'notebook.db'))
    s.tracking.upsert_area({'area_id': 'a', 'name': 'Çadır A', 'select_after_save': True,
        'timezone': 'Pacific/Auckland', 'environment': {'name': 'A ortamı'}})
    return s


def entry(service, **extra):
    a = service.tracking.overview()['areas']['a']
    return {'request_id': 'daily-entry', 'area_id': 'a', 'environment_id': a['selected_environment_id'],
        'cultivation_id': '', 'local_date': '2026-01-01', 'note': 'Sabah kontrolü',
        'measurements': {'ph': 6.1, 'ec': 0},
        'action': {'type': 'water_added', 'values': {'amount': 2, 'unit': 'L'}},
        'photo': {'data': PNG}, **extra}


def test_composite_entry_and_photo_commit_once_and_reopen(service):
    payload = entry(service)
    before = deepcopy(service.store.load_state()['events'])
    result = service.save_notebook_entry(payload)
    assert {e['type'] for e in result['events']} == {'manual_measurement', 'water_added', 'media_attachment'}
    assert all(e['local_date'] == '2026-01-01' and e['data']['time_precision'] == 'day' for e in result['events'])
    assert all(e['data']['entry_group_id'] == 'daily-entry' for e in result['events'])
    assert service.store.load_state()['events'][:len(before)] == before
    reopened = GrowAsistService(GrowAsistStore(service.store.database_path))
    assert reopened.save_notebook_entry(payload) == result
    assert len(reopened.media.list()) == 1
    assert len(reopened.store.load_state()['events']) == len(before) + 3
    with pytest.raises(ValueError, match='farklı'):
        reopened.save_notebook_entry({**payload, 'note': 'Different'})


@pytest.mark.parametrize('changes', [
    {'measurements': {'ph': 15}}, {'action': {'type': 'nutrient_dose', 'values': {'amount': 2}}},
    {'photo': {'data': 'invalid'}}, {'area_id': 'other'}, {'action': {'type': 'switch'}},
    {'note': '', 'measurements': {}, 'action': {}, 'photo': None},
])
def test_invalid_component_leaves_no_partial_records(service, changes):
    before = deepcopy(service.store.load_state())
    with pytest.raises(ValueError):
        service.save_notebook_entry(entry(service, **changes))
    assert service.store.load_state() == before
    assert service.media.list() == []
    assert list(service.media.directory.glob('*')) == []


def test_database_failure_rolls_back_photo_metadata_and_all_events(service):
    before = deepcopy(service.store.load_state())
    with service.telemetry.connection() as db:
        db.execute("CREATE TRIGGER fail_notebook BEFORE INSERT ON state_revisions BEGIN SELECT RAISE(ABORT, 'disk failure'); END")
    with pytest.raises(sqlite3.IntegrityError, match='disk failure'):
        service.save_notebook_entry(entry(service))
    assert service.store.load_state() == before
    assert service.media.list() == []
    assert list(service.media.directory.glob('*')) == []


def test_void_composite_preserves_originals_but_excludes_every_component(service):
    result = service.save_notebook_entry(entry(service))
    originals = deepcopy(result['events'])
    service.journal_operation({'operation': 'void', 'request_id': 'cancel-entry',
        'target_event_id': originals[-1]['id'], 'note': 'Yanlış ölçüm'})
    state = service.store.load_state()
    assert all(e in state['events'] for e in originals)
    assert not any(e['id'] in {v['id'] for v in originals} for e in effective_events(state))
    assert len(service.media.list()) == 1


def test_retry_never_moves_entry_after_selected_area_changes(service):
    payload = entry(service)
    result = service.save_notebook_entry(payload)
    service.tracking.upsert_area({'area_id': 'b', 'name': 'B', 'select_after_save': True,
        'environment': {'name': 'B ortamı'}})
    assert service.save_notebook_entry(payload) == result
    assert all(e['data']['area_id'] == 'a' for e in result['events'])
