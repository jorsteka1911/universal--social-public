"""r161 · Mientras no estabas (built on the Rachas fixture) in real Chromium with the real modules: Mi Círculo shows only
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

stub=stub.replace('window.qa=','[[uid,0],[second,0],[uid,1],[second,1],[uid,2],[second,2],[third,0]].filter(([u,d])=>!(localStorage.getItem("qa-risk")&&u===uid&&d===0)).forEach(([u,d],i)=>entries.push({id:"racha-"+i,user_id:u,content:"Racha "+i+" desde el parque con mucha energía",likes:0,audience:"public",media_url:null,media_type:null,created_at:new Date(Date.now()-d*86400000).toISOString()}));window.qa=',1)
types={'.mjs':'application/javascript','.js':'application/javascript','.webp':'image/webp','.vtt':'text/vtt'}
UID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";KEY="gyste-ausente-v1:"+UID
def run(b,seed,width=390,risk=False,saver=None,mutual=True):
 ctx=b.new_context(viewport={"width":width,"height":820},is_mobile=width<700,has_touch=width<700,service_workers='block')
 page=ctx.new_page();errs=[];page.on("pageerror",lambda e:errs.append(str(e)))
 init='if(!sessionStorage.getItem("qa-seeded")){sessionStorage.setItem("qa-seeded","1");'
 if mutual:init+='localStorage.setItem("qa-mutual","1");'
 if risk:init+='localStorage.setItem("qa-risk","1");'
 if saver:init+=f'localStorage.setItem("gyste-data-saver:{UID}","{saver}");'
 if seed is not None:init+=f'localStorage.setItem("{KEY}",{seed});'
 page.add_init_script(init+'}')
 def route(r):
  url=r.request.url;path=urlparse(url).path
  if 'supabase-js' in url:return r.fulfill(body=stub,content_type='application/javascript')
  if url.split('?')[0]=='https://ausente-fixture.test/':return r.fulfill(body=(repo/'index.html').read_bytes(),content_type='text/html')
  f=(repo/path.lstrip('/')).resolve()
  if str(f).startswith(str(repo)) and f.is_file() and f.suffix in types and f.parent==repo:return r.fulfill(body=f.read_bytes(),content_type=types[f.suffix])
  return r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route);page.goto('https://ausente-fixture.test/')
 page.locator('.home-tabs').first.wait_for(timeout=10000)
 return ctx,page,errs
away='JSON.stringify({last:Date.now()-5*3600e3})'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=environ.get("GYSTE_CHROMIUM_EXE") or None)
 try:
  # 1 · back after 5 h: summary with mutual friend's posts, tap opens the post
  ctx,page,errs=run(b,away)
  card=page.locator('#gyste-ausente-slot .gyste-ausente');card.wait_for(timeout=10000)
  t=card.inner_text()
  assert 'Mientras no estabas' in t and 'Llevabas 5 h sin entrar' in t and 'Perfil seguido' in t,t
  assert 'Perfil sugerido' not in t,"third is not a mutual friend"
  assert 'en peligro' not in t,"both posted today: no risk"
  items=card.locator('[data-ausente-post]');assert 1<=items.count()<=3
  assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1')
  if environ.get("GYSTE_SHOTS"):card.scroll_into_view_if_needed();page.screenshot(path=environ["GYSTE_SHOTS"]+"/ausente-390.png")
  pid=items.first.get_attribute('data-ausente-post');items.first.click()
  page.locator(f'#feed article.post [data-comments="{pid}"]').wait_for(timeout=10000)
  page.evaluate('goTab("feed",null,true)');page.locator('.home-tabs').first.wait_for(timeout=10000);page.wait_for_timeout(1500)
  assert page.locator('#gyste-ausente-slot .gyste-ausente').count()==0,"opened: summary done"
  assert not errs,errs;ctx.close();print("summary + open PASS")
  # 2 · break it 1 · racha en peligro + ✕ closes for good (also after reload)
  ctx,page,errs=run(b,away,320,risk=True)
  card=page.locator('#gyste-ausente-slot .gyste-ausente');card.wait_for(timeout=10000)
  assert 'Tu racha de 2 días con Perfil seguido está en peligro' in card.inner_text(),card.inner_text()
  card.locator('.gyste-ausente-close').click();assert card.count()==0
  page.reload();page.locator('.home-tabs').first.wait_for(timeout=10000);page.wait_for_timeout(2000)
  assert page.locator('#gyste-ausente-slot .gyste-ausente').count()==0
  assert not errs,errs;ctx.close();print("risk + close PASS")
  # 3 · break it 2 · first visit, short absence, hostile stored data: nothing, no errors
  for seed in (None,'JSON.stringify({last:Date.now()-3600e3})','"{roto"','JSON.stringify({last:"<img src=x onerror=alert(1)>",since:-1})'):
   ctx,page,errs=run(b,seed,1280);page.wait_for_timeout(2500)
   assert page.locator('#gyste-ausente-slot .gyste-ausente').count()==0,seed
   assert not errs,errs;ctx.close()
  print("no summary cases PASS")
  # 4 · max data saver: no avatar download; no mutuals: falls back to people I follow
  ctx,page,errs=run(b,away,390,saver='max',mutual=False)
  card=page.locator('#gyste-ausente-slot .gyste-ausente');card.wait_for(timeout=10000)
  assert card.locator('img').count()==0 and 'Ver todo en Siguiendo' in card.inner_text()
  card.locator('text=Ver todo en Siguiendo').click()
  page.wait_for_function('document.querySelector(".home-tabs [data-filter=following]")?.getAttribute("aria-pressed")==="true"',timeout=10000)
  assert not errs,errs;ctx.close();print("saver + following PASS")
 finally:b.close()
