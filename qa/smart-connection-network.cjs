const dgram=require('node:dgram');
function link(){
 let slow=false,broken=false;
 const map=new Map(),sockets=[],stats={forwarded:0,media:0,dropped:0,phases:{},restarts:0},next=[0,0],n=[0,0];
 const bind=async (side,port)=>{
  const key=side+':'+port;if(map.has(key))return map.get(key);
  const sock=dgram.createSocket('udp4');sockets.push(sock);
  await new Promise((ok,no)=>{sock.once('error',no);sock.bind(0,'127.0.0.1',ok);});
  const entry={sock,port};map.set(key,entry);
  sock.on('message',(buf,src)=>{
   const opposite=1-side,k=opposite+':'+src.port,from=map.get(k);
   if(!from||src.address!=='127.0.0.1')return;
   const media=buf[0]>=128&&buf[0]<=191, limited=slow&&(process.env.NET_MODE!=='asym'||opposite===0);
   if(media)stats.media++;
   if(broken){stats.dropped++;return;}
   if(media&&limited&&(++n[opposite]%7===0)){stats.dropped++;return;}
   const now=Date.now();let queue=0;
   if(media&&limited){queue=Math.max(0,next[opposite]-now);if(queue>220){stats.dropped++;return;}next[opposite]=now+queue+buf.length*8*1000/80000;}
   const delay=(limited?360:3)+queue;
   setTimeout(()=>{if(broken)return;try{from.sock.send(buf,port,'127.0.0.1',()=>{});stats.forwarded++;}catch{}},delay);
  });
  return entry;
 };
 return {stats,slow(v){slow=v;next.fill(0);},broken(v){broken=v;},async rewrite(side,p){
  if(p.payload.kind==='restart')stats.restarts++;
  if(p.payload.kind!=='ice')return p;
  const parts=p.payload.candidate.candidate.split(' ');
  if(parts[2]?.toLowerCase()!=='udp'||parts[4]!=='127.0.0.1')return p;
  const port=Number(parts[5]);if(!Number.isInteger(port)||port<1||port>65535)return p;
  const proxy=await bind(side,port);
  parts[5]=String(proxy.sock.address().port);
  return {...p,payload:{...p.payload,candidate:{...p.payload.candidate,candidate:parts.join(' ')}}};
 },close(){for(const sock of sockets)try{sock.close();}catch{}}
 };
}

