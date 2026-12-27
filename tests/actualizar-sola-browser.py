"""r251: la versión nueva se pone sola, una vez, y vuelve a la misma sección.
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
here=Path(__file__).resolve().parents[1]
new=html.read_text(encoding="utf8")
import re
build=re.search(r'<meta name="gyste-build" content="([^"]+)">',new).group(1)
old=new.replace(build,"2026-12-01-r100-vieja")
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'), args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
 # caso: (abierta en Perfil, sin escribir) se actualiza sola; (escribiendo) solo cartel; (la nueva aún no llega) no entra en bucle.
 for case in ["sola","escribiendo","bucle"]:
  context=browser.new_context(viewport={"width":390,"height":730},is_mobile=True,has_touch=True,service_workers='block');page=context.new_page();loads=[]
  def route(r):
   url=r.request.url
   if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
   elif '/version.json' in url:r.fulfill(body='{"build":"'+build+'"}',content_type='application/json')
   elif re.match(r'https://reels-fixture.test/([?].*)?$',url):
    if r.request.is_navigation_request():loads.append(url)
    r.fulfill(body=new if 'gyste-v=' in url and case!="bucle" else old,content_type='text/html')
   elif re.search(r'/gyste-[^/]+[.]mjs',url) and (here/url.split('/')[-1].split('?')[0]).exists():r.fulfill(body=(here/url.split('/')[-1].split('?')[0]).read_bytes(),content_type='application/javascript')
   elif url.endswith('sample.webm'):r.fulfill(body=(root/'sample.webm').read_bytes(),content_type='video/webm')
   else:r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route);page.goto("https://reels-fixture.test/")
  page.locator('.mobile-nav').wait_for(timeout=8000)
  if case=="escribiendo":page.evaluate("()=>{const i=document.createElement('input');i.id='qa-escribe';document.body.append(i);i.focus();}")
  else:page.evaluate("goTab('profile',null,true)")
  page.wait_for_timeout(9000)
  got=page.evaluate("({b:GYSTE_BUILD,t:tab,bar:!!document.getElementById('gyste-update-banner')})")
  if case=="sola":assert got=={"b":build,"t":"profile","bar":False} and len(loads)==2,(got,loads)
  if case=="escribiendo":assert got["b"]!=build and got["bar"] and len(loads)==1,(got,loads)
  if case=="bucle":assert len(loads)==2,(got,loads)
  print(case,"PASS",got);context.close()
 browser.close()
