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
 if(!/^(?:semilla-demo-media\/|galeria-gyste\/|taller-gyste\/)?[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)?$/.test(name)||!fs.existsSync(name)){res.writeHead(404);res.end();return;}
 res.setHeader('content-type',name.endsWith('.html')?'text/html':name.endsWith('.js')||name.endsWith('.mjs')?'text/javascript':name.endsWith('.mp4')?'video/mp4':name.endsWith('.webp')?'image/webp':name.endsWith('.svg')?'image/svg+xml':name.endsWith('.vtt')?'text/vtt':'application/octet-stream');const bytes=fs.readFileSync(name);res.setHeader('Accept-Ranges','bytes');
 const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
 if(range){
  const first=Number(range[1]),last=Math.min(bytes.length-1,range[2]?Number(range[2]):bytes.length-1);
  if(first>last){res.writeHead(416,{'Content-Range':'bytes */'+bytes.length});res.end();return;}
  res.writeHead(206,{'Content-Length':last-first+1,'Content-Range':'bytes '+first+'-'+last+'/'+bytes.length});res.end(bytes.subarray(first,last+1));return;
 }
 res.setHeader('Content-Length',bytes.length);res.end(bytes);
});await new Promise(r=>s.listen(0,'127.0.0.1',r));const e=(await import('@sparticuz/chromium')).default,b=await chromium.launch({executablePath:await e.executablePath(),args:e.args});try{
 const origin='http://127.0.0.1:'+s.address().port,p=await b.newPage({viewport:{width:Number(process.env.VW||390),height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'}),errors=[],unexpected=[];
 p.on('pageerror',e=>errors.push(String(e)));
 await p.route('**/*',r=>{const u=r.request().url();if(u.startsWith(origin))return r.continue();if(u.startsWith('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'))return r.fulfill({contentType:'text/javascript',body:fixture});unexpected.push(new URL(u).hostname);return r.abort();});
 const article=p.getByRole('article',{name:'Publicación de ejemplo de GYSTE'});
 const requests=[];p.on('request',req=>requests.push(req.url()));
 await p.goto(origin);
 await p.locator('.gyste-home-heading').waitFor();
 const inbox=p.locator('.gyste-home-inbox');assert.match(await inbox.textContent(),/Ver quién te escribió/);
 await p.waitForFunction(()=>document.querySelector('.gyste-home-inbox')?.getAttribute('aria-label')==='Mensajes · 2 sin leer');
 assert.equal(await article.count(),0);assert.ok(!requests.some(u=>u.includes('gyste-semilla-feed-v01')));
 const followed=p.getByRole('region',{name:'Personas que sigues en Inicio'});
 await followed.getByRole('button',{name:'Enviar mensaje a Perfil de prueba C'}).waitFor();
 assert.equal(await followed.getByText('Cuenta de prueba B',{exact:true}).count(),0);
 assert.ok(await p.evaluate(()=>Boolean(document.querySelector('.home-circle-panel').compareDocumentPosition(document.querySelector('#feed'))&Node.DOCUMENT_POSITION_FOLLOWING)));
 await followed.getByRole('button',{name:'Ver sus publicaciones'}).tap();
 await p.locator('#community-feed-heading').getByRole('heading',{name:'Personas que sigues'}).waitFor();
 await p.locator('.home-tabs [data-filter=all]').tap();
 const quick=p.getByRole('button',{name:'¿Qué quieres compartir hoy?'});await quick.tap();
 assert.ok(await p.locator('#media').isHidden());
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRfkAAAAASUVORK5CYII=','base64');
 const picked=p.waitForEvent('filechooser');
 await p.getByRole('group',{name:'Adjuntar a la publicación'}).getByRole('button',{name:'Foto',exact:true}).tap();
 const chosenPhoto=await picked;
 assert.match(await chosenPhoto.element().getAttribute('accept'),/^image/);
 await chosenPhoto.setFiles([{name:'foto-prueba.png',mimeType:'image/png',buffer:png}]);
 await p.locator('#media-selection').getByText(/1 archivo/).waitFor();
 await p.locator('#media').setInputFiles([]);
 await p.locator('#composer-close').tap();
 await followed.getByRole('button',{name:'Enviar mensaje a Perfil de prueba C'}).tap();
 const attachments=p.getByRole('group',{name:'Adjuntar al chat'});await attachments.waitFor();
 assert.ok(await p.locator('#chatfile').isHidden());
 const pickedAudio=p.waitForEvent('filechooser');await attachments.getByRole('button',{name:'Audio',exact:true}).tap();
 const audio=await pickedAudio;assert.match(await audio.element().getAttribute('accept'),/^audio/);
 await audio.setFiles([{name:'audio-prueba.mp3',mimeType:'audio/mpeg',buffer:Buffer.from('test')}]);
 await p.getByRole('button',{name:'Enviar archivo seleccionado'}).waitFor();
 await p.locator('#chatfile').setInputFiles([]);
 await p.locator('.mobile-nav [data-tab=feed]').tap();await p.locator('.home-tabs [data-filter=all]').waitFor();

 const showcase=p.getByRole('region',{name:'Creaciones del Equipo GYSTE'});await showcase.waitFor();assert.equal(await showcase.getByRole('button',{name:'Ver las lecciones'}).count(),1);assert.ok(!requests.some(u=>u.includes('.mp4')));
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
 assert.equal(await showcase.getByRole('button',{name:'Ver clip',exact:true}).count(),0);
 await showcase.getByRole('button',{name:/Ver vídeo de dibujo/}).tap();
 await verifyMovingVideo(showcase.locator('video'));
 await showcase.getByRole('button',{name:'Cerrar vídeo'}).tap();assert.equal(await showcase.locator('video').count(),0);
 assert.ok(!requests.some(u=>u.includes('clip-0.mp4')));
 await inbox.tap();await p.getByRole('heading',{name:'Gyste Chat',exact:true}).waitFor();await p.locator('.mobile-nav [data-tab=feed]').tap();
 await p.getByText('Ver ejemplos de GYSTE',{exact:true}).click();
 await article.waitFor({timeout:8000});await article.scrollIntoViewIfNeeded();assert.equal(await article.locator('strong').textContent(),'Laura Duany');
 assert.match(await article.textContent(),/Personaje ficticio/);assert.equal(await p.locator('#gyste-example-disclosure').locator(article).count(),1);assert.equal(await p.locator('#gyste-demo-home-static').count(),0);
 await p.evaluate(async()=>{const image=new Image();image.src='/semilla-demo-media/retratos-0.webp';await image.decode();if(image.naturalWidth!==480)throw Error('wrong sprite');});assert.ok(!requests.some(u=>u.includes('/semilla-demo-media/')&&u.includes('.mp4')));
 await article.getByText('Leer 3 entradas del archivo de ficción',{exact:true}).tap();
 await article.locator('.gyste-seed-archive li').first().waitFor(); assert.equal(await article.locator('.gyste-seed-archive li').count(),3);
 await article.getByText('Ver retrato del personaje',{exact:true}).tap();
 await article.locator('.gyste-seed-photo-large').waitFor();
 await article.getByText('Abrir retrato animado de archivo',{exact:true}).tap();
 await article.getByRole('button',{name:'Ver presentación de 6 s'}).tap();
 await p.waitForFunction(()=>{const v=document.querySelector('.gyste-inline-seed video');return v&&v.currentTime>0.15;},{},{timeout:7000});
 await article.getByRole('button',{name:'Siguiente ejemplo'}).tap();
 assert.equal(await article.locator('strong').textContent(),'Nelson Hernández');assert.equal(await article.locator('video').count(),0);
 await article.getByText('Amistades dentro de la historia',{exact:true}).click();
 await article.getByRole('button',{name:'Laura Duany',exact:true}).tap();
 assert.equal(await article.locator('strong').textContent(),'Laura Duany');
 const input=article.getByRole('searchbox',{name:'Buscar un personaje o tema'});
 await input.fill('Julia Ferrer');await article.getByRole('button',{name:'Buscar ejemplo'}).tap();
 assert.equal(await article.locator('strong').textContent(),'Julia Ferrer');
 await article.getByRole('button',{name:'Ocultar ejemplos'}).tap();
 await p.reload();assert.equal(await article.count(),0);await p.getByText('Ver ejemplos de GYSTE',{exact:true}).click();
 await p.getByRole('button',{name:'Volver a mostrar ejemplos'}).tap();await article.waitFor();
 await p.locator('.home-tabs [data-filter="following"]').tap();
 await p.locator('#community-feed-heading').getByRole('heading',{name:'Personas que sigues',exact:true}).waitFor();assert.equal(await article.count(),0);
 await p.goto(origin+'/?post=44444444-4444-4444-8444-444444444444');await p.getByRole('heading',{name:'Publicación compartida',exact:true}).waitFor();assert.equal(await article.count(),0);
 await p.locator('.mobile-nav [data-tab=feed]').tap();await p.locator('.home-tabs [data-filter=all]').tap();await p.locator('[data-gyste-starter-editorial]').first().waitFor();assert.equal(await p.locator('[data-gyste-starter-editorial]').count(),3);
 const images=p.locator('.gyste-gallery img');assert.equal(await images.count(),2);for(let i=0;i<2;i++){await images.nth(i).scrollIntoViewIfNeeded();assert.equal(await images.nth(i).evaluate(async el=>{await el.decode();return el.naturalWidth;}),384);}
 assert.equal(await p.getByRole('heading',{name:'¿Cómo nacen las olas del mar?'}).count(),1);
 assert.equal(await p.getByText('¿Por qué el agua de mar no quita la sed?',{exact:true}).count(),0);
 const archive=p.locator('[data-gyste-memoria]');
 assert.equal(await archive.locator('img').count(),0);
 assert.ok(!requests.some(u=>u.includes('habana-plaza-albear-1903.webp')));
 await archive.locator('summary').tap();const photo=archive.locator('img');await photo.scrollIntoViewIfNeeded();
 assert.equal(await photo.evaluate(async el=>{await el.decode();return el.naturalWidth;}),850);
 assert.ok(await archive.getByText('La Habana Vieja, Cuba · Fotografía histórica de archivo',{exact:true}).isVisible());
 assert.ok((await archive.getByRole('link',{name:'Ficha de archivo'}).getAttribute('href')).includes('90711079'));
 await p.getByRole('button',{name:'Ver las lecciones',exact:true}).tap();await p.locator('#gyste-taller-abierto h2').waitFor();assert.equal(await p.locator('#gyste-taller-abierto [data-taller-lesson]').count(),10);await p.locator('#gyste-taller-abierto summary').first().click();assert.ok(await p.getByRole('heading',{name:'Dibuja una taza con tres formas'}).isVisible());
 const titles=['dibujo-casa','dibujo-taza','dibujo-sombra','pintura-tonos','pintura-paisaje','madera-patron','madera-mosaico','cuero-diseno-papel'];
 const workshopSection=p.locator('#gyste-taller-abierto');
 assert.equal(await workshopSection.locator('video').count(),0);
 for(const title of titles){
  const ctl=workshopSection.locator('[data-workshop-demo="'+title+'"]');
  const course=ctl.locator('xpath=ancestor::details').first();
  if(!await course.evaluate(el=>el.open))await course.locator('summary').first().tap();
  if(title!=='dibujo-casa')assert.ok(!requests.some(u=>u.includes(title+'-voz.mp4')));
  await ctl.getByRole('button',{name:/Ver demostración/}).tap();
  await verifyMovingVideo(ctl.locator('video'));
  await ctl.getByRole('button',{name:'Cerrar vídeo'}).tap();
  assert.equal(await ctl.locator('video').count(),0);
  if(title.startsWith('dibujo-')){
   const sheet=ctl.locator('xpath=ancestor::article').locator('[data-drawing-sheet]');
   assert.equal(await sheet.locator('img').count(),0);await sheet.locator('summary').tap();
   await sheet.locator('img').scrollIntoViewIfNeeded();
   assert.ok(await sheet.locator('img').evaluate(async el=>{await el.decode();return el.naturalWidth>0;}));
  }
 }

 const leather=p.locator('[data-leather-media]');await leather.getByText('Ver los pasos ilustrados y el vídeo',{exact:true}).tap();
 await leather.locator('img').first().waitFor({state:'attached'});assert.equal(await leather.locator('img').count(),4);await leather.locator('img').first().scrollIntoViewIfNeeded();
 assert.ok(await leather.locator('img').first().evaluate(async el=>{await el.decode();return el.naturalWidth>0;}));
 assert.ok(!requests.some(u=>u.includes('cuero-marcapaginas.mp4')));
 await leather.getByRole('button',{name:/Ver demostración de 16 s/}).tap();
 await verifyMovingVideo(leather.locator('video'));
 const film=workshopSection.locator('[data-workshop-demo="cuero-punzon-y-puntada"]');
 const filmDetails=film.locator('xpath=ancestor::details').first();
 await filmDetails.locator('summary').first().tap();
 assert.ok(!requests.some(u=>u.includes('cuero-punzon-y-puntada-voz.mp4')));
 const filmButton=film.getByRole('button',{name:/Ver demostración filmada/});
 await filmButton.tap();
 const filmVideo=film.locator('video');
 assert.match(await filmVideo.getAttribute('aria-label'),/filmada, narrada y subtitulada/);
 await p.waitForFunction(()=>{const v=document.querySelector('[data-workshop-demo="cuero-punzon-y-puntada"] video');return v?.currentTime>0.6&&!v.muted&&v.webkitAudioDecodedByteCount>0;});
 await verifyMovingVideo(filmVideo);
 assert.equal(await filmVideo.evaluate(v=>v.duration),35.4);
 assert.equal(await filmVideo.locator('track').count(),0);
 await film.getByRole('button',{name:'Cerrar vídeo'}).tap();
 assert.equal(await filmVideo.count(),0);
 assert.ok(await filmButton.isVisible());
 await filmDetails.getByText('Fuentes y créditos del vídeo',{exact:true}).tap();
 assert.match(await filmDetails.getByRole('link',{name:/Vlada Karpovich/}).getAttribute('href'),/4452757/);
 assert.match(await filmDetails.getByRole('link',{name:/cottonbro studio/}).getAttribute('href'),/6661923/);
 await p.getByRole('button',{name:'Más secciones',exact:true}).tap();
 await p.locator('#quick-menu-dialog [data-tab=history]').tap();
 for(const [title,w] of [['Paseo del Prado, La Habana, hacia 1900',800],['Malecón, La Habana, hacia 1905',820]]){
  const card=p.locator('.archive-card').filter({hasText:title});await card.waitFor();
  const img=card.locator('img');await img.scrollIntoViewIfNeeded();
  assert.equal(await img.evaluate(async el=>{await el.decode();return el.naturalWidth;}),w);
  assert.ok((await img.getAttribute('src')).startsWith('/galeria-gyste/'));
 }
 await p.locator('.mobile-nav [data-tab=feed]').tap();
 const science=p.getByRole('link',{name:'Leer: agua de mar e isotonicidad'});
 await science.waitFor();await science.tap();
 await p.waitForURL(origin+'/ciencia-mar.html');
 assert.ok(await p.getByRole('heading',{name:'Agua de mar e isotonicidad',exact:true}).isVisible());
 assert.ok(await p.getByText('María Teresa Ilari Valentí',{exact:true}).isVisible());
 assert.ok(await p.getByText('Ángel Gracia',{exact:true}).isVisible());
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await p.getByRole('link',{name:'Estudios',exact:true}).tap();await p.waitForURL(origin+'/ciencia-mar.html#evidencia');
 assert.ok(await p.getByRole('heading',{name:'Qué beneficios se han estudiado',exact:true}).isVisible());
 await p.getByRole('link',{name:'Volver a Inicio'}).tap();await p.waitForURL(origin+'/');
 assert.deepEqual(errors,[]);
 console.log('HOME + all 10 workshop demos: frame change, no early media downloads, player close, drawing diagrams, fiction gallery, archive, mock backend.');

 }catch(e){console.error(e);process.exitCode=1;}finally{await b.close();s.close();}
})();
