"""Device setup and monitoring journeys on disposable data, no physical I/O."""
import json
import math
from datetime import datetime,timedelta,timezone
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
def check_form_contrast(page):
 # Check rendered colors, including placeholders and inherited/transparent surfaces.
 failures=page.locator('input,select,textarea').evaluate_all('''fields => {
  const rgb = color => (color.match(/[\\d.]+/g)||[]).map(Number);
  const luminance = values => values.slice(0,3).reduce((sum,v,i) => {
   v/=255; return sum+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  },0);
  const background = el => {
   if(!el) return [255,255,255];
   const color=rgb(getComputedStyle(el).backgroundColor), alpha=color[3]??1;
   if(alpha===1) return color;
   return background(el.parentElement).slice(0,3).map((v,i)=>v*(1-alpha)+color[i]*alpha);
  };
  const ratio = (a,b) => (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  return fields.filter(el=>el.checkVisibility()&&!el.disabled&&!['checkbox','radio','range','file','color','hidden'].includes(el.type)).flatMap(el=>{
   const bg=luminance(background(el)), fg=luminance(rgb(getComputedStyle(el).color));
   const placeholder=el.placeholder ? luminance(rgb(getComputedStyle(el,'::placeholder').color)) : fg;
   return bg<.8 || ratio(bg,fg)<4.5 || ratio(bg,placeholder)<4.5 ? [{field:el.name||el.outerHTML.slice(0,160),bg,contrast:ratio(bg,fg),placeholder:ratio(bg,placeholder)}] : [];
  });
 }''')
 assert not failures,(page.url,failures)

