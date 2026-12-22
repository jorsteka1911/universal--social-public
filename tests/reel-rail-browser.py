"""r209: columna de botones del Reel (copia de reel-comments-browser.py con comprobaciones de la columna).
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
const entries=["video-uno","video-dos"].map((id,i)=>({id,user_id:uid,content:"Vídeo "+(i+1),likes:0,audience:"public",media_url:"https://reels-fixture.test/sample.webm",media_type:"video/webm",created_at:new Date(2026,1,i+1).toISOString()}));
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
   else:r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route)
  page.goto("https://reels-fixture.test/")
  try:
   page.locator('.mobile-nav [data-tab=reels]').click(timeout=5000)
  except Exception:
   print(errs,page.locator('#app').inner_text()[:1000])
   raise
  page.locator('#reelplay').click(timeout=5000)
  page.locator('.gyste-reel-rail').wait_for(timeout=5000)
  rail=page.evaluate('''()=>{const r=document.querySelector('.gyste-reel-rail').getBoundingClientRect(),v=document.querySelector('#reelvideo').getBoundingClientRect();return {keys:[...document.querySelectorAll('[data-rail]')].map(b=>b.dataset.rail),inside:r.right<=v.right+1&&r.top>=v.top-1,r:[r.top,r.right,r.bottom],v:[v.top,v.right,v.bottom],overflow:document.documentElement.scrollWidth>innerWidth+1,author:document.querySelector('.gyste-reel-author b')?.textContent,follow:!!document.querySelector('.gyste-reel-author [data-follow]')}}''')
  assert rail['keys']==['like','comment','send','save','share'] and rail['inside'] and not rail['overflow'],rail
  assert rail['author']=='Perfil de prueba' and rail['follow'] is False,rail
  if environ.get('GYSTE_SHOTS'):page.screenshot(path=environ['GYSTE_SHOTS']+f'/rail-{width}.png')
  page.locator('[data-rail=comment]').click();page.wait_for_function('document.querySelector(".reel-comments-view").open')
  assert page.locator('.gyste-reel-rail').is_hidden()
  page.keyboard.press('Escape');page.wait_for_function('!document.querySelector(".reel-comments-view").open')
  assert page.locator('.gyste-reel-rail').is_visible() and not errs,errs
  print(f"{width}px PASS: columna dentro del vídeo, sin desbordes, se oculta con los comentarios abiertos")
  context.close()

