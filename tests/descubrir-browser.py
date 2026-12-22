"""r155 · Descubrir in real Chromium with the real modules: two-column notes, preference kept,
vertical immersive view with autoplay muted, Modo Charla from it, shorts mixed in, data saver,
and the other Inicio tabs still working. GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir."""
from os import environ
from pathlib import Path
from subprocess import run as sh
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
old='const entries=["video-uno","video-dos"].map((id,i)=>({id,user_id:uid,content:"Vídeo "+(i+1),likes:0,audience:"public",media_url:"https://reels-fixture.test/sample.webm",media_type:"video/webm",created_at:new Date(2026,1,i+1).toISOString()}));'
assert old in stub
stub=stub.replace(old,old+'["Atardecer en el Malecón con mi familia","Mi primer mosaico de madera","Rutina de calistenia en el parque"].forEach((t,i)=>entries.push({id:"foto-"+i,user_id:i%2?second:uid,content:t,likes:i+2,audience:"public",media_url:"https://disc-fixture.test/photo.png",media_type:"image/png",created_at:new Date(2026,0,10+i).toISOString()}));entries.push({id:"solo-texto",user_id:uid,content:"Solo texto",likes:0,audience:"public",media_url:null,media_type:null,created_at:new Date(2026,0,5).toISOString()});')
shots=environ.get("GYSTE_SHOTS")
types={'.mjs':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
def check(b,root,width,saver=None):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 if saver:page.add_init_script(f'localStorage.setItem("gyste-data-saver:{UID}","{saver}")')
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.endswith('sample.webm'):return r.fulfill(body=(root/'sample.webm').read_bytes(),content_type='video/webm')
  if url.endswith('photo.png'):return r.fulfill(body=(root/'photo.png').read_bytes(),content_type='image/png')
  if url.split('?')[0]=='https://disc-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://disc-fixture.test/')
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=discover]').click()
 grid=page.locator('#gyste-discover-grid .gyste-notes');grid.wait_for(timeout=10000)
 # r212: por defecto, cuadrícula de 3 columnas de cuadrados; «▥ Notas» vuelve a las dos columnas y se recuerda.
 assert 'gyste-notes-grid' in grid.get_attribute('class'),"cuadrícula por defecto"
 t=[grid.locator('.gyste-note').nth(i).bounding_box() for i in range(3)]
 assert abs(t[0]['y']-t[2]['y'])<2 and t[0]['x']<t[1]['x']<t[2]['x'] and abs(t[0]['width']-t[0]['height'])<2,"3 columnas cuadradas"
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"cuadrícula sin desborde"
 page.click('[data-discover-layout=cols]');page.locator('#gyste-discover-grid .gyste-notes-col').first.wait_for()
 assert page.get_attribute('[data-discover-layout=cols]','aria-pressed')=='true'
 notes=grid.locator('.gyste-note[data-note-index]')
 assert notes.count()==5,"only posts with photo or video (text-only left out)"
 assert grid.locator('.gyste-note-short').count()==3,"GYSTE shorts fill a small grid"
 cols=grid.locator('.gyste-notes-col');assert cols.count()==2
 a,c=cols.nth(0).bounding_box(),cols.nth(1).bounding_box();assert c['x']>a['x']+a['width']-1 and abs(a['y']-c['y'])<2,"two columns side by side"
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"no sideways scroll"
 assert 'Atardecer en el Malecón' in grid.inner_text() and 'Perfil seguido' in grid.inner_text()
 if saver=='max':
  assert grid.locator('img,video').count()==0 and grid.locator('.gyste-note-placeholder').count()>=5,"data saver: no covers downloaded"
  ctx.close();print(f"{width}px ahorro máximo PASS");return
 page.wait_for_function('[...document.querySelectorAll("#gyste-discover-grid img")].some(i=>i.naturalWidth>0)')
 if shots:page.screenshot(path=f"{shots}/descubrir-{width}.png")
 # preference is kept after reload
 page.reload();grid.wait_for(timeout=10000)
 assert page.locator('.home-tabs [data-filter=discover]').first.get_attribute('aria-pressed')=='true'
 # open a video note: immersive, muted autoplay
 vnote=grid.locator('.gyste-note.is-video').first;vnote.scroll_into_view_if_needed();y0=page.evaluate('window.scrollY')
 vnote.click()
 imm=page.locator('.gyste-immersive');imm.wait_for()
 v=imm.locator('video[data-feed-video]');v.wait_for()
 page.wait_for_function('(()=>{const v=document.querySelector(".gyste-immersive video[data-feed-video]");return v&&v.muted&&!v.paused&&v.currentTime>0.3})()',timeout=8000)
 assert imm.locator('[data-comments]').count()==1
 if shots:page.screenshot(path=f"{shots}/descubrir-vertical-{width}.png")
 # Modo Charla from the immersive view: same video, keeps playing, above the immersive layer
 page.evaluate('window.qaV=document.querySelector(".gyste-immersive video[data-feed-video]")')
 imm.locator('[data-comments]').click();dock=page.locator('.gyste-watch-dock');dock.wait_for()
 assert page.evaluate('document.querySelector(".gyste-watch-video video")===window.qaV&&!window.qaV.paused')
 top=page.evaluate('document.elementFromPoint(innerWidth/2,innerHeight-30)?.closest(".gyste-watch-dock")!==null');assert top,"chat view is above the immersive view"
 inp=dock.locator('form[data-comment-form] input');inp.fill('Hola');inp.press('Escape')
 page.wait_for_function('!document.querySelector(".gyste-watch-dock")')
 assert imm.is_visible(),"Escape in the chat closes only the chat"
 assert page.evaluate('window.qaV.closest(".gyste-immersive")!==null&&!window.qaV.paused')
 # next / previous by keys and buttons; last one disabled
 pos=imm.locator('.gyste-immersive-pos');first=pos.inner_text()
 imm.locator('[data-immersive-next]').click();assert pos.inner_text()!=first
 assert page.evaluate('window.qaV.paused'),"previous video stops when moving on"
 for _ in range(6):
  if imm.locator('[data-immersive-next]').is_disabled():break
  imm.locator('[data-immersive-next]').click()
 assert imm.locator('[data-immersive-next]').is_disabled() and pos.inner_text()=='5 de 5'
 imm.locator('.gyste-immersive-close').focus();page.keyboard.press('ArrowUp');assert pos.inner_text()=='4 de 5'
 page.keyboard.press('Escape');page.wait_for_function('!document.querySelector(".gyste-immersive")')
 assert abs(page.evaluate('window.scrollY')-y0)<=2,("back to the same point of the grid",y0,page.evaluate('window.scrollY'))
 # a GYSTE short opens the shorts viewer
 grid.locator('.gyste-note-short').first.click();page.locator('dialog.gyste-short-viewer').wait_for(timeout=8000);page.locator('.gyste-short-close').click()
 # other tabs still work
 page.locator('.home-tabs [data-filter=all]').first.click();page.locator('#feed article.post').first.wait_for(timeout=10000)
 assert page.locator('#gyste-discover-grid').count()==0
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with TemporaryDirectory() as d, sync_playwright() as p:
 root=Path(d)
 sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","20","-c:v","libvpx","-deadline","realtime","-threads","2","-y",str(root/"sample.webm")],check=True)
 sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc=size=480x600","-frames:v","1","-y",str(root/"photo.png")],check=True)
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (320,390,1280):check(b,root,w)
  check(b,root,390,saver='max')
 finally:b.close()
