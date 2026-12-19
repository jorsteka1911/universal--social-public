const assert=require("node:assert/strict");const fs=require("node:fs");const http=require("node:http");const {chromium}=require("playwright");
(async()=>{
 const local=process.env.CHROMIUM_BIN||process.env.GYSTE_CHROMIUM_EXE||(fs.existsSync("/opt/pw-browsers/chromium")?"/opt/pw-browsers/chromium":"");
 const portable=local?null:(await import("@sparticuz/chromium")).default;
 const browser=await chromium.launch(local?{executablePath:local,args:["--no-sandbox","--disable-dev-shm-usage","--autoplay-policy=no-user-gesture-required"],headless:true}:{executablePath:await portable.executablePath(),args:portable.args,headless:true});
 const server=http.createServer((req,res)=>{
  const files={"/prueba-timbre.html":"text/html","/gyste-call-bell-v01.mjs":"text/javascript","/audio-gyste/timbre-telefonico.mp3":"audio/mpeg"};
  if(!files[req.url]){res.writeHead(404);return res.end();}
  res.writeHead(200,{"content-type":files[req.url]});res.end(fs.readFileSync(req.url.slice(1)));
 });
 try{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
   const errors=[];page.on("pageerror",err=>errors.push(String(err)));
   await page.addInitScript(()=>{
    window.toneStarts=0;window.toneEnds=0;
    const AC=AudioContext;
    window.AudioContext=class extends AC{
     createBufferSource(){const osc=super.createBufferSource(),start=osc.start.bind(osc);
      osc.start=(...args)=>{window.toneStarts++;return start(...args);};osc.addEventListener("ended",()=>window.toneEnds++);return osc;
     }
    };
   });
   await page.goto("http://127.0.0.1:"+server.address().port+"/prueba-timbre.html");
   const start=page.getByRole("button",{name:"Probar timbre"}), stop=page.getByRole("button",{name:"Detener"});
   await page.getByText("Listo. Pulsa Probar timbre.",{exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.toneStarts),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await start.tap();await page.waitForFunction(()=>window.toneStarts===1);
   await page.getByText("Prueba terminada.",{exact:false}).waitFor();
   assert.equal(await page.evaluate(()=>window.toneEnds),1);
   await start.tap();await page.waitForFunction(()=>window.toneStarts===2);
   await stop.tap();await page.waitForFunction(()=>window.toneEnds===2);
   assert.ok(await start.isEnabled());assert.ok(await stop.isDisabled());assert.deepEqual(errors,[]);
   console.log(width+" px: no autoplay, two deliberate plays, real bell decoded and manual stop.");
   await page.close();
  }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
