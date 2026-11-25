"""Real journal journeys with isolated storage; all actuator calls are mocked."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
import pytest

from growasist.storage import GrowAsistStore
from growasist.service import GrowAsistService
from growasist.journal_workflows import effective_events, task_projection
from growasist.tracking import _validate_tracking_import

@pytest.fixture
def garden(tmp_path):
    service=GrowAsistService(GrowAsistStore(tmp_path/'daily.db'))
    area=service.tracking.save_settings({'name':'Tent','growing':{'working_volume_l':100}})
    service.start_cultivation({'cultivation_id':'grow_A','name':'grow A','plant_id':'cannabis',
        'growth_type':'photoperiod',
        'grow_profile_id':'photoperiod_18_12','register_plants':True,'plant_count':1})
    return service,area

def write(s, **payload):
    return s.journal_operation({'operation':'entry',**payload})

def plant(s, cycle='grow_A'):
    return next(p for p in s.tracking.overview()['plants'].values() if p['cultivation_id']==cycle)

def test_manual_scope_invalid_values_and_append_only_void(garden):
    s,area=garden
    before=deepcopy(s.store.load_state()['events'])
    event=write(s,type='manual_measurement',environment_id=area['environment_id'],cultivation_id='grow_A',
                values={'measurements':{'ph':0,'ec':1.2,'water_volume':75}},request_id='measurement_1')
    assert event['data']['area_id']=='grow_area' and event['cultivation_id']=='grow_A'
    assert event['data']['measurements']['ph']['value']==0
    assert s.telemetry.latest()==[]
    assert s.store.load_state()['events'][:len(before)]==before
    for readings in ({'ph':float('nan')},{'humidity':101},{'ec':True},{'unknown':2},{}):
        with pytest.raises(ValueError): write(s,type='manual_measurement',values={'measurements':readings})
    with pytest.raises(ValueError,match='farklı|uyuşmuyor'):
        write(s,type='manual_measurement',area_id='other',environment_id=area['environment_id'],values={'measurements':{'ph':6}})
    s.journal_operation({'operation':'void','target_event_id':event['id'],'note':'Yanlış kaba ait ölçüm'})
    assert event not in effective_events(s.store.load_state())
    assert event in s.store.load_state()['events']
    with pytest.raises(ValueError): s.journal_operation({'operation':'void','target_event_id':event['id'],'note':'again'})

def test_request_retry_and_daily_water_ledger(garden):
    s,area=garden
    payload=dict(type='water_changed',note='Depo yenilendi',values={'amount':60,'removed_l':55,'unit':'L'},request_id='water_1')
    first=write(s,**payload); second=write(s,**payload)
    assert first==second
    assert len([e for e in s.store.load_state()['events'] if e['id']==first['id']])==1
    with pytest.raises(ValueError,match='kimliği'): write(s,**{**payload,'note':'different'})
    assert s.tracking.overview()['circuits'][area['environment_id']]['working_volume_l']==100
    with pytest.raises(ValueError,match='Ürün adı'):
        write(s,type='nutrient_dose',note='Besin',values={'amount':5})
    event=write(s,type='nutrient_dose',note='A ve B ayrı uygulandı',values={'amount':5,'product_name':'A çözeltisi','solution_volume_l':10})
    assert event['data']['product_name']=='A çözeltisi'
    assert event['data']['solution_volume_l']==10

def test_tasks_complete_repeat_cancel_restart_and_export(garden,tmp_path):
    s,area=garden
    today=datetime.now(timezone.utc).date().isoformat()
    event=s.journal_operation({'operation':'task','area_id':area['id'],'environment_id':area['environment_id'],
        'title':'Su seviyesini kontrol et','due_date':today,'repeat_days':7})
    task_id=event['data']['task_id']
    complete={'operation':'complete_task','task_id':task_id,'request_id':'complete_1','note':'Kontrol edildi'}
    first=s.journal_operation(complete)
    assert s.journal_operation(complete)==first
    tasks=task_projection(s.store.load_state())
    assert len(tasks)==2 and len([t for t in tasks if t['status']=='open'])==1
    next_task=next(t for t in tasks if t['status']=='open')
    assert next_task['area_id']=='grow_area' and next_task['due_date']>today
    s.journal_operation({'operation':'cancel_task','task_id':next_task['task_id'],'note':'Plan değişti'})
    reopened=GrowAsistService(GrowAsistStore(s.store.database_path))
    assert len(reopened.bootstrap()['care_tasks'])==2
    exported=s.store.export_journal()
    imported=GrowAsistStore(tmp_path/'restored.db')
    imported.import_home_assistant_export(exported)
    assert task_projection(imported.load_state())==task_projection(s.store.load_state())

def test_transfer_history_and_backdated_measurement(garden):
    s,area=garden
    p=plant(s); before=datetime.now(timezone.utc).isoformat()
    s.finish_cultivation({'plant_outcomes':[{'plant_id':p['id'],'outcome':'continue'}]})
    s.start_cultivation({'cultivation_id':'grow_B','plant_id':'cannabis','growth_type':'photoperiod','grow_profile_id':'photoperiod_18_12','tracked_plant_ids':[p['id']]})
    moved=s.tracking.overview()['plants'][p['id']]
    assert moved['cultivation_id']=='grow_B'
    old=write(s,type='manual_measurement',plant_id=p['id'],occurred_at=before,values={'measurements':{'height':15}})
    new=write(s,type='plant_observation',plant_id=p['id'],note='Yeni alana alındı',values={'health':'watch'})
    assert old['cultivation_id']=='grow_A' and old['data']['area_id']=='grow_area'
    assert new['cultivation_id']=='grow_B' and new['data']['area_id']=='grow_area'
    with pytest.raises(ValueError,match='tarihte'):
        write(s,type='user_note',plant_id=p['id'],cultivation_id='grow_A',note='wrong')
    state=s.store.load_state();_validate_tracking_import(state['tracking'],state)
    assert len([m for m in state['tracking']['memberships'] if m['plant_id']==p['id']])==2

def test_partial_final_harvest_and_atomic_finish(garden):
    s,area=garden
    p=plant(s)
    s.journal_operation({'operation':'harvest','plant_id':p['id'],'outcome':'partial','amount':250,'unit':'g','harvest_form':'Taze meyve'})
    assert plant(s)['status']=='active'
    before=deepcopy(s.store.load_state())
    with pytest.raises(ValueError): s.finish_cultivation({'plant_outcomes':[{'plant_id':p['id'],'outcome':'harvested','amount':-1}]})
    assert s.store.load_state()==before
    s.finish_cultivation({'plant_outcomes':[{'plant_id':p['id'],'outcome':'harvested','amount':.5,'unit':'kg','harvest_form':'Taze meyve'}]})
    final=s.tracking.overview()['plants'][p['id']]
    assert final['outcome']=='harvested' and final['harvested_at'] and final['status']=='archived'
    state=s.store.load_state();_validate_tracking_import(state['tracking'],state)
    assert s.bootstrap()['active_cultivation'] is None
    assert len([e for e in state['events'] if e['type']=='plant_harvest'])==2

def test_switch_uses_single_area_and_preserves_sample_context(garden):
    s,area=garden
    state=s.store.load_state()
    state['device_registry']['devices']['light_B']={'id':'light_B','name':'Light B','connection_id':'mock','role':'light_power'}
    state['channel_bindings']['light_B/switch']={'device_id':'light_B','channel_id':'switch','circuit_id':area['environment_id']}
    s.store.save_state(state)
    row={'device_id':'light_B','channel_id':'switch','name':'Light B','value':False,'quality':'valid','kind':'switch','controllable':True}
    s.telemetry.record([s.monitoring._context(row,state,30)])
    with patch('growasist.iot.set_switch',return_value={'on':True}),patch.object(s.connections,'get',return_value={}),patch.object(s.monitoring,'_poll_network',return_value=[{**row,'value':True}]):
        s.switch_device({'device_id':'light_B','channel_id':'switch','on':True,'confirmed':True})
    event=s.store.load_state()['events'][-1]
    assert event['cultivation_id']=='grow_A' and event['data']['area_id']=='grow_area'
    latest=s.telemetry.latest(device_ids={'light_B'})[0]
    assert latest['circuit_id']==area['environment_id'] and latest['cultivation_id']=='grow_A'
    s._audit_action('Unbound hardware',{'address':99})
    assert s.store.load_state()['events'][-1]['cultivation_id']=='grow_A'

def test_sensor_channels_keep_independent_history_in_one_area(garden):
    s,area=garden
    now=datetime.now(timezone.utc).isoformat()
    for sensor,value in [('one',5),('two',7)]:
        s.telemetry.record([s.monitoring._context({'device_id':sensor,'channel_id':'ph','kind':'sensor',
            'value':value,'quality':'valid','observed_at':now},s.store.load_state(),30)])
    day=datetime.now(timezone.utc).date().isoformat()
    summary=s.telemetry.daily_summary(day, timezone_name='UTC')
    assert len(summary['metrics'])==2
    assert {r['mean'] for r in summary['metrics']}=={5,7}
    assert s.telemetry.days(timezone_name='UTC')['days'][0]['samples']==2

def test_start_without_any_selected_or_new_plants_is_rejected(garden):
    s,_=garden
    s.finish_cultivation({})
    before=s.store.load_state()
    with pytest.raises(ValueError,match='bitki'):
        s.start_cultivation({'plant_id':'cannabis','growth_type':'photoperiod','grow_profile_id':'photoperiod_18_12','register_plants':False,'tracked_plant_ids':[]})
    assert s.store.load_state()==before

def test_harvest_correction_keeps_original_and_closed_plant(garden):
    s,_=garden;p=plant(s)
    event=s.journal_operation({'operation':'harvest','plant_id':p['id'],'outcome':'harvested','amount':5,'unit':'kg','harvest_form':'Taze meyve'})
    previous=deepcopy(s.tracking.overview()['plants'][p['id']])
    correction=s.journal_operation({'operation':'correct_harvest','target_event_id':event['id'],'amount':500,'unit':'g','harvest_form':'Taze meyve','note':'Terazi birimi yanlış girilmiş'})
    assert correction['data']['amount']==500
    assert event in s.store.load_state()['events']
    assert s.tracking.overview()['plants'][p['id']]==previous


def test_photo_follows_occurrence_time_after_transfer(garden):
    s,area=garden;p=plant(s);when=datetime.now(timezone.utc).isoformat()
    s.finish_cultivation({'plant_outcomes':[{'plant_id':p['id'],'outcome':'continue'}]})
    s.start_cultivation({'cultivation_id':'grow_B','plant_id':'cannabis','growth_type':'photoperiod','grow_profile_id':'photoperiod_18_12','tracked_plant_ids':[p['id']]})
    image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jr8sAAAAASUVORK5CYII='
    photo=s.upload_photo({'plant_id':p['id'],'occurred_at':when,'data':image,'note':'A alanındayken'})
    assert photo['cultivation_id']=='grow_A' and photo['circuit_id']==area['environment_id']
    event=s.store.load_state()['events'][-1]
    assert event['data']['area_id']=='grow_area'

def test_continuing_plant_keeps_location_when_cycle_finishes(garden):
    s,area=garden;p=plant(s)
    s.finish_cultivation({'plant_outcomes':[{'plant_id':p['id'],'outcome':'continue'}]})
    current=s.tracking.overview()['plants'][p['id']]
    assert current['status']=='active' and current['cultivation_id']==''
    assert current['circuit_id']==area['environment_id']
    state=s.store.load_state();_validate_tracking_import(state['tracking'],state)
    placements=[i for i in state['tracking']['placements'] if i['plant_id']==p['id']]
    assert placements[-2]['cultivation_id']=='grow_A' and placements[-2]['ended_at']
    assert not placements[-1]['cultivation_id'] and not placements[-1]['ended_at']

def test_finish_cannot_predate_the_cycle_even_with_no_remaining_plants(garden):
    s,_=garden;p=plant(s)
    s.journal_operation({'operation':'harvest','plant_id':p['id'],'outcome':'removed','note':'Başka tesise gönderildi'})
    before=s.store.load_state()
    yesterday=(datetime.now(timezone.utc)-timedelta(days=1)).isoformat()
    with pytest.raises(ValueError,match='önce olamaz'):
        s.finish_cultivation({'occurred_at':yesterday,'plant_outcomes':[]})
    assert s.store.load_state()==before
