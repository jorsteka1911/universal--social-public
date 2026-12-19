"""r160 · Reel del reto in real Chromium with the real modules: after marking a calistenia day,
«Crear mi reel del día» opens the reel editor ready (text, Calistenia template, challenge card),
records a real 720×1280 video and hands it to the Reels publisher (nothing is published).
A completed challenge offers the medal reel; hostile stored data never breaks it.
GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir."""
import json
from datetime import date,timedelta
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
old='storage:{from:()=>({})},'
assert old in stub
stub=stub.replace(old,'storage:{from:()=>({upload:async()=>{qa.uploads=(qa.uploads||0)+1;return {error:{message:"fixture"}};}})},')
shots=environ.get("GYSTE_SHOTS")
types={'.mjs':'application/javascript','.js':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";KEY="gyste-retos-v1:"+UID
def open_page(b,seed=None,width=390):
 ctx=b.new_context(viewport={"width":width,"height":820},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 if seed is not None:page.add_init_script(f'localStorage.setItem({json.dumps(KEY)},{json.dumps(seed)})')
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://reto-reel-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://reto-reel-fixture.test/')
 page.locator('#home-discover-folder > summary').click() # r167: retos live in the «Descubre más» folder
 card=page.locator('#gyste-retos-slot .gyste-retos');card.wait_for(timeout=10000)
 return ctx,page,errs,card
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  # 1 · day reel
  ctx,page,errs,card=open_page(b)
  card.get_by_role('button',name='Empezar el reto Empuje y brazos').click()
  assert card.locator('[data-reto-reel]').count()==0,"no reel before the day is done"
  card.locator('.gyste-reto-done').click()
  btn=card.locator('[data-reto-reel]');assert 'Crear mi reel del día' in btn.inner_text()
  btn.click()
  dlg=page.locator('dialog.gyste-reel-editor[open]');dlg.wait_for(timeout=8000)
  assert 'Tu reel del reto' in dlg.locator('#gre-title').inner_text()
  txt=dlg.locator('[data-gre-text]').input_value()
  assert txt.startswith('Día 1 de 7 · Reto «Empuje y brazos» 💪'),txt
  assert dlg.locator('[data-gre-template=calistenia]').get_attribute('aria-pressed')=='true'
  if shots:page.wait_for_timeout(600);dlg.locator('canvas').screenshot(path=f"{shots}/reel-reto-canvas.png")
  # the person can still edit the text
  dlg.locator('[data-gre-text]').fill(txt+' Hoy con mi hermano.')
  dlg.locator('[data-gre-make]').click()
  dlg.locator('video').wait_for(state='visible',timeout=30000)
  page.wait_for_function('(()=>{const v=document.querySelector("dialog.gyste-reel-editor video");return v&&v.videoWidth===720&&v.videoHeight===1280})()',timeout=10000)
  dlg.locator('[data-gre-use]').click()
  page.wait_for_function('document.getElementById("posttext")?.value.includes("Hoy con mi hermano.")',timeout=10000)
  assert 'Compartir Reel' in page.locator('#publish').inner_text()
  assert page.evaluate('qa.uploads||0')==0,"nothing published until the person taps Compartir"
  assert not errs,errs;ctx.close();print("day reel PASS")
  # 2 · completed challenge: medal reel
  today=date.today();done=[(today-timedelta(days=6-i)).isoformat() for i in range(7)]
  seed=json.dumps({"active":"core-equilibrio","runs":{"core-equilibrio":{"done":done}},"medals":{"core-equilibrio":today.isoformat()}})
  ctx,page,errs,card=open_page(b,seed,320)
  btn=card.locator('[data-reto-reel]');assert 'Crear reel de mi medalla' in btn.inner_text()
  btn.click();dlg=page.locator('dialog.gyste-reel-editor[open]');dlg.wait_for(timeout=8000)
  assert '7 de 7 días' in dlg.locator('[data-gre-text]').input_value()
  if shots:page.wait_for_timeout(600);dlg.locator('canvas').screenshot(path=f"{shots}/reel-reto-medalla.png")
  page.keyboard.press('Escape');page.wait_for_function('!document.querySelector("dialog.gyste-reel-editor")')
  assert not errs,errs;ctx.close();print("medal reel PASS")
  # 3 · break it: hostile stored data
  ctx,page,errs,card=open_page(b,'{"active":"core-equilibrio","runs":{"core-equilibrio":{"done":["<img src=x onerror=alert(1)>","2026-99-99",42]}},"medals":{"core-equilibrio":"hoy"}}')
  assert card.locator('[data-reto-reel]').count()==0 and 'Hoy toca el día 1 de 7' in card.inner_text(),card.inner_text()
  card.locator('.gyste-reto-done').click();card.locator('[data-reto-reel]').click()
  page.locator('dialog.gyste-reel-editor[open]').wait_for(timeout=8000)
  assert page.locator('dialog.gyste-reel-editor img').count()==0
  assert not errs,errs;ctx.close();print("hostile data PASS")
 finally:b.close()
