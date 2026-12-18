"""Fase 1 del perfil (portada, avatar, pestañas fijas y Amigos) en Chromium móvil y escritorio.
Solo peticiones sintéticas: no contacta con Supabase ni con usuarios reales.
"""
from pathlib import Path
from os import environ
from playwright.sync_api import sync_playwright
html=Path(environ.get("GYSTE_INDEX", Path(__file__).resolve().parents[1] / "index.html"))
shots=environ.get("GYSTE_SHOTS")
stub=r'''
const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", third="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const user={id:uid,email:"fixture@example.invalid"};
const profile={user_id:uid,display_name:"Perfil de prueba",username:"prueba",email:user.email,bio:"Biografía de prueba",cover_url:"https://fmmsfyenevlordrupzdw.supabase.co/storage/v1/object/public/gyste-profile-images/"+uid+"/cover-fixture.png"};
const testPeople=[profile,{user_id:second,display_name:"Perfil seguido",username:"seguido"},{user_id:third,display_name:"Perfil sugerido",username:"sugerido",avatar_url:"https://fmmsfyenevlordrupzdw.supabase.co/storage/v1/object/public/gyste-profile-images/demo/fixture.svg"}];
const entries=["video-uno","video-dos"].map((id,i)=>({id,user_id:uid,content:"Vídeo "+(i+1),likes:0,audience:"public",media_url:"https://reels-fixture.test/sample.webm",media_type:"video/webm",created_at:new Date(2026,1,i+1).toISOString()})).concat(Array.from({length:6},(_,i)=>({id:"texto-"+i,user_id:uid,content:"Texto largo de prueba número "+i+" ".repeat(1)+"para llenar el perfil y poder desplazar la página hacia abajo.",likes:0,audience:"public",created_at:new Date(2026,0,i+1).toISOString()})));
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
   if(table==="gyste_follows")data=[{follower_id:uid,followed_id:second},{follower_id:second,followed_id:uid},{follower_id:third,followed_id:uid},{follower_id:second,followed_id:third}].filter(x=>(!q.filters.follower_id||q.filters.follower_id===x.follower_id)&&(!q.infilter||q.infilter[1].includes(x[q.infilter[0]])));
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
PNG=bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"+"1f15c4890000000d49444154789c63f8cfc0f01f0005000201a1d6c26f0000000049454e44ae426082")
def run(browser,width,height,mobile):
 context=browser.new_context(viewport={"width":width,"height":height},is_mobile=mobile,has_touch=mobile,device_scale_factor=2 if shots else 1,service_workers='block')
 page=context.new_page();errs=[]
 page.on("pageerror",lambda e: errs.append(str(e)))
 def route(r):
  url=r.request.url
  if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
  elif 'cover-fixture.png' in url:r.fulfill(body=PNG,content_type='image/png')
  elif url=='https://perfil-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
  elif url.endswith('.mjs') or '.mjs?' in url:r.fulfill(body='export {};',content_type='application/javascript')
  else:r.fulfill(body='',content_type='application/javascript')
 page.route('**/*',route)
 page.goto("https://perfil-fixture.test/")
 page.wait_for_function("typeof goTab==='function' && typeof me!=='undefined' && me && me.id")
 page.evaluate("goTab('profile')")
 page.locator('#profile-tabs').wait_for(timeout=8000)
 cover=page.locator('#profile-cover-preview')
 assert cover.get_attribute('aria-label')=="Portada de Perfil de prueba", cover.get_attribute('aria-label')
 img=cover.locator('img')
 assert img.get_attribute('alt')=="Portada de Perfil de prueba" and img.get_attribute('loading')=="lazy"
 cb=cover.bounding_box();ab=page.locator('#profile-avatar-preview').bounding_box()
 assert ab['y']<cb['y']+cb['height']<ab['y']+ab['height'], "el avatar debe montar sobre el borde de la portada"
 assert ab['x']<cb['x']+cb['width']/3, "avatar a la izquierda"
 if not mobile:
  assert abs(cb['width']/cb['height']-16/9)<0.05, cb
  pb=page.locator('.profile-section').bounding_box();assert cb['width']>=pb['width']-2, (cb,pb)
 else: assert cb['height']<cb['width']/2, "portada más baja en móvil"
 if shots: page.screenshot(path=f"{shots}/perfil-{width}.png")
 tabs=[t.inner_text().strip() for t in page.locator('#profile-tabs [role=tab]').all()]
 assert tabs[:4]==["Publicaciones","Amigos","Fotos","Vídeos"], tabs
 # Vídeos: solo las dos publicaciones de vídeo
 page.get_by_role('tab',name='Vídeos').click()
 visible=page.locator('#profile-post-list [data-post-card]:not([hidden])').count()
 assert visible==2, visible
 # pestañas fijas al desplazar
 page.mouse.wheel(0,2500);page.wait_for_timeout(300)
 header_h=page.evaluate("document.querySelector('header').offsetHeight")
 page.get_by_role('tab',name='Publicaciones').click();page.wait_for_timeout(200)
 assert page.locator('#profile-post-list [data-post-card]:not([hidden])').count()==8
 page.mouse.wheel(0,2500);page.wait_for_timeout(300)
 top=page.locator('#profile-tabs').bounding_box()['y']
 assert top>=0 and top<=header_h+90, (top,header_h)
 if shots: page.screenshot(path=f"{shots}/perfil-{width}-fijas.png")
 # Amigos: muestra las dos personas, mutuo primero, y abre perfil (no chat)
 page.get_by_role('tab',name='Amigos').click()
 page.locator('[data-friend-id]').first.wait_for(timeout=5000)
 names=[n.inner_text() for n in page.locator('.profile-friend strong').all()]
 assert names==["Perfil seguido","Perfil sugerido"], names
 assert page.locator('#profile-post-list').is_hidden()
 assert "mutuamente" in page.locator('.profile-friend').first.inner_text()
 assert page.locator('.profile-layout-switch').count()==0 or page.locator('.profile-layout-switch').is_hidden()
 page.wait_for_timeout(300)
 bg=page.get_by_role('tab',name='Amigos').evaluate("b=>getComputedStyle(b).backgroundColor")
 assert bg!=page.get_by_role('tab',name='Fotos').evaluate("b=>getComputedStyle(b).backgroundColor"), bg
 if shots: page.screenshot(path=f"{shots}/perfil-{width}-amigos.png")
 page.get_by_role('tab',name='Fotos').click()
 assert page.locator('#profile-friends-panel').is_hidden() and page.evaluate("!document.getElementById('profile-post-list').hidden")
 assert page.locator('#profile-filter-empty').is_visible()
 page.get_by_role('tab',name='Amigos').click()
 page.locator('[data-friend-id]').first.click()
 page.wait_for_function("tab==='memberprofile'")
 assert page.evaluate("memberProfileId")=="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
 # Añadir a historia abre Historias
 page.evaluate("goTab('profile')");page.locator('#profile-add-story').wait_for()
 page.locator('#profile-add-story').click()
 page.wait_for_function("tab==='stories'")
 assert not errs, errs
 context.close()
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage'])
 for w,h,m in [(320,700,True),(390,800,True),(1280,900,False)]:
  run(browser,w,h,m);print(f"perfil {w}px: OK")
 browser.close()
print("Alcance: Chromium con datos sintéticos; no sustituye una prueba en un Android real.")
