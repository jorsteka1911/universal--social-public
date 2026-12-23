"""Actual GYSTE shell, synthetic session/database, real local H264/AAC.
No external requests or real users. Chromium mobile viewport, not physical Android.
Run: GYSTE_CHROMIUM_EXE=/path/to/chromium python tests/leather-film-browser.py
"""
from pathlib import Path
from os import environ
from urllib.parse import urlparse
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
repo=Path(__file__).resolve().parents[1]
src=(repo/'tests/home-discovery-browser.py').read_text()
stub=src.split("stub=r'''",1)[1].split("'''",1)[0]
origin='https://inicio-fixture.test'
types={'.mjs':'application/javascript','.mp4':'video/mp4','.webp':'image/webp','.svg':'image/svg+xml','.vtt':'text/vtt','.json':'application/json','.html':'text/html'}
def run(width):
 with sync_playwright() as pw:
  br=pw.chromium.launch(executable_path=environ.get('GYSTE_CHROMIUM_EXE'),args=['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'])
  ctx=br.new_context(viewport={'width':width,'height':800},is_mobile=True,has_touch=True,device_scale_factor=1,service_workers='block')
  page=ctx.new_page();err=[];requests=[]
  page.on('pageerror',lambda e:err.append(str(e)))
  def route(r):
   u=urlparse(r.request.url)
   if 'supabase-js' in r.request.url:return r.fulfill(body=stub,content_type='application/javascript')
   if u.netloc!='inicio-fixture.test':return r.abort()
   f=(repo/(u.path.lstrip('/') or 'index.html')).resolve()
   if not f.is_relative_to(repo) or not f.is_file() or f.suffix not in types:return r.fulfill(status=404,body='')
   data=f.read_bytes();typ=types[f.suffix]
   if f.suffix=='.mp4':
    requests.append(u.path)
    rang=r.request.headers.get('range','')
    if rang.startswith('bytes='):
     first,last=rang[6:].split('-',1);start=int(first);end=min(len(data)-1,int(last) if last else len(data)-1)
     if start> end:return r.fulfill(status=416,headers={'Content-Range':f'bytes */{len(data)}'})
     return r.fulfill(status=206,body=data[start:end+1],content_type=typ,headers={'Accept-Ranges':'bytes','Content-Range':f'bytes {start}-{end}/{len(data)}'})
   return r.fulfill(body=data,content_type=typ)
  page.route('**/*',route);page.goto(origin+'/')
  page.locator('.home-launch').wait_for(timeout=10000)
  page.get_by_role('button',name='Más secciones',exact=True).click()
  page.locator('#quick-menu-dialog [data-tab=learn]').click()
  section=page.locator('#gyste-taller-abierto');section.get_by_role('heading',name='Taller Abierto GYSTE').wait_for(timeout=10000)
  assert section.locator('[data-taller-lesson]').count()==9
  ctl=section.locator('[data-workshop-demo="cuero-punzon-y-puntada"]')
  ctl.locator('xpath=ancestor::details').first.locator('summary').first.tap()
  assert not any('cuero-punzon' in u for u in requests)
  ctl.get_by_role('button',name='Ver práctica filmada de 35 s: Del punzón a la puntada').tap()
  video=ctl.locator('video')
  video.wait_for()
  page.wait_for_function('document.querySelector("[data-workshop-demo=cuero-punzon-y-puntada] video")?.currentTime>.25',timeout=12000)
  out=video.evaluate('''async v=>{
   if(v.muted||!v.controls||!v.playsInline||v.querySelector("track"))throw Error("wrong controls or duplicated subtitles");
   if(v.duration<35||v.duration>36||v.videoWidth!==640)throw Error("wrong media");
   v.pause();const t=v.currentTime;
   await new Promise(r=>setTimeout(r,200));if(v.currentTime!==t)throw Error("pause failed");
   const c=document.createElement("canvas");c.width=64;c.height=43;const g=c.getContext("2d",{willReadFrequently:true});
   const frame=async t=>{await new Promise(r=>{v.addEventListener("seeked",r,{once:true});v.currentTime=t;});g.drawImage(v,0,0,c.width,c.height);return g.getImageData(0,0,c.width,c.height).data};
   const a=await frame(2),b=await frame(17);let motion=0;
   for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30)motion++;
   if(motion<100)throw Error("no meaningful frame variation");
   await frame(0.1);
   const ac=new AudioContext(),source=ac.createMediaElementSource(v),analyser=ac.createAnalyser();
   source.connect(analyser);analyser.connect(ac.destination);await ac.resume();await v.play();
   const buf=new Float32Array(analyser.fftSize);let max=0;
   const deadline=Date.now()+45000;while(!v.ended){if(Date.now()>deadline)throw Error("playback incomplete: "+v.currentTime+" "+v.paused+" "+v.readyState);analyser.getFloatTimeDomainData(buf);max=Math.max(max,Math.sqrt(buf.reduce((s,n)=>s+n*n,0)/buf.length));await new Promise(r=>setTimeout(r,80));}
   await ac.close();if(max<.01)throw Error("silent decoded audio");return {motion,max,ended:v.ended,duration:v.duration};
  }''',timeout=50000)
  assert out['ended'] and out['max']>.01
  assert any(u.endswith('/cuero-punzon-y-puntada-voz.mp4') for u in requests)
  assert not any(u.endswith('/cuero-punzon-y-puntada.mp4') for u in requests)
  ctl.get_by_role('button',name='Cerrar vídeo').tap();assert ctl.locator('video').count()==0
  article=ctl.locator('xpath=ancestor::article')
  article.get_by_text('Fuentes y créditos del vídeo',exact=True).tap()
  assert article.get_by_role('link',name='Punzón: Vlada Karpovich').is_visible()
  article.get_by_text('Leer la transcripción',exact=True).tap()
  assert article.get_by_text('Haz tres puntadas en un recorte de cuero.',exact=True).is_visible()
  photo=section.locator('[data-workshop-demo="dibujo-taza"]')
  photo.locator('xpath=ancestor::details').first.locator('summary').first.tap()
  photo.get_by_role('button',name='Ver demostración: Dibuja una taza con tres formas').tap()
  page.wait_for_function('document.querySelector("[data-workshop-demo=dibujo-taza] video")?.currentTime>.15',timeout=10000)
  assert photo.locator('video').evaluate("v=>v.src.endsWith('/dibujo-taza.mp4')")
  page.locator('.mobile-nav [data-tab=feed]').tap();page.locator('.home-launch').wait_for();assert not err,err
  print(f'{width}px PASS {out}',flush=True)
  br.close()
with ThreadPoolExecutor(2) as pool:list(pool.map(run,(320,390)))
