"""Inicio r149 in real Chromium with intercepted backend and the real GYSTE shorts.
Checks: launch bar first, tall stories (or GYSTE shorts when there are none), shorts rail
after the first post with topic chips, vertical viewer, quick call, edge-to-edge posts.
GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir saves screenshots."""
from os import environ
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
stub=stub.replace('if(table==="gyste_stories")data=','if(table==="gyste_stories"&&!qa.noStories)data=',1)
assert 'qa.noStories' in stub
shots=environ.get("GYSTE_SHOTS")
types={'.mjs':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
def run(browser,width,no_stories=False):
 ctx=browser.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,device_scale_factor=1,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 page.add_init_script("window.qaCalls=[];const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='gyste-call-start-v1')window.qaCalls.push(v);return set.call(this,k,v);};"+("window.qaNoStories=true;" if no_stories else ""))
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub.replace('window.qa={','window.qa={noStories:!!window.qaNoStories,'),content_type='application/javascript')
  if url=='https://inicio-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://inicio-fixture.test/')
 launch=page.locator('.home-launch');launch.wait_for(timeout=10000)
 assert page.locator('.gyste-home-heading').count()==0,"old hero card removed"
 assert launch.bounding_box()['y']<260,"launch bar is at the top"
 assert page.evaluate('!!(document.querySelector(".home-launch").compareDocumentPosition(document.querySelector("#home-story-rail"))&Node.DOCUMENT_POSITION_FOLLOWING)')
 for tab in ('reels','videos'):assert launch.locator(f'[data-tab={tab}]').is_visible(),tab
 assert page.locator('.mobile-nav [data-tab=messages]' if width<700 else '.desktop-nav [data-tab=messages]').is_visible(),'inbox in the navigation (r167)'
 rail=page.locator('#home-story-rail')
 if no_stories:
  page.locator('#home-story-rail .gyste-short-story').first.wait_for(timeout=8000)
  assert rail.locator('.gyste-short-story').count()==4
  assert 'vídeos cortos de GYSTE' in page.locator('#home-story-status').inner_text()
 else:
  rail.get_by_role('button',name='Ver Perfil seguido').wait_for(timeout=8000)
  assert rail.locator('.gyste-short-story').count()==0,"member stories are not padded with GYSTE pieces"
 create=page.locator('#home-story-create');assert create.bounding_box()['height']>=170
 shorts=page.locator('#gyste-shorts-slot .gyste-shorts');shorts.wait_for(timeout=8000)
 assert page.evaluate('!!(document.querySelector("#feed article.post").compareDocumentPosition(document.querySelector("#gyste-shorts-slot"))&Node.DOCUMENT_POSITION_FOLLOWING)'),"shorts come after the first post"
 assert shorts.locator('.gyste-short-card').count()==9
 assert shorts.locator('.gyste-short-card img').first.get_attribute('loading')=='lazy'
 # r181: el vídeo del feed ya reserva su alto real; en pantallas anchas las miniaturas (carga diferida) quedan más abajo y cargan al acercarse, como para una persona.
 shorts.scroll_into_view_if_needed()
 page.wait_for_function('[...document.querySelectorAll("#gyste-shorts-slot .gyste-short-card img")].slice(0,2).every(i=>i.naturalWidth>0)')
 shorts.locator('.gyste-short-chip[data-topic="OVNI y cielo"]').click()
 assert shorts.locator('.gyste-short-card').count()==2 and shorts.locator('.gyste-short-chip[data-topic="OVNI y cielo"]').get_attribute('aria-pressed')=='true'
 shorts.locator('.gyste-short-chip[data-topic=Todos]').click();assert shorts.locator('.gyste-short-card').count()==9
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"no sideways page scroll"
 if shots:shorts.scroll_into_view_if_needed();page.screenshot(path=f"{shots}/inicio-{width}{'-sin-historias' if no_stories else ''}.png")
 # viewer: real file, muted, plays, next, close releases the video
 shorts.get_by_role('button',name='Ver vídeo corto: Respira conmigo: 4 y 6 (Espiritualidad)').click()
 viewer=page.locator('dialog.gyste-short-viewer');viewer.wait_for()
 v=viewer.locator('video')
 assert v.evaluate('v=>v.muted&&v.src.endsWith("/shorts-gyste/respiracion-4-6.mp4")&&v.playsInline')
 h264=page.evaluate('document.createElement("video").canPlayType(\'video/mp4; codecs="avc1.42E01E"\')')
 if h264:page.wait_for_function('document.querySelector("dialog.gyste-short-viewer video").currentTime>0.3',timeout=8000)
 assert 'Animación original de GYSTE' in viewer.inner_text()
 if shots:page.screenshot(path=f"{shots}/visor-{width}.png")
 viewer.get_by_role('button',name='Siguiente ›').click()
 assert viewer.get_attribute('data-short-id')=='luna-cruza-tierra' and v.locator('track').count()==1
 viewer.get_by_role('button',name='🔇 Activar sonido').click();assert not v.evaluate('v=>v.muted')
 page.keyboard.press('Escape');viewer.wait_for(state='detached')
 assert not page.evaluate('document.documentElement.classList.contains("gyste-short-open")')
 # quick call from the people you follow
 call=page.locator('#home-circle').get_by_role('button',name='Llamar a Perfil seguido');call.wait_for(timeout=8000)
 if width<=520:
  post=page.locator('#feed>article.post').first.bounding_box()
  assert abs(post['x'])<=1 and abs(post['width']-width)<=2,("edge to edge",post)
 call.click();page.locator('.chat-thread').wait_for(timeout=8000)
 assert page.evaluate('qaCalls.length===1&&JSON.parse(qaCalls[0]).peer==="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"&&JSON.parse(qaCalls[0]).video===false')
 assert not errs,errs
 print(f"{width}px{' sin historias' if no_stories else ''} PASS (H.264 {'reproducido' if h264 else 'no disponible en este Chromium'})",flush=True)
 ctx.close()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 for w in (320,390,1280):run(b,w)
 run(b,390,no_stories=True)
 b.close()
