"""Only the upgrade adapter understands old multi-area installations."""
from copy import deepcopy
import pytest
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore


def legacy_store(tmp_path):
    store=GrowAsistStore(tmp_path/'legacy.db')
    app=GrowAsistService(store)
    plant=app.tracking.upsert_plant({'label':'Tomato'})
    app.append_journal_event({'type':'user_note','note':'Existing journal','cultivation_id':''})
    data=store.load_state();t=data['tracking']
    source_area=deepcopy(t['areas'][t['single_area_id']]);source_env=deepcopy(t['circuits'][t['single_environment_id']])
    for key in ['single_area_id','single_environment_id','area_aliases','area_archive','environment_aliases']:
        t.pop(key,None)
    t['areas']={};t['circuits']={}
    for key in ['main','other']:
        t['areas'][key]={**deepcopy(source_area),'id':key,'name':key,'selected_environment_id':key+'_water'}
        t['circuits'][key+'_water']={**deepcopy(source_env),'id':key+'_water','area_id':key,'area':key,'name':key+' water'}
    t.update(selected_area_id='main',selected_environment_id='main_water')
    t['plants'][plant['id']]['circuit_id']='other_water'
    for placement in t['placements']:placement['circuit_id']='other_water'
    data['channel_bindings']={'sensor':{'device_id':'sensor','channel_id':'','circuit_id':'other_water'}}
    store.save_state(data)
    return store


def test_upgrade_consolidates_once_without_changing_journal_or_hardware(tmp_path):
    store=legacy_store(tmp_path);before=store.load_state()
    app=GrowAsistService(store);after=store.load_state()
    assert list(after['tracking']['areas'])==['main']
    assert list(after['tracking']['circuits'])==['main_water']
    assert {p['circuit_id'] for p in after['tracking']['plants'].values()}=={'main_water'}
    assert after['channel_bindings']['sensor']['circuit_id']=='main_water'
    assert after['events']==before['events'] and after['hardware']==before['hardware']
    GrowAsistService(store)
    assert store.load_state()==after


def test_upgrade_refuses_to_silently_close_conflicting_cycles(tmp_path):
    store=legacy_store(tmp_path);data=store.load_state()
    data['cultivations']={'records':{k:{'id':k,'name':k,'active':True,'start_date':'2026-01-01','area_id':k,'plan':[],'transitions':[]} for k in ['main','other']},'order':['main','other'],'active_id':'main','scope':'area','selected_area_id':'main'}
    store.save_state(data)
    before=store.load_state()
    with pytest.raises(ValueError,match='eşzamanlı'):
        GrowAsistService(store)
    assert store.load_state()==before


def test_single_workspace_export_roundtrip_keeps_plants_and_settings(tmp_path):
    app=GrowAsistService(GrowAsistStore(tmp_path/'source.db'))
    app.tracking.save_settings({'name':'Tent','growing':{'working_volume_l':75}})
    app.tracking.upsert_plant({'label':'A'})
    target=GrowAsistStore(tmp_path/'target.db')
    target.import_home_assistant_export(app.store.export_journal())
    reopened=GrowAsistService(target)
    assert reopened.bootstrap()['growing_area']==app.bootstrap()['growing_area']
    assert reopened.tracking.overview()['plants']==app.tracking.overview()['plants']
