const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const { chromium }=require("playwright");
(async()=>{
 const portable=(await import("@sparticuz/chromium")).default;
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args,headless:true});
 const server=http.createServer((req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname;
  if(path==="/gyste-call-ring-v01.mjs"){res.writeHead(200,{"content-type":"text/javascript"});return res.end(fs.readFileSync("gyste-call-ring-v01.mjs"));}
  res.writeHead(200,{"content-type":"text/html"});res.end("<!doctype html><meta name='viewport' content='width=device-width'><title>GYSTE ringtone test</title>");
 });
 try{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.goto("http://127.0.0.1:"+server.address().port);
  const x=await page.evaluate(async()=>{
   const {playCallTone,RING_REPEAT_MS}=await import("/gyste-call-ring-v01.mjs");
   const ctx=new OfflineAudioContext(1,Math.ceil(RING_REPEAT_MS*48),48000);
   // OfflineAudioContext is suspended until startRendering: schedule the actual graph on its offline destination.
   const graph={state:"running",currentTime:ctx.currentTime,destination:ctx.destination,createOscillator:()=>ctx.createOscillator(),createGain:()=>ctx.createGain()};
   if(!playCallTone(graph,new Set(),true))throw Error("no tone scheduled");
   const p=(await ctx.startRendering()).getChannelData(0);
   let peak=0;for(const sample of p)peak=Math.max(peak,Math.abs(sample));
   const rms=(a,b)=>{const s=p.subarray(Math.round(a*48000),Math.round(b*48000));return Math.sqrt(s.reduce((z,x)=>z+x*x,0)/s.length);};
   return {peak,pulses:[rms(.04,.2),rms(.46,.61),rms(.89,1.05)],gaps:[rms(.37,.40),rms(.79,.81),rms(1.25,1.60)]};
  });
  assert.ok(x.peak>.5&&x.peak<1,JSON.stringify(x));
  assert.ok(x.pulses.every(v=>v>.3)&&x.gaps.every(v=>v<.001),JSON.stringify(x));
  console.log("Web Audio 48 kHz:",JSON.stringify(x));
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
