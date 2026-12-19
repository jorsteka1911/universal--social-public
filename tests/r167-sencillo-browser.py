"""r167 · Inicio sencillo en Chromium real (360/390/1280): carpetas plegables usables,
herramientas de cada publicación en «⋯ Herramientas», sin desbordes. GYSTE_SHOTS=dir guarda capturas."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
shots=environ.get("GYSTE_SHOTS")
types={'.mjs':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
def run(browser,width):
 mobile=width<700
 ctx=browser.new_context(viewport={"width":width,"height":844},is_mobile=mobile,has_touch=mobile,device_scale_factor=1,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url=='https://inicio-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://inicio-fixture.test/')
 page.locator('.home-launch').wait_for(timeout=10000)
 # 1. launch bar: no duplicate inbox; inbox reachable in the navigation
 assert page.locator('.home-launch [data-tab=messages]').count()==0
 assert page.locator(('.mobile-nav' if mobile else '.desktop-nav')+' [data-tab=messages]').is_visible()
 # 2. post tools folded; opening shows the three tools; Traducir still works
 post=page.locator('#feed article.post').first;post.wait_for()
 tools=post.locator('details.assist-more').first
 assert tools.get_attribute('open') is None
 assert not post.locator('[data-assist=translate]').first.is_visible(),"hidden until opened"
 tools.locator('summary').click()
 for k in ('translate','read','scan'):assert tools.locator(f'[data-assist={k}]').is_visible(),k
 tools.locator('[data-assist=scan]').click()
 dlg=page.locator('dialog.assist-dialog[open]');dlg.wait_for(timeout=5000)
 assert 'señales' in dlg.inner_text().lower() or 'riesgo' in dlg.inner_text().lower()
 page.keyboard.press('Escape')
 # 3. discovery folder: closed, opens, retos inside are usable, state survives a reload
 folder=page.locator('#home-discover-folder');folder.wait_for()
 assert folder.get_attribute('open') is None
 assert not page.locator('#gyste-retos-slot').is_visible()
 page.locator('#home-discover-folder > summary').click()
 retos=page.locator('#gyste-retos-slot .gyste-retos');retos.wait_for(timeout=10000)
 assert retos.get_by_role('button',name='Empezar').first.is_visible()
 if shots:folder.scroll_into_view_if_needed();page.screenshot(path=f"{shots}/r167-carpeta-{width}.png")
 page.reload();page.locator('#home-discover-folder').wait_for()
 assert page.locator('#home-discover-folder').get_attribute('open') is not None,"remembered in this session"
 page.locator('#home-discover-folder > summary').click()
 assert page.locator('#home-discover-folder').get_attribute('open') is None
 # 4. universal: no regional bulletin on Home unless followed
 assert page.locator('[data-editorial-page=cuba]').count()==0
 # 5. menu «Más» still lists every section
 if mobile:
  page.click('#quick-menu-open');menu=page.locator('#quick-menu-dialog[open]');menu.wait_for()
  for t in ('explore','spaces','studio','videos','stories','saved','challenges','learn','pages','business','commercial'):
   assert menu.locator(f'[data-tab={t}]').count()>=1,t
  page.click('#quick-menu-close')
 # 6. no horizontal overflow
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),f"overflow at {width}"
 h=page.evaluate('document.documentElement.scrollHeight')
 if shots:page.evaluate('scrollTo(0,0)');page.screenshot(path=f"{shots}/r167-inicio-{width}.png")
 assert not errs,errs
 ctx.close();return h
with sync_playwright() as p:
 b=p.chromium.launch(**({"executable_path":environ["GYSTE_CHROMIUM_EXE"]} if environ.get("GYSTE_CHROMIUM_EXE") else {}))
 for w in (360,390,1280):print(w,"altura de Inicio",run(b,w))
 b.close()
print("r167 sencillo OK")
