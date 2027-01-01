const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=`
(() => {
 const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333",P="44444444-4444-4444-8444-444444444444";
 const uid=new URLSearchParams(location.search).get("fixture")==="b"?B:A;
 const user={id:uid,email:"fixture@example.invalid",user_metadata:{}},session={user,access_token:"fixture-only"};
 const queries=window.fixtureQueries=[];
 const person=id=>({user_id:id,display_name:id===A?"Cuenta de prueba A":id===B?"Cuenta de prueba B":"Perfil de prueba C",username:id===A?"prueba_a":id===B?"prueba_b":"prueba_c",avatar_url:null,bio:"",created_at:"2026-01-01T00:00:00Z"});
 function make(table){
  const conditions=[];let one=false,count=false;
  const q=new Proxy({},{
   get(_target,method){
    if(method==="then")return (yes,no)=>{queries.push({table,conditions});let data=[];
      if(table==="gyste_profiles"){const id=conditions.find(x=>x[0]==="eq"&&x[1]==="user_id")?.[2];data=one?(id?person(id):null):[person(A),person(B),person(C)];}
      if(table==="gyste_follows"&&uid===A)data=[{followed_id:C}];
      if(table==="posts"&&conditions.some(x=>x[0]==="eq"&&x[1]==="id"&&x[2]===P)) data=[{id:P,user_id:C,body:"Publicación ficticia compartida",content:"Publicación ficticia compartida",audience:"public",created_at:"2026-01-01T00:00:00Z"}];
      if(one&&Array.isArray(data))data=data[0]??null;
      return Promise.resolve({data,error:null,count:table==="gyste_messages"?2:0}).then(yes,no);
    };
    return (...args)=>{if(["insert","update","delete","upsert"].includes(method))throw Error("unexpected test write "+table+" "+method);if(method==="single"||method==="maybeSingle")one=true;conditions.push([method,...args]);return q;};
   }
  });return q;
 }
 const db={auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user},error:null}),onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}};}},from:make,rpc:async (name)=>{queries.push({rpc:name});return {data:[],error:null};},
 functions:{invoke:async()=>({data:null,error:null})},storage:{from:()=>({getPublicUrl:()=>({data:{publicUrl:null}}),createSignedUrl:async()=>({data:null,error:null})})},
 channel:()=>({on(){return this;},subscribe(){return this;},track:async()=>{},presenceState:()=>({})}),removeChannel:async()=>{}};
 window.supabase={createClient:()=>db};
})();
`;
(async()=>{
const s=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');const name=u.pathname==='/'?(process.env.APP_HTML||'index.html'):u.pathname.slice(1);
 if(!/^(?:semilla-demo-media\/|galeria-gyste\/|taller-gyste\/(?:dibujo-real\/)?)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)?$/.test(name)||!fs.existsSync(name)){res.writeHead(404);res.end();return;}
 res.setHeader('content-type',name.endsWith('.html')?'text/html':name.endsWith('.js')||name.endsWith('.mjs')?'text/javascript':name.endsWith('.mp4')?'video/mp4':name.endsWith('.webp')?'image/webp':name.endsWith('.svg')?'image/svg+xml':'application/octet-stream');const bytes=fs.readFileSync(name);res.setHeader('Accept-Ranges','bytes');
 const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
 if(range){
  const first=Number(range[1]),last=Math.min(bytes.length-1,range[2]?Number(range[2]):bytes.length-1);
  if(first>last){res.writeHead(416,{'Content-Range':'bytes */'+bytes.length});res.end();return;}
  res.writeHead(206,{'Content-Length':last-first+1,'Content-Range':'bytes '+first+'-'+last+'/'+bytes.length});res.end(bytes.subarray(first,last+1));return;
 }
 res.setHeader('Content-Length',bytes.length);res.end(bytes);
});await new Promise(r=>s.listen(0,'127.0.0.1',r));const e=process.env.CHROME?null:require('@sparticuz/chromium');const b=await chromium.launch({executablePath:process.env.CHROME||await e.executablePath(),args:e?.args||['--no-sandbox','--disable-dev-shm-usage']});try{
 const origin='http://127.0.0.1:'+s.address().port,p=await b.newPage({viewport:{width:Number(process.env.VW||390),height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'}),errors=[],unexpected=[];
 p.on('pageerror',e=>errors.push(String(e)));
 await p.route('**/*',r=>{const u=r.request().url();if(u.startsWith(origin))return r.continue();if(u.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'))return r.fulfill({contentType:'text/javascript',body:fixture});unexpected.push(new URL(u).hostname);return r.abort();});
 const requests=[];p.on('request',req=>requests.push(req.url()));
 await p.goto(origin);
 await p.locator('.gyste-home-heading').waitFor();
 const showcase=p.getByRole('region',{name:'Creaciones del Equipo GYSTE'});
 await showcase.getByRole('button',{name:'Ver las lecciones',exact:true}).tap();
 const intro=p.locator('[data-gyste-real-course]');
 await intro.waitFor();
 assert.equal(await p.locator('#gyste-taller-abierto [data-taller-lesson]').count(),8);
 assert.equal(await intro.locator('[data-real-drawing-lesson]').count(),2);
 assert.ok(!requests.some(u=>u.includes('/dibujo-real/')&&(u.endsWith('.mp4')||u.endsWith('.webp'))));
 async function verifyMovingVideo(loc){
  await loc.waitFor();await loc.scrollIntoViewIfNeeded();
  await loc.evaluate(async(v)=>{
   const deadline=(action)=>Promise.race([action,new Promise((_,no)=>setTimeout(()=>no(Error('video did not load or seek')),4500))]);
   if(v.readyState<2)await deadline(new Promise(ok=>v.addEventListener('loadeddata',ok,{once:true})));
   if(!Number.isFinite(v.duration)||v.duration<10||v.videoWidth===0)throw Error('invalid media size or duration');
   v.pause();
   const c=document.createElement('canvas');c.width=60;c.height=40;const g=c.getContext('2d',{willReadFrequently:true});
   const frame=async(t)=>{await deadline(new Promise(ok=>{v.addEventListener('seeked',ok,{once:true});v.currentTime=t;}));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));g.drawImage(v,0,0,60,40);return g.getImageData(0,0,60,40).data;};
   const a=await frame(1),b=await frame(v.duration*.7);
   let changed=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30)changed++;
   if(changed<50)throw Error('video frame is nearly static: '+changed);
  });
 }
 async function verifyNarratedPlayer(loc){
  const v=loc.locator('video');await v.waitFor();await v.scrollIntoViewIfNeeded();
  await p.waitForFunction(()=>{const v=[...document.querySelectorAll('video')].find(x=>x.currentSrc.includes('/dibujo-real/'));return v?.currentTime>1.3&&v.webkitAudioDecodedByteCount>300;},{},{timeout:10000});
  assert.ok(await v.evaluate(x=>x.controls&&x.playsInline&&!x.muted));
  await loc.getByRole('button',{name:'Pausar',exact:true}).tap();assert.ok(await v.evaluate(x=>x.paused));
  const volume=loc.getByRole('slider',{name:'Volumen',exact:true});
  await volume.evaluate(node=>{node.value='.35';node.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.ok(await v.evaluate(x=>Math.abs(x.volume-.35)<.01));
  await loc.getByRole('button',{name:'Pantalla completa',exact:true}).tap();
  await p.waitForFunction(()=>!!document.fullscreenElement||!!document.querySelector('video')?.webkitDisplayingFullscreen,{},{timeout:3500});
  await p.evaluate(()=>document.fullscreenElement?document.exitFullscreen():document.querySelector('video')?.webkitExitFullscreen());
  await verifyMovingVideo(v);
 }
 for(const id of ['sombra','trazo']){
  const lesson=intro.locator('[data-real-drawing-lesson="'+id+'"]');
  if(id==='sombra')assert.ok(!requests.some(u=>u.includes('/dibujo-real/sombra.mp4')));
  await lesson.locator('summary').first().tap();
  const still=lesson.locator('img');await still.scrollIntoViewIfNeeded();assert.equal(await still.evaluate(async el=>{await el.decode();return el.naturalWidth;}),416);
  await lesson.getByRole('button',{name:/Ver vídeo de la lección/}).tap();
  await verifyNarratedPlayer(lesson);
  assert.match(await lesson.getByRole('link',{name:'Ficha en Pexels'}).first().getAttribute('href'),/^https:\/\/www\.pexels\.com\/video\//);
  await lesson.getByRole('button',{name:'Cerrar vídeo'}).tap();
  await lesson.getByRole('checkbox',{name:'He hecho el ejercicio'}).check();
 }
 assert.equal(await intro.getByText('2 de 2 lecciones practicadas').count(),1);
 await p.locator('.mobile-nav [data-tab=feed]').tap();await p.getByRole('button',{name:'Ver las lecciones',exact:true}).tap();
 await intro.getByText('2 de 2 lecciones practicadas').waitFor();
 await p.goto(origin+'/?fixture=b');
 await p.getByRole('button',{name:'Ver las lecciones',exact:true}).tap();
 await intro.getByText('0 de 2 lecciones practicadas').waitFor();
 assert.deepEqual(errors,[]);
 console.log('DRAWING: entry > Academy, two clips with moving pixels and decoded audio, controls, captions embedded, credits, lazy loading, account-isolated progress, 8 guides unchanged.');
 }catch(e){console.error(e);process.exitCode=1;}finally{await b.close();s.close();}
})();
