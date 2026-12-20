"""r185 · Resumen del domingo en Chromium real (360 y 390 px), con el servidor falso de Rachas y el reloj fijado:
el domingo aparece arriba de Mi Círculo; «Ya lo vi» lo guarda solo en el teléfono; un miércoles no aparece.
Incluye 2 pruebas para romperlo. GYSTE_CHROMIUM_EXE opcional."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve()
base=(here.with_name('rachas-browser.py')).read_text().split("def check(",1)[0]
g={"__file__":str(here.with_name('rachas-browser.py'))};exec(base,g)
stub,repo,types=g['stub'],g['repo'],g['types']
from datetime import datetime
SECOND="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
def open_page(b,width,when):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=True,has_touch=True,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 page.clock.set_system_time(when)
 page.add_init_script('localStorage.setItem("qa-mutual","1")')
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://rachas-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and f.parent==repo:return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://rachas-fixture.test/')
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 page.locator('#feed article.post').first.wait_for(timeout=10000)
 return ctx,page,errs,tabs
def check(b,width):
 ctx,page,errs,tabs=open_page(b,width,datetime(2026,12,20,10,0))
 assert page.locator('#gyste-domingo-slot').count()==0,"no sale en Para ti"
 tabs.first.locator('[data-filter=circle]').click()
 card=page.locator('#gyste-domingo-slot:not([hidden])');card.wait_for(timeout=10000)
 txt=card.inner_text()
 assert 'Tu domingo en GYSTE' in txt and 'momento' in txt and 'Tu semana' in txt,txt
 assert card.locator(f'[data-person="{SECOND}"]').count()==1,"la persona del círculo que publicó"
 # arriba, antes de las rachas
 assert page.evaluate('(()=>{const d=document.getElementById("gyste-domingo-slot"),r=document.getElementById("gyste-rachas-slot");return !!r&&!!(d.compareDocumentPosition(r)&Node.DOCUMENT_POSITION_FOLLOWING)})()')
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"sin desplazamiento lateral"
 hs=page.evaluate('[...document.querySelectorAll("#gyste-domingo-slot button")].map(b=>b.getBoundingClientRect().height)')
 assert hs and all(h>=44 for h in hs),hs
 if environ.get("GYSTE_SHOTS"):card.scroll_into_view_if_needed();page.screenshot(path=environ["GYSTE_SHOTS"]+f"/domingo-{width}.png",full_page=False)
 # [romper] pulsar «Ya lo vi» dos veces: se oculta, se guarda la semana y no vuelve al volver a Mi Círculo
 close=page.locator('.gyste-domingo-close');close.click()
 if close.count():close.click(timeout=1000)
 page.wait_for_function('document.getElementById("gyste-domingo-slot").hidden',timeout=5000)
 assert page.evaluate('Object.keys(localStorage).filter(k=>k.startsWith("gyste-domingo-visto:")).map(k=>localStorage.getItem(k))')==["2026-12-20"]
 tabs.first.locator('[data-filter=all]').click();page.locator('#feed article.post').first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=circle]').click();page.locator('#gyste-rachas-slot').wait_for(timeout=10000)
 page.wait_for_timeout(800)
 assert page.locator('#gyste-domingo-slot:not([hidden])').count()==0,"ya visto esta semana"
 assert page.evaluate('qa.postWrites||0')==0,"no escribe nada"
 assert not errs,errs
 ctx.close()
 # [romper] un miércoles no aparece aunque haya publicaciones
 ctx,page,errs,tabs=open_page(b,width,datetime(2026,12,16,10,0))
 tabs.first.locator('[data-filter=circle]').click();page.locator('#gyste-rachas-slot').wait_for(timeout=10000)
 page.wait_for_timeout(800)
 assert page.locator('#gyste-domingo-slot:not([hidden])').count()==0,"miércoles: sin resumen"
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (360,390):check(b,w)
 finally:b.close()
