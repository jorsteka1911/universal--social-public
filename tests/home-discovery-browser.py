"""Mobile Inicio smoke for Playwright/Chromium. Only synthetic requests.
GYSTE_CHROMIUM_EXE and GYSTE_INDEX are optional paths; see output for scope.
"""
from pathlib import Path
from os import environ
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
work=TemporaryDirectory()
root=Path(work.name)
html=Path(environ.get("GYSTE_INDEX", Path(__file__).resolve().parents[1] / "index.html"))

stub=r'''
const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", third="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const user={id:uid,email:"fixture@example.invalid"};
const profile={user_id:uid,display_name:"Perfil de prueba",username:"prueba",email:user.email};
const testPeople=[profile,{user_id:second,display_name:"Perfil seguido",username:"seguido"},{user_id:third,display_name:"Perfil sugerido",username:"sugerido",avatar_url:"https://fmmsfyenevlordrupzdw.supabase.co/storage/v1/object/public/gyste-profile-images/demo/fixture.svg"}];
const entries=["video-uno","video-dos"].map((id,i)=>({id,user_id:uid,content:"Vídeo "+(i+1),likes:0,audience:"public",media_url:"https://reels-fixture.test/sample.webm",media_type:"video/webm",created_at:new Date(2026,1,i+1).toISOString()}));
const comments=Array.from({length:44},(_,i)=>({id:String(i),user_id:uid,content:"Comentario "+i,created_at:new Date(2026,0,i+1).toISOString()}));
window.qa={delay:0,failRead:false,failInsert:false,ids:[],limits:[]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:{user,access_token:"fixture"}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from(table){const q={filters:{},sort:[],head:false,count:undefined};
  for(const name of ["or","neq","ilike","gt","in","lt","filter","contains","is","range"])q[name]=()=>q;
  q.select=(fields,opt)=>{q.head=opt?.head===true;return q};
  q.in=(k,rows)=>{q.infilter=[k,rows];return q};
  q.order=(key,opt)=>{q.sort.push([key,opt?.ascending!==false]);return q;};
  q.limit=(n)=>{q.max=n;return q};
  q.eq=(k,v)=>{q.filters[k]=v;return q;};
  q.insert=(data)=>{q.wrote=data;return q;};
  q.maybeSingle=q.single=()=>{q.one=true;return q;};
  q.then=async(resolve,reject)=>{let data=[];
   if(table==="gyste_profiles")data=testPeople.filter(x=>(!q.filters.user_id||q.filters.user_id===x.user_id)&&(!q.infilter||q.infilter[1].includes(x[q.infilter[0]])));
   if(table==="gyste_follows")data=[{follower_id:uid,followed_id:second},{follower_id:second,followed_id:third}].filter(x=>(!q.filters.follower_id||q.filters.follower_id===x.follower_id)&&(!q.infilter||q.infilter[1].includes(x[q.infilter[0]])));
   if(table==="gyste_stories")data=[{id:"story-recent",user_id:second,content:"Historia de prueba",audience:"public",media_path:null,media_type:null,created_at:new Date().toISOString(),expires_at:new Date(Date.now()+3600000).toISOString()}];
   if(table==="posts")data=entries.filter(x=>!q.filters.id||x.id===q.filters.id);
   if(table==="gyste_comments"){
    if(q.wrote){if(qa.failInsert)return resolve({error:{code:"fixture"}});qa.ids.push(q.wrote.post_id);comments.unshift({...q.wrote,id:"sent",created_at:new Date().toISOString()});return resolve({data:null,error:null});}
    qa.limits.push(q.max??null);
    if(qa.delay)await new Promise(r=>setTimeout(r,qa.delay));
    if(qa.failRead){qa.failRead=false;return resolve({error:{code:"fixture"}});}
    data=q.filters.post_id===entries[1].id?[...comments]:[];
   }
   for(const [key,asc] of q.sort.slice().reverse())data.sort((a,b)=>a[key]===b[key]?0:(a[key]>b[key]?1:-1)*(asc?1:-1));
   if(q.max)data=data.slice(0,q.max);
   return resolve({data:q.head?null:q.one?data[0]??null:data,error:null,count:q.head?0:undefined});
  };
  return q;
 },
 storage:{from:()=>({})},
 channel:()=>({on(){return this},subscribe(){return this},unsubscribe(){},send:async()=>{}}),
 removeChannel:async()=>{},
 rpc:async()=>({data:[],error:null})
})};
'''
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'), args=['--no-sandbox','--disable-dev-shm-usage'])
 suggestions=Path(environ.get("GYSTE_SUGGESTIONS",Path(__file__).resolve().parents[1] / "gyste-sugerencias-v01.mjs"))
 worlds=Path(environ.get("GYSTE_WORLDS",Path(__file__).resolve().parents[1] / "gyste-worlds-v01.mjs"))
 for width in [320,390]:
  context=browser.new_context(viewport={"width":width,"height":730},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
  page=context.new_page()
  errs=[]
  worlds_loads=[]
  page.on("pageerror",lambda e: errs.append(str(e)))
  def route(r):
   url=r.request.url
   if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
   elif url.endswith('gyste-sugerencias-v01.mjs'):r.fulfill(body=suggestions.read_bytes(),content_type='application/javascript')
   elif '/gyste-worlds-v01.mjs?' in url:
    worlds_loads.append(url)
    r.fulfill(body=worlds.read_bytes(),content_type='application/javascript')
   elif url.endswith('/demo/fixture.svg'):r.fulfill(body='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><rect width="160" height="120" fill="teal"/></svg>',content_type='image/svg+xml')
   elif url.endswith('/demo/avatar-ausente.svg'):r.fulfill(status=404,body='')
   elif url=='https://inicio-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
   else:r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route)
  page.goto("https://inicio-fixture.test/")
  page.locator('#home-story-rail').get_by_role('button',name='Ver Perfil seguido').wait_for(timeout=8000)
  page.locator('#home-circle').get_by_role('button',name='Enviar mensaje a Perfil seguido').wait_for(timeout=8000)
  assert page.locator('.home-launch [data-tab=reels]').is_visible()
  folder=page.locator('#home-discover-folder');assert folder.get_attribute('open') is None,'r167: discovery folder starts closed'
  page.locator('#home-discover-folder > summary').click() # r167: suggestions, worlds and pages live in «Descubre más»
  panel=page.locator('#gyste-home-suggestions')
  assert page.evaluate('!!document.querySelector("#feed article.post") && !!(document.querySelector("#feed article.post").compareDocumentPosition(document.querySelector("#gyste-home-suggestions")) & Node.DOCUMENT_POSITION_FOLLOWING)')
  panel.scroll_into_view_if_needed()
  card=panel.get_by_role('button',name='Ver perfil de Perfil sugerido')
  card.wait_for(timeout=8000)
  assert panel.locator('.home-suggestion-card').count()==1
  add=panel.locator('.home-suggestion-add');assert add.inner_text()=="👋 Agregar amigo",add.inner_text()  # r178
  ab=add.bounding_box();assert ab['height']>=44 and ab['width']>=100,ab
  assert panel.locator('.home-suggestion-drop').inner_text()=="Quitar"
  assert page.evaluate("!document.getElementById('gyste-home-suggestions').closest('details')"),'r178: suggestions visible, not in a folder'
  import os
  if os.environ.get('GYSTE_SHOTS'):panel.scroll_into_view_if_needed();page.screenshot(path=os.environ['GYSTE_SHOTS']+'/sugerencias-'+str(page.viewport_size['width'])+'.png')
  assert panel.evaluate('(p)=>p.scrollWidth<=p.clientWidth+1')
  photo=card.locator('.home-suggestion-photo')
  image=photo.locator('img')
  page.wait_for_function("document.querySelector('.home-suggestion-photo img')?.naturalWidth === 160")
  assert image.get_attribute('loading')=='lazy'
  assert photo.bounding_box()['width']>=120 and photo.bounding_box()['height']>=90
  assert card.get_by_text('Ver perfil ›').is_visible()
  image.evaluate("(img)=>img.src=img.src.replace('fixture.svg','avatar-ausente.svg')")
  image.wait_for(state='detached')
  assert photo.inner_text().strip()=='P',photo.inner_text()
  assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth+1')
  card.click()
  page.get_by_role('heading',name='Perfil sugerido').wait_for(timeout=8000)
  page.get_by_role('button',name='← Volver',exact=True).click()
  page.locator('.home-launch [data-tab=reels]').click(timeout=8000)
  page.get_by_role('heading',name='▶ Reels').wait_for(timeout=8000)
  assert not errs,errs
  print(f'{width}px PASS: stories, followed, photo-led suggestions, lazy image, initials fallback, first member post, profile/back and Reels navigation.')
  context.close()

  ctx=browser.new_context(viewport={"width":width,"height":730},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
  page=ctx.new_page()
  errs.clear()
  worlds_loads.clear()
  page.on("pageerror",lambda e: errs.append(str(e)))
  page.route('**/*',route)
  page.add_init_script("""if (!localStorage.getItem('fixture-returned')) {
    localStorage.setItem('gyste-home-feed-v1:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','following');
    localStorage.setItem('gyste-feed-topic:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','calistenia');
    localStorage.setItem('fixture-returned','1');
  }""")
  page.goto("https://inicio-fixture.test/")
  following_tab=page.get_by_role('button',name='Siguiendo',exact=True)
  following_tab.wait_for()
  assert following_tab.get_attribute('aria-pressed')=='true'
  followed=page.locator('#home-circle').get_by_role('button',name='Enviar mensaje a Perfil seguido')
  followed.wait_for()
  assert page.locator('#gyste-home-suggestions').count()==0
  assert not worlds_loads
  shortcut=page.locator('#gyste-worlds-shortcut')
  shortcut.locator('summary').click(timeout=4000)
  panel=shortcut.get_by_role('region',name='Explora tus mundos')
  panel.wait_for()
  assert len(worlds_loads)==1
  panel.get_by_role('button',name='Calistenia',exact=False).click()
  panel.get_by_role('button',name='Ver más en Academia').wait_for()
  assert following_tab.get_attribute('aria-pressed')=='true'
  assert followed.is_visible()
  shortcut.locator('summary').click()
  assert not panel.count()
  shortcut.locator('summary').click()
  panel.wait_for()
  assert len(worlds_loads)==1
  panel.get_by_role('button',name='Calistenia',exact=False).click()
  panel.get_by_role('button',name='Ver más en Academia').click()
  page.reload()
  following_tab.wait_for()
  assert following_tab.get_attribute('aria-pressed')=='true'
  followed.wait_for()
  assert page.evaluate("localStorage.getItem('gyste-feed-topic:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')")=='calistenia'
  assert not errs,errs
  print(f'{width}px PASS: returning Siguiendo, on-demand Mundos, close/reopen, Academy action, followed people and preferences preserved.')
  ctx.close()
 browser.close()
