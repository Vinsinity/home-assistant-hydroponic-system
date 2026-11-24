"""Device setup and monitoring journeys on disposable data, no physical I/O."""
import json
import os
import sys
import tempfile
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.server import build_handler
from playwright.sync_api import sync_playwright, expect

output=Path(os.environ.get('GROWASIST_QA_OUTPUT','/private/tmp/growasist-device-ui-qa'))
output.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='ga-device-ui-') as temporary:
 app=GrowAsistService(GrowAsistStore(Path(temporary)/'qa.db'))
 area=app.tracking.upsert_area({'area_id':'main','name':'GrowRoom','environment':{'name':'RDWC'},'select_after_save':True})
 app.tracking.use_single_area();env=area['selected_environment_id']
 data=app.store.load_state();samples=[]
 for address,model,value,unit in [(97,'DO',1.48,'mg/L'),(99,'PH',7.323,'pH'),(101,'EC',614.4,'µS/cm'),(102,'RTD',23.8,'°C'),(107,'EC',653.8,'µS/cm')]:
  did=f'i2c_1_{address:02x}';name='EZO '+model+(' · 2' if address==107 else '')
  data['hardware']['device_assignments'].append({'address':address,'name':name,'driver':'atlas_'+model.lower()})
  data.setdefault('i2c_registry',{}).setdefault('candidates',{})[did]={'id':did,'address':address,'online':True,'configured':True,'chip':'Atlas EZO','model':name}
  data['probe_setups'][did]={'device_id':did,'driver':'atlas_'+model.lower(),'status':'test','updated_at':'2026-01-01T00:00:00+00:00'}
  channels=[('ec','İletkenlik',value,unit),('tds','TDS',value*.54,'ppm'),('salinity','Tuzluluk',.3,'PSU'),('specific_gravity','Özgül ağırlık',1,'SG')] if model=='EC' else [(model.lower(),model,value,unit)]
  for channel,label,val,un in channels:
   samples.append({'device_id':did,'channel_id':channel,'kind':'sensor','name':name+' · '+label,'value':val,'unit':un,'quality':'valid','stale_after_seconds':3600,'metadata':{'transport_state':'responding','probe_state':'unknown','calibration_state':'calibrated' if model=='EC' else 'uncalibrated','operator_setup':data['probe_setups'][did],'probe_k':'?K,1.0' if model=='EC' else ''}})
 data['hardware']['device_assignments'].append({'address':64,'name':'Motor kartı','driver':'waveshare_motor_hat','channels':[{'id':'A','name':'Besin A','fluid_id':'unassigned'}]})
 data['i2c_registry']['candidates']['i2c_1_40']={'id':'i2c_1_40','address':64,'online':True,'configured':True,'chip':'PCA9685'}
 data['device_registry']['candidates']={'candidate':{'id':'candidate','name':'Tapo P100','host':'192.0.2.20','vendor':'TP-Link / Tapo','model':'P100','online':True,'category':'grow_iot','identity_confidence':96,'supported':True}}
 app.store.save_state(data);app.telemetry.record(samples)
 # Legacy numeric history remains available alongside new readings, without rewriting it.
 app.telemetry.record([{**samples[0],'quality':'test'}]);old_history=app.telemetry.history()
 app.telemetry.record([samples[0]])
 server=ThreadingHTTPServer(('127.0.0.1',0),build_handler(app.store,'device-ui-qa',app));server.daemon_threads=True
 Thread(target=server.serve_forever,daemon=True).start();base=f'http://127.0.0.1:{server.server_address[1]}'
 fake_device={'id':'shelly_fixture','name':'Priz','host':'192.0.2.10','vendor':'Shelly','adapter':'shelly','channels':[{'id':'switch:0','name':'Anahtar','kind':'switch','controllable':True}],'capabilities':['switch']}
 errors=[];writes=[]
 try:
  with patch('growasist.iot.list_devices',return_value=[fake_device]), sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless=True)
   page=browser.new_page(viewport={'width':1440,'height':1050},reduced_motion='reduce')
   page.add_init_script("sessionStorage.setItem('growasist_api_token','device-ui-qa')")
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('request',lambda r:writes.append(r.url) if r.method=='POST' else None)
   page.goto(base+'/#monitoring');expect(page.locator('.monitor-card')).to_have_count(5)
   expect(page.locator('[data-monitor-channel]')).to_have_count(11)
   assert not any(x in page.locator('[data-view-content]').inner_text() for x in ['Deneme','deneme','Kalibrasyon','Prob kurulumu','Atlas kart ayarları','Cihaz bağla'])
   for n in [4,5,6]:
    page.locator(f'[data-monitor-columns="{n}"]').click()
    assert page.locator('.monitor-grid').evaluate('e=>getComputedStyle(e).gridTemplateColumns.split(" ").length')==n
    heights=page.locator('.monitor-card').evaluate_all('es=>es.map(e=>e.getBoundingClientRect().height)')
    assert max(heights)<190,heights
   page.locator('[data-monitor-columns="5"]').click()
   page.screenshot(path=str(output/'monitoring.png'))
   page.locator('[data-monitor-open="i2c_1_65"]').click()
   expect(page.locator('dialog [data-history]')).to_have_count(4)
   expect(page.locator('dialog [data-bind-reading],dialog [data-atlas-calibrate],dialog [data-probe-setup]')).to_have_count(0)
   page.locator('dialog [data-history][data-channel=tds]').click();expect(page.locator('svg.history-chart')).to_be_visible()
   expect(page.locator('[data-history-quality]')).to_have_count(0);page.locator('[data-dialog-cancel]').click()
   page.locator('[data-monitor-open="i2c_1_61"]').click();page.locator('dialog [data-history]').click()
   expect(page.locator('[data-history-chart]')).to_contain_text('3 sayısal ölçümü');page.locator('[data-dialog-cancel]').click()
   page.locator('.sidebar [data-nb-view="setup/hardware"]').click()
   expect(page.locator('[data-hardware-calibrate]')).to_have_count(5)
   page.screenshot(path=str(output/'hardware.png'))
   page.locator('[data-hardware-calibrate="107"]').click()
   expect(page.locator('[data-dialog-title]')).to_have_text('EZO EC · 2')
   expect(page.locator('[data-atlas-cal-operation]')).to_be_visible()
   page.get_by_text('Kart durumu ve teknik bilgiler',exact=True).click()
   expect(page.locator('.hardware-diagnostics')).to_contain_text('Kalibrasyon kayıtlı')
   # Opening a calibration screen sends no command; cancel its explicit confirmation too.
   count=len(writes);page.once('dialog',lambda d:d.dismiss());page.locator('[data-atlas-calibrate]').click()
   assert len(writes)==count
   page.screenshot(path=str(output/'calibration.png'));page.locator('[data-dialog-cancel]').click()
   page.locator('[data-hardware-address="101"]').click()
   expect(page.locator('dialog [data-bind-reading]')).to_have_count(4)
   page.locator('dialog [data-bind-reading][data-channel=tds]').click()
   page.locator('dialog [name=circuit_id]').select_option(env);page.locator('dialog button[type=submit]').click()
   expect(page.locator('dialog')).not_to_be_visible()
   assert app.store.load_state()['channel_bindings']['i2c_1_65/tds']['circuit_id']==env
   page.locator('[data-hardware-address="64"]').click();page.locator('[data-hardware-pump-calibrate]').click()
   expect(page.locator('[data-dialog-title]')).to_have_text('Kanal A · ölçüm');page.locator('[data-dialog-cancel]').click()
   # Old bookmarks lead to the sole network workspace.
   page.goto(base+'/#connections');expect(page.locator('[data-view-title]')).to_have_text('IoT cihazları')
   assert page.url.endswith('#setup/iot')
   expect(page.locator('.sidebar [data-nb-view=connections]')).to_have_count(0)
   page.screenshot(path=str(output/'iot.png'))
   page.locator('[data-iot-add]').click()
   expect(page.locator('[data-add-connection=shelly]')).to_be_visible()
   expect(page.locator('[data-add-connection=home_assistant]')).not_to_be_visible()
   page.get_by_text('Gelişmiş bağlantılar · isteğe bağlı',exact=True).click()
   expect(page.locator('[data-add-connection=mqtt]')).to_be_visible()
   page.screenshot(path=str(output/'add-iot.png'))
   page.locator('[data-add-connection=shelly]').click()
   page.locator('dialog [name=name]').fill('Yerel priz');page.locator('dialog [name=host]').fill('192.0.2.10')
   page.locator('dialog button[type=submit]').click();expect(page.locator('dialog')).not_to_be_visible()
   expect(page.locator('[data-iot-connections]')).to_be_visible()
   page.locator('[data-discover-connection]').click();page.locator('[name=device_ids]').check()
   page.locator('dialog button[type=submit]').click();expect(page.locator('dialog')).not_to_be_visible()
   expect(page.locator('[data-network-device]')).to_have_count(1)
   page.locator('[data-network-device]').click();page.locator('[data-edit-device-connection]').click()
   expect(page.locator('dialog [name=host]')).to_have_value('192.0.2.10');page.locator('[data-dialog-cancel]').click()
   # Known discovered address is reused, without another menu.
   page.locator('[data-network-candidate=candidate]').click();page.locator('[data-connect-network]').click()
   expect(page.locator('dialog [name=host]')).to_have_value('192.0.2.20');page.locator('[data-dialog-cancel]').click()
   # All other workspaces remain reachable.
   for target in ['journal','tracking','cycles','area','monitoring','dosing','setup/hardware','setup/iot','setup/plants','setup/nutrients','setup/profiles','photos']:
    link=page.locator(f'.sidebar [data-nb-view="{target}"]');label=link.inner_text().strip();link.click()
    expect(page.locator('[data-view-title]')).to_have_text(label)
   for target in ['monitoring','setup/hardware','setup/iot']:
    page.goto(base+'/#'+target);page.set_viewport_size({'width':390,'height':844})
    expect(page.locator('[data-view-title]')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),target
    page.screenshot(path=str(output/(target.replace('/','-')+'-mobile.png')))
   assert app.telemetry.history()[:len(old_history)]==old_history
   assert not any('/calibrate' in w or '/dosing/calibration/' in w or '/probe-setup' in w for w in writes),writes
   assert not errors,errors
   print(json.dumps({'menus':12,'cards':5,'channels':11,'calibration_commands':0,'iot_save_enroll_edit':'passed','environment_binding':'passed','page_errors':errors,'screenshots':str(output)},ensure_ascii=False))
   browser.close()
 finally:
  server.shutdown();server.server_close()