with tempfile.TemporaryDirectory(prefix='ga-device-ui-') as temporary:
 app=GrowAsistService(GrowAsistStore(Path(temporary)/'qa.db'))
 area=app.bootstrap()['growing_area'];env=area['environment_id']
 data=app.store.load_state();samples=[]
 for address,model,value,unit in [(97,'DO',1.48,'mg/L'),(99,'PH',7.323,'pH'),(101,'EC',614.4,'µS/cm'),(102,'RTD',23.8,'°C'),(107,'EC',653.8,'µS/cm')]:
  did=f'i2c_1_{address:02x}';name='EZO '+model+(' · 2' if address==107 else '')
  data['hardware']['device_assignments'].append({'address':address,'name':name,'driver':'atlas_'+model.lower()})
  data.setdefault('i2c_registry',{}).setdefault('candidates',{})[did]={'id':did,'address':address,'online':True,'configured':True,'chip':'Atlas EZO','model':name}
  data['probe_setups'][did]={'device_id':did,'driver':'atlas_'+model.lower(),'status':'test','updated_at':'2026-01-01T00:00:00+00:00'}
  channels=[('ec','İletkenlik',value,unit),('tds','TDS',value*.54,'ppm'),('salinity','Tuzluluk',.3,'PSU'),('specific_gravity','Özgül ağırlık',1,'SG')] if model=='EC' else [('dissolved_oxygen' if model=='DO' else model.lower(),model,value,unit)]
  for channel,label,val,un in channels:
   samples.append({'device_id':did,'channel_id':channel,'kind':'sensor','name':name+' · '+label,'value':val,'unit':un,'quality':'valid','stale_after_seconds':3600,'metadata':{'transport_state':'responding','probe_state':'unknown','calibration_state':'calibrated' if model=='EC' else 'uncalibrated','operator_setup':data['probe_setups'][did],'probe_k':'?K,1.0' if model=='EC' else ''}})
 data['hardware']['device_assignments'].append({'address':64,'name':'Motor kartı','driver':'waveshare_motor_hat','channels':[{'id':'A','name':'Besin A','fluid_id':'unassigned'}]})
 data['i2c_registry']['candidates']['i2c_1_40']={'id':'i2c_1_40','address':64,'online':True,'configured':True,'chip':'PCA9685'}
 data['device_registry']['candidates']={'candidate':{'id':'candidate','name':'Tapo P100','host':'192.0.2.20','vendor':'TP-Link / Tapo','model':'P100','online':True,'category':'grow_iot','identity_confidence':96,'supported':True}}
 app.store.save_state(data)
 # Reproduce the live DO outage: an old percent-channel error must disappear
 # from the card when the device confirms that only mg/L output is enabled.
 app.telemetry.record([{**samples[0], 'channel_id':'dissolved_oxygen_saturation',
                       'value':None, 'quality':'unavailable', 'error':'I2C offline',
                       'metadata':{'driver':'atlas_do'}}])
 samples[0]['metadata'].update(driver='atlas_do',output_parameters=['MG'])
 graph_samples=[]
 for i in range(72,0,-1):
  for row in [s for s in samples if s['channel_id']=='tds']:
   graph_samples.append({**row,'observed_at':(datetime.now(timezone.utc)-timedelta(minutes=i*20)).isoformat(),'value':row['value']+math.sin(i/8)*18,'stale_after_seconds':1800})
 app.telemetry.record(graph_samples);app.telemetry.record(samples)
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
   assert not any(x in page.locator('[data-view-content]').inner_text() for x in ['Deneme','deneme','Kalibrasyon','Prob kurulumu','Atlas kart ayarları','Cihaz bağla','Okunamadı','I2C offline'])
   expect(page.locator('[data-monitor-channel="dissolved_oxygen_saturation"]')).to_have_count(0)
   for n in [4,5,6]:
    page.locator(f'[data-monitor-columns="{n}"]').click()
    assert page.locator('.monitor-grid').evaluate('e=>getComputedStyle(e).gridTemplateColumns.split(" ").length')==n
    heights=page.locator('.monitor-card').evaluate_all('es=>es.map(e=>e.getBoundingClientRect().height)')
    assert max(heights)<190,heights
   page.locator('[data-monitor-columns="5"]').click()
   page.screenshot(path=str(output/'monitoring.png'))
   page.locator('[data-monitor-open="i2c_1_65"]').click()
   expect(page.locator('[data-trend-primary]')).to_have_value(json.dumps(['i2c_1_65','tds'],separators=(',',':')))
   expect(page.locator('[data-trend-content] svg')).to_be_visible()
   expect(page.locator('dialog[open]')).to_have_count(0)
   page.locator('[data-trend-compare]').select_option(json.dumps(['i2c_1_6b','tds'],separators=(',',':')))
   expect(page.locator('.trend-series')).to_have_count(2)
   page.locator('[data-monitor-trend]').scroll_into_view_if_needed()
   page.screenshot(path=str(output/'ec-comparison.png'))
   page.locator('[data-trend-scrubber]').focus();page.locator('[data-trend-scrubber]').press('Home')
   expect(page.locator('[data-trend-inspect] time')).to_be_visible()

   page.locator('[data-trend-period="720"]').click()
   expect(page.locator('[data-trend-period="720"]')).to_have_attribute('aria-pressed','true')
   expect(page.locator('[data-trend-content]')).not_to_have_attribute('aria-busy','true')
   page.locator('[data-monitor-open="i2c_1_61"]').click()
   expect(page.locator('.trend-stats')).to_contain_text('3 ölçüm')
   page.route('**/api/v1/telemetry/chart?**',lambda route:route.fulfill(status=503,json={'message':'Geçici bağlantı hatası'}))
   page.locator('[data-trend-period="6"]').click()
   expect(page.locator('[data-trend-retry]')).to_be_visible()
   page.unroute('**/api/v1/telemetry/chart?**')
   page.locator('[data-trend-retry]').click()
   expect(page.locator('[data-trend-content] svg')).to_be_visible()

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
   expect(page.locator('dialog [data-bind-reading]')).to_have_count(0)
   page.locator('[data-dialog-cancel]').click()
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
    expect(page.locator('[data-setup-view],.setup-modules')).to_have_count(0)
    check_form_contrast(page)
   page.locator('.sidebar [data-nb-view="setup/nutrients"]').click()
   expect(page.locator('[data-nutrient-view]')).to_have_count(2)
   page.locator('[data-nutrient-view="mine"]').click()
   expect(page.locator('.my-nutrients')).to_be_visible()
   page.locator('[data-nutrient-view="products"]').click()
   expect(page.locator('.nutrient-catalog')).to_be_visible()
   check_form_contrast(page)
   page.screenshot(path=str(output/'nutrients.png'))
   page.locator('.sidebar [data-nb-view="setup/plants"]').click()
   page.locator('[data-plant-id="cannabis"]').click()
   page.locator('[data-cultivar-breeder]').select_option('anesia_seeds')
   expect(page.locator('.cultivar-row')).to_have_count(122)
   page.locator('[data-cultivar-search]').fill('Think Tank')
   expect(page.locator('.cultivar-row')).to_have_count(2)
   assert all('Anesia Seeds' in text for text in page.locator('.cultivar-row').all_text_contents())
   page.screenshot(path=str(output/'anesia-library.png'))
   page.locator('.sidebar [data-nb-view="setup/profiles"]').click()
   expect(page.locator('[data-profile-summary]')).to_contain_text('aşama')
   expect(page.locator('#profile-purpose-help')).to_be_visible()
   expect(page.locator('.profile-library-heading')).not_to_contain_text('Her profili istediğin bitkiyle')
   page.locator('.target-row').first.locator(':scope > summary').click()
   expect(page.locator('[name="stage.germination.planned_days"]')).to_be_visible()
   check_form_contrast(page)
   page.screenshot(path=str(output/'profiles.png'))
   for target in ['monitoring','setup/hardware','setup/iot','setup/plants','setup/profiles','setup/nutrients']:
    page.goto(base+'/#'+target);page.set_viewport_size({'width':390,'height':844})
    expect(page.locator('[data-view-title]')).to_be_visible()
    expect(page.locator('[data-setup-view],.setup-modules')).to_have_count(0)
    check_form_contrast(page)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),target
    page.screenshot(path=str(output/(target.replace('/','-')+'-mobile.png')))
    if target=='monitoring':
     page.locator('[data-monitor-trend]').scroll_into_view_if_needed()
     expect(page.locator('[data-trend-content] svg')).to_be_visible()
     assert page.locator('.trend-plot').evaluate('e=>e.scrollWidth<=e.clientWidth')
     assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
     page.screenshot(path=str(output/'chart-mobile.png'))
   assert app.telemetry.history()[:len(old_history)]==old_history
   assert not any('/calibrate' in w or '/dosing/calibration/' in w or '/probe-setup' in w for w in writes),writes
   assert not errors,errors
   print(json.dumps({'menus':12,'cards':5,'channels':11,'calibration_commands':0,'iot_save_enroll_edit':'passed','automatic_environment':'passed','page_errors':errors,'screenshots':str(output)},ensure_ascii=False))
   browser.close()
 finally:
  server.shutdown();server.server_close()
