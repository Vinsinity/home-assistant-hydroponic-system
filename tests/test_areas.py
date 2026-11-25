"""The public workspace is one area; settings changes never create another."""
from copy import deepcopy
import pytest
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.monitoring import MonitoringWorker


def app_at(tmp_path):
    return GrowAsistService(GrowAsistStore(tmp_path / 'area.db'))


def test_workspace_exists_before_any_setup_and_survives_restart(tmp_path):
    app=app_at(tmp_path)
    area=app.bootstrap()['growing_area']
    assert area['name'] and area['environment_id']
    before=app.store.load_state()
    reopened=app_at(tmp_path)
    assert reopened.bootstrap()['growing_area']==area
    assert reopened.store.load_state()==before
    assert len(before['tracking']['areas'])==len(before['tracking']['circuits'])==1
    assert before['cultivations']['scope']=='global'


def test_settings_update_is_atomic_and_keeps_identities(tmp_path):
    app=app_at(tmp_path)
    original=app.bootstrap()['growing_area']
    area=app.tracking.save_settings({'name':'My tent','timezone':'Pacific/Auckland',
        'dimensions':{'width_cm':150,'height_cm':200},
        'lights':[{'model':'LED','fixture_count':2,'power_w_each':240}],
        'growing':{'growing_method':'DWC','growing_medium':'Water only','working_volume_l':125}})
    assert area['id']==original['id'] and area['environment_id']==original['environment_id']
    assert area['growing']['working_volume_l']==125
    assert app_at(tmp_path).bootstrap()['growing_area']==area
    assert app.tracking.overview()['circuits'][area['environment_id']]['timezone']=='Pacific/Auckland'


@pytest.mark.parametrize('payload',[
    {'id':'other'},{'environment_id':'other'},{'status':'archived'},
    {'select_after_save':True},{'environment':{'name':'second'}},
    {'name':'invalid','growing':{'working_volume_l':-1}},
    {'name':'invalid','growing':{'id':'second'}},
    {'lights':[{'device_id':'unknown','fixture_count':1}]},
])
def test_invalid_settings_cannot_create_or_partially_change_area(tmp_path,payload):
    app=app_at(tmp_path);before=deepcopy(app.store.load_state())
    with pytest.raises(ValueError):app.tracking.save_settings(payload)
    assert app.store.load_state()==before


def test_only_one_cycle_runs_and_start_settings_remain_immutable(tmp_path):
    app=app_at(tmp_path)
    app.tracking.save_settings({'name':'Tent','growing':{'working_volume_l':100}})
    payload={'name':'First','plant_species':'Tomato','tracking_mode':'journal','register_plants':True,'plant_count':1}
    first=app.start_cultivation(payload)
    before=app.store.load_state()
    with pytest.raises(ValueError):app.start_cultivation({**payload,'name':'Second'})
    assert app.store.load_state()==before
    app.tracking.save_settings({'growing':{'working_volume_l':125,'growing_method':'DWC'}})
    assert app.cultivation_detail(first['id'])['cultivation']['environment_snapshot']==first['environment_snapshot']
    app.finish_cultivation({})
    second=app.start_cultivation({**payload,'name':'Second'})
    assert second['environment_id']==first['environment_id']
    assert second['environment_snapshot']['working_volume_l']==125
    assert len(app.tracking.overview()['areas'])==1


def test_all_device_channels_follow_workspace_and_current_cycle(tmp_path):
    app=app_at(tmp_path)
    cycle=app.start_cultivation({'plant_id':'cannabis','growth_type':'photoperiod','grow_profile_id':'photoperiod_18_12'})
    data=app.store.load_state()
    data['channel_bindings']={'old':{'circuit_id':'retired'}}
    for device in ['old','i2c_1_65','i2c_1_6b','shelly','tapo','camera']:
        row=MonitoringWorker._context({'device_id':device,'channel_id':'value'},data,30)
        assert row['area_id']==data['tracking']['single_area_id']
        assert row['environment_id']==data['tracking']['single_environment_id']
        assert row['cultivation_id']==cycle['id']
