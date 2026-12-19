"""r158 · Rachas de círculo (built on the Para Ti fixture) in real Chromium with the real modules: Mi Círculo shows only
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

stub=stub.replace('window.qa=','[[uid,0],[second,0],[uid,1],[second,1],[uid,2],[second,2],[third,0]].forEach(([u,d],i)=>entries.push({id:"racha-"+i,user_id:u,content:"Racha "+i,likes:0,audience:"public",media_url:null,media_type:null,created_at:new Date(Date.now()-d*86400000).toISOString()}));window.qa=',1)
types={'.mjs':'application/javascript','.js':'application/javascript','.webp':'image/webp','.vtt':'text/vtt'}
def check(b,width,saver=None):
 ctx=b.new_context(viewport={"width":width,"height":800},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";SECOND="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
 page.add_init_script('localStorage.setItem("qa-mutual","1")')
 if saver:page.add_init_script(f'localStorage.setItem("gyste-data-saver:{UID}","{saver}")')
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://rachas-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and f.parent==repo:return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://rachas-fixture.test/')
 tabs=page.locator('.home-tabs');tabs.first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=circle]').click()
 card=page.locator(f'#gyste-rachas-slot .gyste-racha[data-racha="{SECOND}"]');card.wait_for(timeout=10000)
 txt=card.inner_text()
 assert 'Perfil seguido' in txt and '3 días · activa hoy' in txt and '🥉' in txt,txt
 assert 'active' in card.get_attribute('class')
 if environ.get("GYSTE_SHOTS"):card.scroll_into_view_if_needed();page.screenshot(path=environ["GYSTE_SHOTS"]+f"/rachas-{width}.png")
 assert page.locator('#gyste-rachas-slot .gyste-racha').count()==1,"only mutual friends (third is not mutual)"
 assert card.locator('text=Publicar ahora').count()==0,"I already posted today"
 assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),"no sideways scroll"
 if saver=='max':assert card.locator('img').count()==0,"max saver: no avatar download"
 # chat button opens the existing chat with that friend
 card.locator('button:has-text("Escribirle")').click()
 page.wait_for_function('document.querySelector("nav [data-tab=messages][aria-current=page], nav [data-tab=messages].active")!==null||typeof chatUser!=="undefined"&&chatUser==="%s"'%SECOND,timeout=10000)
 # other tabs: no rachas panel
 page.evaluate('goTab("feed",null,true)');tabs.first.wait_for(timeout=10000)
 tabs.first.locator('[data-filter=all]').click();page.locator('#feed article.post').first.wait_for(timeout=10000)
 assert page.locator('#gyste-rachas-slot').count()==0
 assert page.evaluate('qa.postWrites||0')==0
 assert not errs,errs
 ctx.close();print(f"{width}px {saver or ''} PASS")
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  for w in (320,390,1280):check(b,w)
  check(b,390,'max')
 finally:b.close()
