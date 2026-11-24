"""One tent/environment is enforced by storage operations, not just hidden controls."""
import pytest
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore


def app_at(tmp_path, name='grow'):
    return GrowAsistService(GrowAsistStore(tmp_path / (name+'.db')))


def test_existing_environments_collapse_and_all_devices_follow_sole_environment(tmp_path, monkeypatch):
    app=app_at(tmp_path)
    area=app.tracking.upsert_area({'area_id':'tent','name':'GrowRoom','environment':{'name':'RDWC','working_volume_l':125},'select_after_save':True})
    main=area['selected_environment_id']
    extra=app.tracking.upsert_circuit({'name':'Test ortamı','area_id':'tent'})
    app.tracking.upsert_plant({'label':'Domates','circuit_id':extra['id']})
    app.update_hardware({'device_assignments':[{'address':101,'driver':'atlas_ec','name':'EC'},{'address':107,'driver':'atlas_ec','name':'EC 2'}]})
    app.save_channel_binding({'device_id':'i2c_1_65','circuit_id':extra['id']})
    chosen=app.tracking.use_single_environment()
    assert chosen['id']==main and chosen['working_volume_l']==125
    data=app.store.load_state()
    assert list(data['tracking']['circuits'])==[main]
    assert {p['circuit_id'] for p in data['tracking']['plants'].values()}=={main}
    assert {p['circuit_id'] for p in data['tracking']['placements']}=={main}
    assert data['channel_bindings']['i2c_1_65']['circuit_id']==main
    # Existing, newly enrolled and IoT devices share one context without per-channel setup.
    from growasist.monitoring import MonitoringWorker
    for did in ['i2c_1_65','i2c_1_6b','shelly_new','tapo_new']:
        row=MonitoringWorker._context({'device_id':did,'channel_id':'ec','quality':'valid','value':500},data,30)
        assert row['circuit_id']==row['environment_id']==main
        assert row['area_id']=='tent'
    app.tracking.use_single_environment()
    assert app.store.load_state()==data
    assert len(app_at(tmp_path).tracking.overview()['circuits'])==1


def test_new_installation_creates_one_environment_and_rejects_plural_mutations(tmp_path):
    app=app_at(tmp_path)
    env=app.tracking.use_single_environment()
    before=app.store.load_state()
    for payload in [{'name':'İkinci ortam'},{'circuit_id':env['id'],'status':'archived'}]:
        with pytest.raises(ValueError,match='Tek yetiştirme ortamı'):
            app.tracking.upsert_circuit(payload)
        assert app.store.load_state()==before
    with pytest.raises(ValueError):
        app.tracking.upsert_area({'name':'İkinci çadır'})
    changed=app.tracking.upsert_circuit({'circuit_id':env['id'],'growing_method':'RDWC','working_volume_l':150})
    assert changed['working_volume_l']==150
    plant=app.tracking.upsert_plant({'label':'Domates'})
    assert plant['circuit_id']==env['id']
    app.tracking.move_plant({'plant_id':plant['id'],'slot':'2'})
    assert app.tracking.overview()['plants'][plant['id']]['circuit_id']==env['id']
    app.update_hardware({'device_assignments':[{'address':101,'driver':'atlas_ec','name':'EC'}]})
    with pytest.raises(ValueError,match='Tüm cihazlar'):
        app.save_channel_binding({'device_id':'i2c_1_65','circuit_id':''})


def test_single_environment_cannot_be_reopened_by_import(tmp_path):
    app=app_at(tmp_path)
    app.tracking.use_single_environment()
    exported=app.store.export_journal()
    target=app_at(tmp_path,'import')
    target.store.import_home_assistant_export(exported)
    assert target.tracking.overview()['single_environment_id']==app.tracking.overview()['single_environment_id']
    other=app_at(tmp_path,'other')
    other.tracking.upsert_circuit({'name':'Other'})
    with pytest.raises(ValueError):
        app.store.import_home_assistant_export(other.store.export_journal())
    assert len(app.tracking.overview()['circuits'])==1
