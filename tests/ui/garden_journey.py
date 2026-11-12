"""Opt-in browser journey; uses isolated storage and never connects to the live Pi.

Install Playwright and its Chromium, then run this file directly.
GROWASIST_BROWSER_PATH optionally selects an installed browser executable.
"""
import base64, json, os, re, tempfile, sys
from datetime import date, timedelta
from pathlib import Path
from http.server import ThreadingHTTPServer
from threading import Thread
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
output = Path(os.environ.get('GROWASIST_QA_OUTPUT', Path(tempfile.gettempdir()) / 'growasist-garden-qa'))
output.mkdir(parents=True, exist_ok=True)
past_day = (date.today() - timedelta(days=2)).isoformat()
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.server import build_handler
from playwright.sync_api import sync_playwright, expect

with tempfile.TemporaryDirectory(prefix='ga-garden-qa-') as temporary:
 app = GrowAsistService(GrowAsistStore(Path(temporary)/'qa.db'))
 server=ThreadingHTTPServer(('127.0.0.1',0),build_handler(app.store,'local-garden-qa',app))
 server.daemon_threads=True
 thread=Thread(target=server.serve_forever,daemon=True); thread.start()
 errors=[]; failures=[]
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get('GROWASIST_BROWSER_PATH'),headless=True)
   context=browser.new_context(viewport={'width':1440,'height':1050})
   page=context.new_page(); page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('response',lambda r:failures.append((r.status,r.url)) if r.status>=400 else None)
   page.add_init_script("sessionStorage.setItem('growasist_api_token','local-garden-qa')")
   page.goto(f'http://127.0.0.1:{server.server_address[1]}/#today')
   def save():
    page.locator('[data-dialog-actions] button[type=submit]').click()
    expect(page.locator('[data-dialog]')).not_to_be_visible()
   def nav(route):
    page.locator('.rail > nav [data-view="'+route+'"]').click()
    expect(page).to_have_url(re.compile('#'+route+'$'))
   expect(page.locator('.ga-onboarding')).to_be_visible()
   page.locator('[data-add-area]').click()
   page.locator('input[name=name]').fill('Çadır A')
   page.locator('select[name=growing_method]').select_option('Soil')
   expect(page.locator('select[name=growing_medium]')).to_have_value('Soil')
   save()
   expect(page.locator('[data-area-switch]')).to_contain_text('Çadır A')
   area_a=app.tracking.overview()['selected_area_id']
   page.locator('[data-ga-add-plant]').click()
   page.locator('input[name=label]').fill('Domates-01')
   page.locator('input[name=species]').fill('Domates')
   save()
   expect(page.locator('.ga-garden-plant')).to_contain_text('Domates-01')
   nav('tracking')
   page.locator('[data-ga-add-plant]').click()
   page.locator('input[name=label]').fill('Bekleyen fide')
   page.locator('select[name=circuit_id]').select_option('')
   save()
   expect(page.locator('.ga-plant-row')).to_have_count(2)
   nav('today')
   page.locator('[data-start-grow]').click()
   expect(page.locator('[data-cycle-mode]')).to_have_value('existing')
   expect(page.locator('[name=tracked_plant_ids]:checked')).to_have_count(1)
   page.locator('input[name=name]').fill('Domates dönemi')
   save()
   expect(page.locator('.ga-cycle-summary')).to_contain_text('Domates dönemi')
   grow_a=app.bootstrap()['active_cultivation']['id']
   assert app.bootstrap()['active_cultivation']['grow_profile_snapshot']=={}
   page.locator('[data-daily-entry=user_note]').click()
   expect(page.locator('[data-scope-summary]')).to_contain_text('Domates dönemi')
   assert not page.locator('.ga-entry-context').evaluate('(n)=>n.open')
   page.locator('textarea[name=note]').fill('İlk gün kontrolü')
   save()
   expect(page.locator('[data-view-content]')).to_contain_text('İlk gün kontrolü')
   page.locator('[data-daily-entry=manual_measurement]').click()
   page.locator('input[name=metric_ph]').fill('6.4')
   save()
   page.locator('[data-daily-entry=water_added]').click()
   page.locator('input[name=amount]').fill('2')
   expect(page.locator('textarea[name=note]')).not_to_have_attribute('required','')
   save()
   page.locator('[data-plant-observe]').click()
   page.locator('textarea[name=note]').fill('Yeni yapraklar sağlıklı')
   page.locator('select[name=health]').select_option('healthy')
   save()
   page.locator('[data-care-add]').click()
   page.locator('input[name=title]').fill('Su seviyesini kontrol et')
   save()
   expect(page.locator('.ga-task-row')).to_contain_text('Su seviyesini kontrol et')
   page.locator('[data-care-done]').click()
   save()
   page.evaluate('scrollTo(0,0)'); page.wait_for_timeout(220)
   page.screenshot(path=str(output / 'today-desktop.png'),full_page=True)
   nav('cycles')
   page.locator('[data-cycle-stage]').click()
   page.locator('select[name=stage]').select_option('bloom')
   save()
   assert app.bootstrap()['active_stage']=='bloom'
   page.locator('[data-ga-add-plant]').click()
   page.locator('input[name=label]').fill('Domates-02')
   expect(page.locator('input[name=join_cycle]')).to_be_checked()
   save()
   assert len([v for v in app.tracking.overview()['plants'].values() if v['cultivation_id']==grow_a])==2
   page.locator('[data-cycle-history]').click()
   expect(page.locator('[data-ga-cultivation]')).to_have_value(grow_a)
   nav('tracking')
   expect(page.locator('.ga-plant-row')).to_have_count(3)
   nav('environments')
   page.locator('[data-ga-add-area]').click()
   page.locator('input[name=name]').fill('Çadır B')
   save()
   area_b=app.tracking.overview()['selected_area_id']
   nav('today')
   expect(page.locator('.ga-garden-plant')).to_have_count(0)
   page.locator('[data-start-grow]').click()
   page.locator('[data-cycle-mode]').select_option('new')
   page.locator('input[name=plant_species]').fill('Marul')
   page.locator('input[name=plant_count]').fill('2')
   page.locator('input[name=name]').fill('Marul dönemi')
   save()
   assert len([g for g in app.bootstrap()['cultivations'] if g['active']])==2
   page.locator('[data-area-switch]').select_option(area_a)
   expect(page.locator('.ga-cycle-summary')).to_contain_text('Domates dönemi')
   page.reload()
   expect(page.locator('[data-area-switch]')).to_have_value(area_a)
   nav('tracking')
   expect(page.locator('.ga-plant-row')).to_have_count(3)
   expect(page.locator('.ga-plant-list')).not_to_contain_text('Marul')
   page.locator('[data-plant-scope]').select_option('all')
   expect(page.locator('.ga-plant-row')).to_have_count(5)
   page.locator('[data-plant-scope]').select_option('area')
   row=page.locator('.ga-plant-row').filter(has_text='Domates-01')
   row.locator('[data-ga-plant-action=history]').click()
   expect(page.locator('[data-ga-day]')).to_have_value('')
   expect(page.locator('.journal-sheet')).to_contain_text('Yeni yapraklar sağlıklı')
   page.locator('[data-diary-reset]').click()
   expect(page.locator('[data-ga-plant-filter]')).to_have_value('')
   page.locator('[data-ga-today]').click()
   expect(page.locator('[data-ga-day]')).not_to_have_value('')
   page.locator('[data-ga-all-days]').click()
   expect(page.locator('[data-ga-day]')).to_have_value('')
   page.locator('[data-ga-day]').fill(past_day)
   page.locator('[data-ga-journal-photo]').click()
   expect(page.locator('input[name=local_date]')).to_have_value(past_day)
   page.locator('input[name=photo]').set_input_files({'name':'test.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBVUAAAAASUVORK5CYII=')})
   page.locator('textarea[name=note]').fill('Geçmiş gün fotoğrafı')
   save()
   expect(page.locator('.journal-sheet')).to_contain_text('Geçmiş gün fotoğrafı')
   expect(page.locator('.ga-photo figcaption time')).to_have_text(past_day)
   page.locator('[data-ga-today]').click()
   expect(page.locator('.journal-sheet')).not_to_contain_text('Geçmiş gün fotoğrafı')
   page.locator('[data-ga-all-days]').click()
   expect(page.locator('.journal-sheet')).to_contain_text('Geçmiş gün fotoğrafı')
   page.wait_for_timeout(200)
   page.screenshot(path=str(output / 'journal-desktop.png'),full_page=True)
   nav('cycles')
   page.locator('[data-cycle-finish]').click()
   save()
   assert app.bootstrap()['active_cultivation'] is None
   assert len([g for g in app.bootstrap()['cultivations'] if g['active']])==1
   expect(page.locator('.ga-cycle-archive')).to_contain_text('Domates dönemi')
   page.locator('[data-start-grow]').click()
   expect(page.locator('[name=tracked_plant_ids]:checked')).to_have_count(2)
   page.locator('input[name=name]').fill('Profil kontrolü')
   page.locator('.advanced-settings > summary').click()
   page.locator('[data-planned-start]').click()
   expect(page.locator('input[name=name]')).to_have_value('Profil kontrolü')
   expect(page.locator('[name=tracked_plant_ids]:checked')).to_have_count(2)
   expect(page.locator('[name=register_plants]')).not_to_be_checked()
   page.locator('[data-dialog-cancel]').click()
   page.locator('[data-start-grow]').click()
   page.locator('input[name=name]').fill('İkinci dönem')
   save()
   assert len(app.bootstrap()['cultivations'])==3
   nav('today')
   page.screenshot(path=str(output / 'active-desktop.png'),full_page=True)
   for width in [390,720,1440]:
    page.set_viewport_size({'width':width,'height':900})
    for route in ['today','tracking','cycles','journal','environments','more','monitoring','setup/overview','setup/hardware']:
     page.goto(f'http://127.0.0.1:{server.server_address[1]}/#{route}')
     expect(page.locator('[data-view-content]')).to_be_visible()
     page.wait_for_timeout(80)
     assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),(width,route)
    if width==390:
     page.locator('.rail > nav [data-view=more]').click()
     page.locator('[data-more-route=environments]').click()
     expect(page.locator('.ga-area')).to_have_count(2)
     nav('today')
     page.wait_for_timeout(220)
     page.screenshot(path=str(output / 'today-mobile.png'),full_page=True)
   assert not errors,errors
   assert not failures,failures
   browser.close()
   print(json.dumps({'ui':'passed','areas':2,'cycles':3,'active_cycles':2,'widths':[390,720,1440],'javascript_errors':errors,'http_errors':failures},ensure_ascii=False))
 except Exception:
  print('JS errors:',errors,'HTTP errors:',failures)
  raise
 finally:
  server.shutdown(); server.server_close(); thread.join(2)
