"""Opt-in single-area journey against temporary data; never mutates live hardware."""
import json
import os
import sys
import tempfile
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.server import build_handler
from playwright.sync_api import sync_playwright, expect

PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBVUAAAAASUVORK5CYII='
output=Path(os.environ.get('GROWASIST_QA_OUTPUT','/private/tmp/growasist-single-area-qa'));output.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='ga-single-area-') as temporary:
 app=GrowAsistService(GrowAsistStore(Path(temporary)/'qa.db'))
 for aid in ['main','test']:
  app.tracking.upsert_area({'area_id':aid,'name':'GrowRoom' if aid=='main' else 'Test', 'select_after_save':True,
   'dimensions':{'width_cm':150 if aid=='main' else 100,'depth_cm':150,'height_cm':200},
   'lights':[{'model':'LED '+aid,'fixture_count':1,'power_w_each':240}],
   'environment':{'name':'RDWC' if aid=='main' else 'Test ortamı','working_volume_l':125 if aid=='main' else 0}})
 test_env=app.tracking.overview()['selected_environment_id']
 original=app.save_notebook_entry({'request_id':'old-test-note','area_id':'test','environment_id':test_env,'note':'Test alanından gelen kayıt', 'photo':{'data':PNG}})
 app.tracking.upsert_plant({'plant_id':'existing','label':'Mevcut domates','circuit_id':test_env})
 app.tracking.select_area({'area_id':'main'})
 data=app.store.load_state();samples=[]
 for address,model,label,value,unit in [(97,'DO','Çözünmüş oksijen',1.48,'mg/L'),(99,'PH','pH',7.323,'pH'),(101,'EC','İletkenlik',614.4,'µS/cm'),(102,'RTD','Su sıcaklığı',23.8,'°C'),(107,'EC','İletkenlik',653.8,'µS/cm')]:
  did=f'i2c_1_{address:02x}';name='EZO '+model+(' · 2' if address==107 else '')
  data['hardware']['device_assignments'].append({'address':address,'name':name,'driver':'atlas_'+model.lower()})
  channels=[('ec',label,value,unit),('tds','TDS',value*.54,'ppm'),('salinity','Tuzluluk',.3,'PSU'),('specific_gravity','Özgül ağırlık',1,'SG')] if model=='EC' else [(model.lower(),label,value,unit)]
  for channel,metric,val,un in channels:
   samples.append({'device_id':did,'channel_id':channel,'kind':'sensor','name':name+' · '+metric,'value':val,'unit':un,'quality':'valid','stale_after_seconds':3600,'area_id':'test','circuit_id':test_env,'metadata':{'transport_state':'responding','probe_state':'unknown','calibration_state':'calibrated'}})
 app.store.save_state(data);app.telemetry.record(samples)
 with app.telemetry.connection() as db: before_samples=[tuple(r) for r in db.execute('SELECT * FROM telemetry_samples')]
 app.tracking.use_single_environment()
 with app.telemetry.connection() as db: assert [tuple(r) for r in db.execute('SELECT * FROM telemetry_samples')]==before_samples
 assert app.media.list()[0]['id']==original['events'][-1]['data']['media_id']
 server=ThreadingHTTPServer(('127.0.0.1',0),build_handler(app.store,'single-area-qa',app));server.daemon_threads=True
 Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_address[1]}'
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get('GROWASIST_BROWSER_PATH','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),headless=True)
   page=browser.new_page(viewport={'width':1440,'height':1050},reduced_motion='reduce')
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script("sessionStorage.setItem('growasist_api_token','single-area-qa')")
   def route(value):
    page.goto(base+'/#'+value);expect(page.locator('[data-view-content]')).to_be_visible()
   def save():
    page.locator('[data-dialog-actions] button[type=submit]').click();expect(page.locator('[data-dialog]')).not_to_be_visible()
   def close():page.locator('[data-dialog-close]').first.click()
   route('monitoring')
   expect(page.locator('[data-view-title]')).to_have_text('İzleme')
   expect(page.locator('.sidebar [data-nb-view=monitoring]')).to_have_text('İzleme')
   expect(page.locator('[data-nb-area],[data-area-switch],[data-nb-action=add-area]')).to_have_count(0)
   expect(page.locator('.nb-single-area')).to_have_count(1)
   expect(page.locator('.monitor-card')).to_have_count(5)
   for count in [4,5,6]:
    page.locator(f'[data-monitor-columns="{count}"]').click()
    assert page.locator('.monitor-grid').evaluate('e=>getComputedStyle(e).gridTemplateColumns.split(" ").length')==count
   assert page.locator('.monitor-card').evaluate_all('rows=>rows.every(e=>e.getBoundingClientRect().height<210)')
   page.screenshot(path=str(output/'monitoring.png'))
   for target in ['environments','setup/overview']:
    route(target);expect(page).to_have_url(base+'/#area')
    expect(page.locator('[data-view-title]')).to_have_text('Alan ayarları')
    expect(page.locator('[data-ga-edit-environment]')).to_have_count(1)
    expect(page.locator('[data-nb-action=add-environment], [data-ga-select-environment], [data-monitor-circuit]')).to_have_count(0)
   page.screenshot(path=str(output/'settings.png'))
   page.locator('[data-nb-action=edit-area]').click()
   expect(page.locator('select[name=status]')).to_have_count(0)
   page.locator('input[name=name]').fill('Tek alan');save()
   expect(page.locator('.nb-single-area b')).to_have_text('Tek alan')
   page.locator('[data-ga-edit-environment]').click()
   expect(page.locator('select[name=status],select[name=area_id],input[name=name]')).to_have_count(0)
   page.locator('select[name=growing_method]').select_option('Coco');page.locator('select[name=growing_medium]').select_option('Coco coir');save()
   expect(page.locator('.settings-layout')).to_contain_text('Coco')
   assert len(app.tracking.overview()['circuits'])==1
   route('tracking');expect(page.locator('.plant-table')).to_contain_text('Mevcut domates')
   page.locator('[data-nb-action=add-plant]').click();expect(page.locator('select[name=circuit_id]')).to_have_count(0);page.locator('input[name=label]').fill('Yeni domates');page.locator('input[name=species]').fill('Domates');save()
   expect(page.locator('.plant-table')).to_contain_text('Yeni domates')
   route('journal');expect(page.locator('.timeline')).to_contain_text('Test alanından gelen kayıt')
   page.locator('[data-nb-action=add-task]').click()
   expect(page.locator('select[name=environment_id]')).to_have_count(0);close()
   expect(page.locator('.photo-record img')).to_be_visible()
   page.locator('textarea[name=note]').fill('Tek alan günlüğü');page.locator('[data-nb-composer] button[type=submit]').click()
   expect(page.locator('.timeline')).to_contain_text('Tek alan günlüğü')
   # Old-area drafts stay independently recoverable, even with a same-day new draft.
   page.evaluate("""async ()=>{const d={key:['test',gaAreaDay(),'',''].join(':'),note:'Önceki alanın taslağı',measure:false,metrics:{},action:'',values:{},photo:null,plant:'',pending:null};await nbDraftWrite(d);nbUI.drafts.set(d.key,d);nbRenderJournal();}""")
   page.get_by_text('Kaydedilmemiş taslaklar · 1',exact=True).click();page.locator('[data-nb-draft]').click()
   expect(page.locator('textarea[name=note]')).to_have_value('Önceki alanın taslağı')
   page.locator('[data-nb-composer] button[type=submit]').click();expect(page.locator('.timeline')).to_contain_text('Önceki alanın taslağı')
   page.locator('[data-nb-action=all-days]').click();expect(page.locator('[data-nb-composer]')).to_be_visible()
   page.locator('.nb-daily-summary summary').click();expect(page.locator('.ga-day-index button')).to_have_count(1)
   page.screenshot(path=str(output/'journal.png'))
   route('cycles');page.locator('[data-nb-action=start-cycle]').click()
   expect(page.locator('.dialog-note')).to_contain_text('Coco')
   expect(page.locator('select[name=area_id],select[name=environment_id]')).to_have_count(0)
   page.locator('input[name=tracked_plant_ids]').first.uncheck()
   page.locator('input[name=tracked_plant_ids]').last.check();save()
   expect(page.locator('.cycle-banner')).to_be_visible()
   page.reload();expect(page.locator('.cycle-banner')).to_be_visible()
   assert app.bootstrap()['active_cultivation']['area_id']=='main'
   # Every former tool/library stays reachable; titles match the sidebar.
   routes=['journal','tracking','cycles','area','monitoring','dosing','setup/hardware','setup/iot','setup/plants','setup/nutrients','setup/profiles','photos']
   for target in routes:
    link=page.locator(f'.sidebar [data-nb-view="{target}"]');label=link.inner_text().strip();link.click()
    expect(page.locator('[data-view-title]')).to_have_text(label)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),target
   route('monitoring');page.set_viewport_size({'width':390,'height':844})
   expect(page.locator('.monitor-card')).to_have_count(5)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   page.locator('[data-nb-action=menu]').click();page.locator('.sidebar [data-nb-view=journal]').click()
   expect(page.locator('[data-nb-composer]')).to_be_visible()
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   page.screenshot(path=str(output/'mobile-journal.png'))
   assert not errors,errors
   print(json.dumps({'navigation':len(routes),'areas':len(app.tracking.overview()['areas']),'environments':len(app.tracking.overview()['circuits']),'old_events_preserved':all(e in app.store.load_state()['events'] for e in original['events']),'page_errors':errors,'screenshots':str(output)},ensure_ascii=False))
   browser.close()
 finally:server.shutdown();server.server_close()