const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync(process.env.HTML||'index.html','utf8');
const dock=source.slice(source.indexOf('let gysteCallSlot=null;'),source.indexOf('\nlet tab='));
const actual=source.slice(source.lastIndexOf('callPanel.addEventListener("gyste-call-end",()=>'),source.indexOf('\n }catch{const s=callPanel',source.lastIndexOf('callPanel.addEventListener("gyste-call-end",()=>')));
assert.ok(actual.length>20&&actual.length<300);
const buttons=['audio','video','accept','reject','end','mute','cam','flip','add','approve','deny','diag'];
const html=`<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1"><style>video{max-width:180px;max-height:120px} [hidden]{display:none!important}</style><main><button id="explore">Explorar</button><div id="view"><div id="panel">${buttons.map(s=>'<button data-call-'+s+'>'+s+'</button>').join('')}<span data-call-status></span><span data-call-note></span><div data-call-pick></div><div data-call-diagout></div><video data-call-local autoplay muted playsinline></video><video data-call-remote autoplay playsinline></video><video data-call-extra autoplay playsinline></video></div></div></main><script type="module">
const ids=['11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222'];
const side=Number(new URLSearchParams(location.search).get('side')),uid=ids[side],peer=ids[1-side];
let me={id:uid},session={user:me};
${dock}
const tracks=[],pcs=[],PC=RTCPeerConnection;
window.RTCPeerConnection=class extends PC{constructor(){super({iceServers:[]});pcs.push(this);}};
navigator.mediaDevices.getUserMedia=async ({video,audio})=>{
 const stream=new MediaStream();
 if(video){const canvas=document.createElement('canvas');canvas.width=160;canvas.height=120;const ctx=canvas.getContext('2d');let n=0;const paint=()=>{ctx.fillStyle='hsl('+((n++*43+70*side)%360)+' 80% 56%)';ctx.fillRect(0,0,160,120);};paint();const i=setInterval(()=>{if(t.readyState==='ended')clearInterval(i);else paint();},75);
 const t=canvas.captureStream(15).getVideoTracks()[0];if(audio)tracks.push(t);stream.addTrack(t);}
 if(audio){const ac=new AudioContext(),d=ac.createMediaStreamDestination(),o=ac.createOscillator();o.connect(d);o.start();void ac.resume();const t=d.stream.getAudioTracks()[0],i=setInterval(()=>{if(t.readyState==='ended'){clearInterval(i);o.stop();void ac.close();}},150);tracks.push(t);stream.addTrack(t);}
 return stream;
};
const handlers=new Map();
const db={channel(){return{on(t,k,fn){handlers.set(k.event,fn);return this;},subscribe(fn){fn('SUBSCRIBED');return this;},send:async packet=>window.relay(packet)};},
 removeChannel:async()=>{},from(){const q={select:()=>q,eq:()=>q,gt:()=>q,order:()=>q,limit:()=>q,maybeSingle:async()=>({data:null}),then:(res,rej)=>Promise.resolve({data:[]}).then(res,rej)};return q;}};
 window.deliver=packet=>handlers.get(packet.event)?.({payload:packet.payload});
 const callPanel=document.getElementById('panel');
 const module=await import(new URLSearchParams(location.search).get('patched')==='1'?'/gyste-calls-v02.mjs':'/engine-original.mjs');
 const valid=()=>!!me&&!!session&&(document.getElementById('view')?.contains(callPanel)||(gysteCallSlot?.host===callPanel&&gysteCallSlot.controller.busy()));
 const controller=module.mountGysteGroupCalls({db,uid,peer,host:callPanel,valid});
 const slot=gysteCallSlot={uid,peer,host:callPanel,controller,dock:null};
 ${actual}
 document.querySelector('#explore').onclick=()=>{gysteCallPark();document.querySelector('#view').replaceChildren('Explorar');};
 window.sample=async()=>{const remote=callPanel.querySelector('[data-call-remote]');const c=document.createElement('canvas');c.width=1;c.height=1;let pixel=null;if(remote.readyState>=2&&remote.videoWidth){const g=c.getContext('2d');g.drawImage(remote,0,0,1,1);pixel=Array.from(g.getImageData(0,0,1,1).data).join(',');}
 let video=0,audio=0,lost=0,peerAudioLoss=null,rtt=0,active=null,cap=null,state=null,micId=null,cameraId=null,cameraEnabled=null;for(const pc of pcs){if(pc.connectionState==='closed')continue;state=pc.connectionState;const vs=pc.getSenders().find(s=>s.track?.kind==='video');const e=vs?.getParameters().encodings?.[0];cameraId=vs?.track?.id;cameraEnabled=vs?.track?.enabled;micId=pc.getSenders().find(s=>s.track?.kind==='audio')?.track?.id;active=e?.active;cap=e?.maxBitrate;for(const stat of (await pc.getStats()).values()){if(stat.type==='inbound-rtp'&&stat.kind==='video')video+=stat.framesDecoded||0;if(stat.type==='inbound-rtp'&&stat.kind==='audio'){audio+=stat.packetsReceived||0;lost+=stat.packetsLost||0;}if(stat.type==='remote-inbound-rtp'&&(stat.kind||stat.mediaType)==='audio'&&Number.isFinite(stat.fractionLost))peerAudioLoss=stat.fractionLost;if(stat.type==='candidate-pair'&&stat.nominated)rtt=Math.max(rtt,stat.currentRoundTripTime||0);}}
 return {active,cap,rtt,lost,peerAudioLoss,state,micId,cameraId,cameraEnabled,pixel,t:remote.currentTime,paused:remote.paused,visible:!!remote.getClientRects().length,video,audio,busy:controller.busy(),states:tracks.map(x=>x.readyState),dock:!!gysteCallSlot?.dock,status:callPanel.querySelector('[data-call-status]').textContent};};
 window.ready=true;
</script>`;
(async()=>{const server=http.createServer((q,r)=>{const u=new URL(q.url,'http://x');if(u.pathname==='/'){r.setHeader('content-type','text/html');return r.end(html);}if(/^\/[a-z0-9-]+\.mjs$/.test(u.pathname)&&fs.existsSync('.'+u.pathname)){r.setHeader('content-type','text/javascript');return r.end(fs.readFileSync('.'+u.pathname));}r.writeHead(404);r.end();});await new Promise(r=>server.listen(0,'127.0.0.1',r));const e=(await import('@sparticuz/chromium')).default,b=await chromium.launch({executablePath:await e.executablePath(),args:[...e.args.map(x=>x.startsWith('--disable-features=')?x+',WebRtcHideLocalIpsWithMdns':x),'--allow-loopback-in-peer-connection','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});try{
 const cases=JSON.parse(process.env.CASES||'[[1,"chat"]]');for(const [patched,mode,caller=0] of cases){
 const ps=[],contexts=[],wire=[],errors=[],net=link();
 for(let i=0;i<2;i++){const ctx=await b.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844},serviceWorkers:'block'});contexts.push(ctx);await ctx.grantPermissions(['camera','microphone']);const p=await ctx.newPage();ps.push(p);p.on('pageerror',e=>errors.push(String(e)));
 await p.exposeBinding('relay',async (_,packet)=>{wire.push([i,packet.payload.kind]);if(mode==='silent'&&packet.payload.kind==='end')return new Promise(()=>{});const rewritten=await net.rewrite(i,packet);await ps[1-i].evaluate(v=>window.deliver(v),rewritten);return 'ok';});}
 try {
 await Promise.all(ps.map((p,i)=>p.goto('http://127.0.0.1:'+server.address().port+'/?side='+i+'&patched='+patched)));
 await Promise.all(ps.map(p=>p.waitForFunction(()=>window.ready,{},{timeout:4000})));
 const click=(i,s)=>ps[i].locator('[data-call-'+s+']').click({timeout:4000});
 await click(caller,'video');await click(1-caller,'accept');await Promise.all(ps.map(p=>p.waitForFunction(()=>document.querySelector('[data-call-status]').textContent.startsWith('Conectado'),{},{timeout:5000}))).catch(async e=>{console.error(wire,errors,await Promise.all(ps.map(p=>p.evaluate(()=>window.sample()))));throw e;});
 const samples=()=>Promise.all(ps.map(p=>p.evaluate(()=>window.sample())));
 const a=await samples();await new Promise(r=>setTimeout(r,480));const init=await samples();assert.ok(init.every((s,i)=>s.audio>a[i].audio&&s.video>a[i].video&&!s.paused&&s.pixel));
 console.log(JSON.stringify({phase:'baseline',sample:init,relay:net.stats}));
 assert.ok(net.stats.media>0);
 if(process.env.NET_MODE==='camera'){
   await click(caller,'cam');const off=await samples();assert.equal(off[caller].cameraEnabled,false);
   await click(caller,'flip');await ps[caller].waitForFunction(()=>document.querySelector('[data-call-flip]').textContent.includes('frontal'),{},{timeout:5000});
   const flipped=await samples();assert.equal(flipped[caller].cameraEnabled,false);assert.notEqual(flipped[caller].cameraId,init[caller].cameraId);
   await click(caller,'cam');await new Promise(r=>setTimeout(r,1400));const after=await samples();
   assert.ok(after[caller].cameraEnabled&&after[caller].micId===init[caller].micId&&after[1-caller].audio>init[1-caller].audio&&after[1-caller].video>init[1-caller].video);
   console.log(JSON.stringify({phase:'camera',off:off[caller].cameraEnabled,flippedOff:flipped[caller].cameraEnabled,trackChanged:flipped[caller].cameraId!==init[caller].cameraId,sameMic:after[caller].micId===init[caller].micId,additionalAudio:after[1-caller].audio-init[1-caller].audio,additionalFrames:after[1-caller].video-init[1-caller].video}));
 }else if(process.env.NET_MODE==='disconnect'){
   net.broken(true);
   for(let i=0;i<5;i++){await new Promise(r=>setTimeout(r,2000));console.log(JSON.stringify({phase:'break',i,sample:await samples(),relay:net.stats}));}
   net.broken(false);
   for(let i=0;i<7;i++){await new Promise(r=>setTimeout(r,2000));console.log(JSON.stringify({phase:'after-break',i,sample:await samples(),relay:net.stats}));}
   const restored=await samples();
   assert.ok(net.stats.restarts>0&&restored.every((x,i)=>x.state==='connected'&&x.audio>init[i].audio+50));
 }else{
   net.slow(true);
   for(let i=0;i<6;i++){await new Promise(r=>setTimeout(r,3000));console.log(JSON.stringify({phase:'slow',i,sample:await samples(),relay:net.stats}));}
   const slowEnd=await samples();
   assert.ok(net.stats.dropped>20&&slowEnd.every((x,i)=>x.state==='connected'&&x.audio>init[i].audio+50));
   if(!patched){}else if(process.env.NET_MODE==='asym'){assert.ok(slowEnd[1].lost>slowEnd[0].lost+30);assert.ok(slowEnd[0].cap<init[0].cap);}
   else assert.ok(slowEnd.every((x,i)=>x.cap<init[i].cap));
   net.slow(false);
   for(let i=0;i<9;i++){await new Promise(r=>setTimeout(r,3000));console.log(JSON.stringify({phase:'restore',i,sample:await samples(),relay:net.stats}));}
   const restored=await samples();
   assert.ok(restored.every((x,i)=>x.state==='connected'&&x.active&&x.video>slowEnd[i].video+5&&x.audio>slowEnd[i].audio+50));
 }
 let reopen=null;
 if(mode!=='chat'){await ps[caller].locator('#explore').click();await ps[caller].getByRole('button',{name:'Mostrar llamada'}).click();const x=await samples();await new Promise(r=>setTimeout(r,550));const y=await samples();reopen={visible:y[caller].visible,paused:y[caller].paused,mediaTime:y[caller].t-x[caller].t,pixelsChanged:x[caller].pixel!==y[caller].pixel};assert.ok(reopen.visible&&!reopen.paused&&reopen.mediaTime>.20&&reopen.pixelsChanged);}
 const clicked=Date.now();await click(caller,'end');const soon=await samples();await new Promise(r=>setTimeout(r,mode==='silent'?1650:310));const end=await samples();
 const endWire=wire.filter(x=>x[1]==='end').length;assert.equal(errors.length,0);assert.ok(soon[caller].states.every(x=>x==='ended'));
 assert.ok(!end[caller].dock);if(mode==='silent'){assert.equal(endWire,1);assert.ok(soon[caller].dock&&end[1-caller].busy);}else if(!patched&&mode==='dock'){assert.equal(endWire,0);assert.ok(end[1-caller].busy);}else{assert.ok(endWire===1&&!end[1-caller].busy&&end[1-caller].states.every(x=>x==='ended'));}
 console.log(JSON.stringify({patched,mode,caller,initial:init.map((s,i)=>({video:s.video-a[i].video,audio:s.audio-a[i].audio,pixel:s.pixel})),reopen,endWire,peerClosed:!end[1-caller].busy,localTrackStates:soon[caller].states,soonDock:soon[caller].dock,elapsed:Date.now()-clicked,errors}));
 }finally{net.close();await Promise.all(contexts.map(c=>c.close()));}
 }
 }finally{await b.close();server.close();}})().catch(e=>{console.error(e);process.exit(1);});
