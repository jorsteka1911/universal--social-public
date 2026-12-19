"""r156 · Para Ti + Mi Círculo in real Chromium with the real modules: Mi Círculo shows only
mutual friends and you (empty panel when there are none), the choice is kept, time spent on a
post is saved only on this phone and moves that person up in Para ti with a clear reason.
GYSTE_CHROMIUM_EXE optional."""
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
stub=stub.replace(old,old+'[[second,"Rutina de barra con mi hermano"],[third,"Receta de congrí para el domingo"],[second,"Paseo por el Malecón"],[third,"Mosaico de madera terminado"]].forEach(([u,t],i)=>entries.push({id:"txt-"+i,user_id:u,content:t,likes:0,audience:"public",media_url:null,media_type:null,created_at:new Date(2026,1,3+i).toISOString()}));')
old='data=[{follower_id:uid,followed_id:second},{follower_id:second,followed_id:third}].filter(x=>(!q.filters.follower_id||q.filters.follower_id===x.follower_id)&&'
assert old in stub
stub=stub.replace(old,'{qa.followReads=(qa.followReads||0)+1;data=[{follower_id:uid,followed_id:second},{follower_id:second,followed_id:third},...(localStorage.getItem("qa-mutual")?[{follower_id:second,followed_id:uid}]:[])].filter(x=>(!q.filters.follower_id||q.filters.follower_id===x.follower_id)&&(!q.filters.followed_id||q.filters.followed_id===x.followed_id)&&')
old='x[q.infilter[0]])));\n   if(table==="gyste_stories")'
assert old in stub
stub=stub.replace(old,'x[q.infilter[0]])));}\n   if(table==="gyste_stories")')
old='if(table==="posts")data=entries.filter(x=>!q.filters.id||x.id===q.filters.id);'
assert old in stub
stub=stub.replace(old,'if(table==="posts"){qa.postWrites=(qa.postWrites||0)+(q.wrote?1:0);data=entries.filter(x=>(!q.filters.id||x.id===q.filters.id)&&(!q.infilter||q.infilter[0]!=="user_id"||q.infilter[1].includes(x.user_id)));}')
types={'.mjs':'application/javascript','.js':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.vtt':'text/vtt'}
UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";SECOND="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
def check(b,root,width):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 sent=[];page.on("request",lambda r:sent.append(r.url) if r.method!="GET" else None)
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.endswith('sample.webm'):return r.fulfill(body=(root/'sample.webm').read_bytes(),content_type='video/webm')
  if url.split('?')[0]=='https://circle-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and (f.parent==repo or f.parent.name in ('shorts-gyste','taller-gyste')):
   return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://circle-fixture.test/')
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 feed=page.locator('#feed article.post')
 # 1 · Mi Círculo without mutual friends: friendly empty panel, only my own posts
 tabs.first.locator('[data-filter=circle]').click()
 page.locator('.gyste-circle-empty').wait_for(timeout=10000)
 assert 'Tu círculo está empezando' in page.locator('.gyste-circle-empty').inner_text()
 feed.first.wait_for(timeout=10000)
 ids=page.eval_on_selector_all('#feed article.post [data-comments]','els=>els.map(e=>e.dataset.comments)')
 assert ids and all(not i.startswith('txt-') for i in ids),("only my posts",ids)
 assert 'Mi Círculo' in page.locator('main').inner_text()
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"no sideways scroll"
 # 2 · a mutual friend appears; the person I only follow one way (third) never does; choice kept after reload
 page.evaluate('localStorage.setItem("qa-mutual","1")');page.reload();tabs.first.wait_for(timeout=10000)
 assert page.locator('.home-tabs [data-filter=circle]').first.get_attribute('aria-pressed')=='true',"Mi Círculo remembered"
 page.wait_for_function('document.querySelectorAll("#feed article.post [data-comments^=txt-]").length>0',timeout=10000)
 assert page.locator('.gyste-circle-empty').count()==0
 ids=page.eval_on_selector_all('#feed article.post [data-comments]','els=>els.map(e=>e.dataset.comments)')
 assert {'txt-0','txt-2'}<=set(ids) and not {'txt-1','txt-3'}&set(ids),("mutual friend in, one-way follow out",ids)
 # 3 · Para ti: stay on a post of "Perfil seguido" → stored only locally → it moves up with a reason
 tabs.first.locator('[data-filter=all]').click()
 target=page.locator('#feed article.post:has([data-comments="txt-2"])');target.wait_for(timeout=10000)
 page.evaluate('localStorage.removeItem("gyste-para-ti-v1:%s")'%UID)
 target.evaluate('el=>el.scrollIntoView({block:"center"})');page.wait_for_timeout(2600)
 page.evaluate('dispatchEvent(new Event("pagehide"))')
 store=page.evaluate('JSON.parse(localStorage.getItem("gyste-para-ti-v1:%s")||"null")'%UID)
 assert store and store['authors'].get(SECOND,0)>=1200,("dwell saved locally",store)
 assert not any('supabase' in u or 'fixture' in u for u in sent),("nothing sent for dwell",sent)
 # hostile local data does not break Para ti
 page.evaluate('localStorage.setItem("gyste-para-ti-v1:%s",JSON.stringify({authors:{"<img onerror=alert(1)>":9e9,"%s":%d},words:"x"}))'%(UID,SECOND,store['authors'][SECOND]))
 page.reload();feed.first.wait_for(timeout=10000)
 order=page.eval_on_selector_all('#feed article.post [data-comments]','els=>els.map(e=>e.dataset.comments)')
 first_second=min(order.index(i) for i in ('txt-0','txt-2'))
 assert first_second<=1,("followed person I stay on moves to the top",order)
 why=page.locator('#feed article.post details summary:text("¿Por qué veo esto?")')
 assert why.count()>0
 page.locator('#feed article.post').nth(first_second).locator('details:has(summary:text("¿Por qué veo esto?")) summary').click()
 _w=page.locator('#feed article.post').nth(first_second).locator('details:has(summary:text("¿Por qué veo esto?"))').inner_text()
 assert 'Sueles detenerte en las publicaciones de esta persona.' in _w,_w
 assert page.evaluate('qa.postWrites||0')==0
 # 4 · other tabs still fine
 tabs.first.locator('[data-filter=following]').click();page.wait_for_function('document.querySelector(".home-tabs [data-filter=following]").getAttribute("aria-pressed")==="true"')
 feed.first.wait_for(timeout=10000)
 assert not errs,errs
 ctx.close();print(f"{width}px PASS")
with TemporaryDirectory() as d, sync_playwright() as p:
 root=Path(d)
 sh(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","4","-c:v","libvpx","-deadline","realtime","-y",str(root/"sample.webm")],check=True)
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (320,390,1280):check(b,root,w)
 finally:b.close()
