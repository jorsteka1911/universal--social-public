"""r152 · Ahorro de datos in real Chromium with intercepted backend and the real GYSTE shorts.
Checks the Inicio shortcut, the four levels, that Ligero does not download a short until it is
tapped, that Máximo shows no thumbnails, that Cerrar/Escape change nothing, and persistence.
GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir saves screenshots."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
shots=environ.get("GYSTE_SHOTS")
types={'.mjs':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 ctx=b.new_context(viewport={"width":390,"height":800},is_mobile=True,has_touch=True,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 media=[]
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://saver-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   if f.suffix in ('.mp4','.webp'):media.append(path)
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://saver-fixture.test/')
 pill=page.locator('#gyste-saver-quick');pill.wait_for(timeout=10000)
 assert 'Automático' in pill.inner_text()
 if shots:page.screenshot(path=f"{shots}/ahorro-inicio.png")
 page.locator('#gyste-shorts-slot .gyste-short-card img').first.wait_for(timeout=8000)
 # Break it: change the choice, then Cerrar and Escape: nothing is saved.
 pill.click();dlg=page.locator('#gyste-saver-dialog');dlg.wait_for()
 assert dlg.locator('input[name=gyste-saver]').count()==4 and dlg.locator('input[value=auto]').is_checked()
 assert 'al menos' in dlg.locator('#gyste-saver-meter').inner_text()
 dlg.locator('input[value=max]').check();dlg.locator('#gyste-saver-cancel').click()
 assert page.locator('#gyste-saver-dialog').count()==0 and page.evaluate(f'localStorage.getItem("gyste-data-saver:{UID}")') is None
 pill.click();dlg.wait_for();dlg.locator('input[value=on]').check();page.keyboard.press('Escape')
 page.wait_for_function('!document.querySelector("#gyste-saver-dialog")');assert 'Automático' in pill.inner_text()
 # Ligero: saved, feed redrawn, a short is not downloaded until tapped.
 pill.click();dlg.wait_for()
 if shots:page.screenshot(path=f"{shots}/ahorro-dialogo.png")
 dlg.locator('input[value=on]').check();dlg.locator('#gyste-saver-save').click()
 page.wait_for_function('document.querySelector("#gyste-saver-quick b")?.textContent==="Ligero"')
 assert page.evaluate(f'localStorage.getItem("gyste-data-saver:{UID}")')=='on'
 shorts=page.locator('#gyste-shorts-slot .gyste-shorts');shorts.wait_for(timeout=8000)
 assert shorts.locator('.gyste-short-card img').count()>0,"Ligero keeps the tiny thumbnails"
 media.clear()
 shorts.get_by_role('button',name='Ver vídeo corto: Respira conmigo: 4 y 6 (Espiritualidad)').click()
 viewer=page.locator('dialog.gyste-short-viewer');viewer.wait_for();load=viewer.locator('.gyste-short-load')
 assert load.is_visible() and load.inner_text()=='▶ Ver vídeo · 125 KB',load.inner_text()
 v=viewer.locator('video');page.wait_for_timeout(800)
 assert v.evaluate('v=>v.paused&&v.preload==="none"&&!v.hasAttribute("poster")')
 assert not any(m.endswith('.mp4') for m in media),f"no video download before tapping: {media}"
 if shots:page.screenshot(path=f"{shots}/ahorro-ligero-visor.png")
 load.click()
 if page.evaluate('document.createElement("video").canPlayType(\'video/mp4; codecs="avc1.42E01E"\')'):
  page.wait_for_function('document.querySelector("dialog.gyste-short-viewer video").currentTime>0.3',timeout=8000)
 assert not load.is_visible()
 viewer.locator('.primary',has_text='Siguiente').click();assert load.is_visible(),"next short also waits for a tap"
 viewer.locator('.gyste-short-close').click()
 # Máximo: no thumbnails anywhere in the shorts rail; persists after reload; Apariencia shows it.
 pill.click();dlg.wait_for();dlg.locator('input[value=max]').check();dlg.locator('#gyste-saver-save').click()
 page.wait_for_function('document.querySelector("#gyste-saver-quick b")?.textContent==="Máximo"')
 page.locator('#gyste-shorts-slot .gyste-short-card').first.wait_for(timeout=8000)
 assert page.locator('#gyste-shorts-slot .gyste-short-card img').count()==0
 assert page.locator('#gyste-shorts-slot .gyste-short-noposter').count()==8
 if shots:page.locator('#gyste-shorts-slot').scroll_into_view_if_needed();page.screenshot(path=f"{shots}/ahorro-maximo.png")
 page.reload();pill.wait_for(timeout=10000);assert 'Máximo' in pill.inner_text()
 page.evaluate('goTab("appearance",null,true)');sel=page.locator('#data-saver-toggle');sel.wait_for()
 assert sel.input_value()=='max' and 'Modo máximo activo' in page.locator('#gyste-connection-detail').inner_text()
 sel.select_option('off');page.wait_for_function(f'localStorage.getItem("gyste-data-saver:{UID}")==="off"')
 assert not errs,errs
 print("ahorro de datos PASS")
 b.close()
