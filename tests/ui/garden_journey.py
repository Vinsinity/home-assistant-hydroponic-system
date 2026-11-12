"""Opt-in UI regression journey on temporary storage, never on the live Pi.

Requires Playwright/Chromium. GROWASIST_BROWSER_PATH selects an installed
browser; GROWASIST_QA_OUTPUT selects the screenshot directory.
"""
import base64
import json
import os
import sys
import tempfile
from datetime import date, timedelta
from http.server import ThreadingHTTPServer
from pathlib import Path
from threading import Thread

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from growasist.service import GrowAsistService
from growasist.storage import GrowAsistStore
from growasist.server import build_handler
from playwright.sync_api import sync_playwright, expect

PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBVUAAAAASUVORK5CYII='
output = Path(os.environ.get('GROWASIST_QA_OUTPUT', Path(tempfile.gettempdir()) / 'growasist-notebook-qa'))
output.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix='ga-notebook-qa-') as temporary:
 app = GrowAsistService(GrowAsistStore(Path(temporary) / 'qa.db'))
 server = ThreadingHTTPServer(('127.0.0.1', 0), build_handler(app.store, 'local-garden-qa', app))
 server.daemon_threads = True
 thread = Thread(target=server.serve_forever, daemon=True); thread.start()
 errors = []; failures = []
 try:
  with sync_playwright() as p:
   browser = p.chromium.launch(executable_path=os.environ.get('GROWASIST_BROWSER_PATH'), headless=True)
   page = browser.new_page(viewport={'width':1440, 'height':1050})
   page.on('pageerror', lambda e:errors.append(str(e)))
   page.on('response', lambda r:failures.append((r.status,r.url)) if r.status>=400 else None)
   base = f'http://127.0.0.1:{server.server_address[1]}'
   page.goto(base)
   page.get_by_label('Erişim anahtarı', exact=True).fill('local-garden-qa')
   page.get_by_role('button', name='Sisteme bağlan', exact=True).click()
   def save():
    page.locator('[data-dialog-actions] button[type=submit]').click()
    expect(page.locator('[data-dialog]')).not_to_be_visible()
   def route(value):
    page.goto(base + '/#' + value)
    expect(page.locator('[data-view-content]')).to_be_visible()
   expect(page.locator('.nb-first-area')).to_be_visible()
   page.locator('.nb-first-area [data-nb-action=add-area]').click()
   page.locator('input[name=name]').fill('Çadır A')
   page.locator('select[name=growing_method]').select_option('Soil')
   expect(page.locator('select[name=growing_medium]')).to_have_value('Soil')
   save()
   area_a = app.tracking.overview()['selected_area_id']
   route('tracking')
   page.locator('[data-nb-action=add-plant]').click()
   page.locator('input[name=label]').fill('Domates-01')
   page.locator('input[name=species]').fill('Domates'); save()
   expect(page.locator('.plant-table')).to_contain_text('Domates-01')
   route('cycles')
   page.locator('[data-nb-action=start-cycle]').click()
   expect(page.locator('[name=tracked_plant_ids]:checked')).to_have_count(1)
   page.locator('input[name=name]').fill('Domates dönemi'); save()
   grow_a = app.bootstrap()['active_cultivation']['id']
   assert app.bootstrap()['active_cultivation']['grow_profile_snapshot'] == {}
   route('journal')
   page.get_by_role('textbox', name='Günlük notu').fill('Sabah kontrolü')
   page.locator('[data-nb-action=attach-measure]').click()
   page.locator('[name=metric_ph]').fill('6.4')
   page.locator('[data-nb-action=attach-action]').click()
   page.locator('[name=amount]').fill('2')
   page.locator('[data-nb-photo-input]').set_input_files({'name':'test.png','mimeType':'image/png','buffer':base64.b64decode(PNG)})
   expect(page.locator('.attachment')).to_be_visible()
   page.locator('[data-nb-composer] button[type=submit]').click()
   expect(page.locator('.timeline .entry').filter(has_text='Sabah kontrolü')).to_have_count(1)
   assert len(app.media.list()) == 1
   group = [e for e in app.store.load_state()['events'] if e.get('data',{}).get('entry_group_note') == 'Sabah kontrolü']
   assert len(group) == 3
   assert len({e['data']['entry_group_id'] for e in group}) == 1
   # Draft survives reload and stays in its area.
   page.get_by_role('textbox', name='Günlük notu').fill('A alanının taslağı')
   page.reload()
   expect(page.get_by_role('textbox', name='Günlük notu')).to_have_value('A alanının taslağı')
   page.locator('nav [data-nb-action=add-area]').click()
   page.locator('input[name=name]').fill('Çadır B'); save()
   area_b = app.tracking.overview()['selected_area_id']
   expect(page.get_by_role('textbox', name='Günlük notu')).to_have_value('')
   route('cycles'); page.locator('[data-nb-action=start-cycle]').click()
   page.locator('[data-cycle-mode]').select_option('new')
   page.locator('input[name=plant_species]').fill('Marul')
   page.locator('input[name=plant_count]').fill('2')
   page.locator('input[name=name]').fill('Marul dönemi'); save()
   assert len([g for g in app.bootstrap()['cultivations'] if g['active']]) == 2
   page.locator(f'[data-nb-area="{area_a}"]').click()
   expect(page.locator('.cycle-banner')).to_contain_text('Domates dönemi')
   route('journal')
   expect(page.get_by_role('textbox', name='Günlük notu')).to_have_value('A alanının taslağı')
   past_day = (date.today()-timedelta(days=2)).isoformat()
   page.locator('[data-nb-date]').fill(past_day)
   page.get_by_role('textbox', name='Günlük notu').fill('Geçmiş hazırlık')
   page.locator('[data-nb-composer] button[type=submit]').click()
   expect(page.locator('.timeline')).to_contain_text('Geçmiş hazırlık')
   page.locator('[data-nb-action=today]').click()
   expect(page.locator('.timeline')).not_to_contain_text('Geçmiş hazırlık')
   page.locator('[data-nb-action=all-days]').click()
   expect(page.locator('.timeline')).to_contain_text('Geçmiş hazırlık')
   route('cycles'); page.locator('[data-nb-action=finish-cycle]').click(); save()
   assert app.bootstrap()['active_cultivation'] is None
   assert len([g for g in app.bootstrap()['cultivations'] if g['active']]) == 1
   expect(page.locator('.ga-cycle-archive')).to_contain_text('Domates dönemi')
   page.locator('[data-nb-action=start-cycle]').click()
   expect(page.locator('[name=tracked_plant_ids]:checked')).to_have_count(1)
   page.locator('input[name=name]').fill('İkinci dönem'); save()
   for width in [390,720,1440]:
    page.set_viewport_size({'width':width,'height':900})
    for view in ['journal','tracking','cycles','area','environments','photos','monitoring','connections','dosing','setup/plants','setup/profiles','setup/nutrients','setup/hardware','setup/iot']:
     route(view)
     assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width,view)
    route('journal')
    if width == 390:
     page.locator('[data-nb-action=menu]').click()
     for view in ['monitoring','connections','dosing','setup/hardware','setup/iot','setup/plants','setup/nutrients','setup/profiles','photos']:
      expect(page.locator(f'.sidebar [data-nb-view="{view}"]')).to_be_visible()
     page.keyboard.press('Escape')
    page.screenshot(path=str(output / f'notebook-{width}.png'),full_page=True)
   assert not errors, errors
   assert not failures, failures
   print(json.dumps({'ui':'passed','areas':2,'active_cycles':2,'widths':[390,720,1440]}))
   browser.close()
 finally:
  server.shutdown(); server.server_close(); thread.join(2)
