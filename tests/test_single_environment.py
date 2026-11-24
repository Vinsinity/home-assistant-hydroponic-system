"""One area is enforced in storage and on the public HTTP boundary."""
from copy import deepcopy
import pytest
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.tracking import _validate_tracking_import


def test_import_cannot_reopen_multiple_areas_or_environments(tmp_path):
    app=GrowAsistService(GrowAsistStore(tmp_path/'app.db'))
    before=app.store.load_state()
    for collection in ['areas','circuits']:
        tracking=deepcopy(before['tracking'])
        record=deepcopy(next(iter(tracking[collection].values())))
        record['id']='other';tracking[collection]['other']=record
        with pytest.raises(ValueError):_validate_tracking_import(tracking,before)
    assert app.store.load_state()==before


def test_new_plants_use_workspace_and_only_change_bucket_or_cycle(tmp_path):
    app=GrowAsistService(GrowAsistStore(tmp_path/'app.db'))
    p=app.tracking.upsert_plant({'label':'Tomato','slot':'1'})
    assert p['circuit_id']==app.bootstrap()['growing_area']['environment_id']
    moved=app.tracking.move_plant({'plant_id':p['id'],'slot':'2'})
    assert moved['circuit_id']==p['circuit_id'] and moved['slot']=='2'
    before=app.store.load_state()
    with pytest.raises(ValueError):app.tracking.move_plant({'plant_id':p['id'],'circuit_id':'other'})
    assert app.store.load_state()==before
