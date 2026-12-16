const assert=require("node:assert/strict");const fs=require("node:fs");const http=require("node:http");const {chromium}=require("playwright");
(async()=>{
 const portable=(await import("@sparticuz/chromium")).default;
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args,headless:true});
 const media=fs.readFileSync("taller-gyste/calistenia/sentadilla.mp4");
 const server=http.createServer((req,res)=>{
  if(req.url==="/academia-calistenia.html"){res.writeHead(200,{"content-type":"text/html"});return res.end(fs.readFileSync("academia-calistenia.html"));}
  if(req.url!=="/taller-gyste/calistenia/sentadilla.mp4"){res.writeHead(404);return res.end();}
  const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||"");
  if(range){
   const first=Number(range[1]),last=Math.min(media.length-1,range[2]?Number(range[2]):media.length-1);
   if(first>=media.length){res.writeHead(416,{"content-range":"bytes */"+media.length});return res.end();}
   res.writeHead(206,{"content-type":"video/mp4","content-length":last-first+1,"content-range":"bytes "+first+"-"+last+"/"+media.length,"accept-ranges":"bytes"});
   return res.end(media.subarray(first,last+1));
  }res.writeHead(200,{"content-type":"video/mp4","content-length":media.length,"accept-ranges":"bytes"});return res.end(media);
 });
 try{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  for(const width of [320,390]){
   const page=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true});
   const seen=[];page.on("request",r=>seen.push(r.url()));page.setDefaultTimeout(7500);
   await page.goto("http://127.0.0.1:"+server.address().port+"/academia-calistenia.html");
   assert.equal(await page.locator("video").count(),0);assert.ok(!seen.some(u=>u.includes(".mp4")));
   await page.getByRole("button",{name:"Reproducir demostración"}).tap();
   await page.waitForFunction(()=>{const v=document.querySelector("video");return v?.currentTime>1.3&&v.webkitAudioDecodedByteCount>300;},{},{timeout:10000});
   const video=page.locator("video");assert.ok(await video.evaluate(v=>v.controls&&v.playsInline&&v.videoWidth>=400));
   const changed=await video.evaluate(async(v)=>{
    v.pause();const c=document.createElement("canvas");c.width=60;c.height=40;const g=c.getContext("2d",{willReadFrequently:true});
    const frame=async(t)=>{await new Promise(r=>{const timer=setTimeout(()=>r(),3500);v.addEventListener("seeked",()=>{clearTimeout(timer);requestAnimationFrame(r);},{once:true});v.currentTime=t;});g.drawImage(v,0,0,60,40);return g.getImageData(0,0,60,40).data;};
    const a=await frame(2),b=await frame(12);let count=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30)count++;return count;
   });assert.ok(changed>25,"distinct frames: "+changed);
   await page.getByRole("button",{name:"Pantalla completa",exact:true}).tap();
   await page.waitForFunction(()=>!!document.fullscreenElement,{},{timeout:3500});
   await page.evaluate(()=>document.exitFullscreen());
   await page.getByRole("slider",{name:"Volumen",exact:true}).evaluate(node=>{node.value=".45";node.dispatchEvent(new Event("input",{bubbles:true}));});
   assert.ok(await video.evaluate(v=>Math.abs(v.volume-.45)<.01));
   await page.getByRole("button",{name:"Cerrar vídeo"}).tap();assert.equal(await page.locator("video").count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   console.log(width+" px: calisthenics film, audio, movement, fullscreen, volume, no early download.");
   await page.close();
  }
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
