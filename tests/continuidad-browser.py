"""r171 · Continuidad de vídeo in real Chromium with the real modules: a video playing in Inicio keeps
its second (and keeps playing) after going to Mensajes and back; a paused video keeps its second after
changing to Mi Círculo and back, without starting by itself; fast back-and-forth 10 times does not
break or mix positions; a video watched to the end starts again from 0; positions are stored only in
this browser session, per account; Reels resumes too. 360/390/1280 px. GYSTE_SHOTS=dir optional."""
from os import environ
from pathlib import Path
src=Path(__file__).with_name('para-ti-browser.py').read_text()
exec(src.split("def check(",1)[0])
shots=environ.get("GYSTE_SHOTS")
def check(b,root,width):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 page.on("dialog",lambda d:d.accept())
 sent=[];page.on("request",lambda r:sent.append(r.url) if r.method!="GET" else None)
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.endswith('sample.webm'):
   data=(root/'sample.webm').read_bytes();rng=r.request.headers.get('range','')
   if rng.startswith('bytes='):  # like real storage: partial downloads, so the browser can seek
    a,_,e=rng[6:].partition('-');a=int(a or 0);e=int(e) if e else len(data)-1;e=min(e,len(data)-1)
    return r.fulfill(status=206,body=data[a:e+1],headers={'Content-Type':'video/webm','Accept-Ranges':'bytes','Content-Range':f'bytes {a}-{e}/{len(data)}'})
   return r.fulfill(body=data,headers={'Content-Type':'video/webm','Accept-Ranges':'bytes'})
  if url.split('?')[0]=='https://circle-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://circle-fixture.test/')
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=all]').click()
 vsel='#feed article.post video[data-gyste-key="post:video-uno:0"]'
 page.locator(vsel).wait_for(state='attached',timeout=10000)
 t=lambda:page.evaluate('document.querySelector(\'%s\')?.currentTime??-1'%vsel)
 paused=lambda:page.evaluate('document.querySelector(\'%s\')?.paused'%vsel)
 def go(name):
  page.evaluate('n=>{const b=[...document.querySelectorAll(`[data-tab="${n}"]`)].find(x=>x.offsetParent);b?b.click():goTab(n)}',name)
 def home():
  go('feed');page.locator(vsel).wait_for(state='attached',timeout=10000)
 # 1 · playing video → Mensajes → back: same second, still playing, scrolled back to it
 page.locator(vsel).scroll_into_view_if_needed()
 page.evaluate('document.querySelector(\'%s\').play()'%vsel)
 page.wait_for_function('document.querySelector(\'%s\').currentTime>=3'%vsel,timeout=15000)
 go('messages');page.wait_for_function('!document.querySelector(\'%s\')'%vsel,timeout=10000)
 store=page.evaluate('JSON.parse(sessionStorage.getItem("gyste-video-pos-v1:%s")||"{}")'%UID)
 assert store.get('post:video-uno:0',{}).get('t',0)>=3 and store['post:video-uno:0']['playing'],store
 saved=store['post:video-uno:0']['t']
 page.wait_for_timeout(600);home()
 page.wait_for_function('document.querySelector(\'%s\').currentTime>=%f'%(vsel,saved-0.5),timeout=10000)
 page.wait_for_function('!document.querySelector(\'%s\').paused'%vsel,timeout=10000)
 hint=page.evaluate('document.querySelector(\'%s\').nextElementSibling?.innerText||""'%vsel)
 assert 'Sigue donde lo dejaste' in hint,hint
 assert page.evaluate('(()=>{const r=document.querySelector(\'%s\').getBoundingClientRect();return r.bottom>0&&r.top<innerHeight})()'%vsel),"scrolled back to the video"
 if shots and width in (360,390):page.screenshot(path=f"{shots}/r171-vuelve-{width}.png")
 # sound state: unmuted before leaving → unmuted after (Chromium test allows it); muted stays muted
 page.evaluate('document.querySelector(\'%s\').muted=false'%vsel)
 go('messages');page.wait_for_timeout(400);home()
 page.wait_for_function('!document.querySelector(\'%s\').paused'%vsel,timeout=10000)
 assert page.evaluate('document.querySelector(\'%s\').muted'%vsel) is False,"sound kept"
 # break it: pause at the very moment it comes back → it must stay paused (no restart behind your back)
 go('messages');page.wait_for_timeout(300);go('feed')
 # (pausing the instant it starts again: this used to restart it on its own)
 page.wait_for_function('document.querySelector(\'%s\')&&!document.querySelector(\'%s\').paused'%(vsel,vsel),timeout=10000,polling='raf')
 page.evaluate('document.querySelector(\'%s\').pause()'%vsel);page.wait_for_timeout(1500)
 assert paused(),"paused right on return stays paused"
 page.evaluate('document.querySelector(\'%s\').play()'%vsel);page.wait_for_function('!document.querySelector(\'%s\').paused'%vsel,timeout=5000)
 # 2 · paused video → Mi Círculo → Para ti: same second, does not start by itself
 page.evaluate('document.querySelector(\'%s\').pause()'%vsel);pos=t()
 tabs.first.locator('[data-filter=circle]').click();page.wait_for_function('document.querySelector(".home-tabs [data-filter=circle]").getAttribute("aria-pressed")==="true"')
 page.wait_for_timeout(500)
 page.locator('.home-tabs').first.locator('[data-filter=all]').click();page.locator(vsel).wait_for(state='attached',timeout=10000)
 page.wait_for_function('document.querySelector(\'%s\').currentTime>=%f'%(vsel,pos-0.5),timeout=10000)
 page.wait_for_timeout(800);assert paused(),"a paused video does not start by itself"
 # 3 · break it: 10 fast round trips while the second video plays
 v2='#feed article.post video[data-gyste-key="post:video-dos:0"]'
 page.evaluate('document.querySelector(\'%s\').play()'%v2);page.wait_for_function('document.querySelector(\'%s\').currentTime>=1.5'%v2,timeout=15000)
 for _ in range(10):
  go('messages');page.wait_for_timeout(120);go('feed');page.wait_for_timeout(150)
 page.locator(v2).wait_for(state='attached',timeout=10000)
 page.wait_for_function('document.querySelector(\'%s\').currentTime>=1.2'%v2,timeout=10000)
 store=page.evaluate('JSON.parse(sessionStorage.getItem("gyste-video-pos-v1:%s")||"{}")'%UID)
 assert set(store)<={'post:video-uno:0','post:video-dos:0'},store
 assert abs(store['post:video-uno:0']['t']-pos)<1.0,("first video's second not mixed up",store,pos)
 # 4 · watched to the end → forgotten → starts from 0
 page.evaluate('(()=>{const v=document.querySelector(\'%s\');v.currentTime=v.duration-0.3;return v.play()})()'%v2)
 page.wait_for_function('document.querySelector(\'%s\').ended'%v2,timeout=10000)
 page.wait_for_function('!("post:video-dos:0" in JSON.parse(sessionStorage.getItem("gyste-video-pos-v1:%s")||"{}"))'%UID,timeout=5000)
 # 5 · only this session and this account; nothing sent anywhere for it
 keys=page.evaluate('Object.keys(sessionStorage).filter(k=>k.startsWith("gyste-video-pos"))')
 assert keys==['gyste-video-pos-v1:'+UID],keys
 assert not any('video-pos' in u or 'continuidad' in u for u in sent),sent
 # hostile session data does not break Inicio
 page.evaluate('sessionStorage.setItem("gyste-video-pos-v1:%s",JSON.stringify({"post:<img>:0":{t:5,at:Date.now()},"post:video-uno:0":{t:"x"}}))'%UID)
 go('messages');page.wait_for_timeout(300);home();page.wait_for_timeout(500)
 # 6 · Reels: keeps the second when coming back
 go('reels');page.locator('#reelvideo').wait_for(state='attached',timeout=15000)
 key=page.evaluate('document.getElementById("reelvideo").dataset.gysteKey')
 assert key and key.startswith('post:video-'),key
 page.evaluate('(()=>{const v=document.getElementById("reelvideo");v.muted=true;return v.play()})()')
 page.wait_for_function('document.getElementById("reelvideo").currentTime>=2',timeout=15000)
 page.evaluate('document.getElementById("reelvideo").pause()')
 go('feed');page.wait_for_timeout(500);go('reels');page.locator('#reelvideo').wait_for(state='attached',timeout=15000)
 page.wait_for_function('document.getElementById("reelvideo").currentTime>=1.5',timeout=10000)
 assert 'Sigue donde lo dejaste' in page.locator('#reelstatus').inner_text()
 if shots and width in (360,390):page.screenshot(path=f"{shots}/r171-reels-{width}.png")
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1')
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with TemporaryDirectory() as d, sync_playwright() as p:
 root=Path(d)
 sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","12","-c:v","libvpx","-deadline","realtime","-y",str(root/"sample.webm")],check=True)
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None,args=["--autoplay-policy=no-user-gesture-required"])
 try:
  for w in (360,390,1280):check(b,root,w)
 finally:b.close()
