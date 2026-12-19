"""r150/r154 · Ver y comentar + Modo Charla: in real Chromium, a feed video in full screen shows the latest comments
floating on it; "💬 Comentarios" moves the SAME <video> to the top while it keeps playing, the
comments list is readable below, every comment can be copied, and closing puts everything back.
GYSTE_CHROMIUM_EXE optional; GYSTE_SHOTS=dir saves screenshots."""
from os import environ
from pathlib import Path
from subprocess import run as sh
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(Path(__file__).with_name('home-discovery-browser.py')).read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
old_entries='const entries=["video-uno","video-dos"].map((id,i)=>({id,user_id:uid,content:"Vídeo "+(i+1),likes:0,audience:"public",media_url:"https://reels-fixture.test/sample.webm",media_type:"video/webm",created_at:new Date(2026,1,i+1).toISOString()}));'
assert old_entries in stub
stub=stub.replace(old_entries,old_entries+'entries.push({id:"foto-uno",user_id:uid,content:"Foto de prueba",likes:0,audience:"public",media_url:"https://watch-fixture.test/photo.png",media_type:"image/png",created_at:new Date(2026,0,15).toISOString()});')
shots=environ.get("GYSTE_SHOTS")
def check(browser,root,width):
 ctx=browser.new_context(viewport={"width":width,"height":780},is_mobile=width<700,has_touch=width<700,device_scale_factor=1,service_workers='block')
 ctx.grant_permissions(['clipboard-read','clipboard-write'],origin='https://watch-fixture.test')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 def route(r):
  url=r.request.url
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.endswith('photo.png'):return r.fulfill(body=(root/'photo.png').read_bytes(),content_type='image/png')
  if url.endswith('sample.webm'):return r.fulfill(body=(root/'sample.webm').read_bytes(),content_type='video/webm')
  if url=='https://watch-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  path=urlparse(url).path;f=(repo/path.lstrip('/'))
  if url.startswith('https://watch-fixture.test/') and f.suffix=='.mjs' and f.is_file():return r.fulfill(body=f.read_bytes(),content_type='application/javascript')
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://watch-fixture.test/')
 post=page.locator('#feed article.post',has=page.locator('[data-comments="video-dos"]'));post.wait_for(timeout=10000)
 frame=post.locator('.media-frame.video-frame').first
 assert frame.locator('video').evaluate('v=>v.muted&&v.hasAttribute("muted")'),"feed videos start muted"
 page.wait_for_function('document.querySelector("video[data-feed-video][data-prepared]")',timeout=5000)
 assert frame.locator('.media-comments').count()==1 and not frame.locator('.media-comments').is_visible(),"button only in full screen"
 frame.locator('video').evaluate('v=>{v.muted=true;v.preload="auto";window.qaVideo=v;return v.play()}')
 page.wait_for_function('window.qaVideo.currentTime>0.3',timeout=8000)
 frame.locator('.media-expand').click()
 page.wait_for_function('document.fullscreenElement?.classList.contains("media-frame")||!!document.querySelector(".media-frame.media-overlay")')
 live=frame.locator('.media-live-comments');live.locator('p').first.wait_for(timeout=8000)
 assert live.locator('p').count()==3 and 'Comentario 43' in live.inner_text(),"latest comments float on the video"
 frame.locator('.media-live-toggle').click();assert not live.is_visible()
 frame.locator('.media-live-toggle').click();live.locator('p').first.wait_for()
 lb=live.bounding_box();fb=frame.bounding_box();assert lb['y']+lb['height']<=fb['y']+fb['height']-100,"floating comments stay above the video controls"
 if shots:page.screenshot(path=f"{shots}/pantalla-completa-{width}.png")
 t0=page.evaluate('window.qaVideo.currentTime')
 frame.locator('.media-comments').click()
 dock=page.locator('.gyste-watch-dock');dock.wait_for()
 page.wait_for_function('!document.fullscreenElement')
 same=page.evaluate('document.querySelector(".gyste-watch-video video")===window.qaVideo')
 assert same,"the same video element moved, not a copy"
 assert page.evaluate('!window.qaVideo.paused'),"video keeps playing"
 page.wait_for_function(f'window.qaVideo.currentTime>{t0}+0.4',timeout=6000)
 vb=dock.locator('.gyste-watch-video').bounding_box();assert vb['height']<=780*0.45,"video shrinks to the top"
 lst=dock.locator('#list-video-dos');lst.locator('.comment').first.wait_for(timeout=8000)
 assert lst.locator('.comment').count()==44 and dock.locator('[data-comment-form="video-dos"] input').is_visible()
 sc=lst;sc.evaluate('e=>e.scrollTop=e.scrollHeight');assert sc.evaluate('e=>e.scrollTop>0'),"comments scroll"
 assert page.evaluate('getComputedStyle(document.querySelector(".gyste-watch-comments .comment-text")).userSelect')=='text'
 btn=lst.locator('.comment',has_text='Comentario 7').first.locator('[data-copy-comment]')
 btn.click();page.wait_for_function('document.querySelector("[data-copied=\\"1\\"]")')
 assert page.evaluate('navigator.clipboard.readText()')=='Comentario 7'
 if shots:page.screenshot(path=f"{shots}/ver-y-comentar-{width}.png")
 assert page.evaluate('!window.qaVideo.paused')
 page.keyboard.press('Escape');page.wait_for_function('!document.querySelector(".gyste-watch-dock")')
 assert page.evaluate('window.qaVideo.isConnected&&window.qaVideo.closest("article.post")?.querySelector("[data-comments=\\"video-dos\\"]")!==null'),"video back in its post"
 assert page.evaluate('!window.qaVideo.paused'),"still playing after closing"
 assert post.locator('#comments-video-dos').count()==1 and not post.locator('#comments-video-dos').is_visible(),"comments box back and hidden as before"
 assert not frame.locator('.media-expand').is_hidden()
 # Break it: Comentar while the video plays opens the same view; twice in a row does not duplicate.
 post.locator('[data-comments="video-dos"]').click();dock.wait_for()
 post_btn=page.evaluate('document.querySelectorAll(".gyste-watch-dock").length');assert post_btn==1
 page.locator('.gyste-watch-close').click();page.wait_for_function('!document.querySelector(".gyste-watch-dock")')
 # Paused video: Comentar also opens the chat view, the video stays where it was (no restart, no autoplay).
 page.evaluate('window.qaVideo.pause()');tp=page.evaluate('window.qaVideo.currentTime')
 post.locator('[data-comments="video-dos"]').click();dock.wait_for()
 assert page.evaluate('document.querySelector(".gyste-watch-video video")===window.qaVideo&&window.qaVideo.paused')
 assert abs(page.evaluate('window.qaVideo.currentTime')-tp)<0.05,"same second, no restart"
 page.locator('.gyste-watch-close').click();page.wait_for_function('!document.querySelector(".gyste-watch-dock")')
 # Playing video in the feed (not full screen): Comentar shrinks it and it keeps playing while typing.
 page.evaluate('window.qaVideo.play()');page.wait_for_function('!window.qaVideo.paused')
 post.locator('[data-comments="video-dos"]').scroll_into_view_if_needed();page.evaluate('window.scrollBy(0,37)');y0=page.evaluate('window.scrollY')
 t1=page.evaluate('window.qaVideo.currentTime')
 post.locator('[data-comments="video-dos"]').click();dock.wait_for()
 inp=dock.locator('[data-comment-form="video-dos"] input');inp.click();inp.type('Escribo mientras se ve',delay=15)
 page.wait_for_function(f'!window.qaVideo.paused&&window.qaVideo.currentTime>{t1}+0.3',timeout=6000)
 assert inp.input_value()=='Escribo mientras se ve'
 if shots:page.screenshot(path=f"{shots}/charla-video-{width}.png")
 page.locator('.gyste-watch-close').click();page.wait_for_function('!document.querySelector(".gyste-watch-dock")')
 assert abs(page.evaluate('window.scrollY')-y0)<=2,f"back to the same point of the feed {y0} vs {page.evaluate('window.scrollY')}"
 assert page.evaluate('!window.qaVideo.paused')
 page.evaluate('window.qaVideo.pause()')
 # Photo post: Comentar moves the photo up, comments and the form below; closing puts it back.
 photo=page.locator('#feed article.post',has=page.locator('[data-comments="foto-uno"]'));photo.scroll_into_view_if_needed()
 img=photo.locator('.media-gallery img.media').first;img.wait_for()
 page.evaluate('window.qaImg=document.querySelector(\'[data-comments="foto-uno"]\').closest("article.post").querySelector(".media-gallery img.media")')
 photo.locator('[data-comments="foto-uno"]').scroll_into_view_if_needed();yp=page.evaluate('window.scrollY')
 photo.locator('[data-comments="foto-uno"]').click()
 pd=page.locator('.gyste-watch-dock.gyste-watch-photo');pd.wait_for()
 assert page.evaluate('document.querySelector(".gyste-watch-video img.media")===window.qaImg'),"same photo element moved up"
 ib=pd.locator('.gyste-watch-video').bounding_box();assert ib['height']<=780*0.45
 page.wait_for_function('window.qaImg.complete&&window.qaImg.naturalWidth===480')
 mb=page.evaluate('(()=>{const r=window.qaImg.getBoundingClientRect();return [r.width,r.height]})()');assert mb[0]>=width*0.9 or mb[1]>=ib['height']*0.9,f"photo fills the top area {mb}"
 assert not pd.locator('.media-expand').is_visible(),"no Ampliar button inside the chat view"
 assert pd.locator('[data-comment-form="foto-uno"] input').is_visible() and 'primero en comentar' in pd.inner_text()
 pd.locator('[data-comment-form="foto-uno"] input').fill('Qué bonita')
 if shots:page.screenshot(path=f"{shots}/charla-foto-{width}.png")
 page.keyboard.press('Escape');page.wait_for_function('!document.querySelector(".gyste-watch-dock")')
 assert page.evaluate('window.qaImg.closest("article.post")?.querySelector(\'[data-comments="foto-uno"]\')!==null')
 assert abs(page.evaluate('window.scrollY')-yp)<=2,(yp,page.evaluate('[window.scrollY,document.documentElement.scrollHeight,innerHeight]'))
 assert not photo.locator('#comments-foto-uno').is_visible()
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with TemporaryDirectory() as d, sync_playwright() as p:
 root=Path(d);sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc=size=480x320","-frames:v","1","-y",str(root/"photo.png")],check=True);sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","30","-c:v","libvpx","-deadline","realtime","-threads","2","-y",str(root/"sample.webm")],check=True)
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (390,1280):check(b,root,w)
 finally:b.close()
