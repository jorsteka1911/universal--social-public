"""Mobile Inicio smoke. All external requests intercepted, synthetic Auth and DB.
For real media decoding, set GYSTE_WORLD_MEDIA to a directory with nasa.mp4
from the universe source and gong.ogg from the spirituality source in the module.
GYSTE_CHROMIUM_EXE, GYSTE_INDEX, GYSTE_SUGGESTIONS, GYSTE_WORLDS are optional.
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
const testPeople=[profile,{user_id:second,display_name:"Perfil seguido",username:"seguido"},{user_id:third,display_name:"Perfil sugerido",username:"sugerido"}];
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
   if(table==="gyste_spaces")data=[{id:"44444444-4444-4444-8444-444444444444",name:"Dibujo del barrio",slug:"dibujo-del-barrio",description:"Espacio de prueba",emoji:"✎",owner_id:uid}];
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
 worlds=Path(environ.get('GYSTE_WORLDS', html.parent / 'gyste-worlds-v01.mjs'))
 for width in [320,390]:
  context=browser.new_context(viewport={"width":width,"height":730},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
  page=context.new_page()
  errs=[]
  page.on("pageerror",lambda e: errs.append(str(e)))
  media_requests=[]
  def route(r):
   url=r.request.url
   if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
   elif 'gyste-worlds-v01.mjs' in url:r.fulfill(body=worlds.read_bytes(),content_type='application/javascript')
   elif 'youtube-nocookie.com/embed/' in url or 'dvidshub.net/video/embed/' in url:
    media_requests.append(url);r.fulfill(body='<p>Proveedor audiovisual de prueba</p>',content_type='text/html')
   elif 'svs.gsfc.nasa.gov' in url or 'upload.wikimedia.org' in url:
    media_requests.append(url)
    asset_dir=environ.get('GYSTE_WORLD_MEDIA')
    if asset_dir:
     asset=Path(asset_dir)/('nasa.mp4' if 'svs.gsfc.nasa.gov' in url else 'gong.ogg')
     r.fulfill(path=asset,content_type='video/mp4' if asset.suffix=='.mp4' else 'audio/ogg')
    else:r.fulfill(status=204,body='')
   elif url.endswith('gyste-sugerencias-v01.mjs'):r.fulfill(body=suggestions.read_bytes(),content_type='application/javascript')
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
  page.evaluate("document.getElementById('gyste-worlds-inicio').scrollIntoView()") # r246: se prepara al acercarse
  world=page.locator('#gyste-worlds-inicio')
  assert world.locator('[data-world]').count()==7 and not media_requests
  assert world.evaluate('(el)=>el.scrollWidth <= el.clientWidth+1')
  world.get_by_role('button',name='Dibujo Academia').click()
  assert not media_requests
  world.get_by_role('button',name='▶ Reproducir aquí').click()
  page.wait_for_function('document.querySelector("#gyste-world-content iframe")?.src.includes("Icl1SBOyfdo")')
  assert len(media_requests)==1 and 'Icl1SBOyfdo' in media_requests[0]
  if environ.get('GYSTE_WORLD_MEDIA'):
   world.get_by_role('button',name='Universo Ciencia').click()
   world.get_by_role('button',name='▶ Reproducir aquí').click()
   page.wait_for_function('document.querySelector("#gyste-world-content video")?.currentTime > .1',timeout=12000)
   page.evaluate('window.previousWorldVideo=document.querySelector("#gyste-world-content video")')
   world.get_by_role('button',name='Espiritualidad Reflexión').click()
   assert page.evaluate('window.previousWorldVideo.paused && !window.previousWorldVideo.hasAttribute("src")')
   world.get_by_role('button',name='▶ Escuchar audio').click()
   page.wait_for_function('document.querySelector("#gyste-world-content audio")?.currentTime > .1',timeout=12000)
   world.get_by_role('button',name='Dibujo Academia').click()

  world.get_by_role('button',name='Seguir en este dispositivo').click()
  assert world.get_by_role('button',name='✓ Siguiendo aquí').get_attribute('aria-pressed')=='true'
  world.get_by_role('button',name='Cerrar',exact=True).click()
  assert world.locator('iframe').count()==0
  page.reload();page.locator('#gyste-worlds-inicio').wait_for(state='attached',timeout=8000);page.evaluate("document.getElementById('gyste-worlds-inicio').scrollIntoView()")
  world.get_by_role('button',name='Dibujo Academia').click(timeout=8000)
  assert world.get_by_role('button',name='✓ Siguiendo aquí').count()==1
  world.get_by_role('button',name='Abrir comunidad: Dibujo del barrio').click()
  page.locator('#community-feed-heading').get_by_role('heading',name='✎ Dibujo del barrio').wait_for(timeout=8000)
  page.locator('.mobile-nav [data-tab=feed]').click()
  world.get_by_role('button',name='Pintura Academia').click(timeout=8000)
  world.get_by_role('button',name='Ver más en Academia').click()
  page.wait_for_function('document.querySelector("#academy-video-filter")?.value === "Pintura"')
  page.locator('.mobile-nav [data-tab=feed]').click()
  world.get_by_role('button',name='Espiritualidad Reflexión').click(timeout=8000)
  world.get_by_role('button',name='Buscar publicaciones').click()
  page.wait_for_function('document.querySelector("#post-search-term")?.value === "Espiritualidad"')
  page.locator('.mobile-nav [data-tab=feed]').click()
  card=page.locator('#gyste-home-suggestions').get_by_role('button',name='Ver perfil de Perfil sugerido')
  page.locator('#gyste-home-suggestions').scroll_into_view_if_needed()

  assert panel.evaluate('(p)=>p.scrollWidth<=p.clientWidth+1')
  card.click()
  page.get_by_role('heading',name='Perfil sugerido').wait_for(timeout=8000)
  page.get_by_role('button',name='← Volver',exact=True).click()
  page.locator('.home-launch [data-tab=reels]').click(timeout=8000)
  page.get_by_role('heading',name='▶ Reels').wait_for(timeout=8000)
  assert not errs,errs
  print(f'{width}px PASS: stories, followed, real suggestions through existing module, first member post, seven worlds without autoplay, embeds on request, following persisted, existing space, Academy/filter, topic search and Reels navigation.')
  context.close()
 browser.close()
