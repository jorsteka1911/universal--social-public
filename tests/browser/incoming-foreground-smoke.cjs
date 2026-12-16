const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=`
(() => {
 const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",C="33333333-3333-4333-8333-333333333333",P="44444444-4444-4444-8444-444444444444";
 const uid=new URLSearchParams(location.search).get("fixture")==="b"?B:A;
 const user={id:uid,email:"fixture@example.invalid",user_metadata:{}},session={user,access_token:"fixture-only"};
 const queries=window.fixtureQueries=[];
 if(navigator.mediaDevices)Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:()=>{window.unexpectedMedia=true;throw Error("unexpected capture")}});
 const person=id=>({user_id:id,display_name:id===A?"Cuenta de prueba A":id===B?"Cuenta de prueba B":"Perfil de prueba C",username:id===A?"prueba_a":id===B?"prueba_b":"prueba_c",avatar_url:null,bio:"",created_at:"2026-01-01T00:00:00Z"});
 function make(table){
  const conditions=[];let one=false,count=false;
  const q=new Proxy({},{
   get(_target,method){
    if(method==="then")return (yes,no)=>{queries.push({table,conditions});let data=[];
      if(table==="gyste_profiles"){const id=conditions.find(x=>x[0]==="eq"&&x[1]==="user_id")?.[2];data=one?(id?person(id):null):[person(A),person(B),person(C)];}
      if(table==="gyste_follows"&&uid===A)data=[{followed_id:C}];
      if(table==="gyste_call_invites"&&new URLSearchParams(location.search).has("incoming"))data=[{call_id:P,caller_id:C,recipient_id:A,video:false,status:"pending",expires_at:new Date(Date.now()+20000).toISOString()}];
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
 res.setHeader('content-type',name.endsWith('.html')?'text/html':name.endsWith('.js')||name.endsWith('.mjs')?'text/javascript':name.endsWith('.mp4')?'video/mp4':name.endsWith('.webp')?'image/webp':name.endsWith('.svg')?'image/svg+xml':'application/octet-stream');const bytes=fs.readFileSync(name);res.setHeader('Accept-Ranges','bytes');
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

 p.setDefaultTimeout(15000);
 await p.goto(origin+'/?incoming=1');
 await p.locator('.gyste-home-heading').waitFor();
 const notice=p.locator('#gyste-incoming-foreground');
 await notice.getByText('Llamada de voz entrante',{exact:true}).waitFor();
 assert.ok(await p.locator('.gyste-home-heading').isVisible());
 assert.equal(await p.locator('#gyste-chat-calls').count(),0);
 assert.ok(await p.evaluate(()=>window.fixtureQueries.some(q=>q.table==="gyste_call_invites"&&q.conditions.some(c=>c[0]==="eq"&&c[1]==="recipient_id"&&c[2]==="11111111-1111-4111-8111-111111111111"))));
 await notice.getByRole('button',{name:'Abrir llamada'}).tap();
 await p.getByRole('button',{name:'Aceptar',exact:true}).waitFor();
 assert.equal(await notice.count(),0);assert.ok(!await p.evaluate(()=>window.unexpectedMedia));
 await p.goto(origin+'/?fixture=b&incoming=1');
 await p.locator('.gyste-home-heading').waitFor();
 await p.waitForFunction(()=>window.fixtureQueries?.some(q=>q.table==="gyste_call_invites"&&q.conditions.some(c=>c[0]==="eq"&&c[1]==="recipient_id"&&c[2]==="22222222-2222-4222-8222-222222222222")),{},{timeout:12000});
 assert.equal(await notice.count(),0);assert.equal(await p.locator('#gyste-chat-calls').count(),0);assert.deepEqual(errors,[]);
 console.log("Foreground invitation shown in Inicio only to its intended account, opens existing chat upon manual click with no automatic capture.");
 }catch(e){console.error(e);process.exitCode=1;}finally{await b.close();s.close();}
})();
