"""r250: Reels a pantalla completa, pasando de uno a otro con el dedo.
Local isolated smoke: install Playwright + Chromium and ffmpeg, then run
python tests/reel-comments-browser.py from a checkout. Optional environment:
GYSTE_CHROMIUM_EXE and GYSTE_INDEX. All network requests are intercepted.
No production credentials, data or writes.
"""
from pathlib import Path
from os import environ
from tempfile import TemporaryDirectory
from subprocess import run
from playwright.sync_api import sync_playwright
work=TemporaryDirectory()
root=Path(work.name)
html=Path(environ.get("GYSTE_INDEX", Path(__file__).resolve().parents[1] / "index.html"))
run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc2=size=128x224:rate=15","-t","18","-c:v","libvpx","-deadline","realtime","-threads","2","-y",str(root/"sample.webm")],check=True)
stub=r'''
const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const user={id:uid,email:"fixture@example.invalid"};
const profile={user_id:uid,display_name:"Perfil de prueba",username:"prueba",email:user.email};
const entries=["video-uno","video-dos","video-tres","video-cuatro"].map((id,i)=>({id,user_id:uid,content:"Vídeo "+(i+1),likes:0,audience:"public",media_url:"https://reels-fixture.test/sample.webm",media_type:"video/webm",created_at:new Date(2026,1,i+1).toISOString()}));
const comments=Array.from({length:44},(_,i)=>({id:String(i),user_id:uid,content:"Comentario "+i,created_at:new Date(2026,0,i+1).toISOString()}));
window.qa={delay:0,failRead:false,failInsert:false,ids:[],limits:[]};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:{user,access_token:"fixture"}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 from(table){const q={filters:{},sort:[],head:false,count:undefined};
  for(const name of ["or","neq","ilike","gt","in","lt","filter","contains","is","range"])q[name]=()=>q;
  q.select=(fields,opt)=>{q.head=opt?.head===true;return q};
  q.order=(key,opt)=>{q.sort.push([key,opt?.ascending!==false]);return q;};
  q.limit=(n)=>{q.max=n;return q};
  q.eq=(k,v)=>{q.filters[k]=v;return q;};
  q.insert=(data)=>{q.wrote=data;return q;};
  q.maybeSingle=q.single=()=>{q.one=true;return q;};
  q.then=async(resolve,reject)=>{let data=[];
   if(table==="gyste_profiles")data=[profile];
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
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'), args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 for width in [320,390]:
  context=browser.new_context(viewport={"width":width,"height":730},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
  page=context.new_page()
  errs=[]
  page.on("pageerror",lambda e: errs.append(str(e)))
  def route(r):
   url=r.request.url
   if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
   elif url.endswith('sample.webm'):r.fulfill(body=(root/'sample.webm').read_bytes(),content_type='video/webm')
   elif url=='https://reels-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
   elif '/gyste-ia-vistas-v01.mjs' in url:r.fulfill(body=(Path(__file__).resolve().parents[1]/'gyste-ia-vistas-v01.mjs').read_bytes(),content_type='application/javascript')
   elif '/gyste-reel-rail-v01.mjs' in url:r.fulfill(body=(Path(__file__).resolve().parents[1]/'gyste-reel-rail-v01.mjs').read_bytes(),content_type='application/javascript')
   elif '/gyste-atencion-v01.mjs' in url:r.fulfill(body=(Path(__file__).resolve().parents[1]/'gyste-atencion-v01.mjs').read_bytes(),content_type='application/javascript')
   elif '/gyste-reels-pasar-v01.mjs' in url:r.fulfill(body=(Path(__file__).resolve().parents[1]/'gyste-reels-pasar-v01.mjs').read_bytes(),content_type='application/javascript')
   else:r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route)
  page.goto("https://reels-fixture.test/")
  try:
   page.locator('.mobile-nav [data-tab=reels]').click(timeout=5000)
  except Exception:
   print(errs,page.locator('#app').inner_text()[:1000])
   raise
  view=page.locator('#gyste-pasar');view.wait_for(timeout=6000)
  state=lambda:page.evaluate("""()=>{const r=document.querySelector('#gyste-pasar');if(!r)return null;const l=r.querySelector('.gyste-pasar-lista'),v=[...r.querySelectorAll('video')];return {at:Math.round(l.scrollTop/l.clientHeight),src:v.map(x=>!!x.getAttribute('src')),play:v.map(x=>!x.paused&&x.currentTime>0),n:v.length,wide:document.documentElement.scrollWidth>innerWidth+1}}""")
  page.wait_for_function("document.querySelector('#gyste-pasar video').currentTime>0.2",timeout=8000)
  s=state();assert s['n']==4 and s['at']==0 and s['play']==[True,False,False,False] and not s['wide'],s
  cdp=context.new_cdp_session(page)
  def swipe(a,z):
   cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':width/2,'y':a}]})
   for k in range(1,9):cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':width/2,'y':a+(z-a)*k/8}]});page.wait_for_timeout(16)
   cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]});page.wait_for_timeout(1100)
  swipe(560,160);s=state();assert s['at']==1 and s['play']==[False,True,False,False] and s['src'][3] is False,s
  swipe(560,160);s=state();assert s['at']==2 and s['play'][2] and not s['src'][0],s
  # r261: se anotó en el teléfono lo visto de los dos Reels que se dejaron atrás.
  mem=page.evaluate("JSON.parse(localStorage.getItem('gyste-atencion-v1:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')||'null')");assert mem and len(mem['p'])==2 and all(0<x['c']<1 for x in mem['p'].values()),mem
  swipe(200,600);s=state();assert s['at']==1 and s['play']==[False,True,False,False],s
  if environ.get('GYSTE_SHOTS'):page.screenshot(path=environ['GYSTE_SHOTS']+f'/pasar-{width}.png')
  keys=page.evaluate("[...document.querySelectorAll('#gyste-pasar section')[1].querySelectorAll('[data-pasar]')].map(b=>b.dataset.pasar)")
  assert keys==['like','comments','save','share'],keys
  # Tocar el vídeo lo pausa y lo reanuda.
  page.mouse.click(width/2,300);page.wait_for_function("document.querySelectorAll('#gyste-pasar video')[1].paused")
  page.mouse.click(width/2,200);page.wait_for_function("!document.querySelectorAll('#gyste-pasar video')[1].paused")
  # Comentarios: abre los de ese Reel y al cerrarlos vuelve al mismo sitio.
  page.locator('#gyste-pasar section').nth(1).locator('[data-pasar=comments]').click()
  page.wait_for_function('document.querySelector(".reel-comments-view")?.open');assert view.count()==0
  page.locator('[data-reel-close-comments]').click();view.wait_for(timeout=6000);page.wait_for_timeout(500);s=state();assert s['at']==1,s
  # Un aviso de llamada cierra el visor.
  page.evaluate("document.body.append(Object.assign(document.createElement('div'),{id:'gyste-foreground-call'}))");view.wait_for(state='detached',timeout=3000)
  page.evaluate("document.getElementById('gyste-foreground-call').remove()")
  # ☰ enseña publicar y «Mis Reels»; ✕ vuelve a Inicio y al entrar otra vez en Reels se abre solo.
  page.locator('#reel-pasar').click();view.wait_for();page.locator('#gyste-pasar [data-pasar=menu]').click();view.wait_for(state='detached')
  page.wait_for_timeout(900);assert view.count()==0 and page.locator('#reelcount').inner_text()=='Reel 2 de 4' and page.locator('#reelpublish').is_visible()
  page.locator('#reel-pasar').click();view.wait_for();page.locator('#gyste-pasar [aria-label="Cerrar los Reels"]').click();view.wait_for(state='detached')
  page.wait_for_function("tab==='feed'")
  page.locator('.mobile-nav [data-tab=reels]').click();view.wait_for(timeout=6000)
  assert not errs,errs
  print(f"{width}px PASS: se abre solo, desliza arriba y abajo, un solo vídeo suena, comentarios y vuelta, llamada, cerrar y reabrir")
  context.close()
