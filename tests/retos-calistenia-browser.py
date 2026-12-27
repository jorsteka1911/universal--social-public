"""r153 · Retos de calistenia in real Chromium with the real modules. Progress lives only in
localStorage. Checks start, one mark per day (also after reload), broken storage, a 6-day streak
finishing with the medal, sharing that only prepares the text, the technique video and changing
challenge. GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir saves screenshots."""
import json
from datetime import date,timedelta
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
shots=environ.get("GYSTE_SHOTS")
types={'.mjs':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";KEY="gyste-retos-v1:"+UID
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 ctx=b.new_context(viewport={"width":390,"height":820},is_mobile=True,has_touch=True,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 writes=[]
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://retos-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  if r.request.method!='GET':writes.append(url)
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://retos-fixture.test/')
 page.locator('#home-discover-folder > summary').click() # r167: retos live in the «Descubre más» folder (state kept on reload)
 card=page.locator('#gyste-retos-slot .gyste-retos');page.evaluate("document.getElementById('gyste-retos-slot').scrollIntoView()");card.wait_for(timeout=10000)
 assert page.evaluate('!!(document.querySelector("#gyste-shorts-slot").compareDocumentPosition(document.querySelector("#gyste-retos-slot"))&Node.DOCUMENT_POSITION_FOLLOWING)')
 assert card.locator('.gyste-reto-option').count()==3 and 'solo en este teléfono' in card.inner_text()
 if shots:card.scroll_into_view_if_needed();page.screenshot(path=f"{shots}/retos-elegir.png")
 card.get_by_role('button',name='Empezar el reto Primeros pasos').click()
 assert 'Hoy toca el día 1 de 7' in card.inner_text() and 'Sentadillas: 3 series de 8' in card.inner_text()
 card.locator('.gyste-reto-done').click()
 assert card.locator('.gyste-reto-done').is_disabled() and 'Día 1 completado' in card.locator('.gyste-reto-done').inner_text()
 assert 'Vuelve mañana para el día 2' in card.inner_text() and 'Así será mañana' in card.inner_text()
 saved=json.loads(page.evaluate(f'localStorage.getItem("{KEY}")'));assert saved['active']=='primeros-pasos' and len(saved['runs']['primeros-pasos']['done'])==1
 if shots:page.screenshot(path=f"{shots}/retos-dia1.png")
 # Break it: reload and try to mark the same day again.
 page.reload();page.locator('#gyste-retos-slot').wait_for(state='attached',timeout=10000);page.evaluate("document.getElementById('gyste-retos-slot').scrollIntoView()");card.wait_for(timeout=10000)
 assert card.locator('.gyste-reto-done').is_disabled()
 page.evaluate('document.querySelector(".gyste-reto-done").disabled=false;document.querySelector(".gyste-reto-done").click()')
 assert len(json.loads(page.evaluate(f'localStorage.getItem("{KEY}")'))['runs']['primeros-pasos']['done'])==1,"never two marks in one day"
 # Break it: corrupted storage shows the choices again without errors.
 page.evaluate(f'localStorage.setItem("{KEY}","{{{{roto")');page.reload();page.locator('#gyste-retos-slot').wait_for(state='attached',timeout=10000);page.evaluate("document.getElementById('gyste-retos-slot').scrollIntoView()");card.wait_for(timeout=10000)
 assert card.locator('.gyste-reto-option').count()==3
 # Six days done up to yesterday: streak shows, day 7 gives the medal.
 today=date.today();days=[(today-timedelta(days=i)).isoformat() for i in range(6,0,-1)]
 page.evaluate(f'localStorage.setItem("{KEY}",{json.dumps(json.dumps({"active":"core-equilibrio","runs":{"core-equilibrio":{"done":days},"primeros-pasos":{"done":[days[0]]}}}))})')
 page.reload();page.locator('#gyste-retos-slot').wait_for(state='attached',timeout=10000);page.evaluate("document.getElementById('gyste-retos-slot').scrollIntoView()");card.wait_for(timeout=10000)
 assert 'Racha: 6 días seguidos' in card.inner_text() and 'Hoy toca el día 7 de 7' in card.inner_text()
 assert card.locator('.gyste-reto-dots li.is-done').count()==6
 card.locator('.gyste-reto-done').click()
 card.locator('.gyste-reto-medal').wait_for();assert '¡Reto completado!' in card.inner_text() and '🏅 Core y equilibrio' in card.locator('.gyste-reto-medals').inner_text()
 if shots:card.scroll_into_view_if_needed();page.screenshot(path=f"{shots}/retos-medalla.png")
 card.locator('[data-reto-share]').click()
 page.wait_for_function('document.getElementById("posttext")?.value.includes("Core y equilibrio")')
 assert page.locator('#composer').is_visible() and not writes,"sharing only prepares the text"
 card.get_by_role('button',name='Hacer otro reto').click();assert card.locator('.gyste-reto-option').count()==3
 assert '🏅 completado' in card.locator('.gyste-reto-option',has_text='Core y equilibrio').inner_text()
 # Technique video and changing challenge keeps progress.
 card.get_by_role('button',name='Empezar el reto Primeros pasos').click()
 assert 'Hoy toca el día 2 de 7' in card.inner_text()
 card.get_by_role('button',name='🎥 Ver técnica de sentadilla').click()
 page.locator('dialog.gyste-short-viewer[data-short-id="calistenia-sentadilla"]').wait_for(timeout=8000)
 page.locator('.gyste-short-close').click()
 card.get_by_role('button',name='Cambiar de reto').click()
 assert 'se conserva' in card.inner_text()
 card.get_by_role('button',name='Empezar el reto Primeros pasos').click();assert 'día 2 de 7' in card.inner_text()
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1')
 assert not errs,errs
 print("retos de calistenia PASS")
 b.close()
