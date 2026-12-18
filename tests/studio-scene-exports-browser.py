"""Exact GYSTE HTML download test; all network intercepted, synthetic Auth/DB.
Run: GYSTE_CHROMIUM_EXE=/tmp/chromium python tests/studio-scene-exports-browser.py
Optionally set GYSTE_INDEX to an alternate copy. Requires Playwright and Pillow.
"""
from io import BytesIO
from pathlib import Path
from os import environ
from PIL import Image
from playwright.sync_api import sync_playwright
html=Path(environ.get("GYSTE_INDEX", Path(__file__).resolve().parents[1] / "index.html"))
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
 browser=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage'])
 for width in [320,390]:
  context=browser.new_context(viewport={"width":width,"height":730},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block',accept_downloads=True)
  page=context.new_page();errs=[];writes=[];page.on("pageerror",lambda e: errs.append(str(e)))
  def route(r):
   if r.request.method not in ('GET','HEAD'): writes.append(r.request.method)
   url=r.request.url
   if 'supabase-js' in url:r.fulfill(body=stub,content_type='application/javascript')
   elif url=='https://studio-fixture.test/':r.fulfill(body=html.read_bytes(),content_type='text/html')
   else:r.fulfill(body='',content_type='application/javascript')
  page.route('**/*',route);page.goto("https://studio-fixture.test/")
  page.locator('#quick-studio').click(timeout=8000)
  page.locator('#reel-scene-text').fill("Primera escena\nSegunda <escena> & color\nTercera escena\nCuarta escena")
  # Four scenes in a 15s reel use the original renderer’s equal fractional slots.
  page.locator('#creator-length').select_option('15')
  page.locator('#reel-quality').select_option('light')
  page.locator('#reel-preview-frame').click()
  cover=page.locator('#creator-cover-download')
  def download_png(name):
   with page.expect_download() as job: cover.click()
   file=job.value
   assert file.suggested_filename==name
   png=file.path().read_bytes()
   with Image.open(BytesIO(png)) as image:
    assert image.format=='PNG' and image.size==(360,640)
    assert len(set(image.convert('RGB').get_flattened_data()))>100
   return png
  one=download_png('Gyste-portada-escena-1.png')
  page.locator('#creator-scene-next').click()
  two=download_png('Gyste-portada-escena-2.png')
  assert one!=two
  with page.expect_download() as job: page.locator('#creator-vtt-download').click()
  vtt=job.value
  assert vtt.suggested_filename=='Gyste-subtitulos-de-escenas.vtt'
  text=vtt.path().read_text()
  assert text=='WEBVTT\n\n00:00:00.000 --> 00:00:03.750\nPrimera escena\n\n00:00:03.750 --> 00:00:07.500\nSegunda &lt;escena&gt; &amp; color\n\n00:00:07.500 --> 00:00:11.250\nTercera escena\n\n00:00:11.250 --> 00:00:15.000\nCuarta escena\n'
  cues=page.evaluate("""async input=>{
   const media=document.createElement("video"),track=document.createElement("track");
   const url=URL.createObjectURL(new Blob([input],{type:"text/vtt"}));
   document.body.append(media);
   try{return await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("WebVTT did not load")),3000);
    track.onload=()=>{clearTimeout(timer);resolve([...track.track.cues].map(c=>[c.startTime,c.endTime,c.text]));};
    track.onerror=()=>{clearTimeout(timer);reject(Error("Invalid WebVTT"));};
    track.kind="subtitles";track.src=url;media.append(track);track.track.mode="hidden";
   });}finally{media.remove();URL.revokeObjectURL(url);}
  }""",text)
  assert len(cues)==4 and cues[1][:2]==[3.75,7.5] and cues[-1][1]==15
  assert not writes and not errs,(writes,errs)
  print(f"{width}px PASS: exact Studio, two distinct decoded 360×640 PNG covers and browser-parsed four-cue WebVTT; no writes.")
  context.close()
 browser.close()
