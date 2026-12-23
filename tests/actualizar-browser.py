"""r159 · Actualizador in real Chromium: notice when a newer version is published, never for the
same/older/broken version.json, menu ⋯ shows the version and «Buscar actualizaciones», updating
asks before losing a draft, cleans the address and does not loop. GYSTE_CHROMIUM_EXE optional."""
import json,re
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
types={'.mjs':'application/javascript','.js':'application/javascript'}
html=(repo/'index.html').read_text()
BUILD=re.search(r'<meta name="gyste-build" content="([^"]+)">',html).group(1)
NEWER="2027-01-02-r999-futura"
def run(b,remote,width=390):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 dialogs=[];page.on("dialog",lambda d:(dialogs.append(d.message),d.dismiss()))
 hits=[];navs=[]
 page.on("framenavigated",lambda f:navs.append(f.url) if f==page.main_frame else None)
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if path=='/version.json':
   hits.append(url)
   if remote=='500':return r.fulfill(status=500,body='error')
   if remote=='garbage':return r.fulfill(body='<html>no</html>',content_type='text/html')
   return r.fulfill(body=json.dumps({"build":remote}),content_type='application/json',headers={"cache-control":"no-store"})
  if path=='/' and urlparse(url).netloc=='upd-fixture.test':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and f.parent==repo:return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://upd-fixture.test/')
 page.locator('#quick-menu-open').wait_for(timeout=10000)
 return ctx,page,errs,dialogs,hits,navs
def menu_check(page):
 page.locator('#quick-menu-open').click();m=page.locator('#quick-menu-dialog');m.wait_for()
 assert 'Versión de GYSTE:' in m.inner_text()
 page.locator('#gyste-menu-update').click()
 st=page.locator('#gyste-menu-update-status');page.wait_for_function('document.getElementById("gyste-menu-update-status").textContent.length>0&&!document.getElementById("gyste-menu-update-status").textContent.startsWith("Buscando")',timeout=12000)
 return st.inner_text()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  # 1 · newer version: automatic notice
  ctx,page,errs,dialogs,hits,navs=run(b,NEWER)
  banner=page.locator('#gyste-update-banner');banner.wait_for(timeout=8000)
  assert 'Hay una versión nueva de GYSTE' in banner.inner_text() and 'r999 · 2 ene 2027' in banner.inner_text()
  bb=banner.bounding_box();assert bb['x']>=0 and bb['x']+bb['width']<=390 and bb['y']+bb['height']<=800,bb
  banner.locator('[data-gyste-update-later]').click();assert banner.count()==0
  # break it 1 · a draft is not lost: updating asks first, and «Cancelar» keeps you here
  page.locator('#quick-compose').click();page.locator('#posttext').fill('Borrador importante')
  txt=menu_check(page);assert 'Versión nueva disponible: r999' in txt,txt
  assert 'Actualizar ahora' in page.locator('#gyste-menu-update').inner_text()
  n=len(navs);page.locator('#gyste-menu-update').click();page.wait_for_timeout(800)
  assert dialogs and 'Tienes texto sin enviar' in dialogs[-1],dialogs
  assert len(navs)==n and page.locator('#posttext').input_value()=='Borrador importante',"stayed, draft kept"
  # update without draft: reload with a clean address
  page.evaluate('document.getElementById("posttext").value=""');page.locator('#gyste-menu-update').click()
  for _ in range(80):
   if any('gyste-v=' in u for u in navs):break
   page.wait_for_timeout(100)
  assert any('gyste-v=r999' in u or 'gyste-v=2027-01-02-r999' in u for u in navs),navs
  page.locator('#quick-menu-open').wait_for(timeout=10000)
  page.wait_for_function('!location.search.includes("gyste-v")',timeout=5000)
  # break it 2 · server still serves the old version: no notice loop, manual check explains
  page.wait_for_timeout(5500);assert page.locator('#gyste-update-banner').count()==0,"no loop after a tried update"
  txt=menu_check(page);assert 'todavía se está publicando' in txt,txt
  assert not errs,errs;ctx.close();print("newer PASS")
  # r227 · tocar el cartel sin conexión: se queda donde estaba y puede repetir; con conexión, actualiza.
  ctx,page,errs,dialogs,hits,navs=run(b,NEWER);banner=page.locator('#gyste-update-banner');banner.wait_for(timeout=8000)
  btn=banner.locator('[data-gyste-update-now]');assert btn.bounding_box()['height']>=50
  if environ.get('GYSTE_SHOTS'):page.screenshot(path=environ['GYSTE_SHOTS']+'/r227.png')
  page.route('**/?gyste-v=*',lambda r:r.abort());n=len(navs);btn.click()
  page.wait_for_function('document.querySelector("[data-gyste-update-note]").textContent.includes("no hay buena conexión")',timeout=8000)
  assert len(navs)==n and page.locator('#quick-menu-open').is_visible(),"sin conexión no se pierde la página"
  page.evaluate('gysteCallSlot={controller:{busy:()=>true}}');btn.click()
  page.wait_for_function('document.querySelector("[data-gyste-update-note]").textContent.includes("Termina la llamada")',timeout=5000);assert len(navs)==n
  page.evaluate('gysteCallSlot=null');page.unroute('**/?gyste-v=*');btn.click()
  for _ in range(80):
   if any('gyste-v=' in u for u in navs[n:]):break
   page.wait_for_timeout(100)
  assert any('gyste-v=' in u for u in navs[n:]),navs
  assert not errs,errs;ctx.close();print("banner PASS")
  # 2 · same version: silent, manual says up to date
  ctx,page,errs,dialogs,hits,navs=run(b,BUILD)
  page.wait_for_timeout(5500);assert page.locator('#gyste-update-banner').count()==0 and len(hits)==1,hits
  # visible again within 5 minutes: no extra download
  page.evaluate('document.dispatchEvent(new Event("visibilitychange"))');page.wait_for_timeout(300);assert len(hits)==1
  txt=menu_check(page);assert 'Tienes la versión más nueva' in txt,txt
  assert not errs,errs;ctx.close();print("same PASS")
  # 3 · older, broken or failing version.json: never a notice, never an error
  for remote in ("2026-01-01-r100-vieja","garbage","500"):
   ctx,page,errs,dialogs,hits,navs=run(b,remote,320)
   page.wait_for_timeout(5500);assert page.locator('#gyste-update-banner').count()==0,remote
   txt=menu_check(page)
   assert ('Tienes la versión más nueva' in txt) if remote.startswith('2026') else ('No se pudo comprobar' in txt),(remote,txt)
   assert not errs,errs;ctx.close();print(remote,"PASS")
 finally:b.close()
