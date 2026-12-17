const assert=require("node:assert/strict");const fs=require("node:fs");const http=require("node:http");const path=require("node:path");const {chromium}=require("playwright");
const host=path.resolve(__dirname,"../.."),call="8d27cdca-fd81-4d96-bb13-123123123121",own="8610a45f-942e-4748-803c-123123123122",caller="8aee84de-aa10-41e4-8c29-123123123123",foreign="11111111-1111-4111-8111-111111111111";
const server=http.createServer((req,res)=>{
 let p=new URL(req.url,"http://127.0.0.1").pathname;
 p=path.join(host,p==="/"?"/index.html":p);
 if(!p.startsWith(host+"/")||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"content-type":p.endsWith(".html")?"text/html":p.endsWith(".svg")?"image/svg+xml":p.endsWith(".webmanifest")?"application/json":"text/javascript"});
 fs.createReadStream(p).pipe(res);
});
(async()=>{
 const portable=require("@sparticuz/chromium");
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||await portable.executablePath(),args:portable.args,headless:true});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const origin="http://127.0.0.1:"+server.address().port;
 try {
 for(const [width,allowed] of [[320,true],[390,false]]){
  const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
  const errors=[];page.on("pageerror",err=>errors.push(String(err)));
  await page.route("**/*",route=>route.request().url().startsWith(origin)?route.continue():route.fulfill({status:200,body:"",contentType:"text/javascript"}));
  await page.addInitScript(({call,own,caller,foreign,allowed})=>{
   const uid=allowed?own:foreign;
   const user={id:uid,email:"synthetic@example.test"};
   const session={user,access_token:"fixture-only"};
   window.nativeLookups=[];window.webRtcCount=0;window.rpcActions=[];
   const rtc=window.RTCPeerConnection;
   window.RTCPeerConnection=function(...args){window.webRtcCount++;return new rtc(...args);};
   function query(table){
    let select="",filter={};
    const result=(single)=>{
     if(table==="gyste_call_invites"&&select.startsWith("call_id,caller_id")){
      window.nativeLookups.push({...filter});
      return {data:{call_id:call,recipient_id:own,caller_id:caller,status:"pending",video:false,expires_at:new Date(Date.now()+45000).toISOString()},error:null};
     }
     if(table==="gyste_call_invites"&&select==="status,expires_at")return {data:{status:"pending",expires_at:new Date(Date.now()+45000).toISOString()},error:null};
     if(table==="gyste_profiles"&&single)return {data:{user_id:filter.user_id??uid,display_name:filter.user_id===caller?"Contacto sintético":"Miembro sintético",username:"synthetic"},error:null};
     return {data:single?null:[],error:null,count:0};
    };
    const chained=new Proxy({},{
     get(_t,key){
      if(key==="then")return (yes,no)=>Promise.resolve(result(false)).then(yes,no);
      if(key==="select")return fields=>{select=fields??"";return chained;};
      if(key==="eq")return (col,val)=>{filter[col]=val;return chained;};
      if(key==="maybeSingle"||key==="single")return ()=>Promise.resolve(result(true));
      return ()=>chained;
     }
    });
    return chained;
   }
   window.supabase={createClient:()=>({
    auth:{getSession:async()=>({data:{session},error:null}),getUser:async()=>({data:{user},error:null}),
      onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>({error:null})},
    from:query,
    rpc:async(name)=>{window.rpcActions.push(name);return {data:null,error:null};},
    channel(){const c={on(){return c;},subscribe(fn){fn?.("SUBSCRIBED");return c;},unsubscribe(){},async send(){return "ok";}};return c;},
    removeChannel:async()=>"ok",
    storage:{from(){return {getPublicUrl:()=>({data:{publicUrl:null}})};}},
   })};
  },{call,own,caller,foreign,allowed});
  await page.goto(origin+"/#gyste-llamada="+call);
  await page.waitForFunction(()=>window.nativeLookups.some(x=>x.recipient_id),undefined,{timeout:15000});
  if(allowed) {
    await page.getByRole("button",{name:"Aceptar",exact:true}).filter({visible:true}).waitFor({timeout:15000});
  } else {
    await page.waitForFunction(()=>!location.hash);
    await page.waitForTimeout(600);
    assert.equal(await page.getByRole("button",{name:"Aceptar",exact:true}).filter({visible:true}).count(),0);
  }
  assert.deepEqual(await page.evaluate(()=>window.nativeLookups.filter(x=>x.recipient_id)),[{call_id:call,recipient_id:allowed?own:foreign}]);
  assert.equal(await page.evaluate(()=>location.hash),"");
  assert.equal(await page.evaluate(()=>window.webRtcCount),0);
  assert.deepEqual(await page.evaluate(()=>window.rpcActions.filter(x=>x.startsWith("gyste_call_invite_"))),[]);
  assert.deepEqual(errors,[]);
  console.log(width+"px: backend fixture "+(allowed?"opened exact chat and presents Accept without auto-connect":"foreign row cannot present Accept"));
 }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
