// GYSTE · Editor rápido de reels (r157).
// Convierte una foto tuya o solo un texto en un vídeo vertical 9:16 con subtítulos
// automáticos (sacados del texto que escribes), movimiento de cámara suave, plantillas
// y música opcional creada dentro del teléfono (sin canciones de otras personas).
// Todo ocurre en el teléfono: no se envía nada a servidores ni a servicios de pago.
import {paint as paintCine,music as cineMusic} from "./gyste-cine-v01.mjs?v=r219";
export const W=720,H=1280,MAX_CHARS=600,MIN_SEC=6,MAX_SEC=30,MAX_PHOTO_BYTES=25*1048576;
export const TEMPLATES={
 calistenia:{label:"Calistenia",emoji:"💪",bg:["#0b2a3a","#0f5c5a"],accent:"#6ce6c4",ink:"#04131c",bpm:112,kick:true,root:110},
 negocio:{label:"Negocio",emoji:"🏪",bg:["#1b1530","#3b2a6b"],accent:"#f6c35b",ink:"#1b1206",bpm:96,kick:true,root:130.81},
 frase:{label:"Frase",emoji:"✨",bg:["#081722","#17475b"],accent:"#a6a2f3",ink:"#0b0b22",bpm:72,kick:false,root:98},
 viaje:{label:"Viaje",emoji:"🌴",bg:["#0e3b4a","#c9744f"],accent:"#ffd58a",ink:"#2a1606",bpm:100,kick:false,root:146.83}
};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// Letras completas (un emoji con tono de piel cuenta como uno) para no partirlas nunca.
export function graphemes(text){
 const s=String(text??"");
 if(typeof Intl!=="undefined"&&Intl.Segmenter){return [...new Intl.Segmenter("es",{granularity:"grapheme"}).segment(s)].map(x=>x.segment);}
 return Array.from(s);
}
// Limpia el texto: quita caracteres de control y lo corta a MAX_CHARS letras, avisando.
export function cleanText(text,max=MAX_CHARS){
 const g=graphemes(String(text??"").replace(/\r\n?/g,"\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,""));
 const truncated=g.length>max;
 return {text:(truncated?g.slice(0,max):g).join("").replace(/[ \t]+/g," ").replace(/\n{3,}/g,"\n\n").trim(),truncated};
}
// Divide el texto en subtítulos cortos y les da tiempo según las palabras.
export function splitCaptions(text,{maxChars=42,lead=0.4}={}){
 const {text:clean,truncated}=cleanText(text);
 const pieces=[];
 for(const sentence of clean.split(/(?<=[.!?…¡¿])\s+|\n+/u).map(s=>s.trim()).filter(Boolean)){
  let line=[];let len=0;
  const push=()=>{if(line.length)pieces.push(line.join(" "));line=[];len=0;};
  for(let word of sentence.split(/\s+/).filter(Boolean)){
   let g=graphemes(word);
   while(g.length>maxChars){push();pieces.push(g.slice(0,maxChars).join(""));g=g.slice(maxChars);}
   word=g.join("");if(!g.length)continue;
   if(len&&len+1+g.length>maxChars)push();
   line.push(word);len+=(len?1:0)+g.length;
  }
  push();
 }
 let durs=pieces.map(p=>clamp(0.9+p.split(" ").length*0.33,1.6,4.5));
 const sum=durs.reduce((a,b)=>a+b,0),room=MAX_SEC-lead-0.6;
 if(sum>room){const k=room/sum;durs=durs.map(d=>Math.max(1,d*k));}
 const total=durs.reduce((a,b)=>a+b,0);
 const stretch=pieces.length&&total+lead+0.6<MIN_SEC?(MIN_SEC-lead-0.6)/total:1;
 let t=lead;const chunks=pieces.map((p,i)=>{const start=t;t+=durs[i]*stretch;return {text:p,start:+start.toFixed(3),end:+t.toFixed(3)};});
 const duration=clamp(+(t+0.6).toFixed(3),MIN_SEC,MAX_SEC);
 return {chunks,truncated,duration,text:clean};
}
// Rectángulo de la foto que entra en el vídeo 9:16, centrado en el punto elegido (0..1).
export function coverRect(iw,ih,{x=0.5,y=0.5,zoom=1}={},ow=W,oh=H){
 iw=Math.max(1,Number(iw)||1);ih=Math.max(1,Number(ih)||1);zoom=clamp(Number(zoom)||1,1,4);
 const a=ow/oh;let sw,sh;
 if(iw/ih>a){sh=ih/zoom;sw=sh*a;}else{sw=iw/zoom;sh=sw/a;}
 const cx=clamp(Number.isFinite(+x)?+x:0.5,0,1)*iw,cy=clamp(Number.isFinite(+y)?+y:0.5,0,1)*ih;
 return {sx:clamp(cx-sw/2,0,iw-sw),sy:clamp(cy-sh/2,0,ih-sh),sw,sh};
}
// Al arrastrar la foto con el dedo: devuelve el nuevo punto de encuadre.
export function dragFocus(focus,dx,dy,iw,ih,viewW,viewH){
 const r=coverRect(iw,ih,focus);
 const nx=(r.sx+r.sw/2-dx/Math.max(1,viewW)*r.sw)/iw,ny=(r.sy+r.sh/2-dy/Math.max(1,viewH)*r.sh)/ih;
 const half={x:r.sw/2/iw,y:r.sh/2/ih};
 return {...focus,x:clamp(nx,half.x,1-half.x),y:clamp(ny,half.y,1-half.y)};
}
// r160 · Tarjeta del reto (nombre, «Día X de 7», puntos y medalla). Limpia datos extraños.
export function cleanBadge(b){
 if(!b||typeof b!=="object")return null;
 const title=graphemes(String(b.title??"").replace(/[\u0000-\u001f\u007f]/g,"").trim()).slice(0,40).join("");
 const total=7,day=Math.max(0,Math.min(total,Math.floor(Number(b.day)||0)));
 if(!title)return null;
 return {title,day,total,completed:b.completed===true&&day===total};
}
function drawBadge(ctx,badge,tp,t,withPhoto){
 const w=W-120,h=250,x=60,y=withPhoto?120:H*0.42-h/2+Math.sin(t*1.4)*6;
 ctx.save();ctx.fillStyle=withPhoto?"rgba(4,14,22,.78)":"rgba(4,14,22,.55)";rounded(ctx,x,y,w,h,32);ctx.fill();
 ctx.strokeStyle=tp.accent;ctx.lineWidth=4;rounded(ctx,x,y,w,h,32);ctx.stroke();
 ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle="#fff";ctx.font="800 40px system-ui, sans-serif";
 ctx.fillText((badge.completed?"🏅 ":"💪 ")+badge.title,W/2,y+52);
 ctx.font="900 58px system-ui, sans-serif";ctx.fillStyle=tp.accent;
 ctx.fillText(badge.completed?"¡Reto completado!":"Día "+badge.day+" de "+badge.total,W/2,y+122);
 const r=17,gap=58,x0=W/2-gap*(badge.total-1)/2;
 for(let i=0;i<badge.total;i++){const on=i<badge.day,pulse=on&&i===badge.day-1?1+0.12*Math.sin(t*5):1;
  ctx.beginPath();ctx.arc(x0+i*gap,y+196,r*pulse,0,Math.PI*2);ctx.fillStyle=on?tp.accent:"rgba(255,255,255,.22)";ctx.fill();}
 ctx.restore();
}
export function activeCaption(chunks,t){return chunks.find(c=>t>=c.start&&t<c.end)||null;}
export function pickMime(Rec=globalThis.MediaRecorder,withSound=true){
 if(typeof Rec!=="function"||typeof Rec.isTypeSupported!=="function")return "";
 const list=withSound?["video/mp4;codecs=avc1.42001f,mp4a.40.2","video/webm;codecs=vp8,opus","video/webm","video/mp4"]:["video/mp4;codecs=avc1.42001f","video/webm;codecs=vp8","video/webm","video/mp4"];
 return list.find(t=>Rec.isTypeSupported(t))||"";
}
export function canRecord(){
 return typeof MediaRecorder==="function"&&typeof HTMLCanvasElement!=="undefined"&&typeof HTMLCanvasElement.prototype.captureStream==="function"&&!!pickMime(MediaRecorder,false);
}
export function fileForBlob(blob,now=Date.now()){
 const base=String(blob?.type||"").split(";")[0]==="video/mp4"?"video/mp4":"video/webm";
 return new File([blob],"gyste-reel-"+now+(base==="video/mp4"?".mp4":".webm"),{type:base});
}
function wrapLines(ctx,text,maxW){
 const words=text.split(" "),lines=[];let line="";
 for(const w of words){const test=line?line+" "+w:w;if(line&&ctx.measureText(test).width>maxW){lines.push(line);line=w;}else line=test;}
 if(line)lines.push(line);return lines.slice(0,4);
}
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
// Dibuja un fotograma del reel en el instante t (segundos).
export function drawFrame(ctx,{img=null,focus={x:.5,y:.5,zoom:1},template="frase",plan,t=0,title="",badge=null}){
 const tp=TEMPLATES[template]||TEMPLATES.frase,dur=plan?.duration||MIN_SEC,p=clamp(t/dur,0,1);
 // Sin foto: paisajes animados que cambian con cada frase (r218).
 if(!img&&!badge&&plan?.chunks?.length&&ctx.canvas){ctx.save();paintCine(ctx.canvas,plan.chunks.map(c=>c.text),t,dur,{calistenia:"amber",negocio:"night",frase:"ocean",viaje:"sunset"}[template]||"ocean",null,"fade",undefined,plan.chunks.map((c,i)=>i?c.start:0));ctx.restore();return;}
 const g=ctx.createLinearGradient(0,0,W*0.4,H);g.addColorStop(0,tp.bg[0]);g.addColorStop(1,tp.bg[1]);ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 if(img){
  const r=coverRect(img.width,img.height,{...focus,zoom:(focus.zoom||1)*(1+0.08*p)});
  const drift=(0.5-p)*0.02*r.sw;
  ctx.drawImage(img,clamp(r.sx+drift,0,img.width-r.sw),r.sy,r.sw,r.sh,0,0,W,H);
  const shade=ctx.createLinearGradient(0,H*0.55,0,H);shade.addColorStop(0,"rgba(0,0,0,0)");shade.addColorStop(1,"rgba(0,0,0,.62)");ctx.fillStyle=shade;ctx.fillRect(0,H*0.55,W,H*0.45);
 }else{
  // Fondo animado: luces suaves que flotan (sin foto).
  for(let i=0;i<14;i++){
   const s=(i*97)%100/100,u=(i*53)%100/100,rad=60+((i*37)%90);
   const x=(s*W+Math.sin(t*0.6+i)*40)%W,y=(H-((u*H+t*(18+i*3))%(H+rad*2)))+rad;
   const c=ctx.createRadialGradient(x,y,0,x,y,rad);c.addColorStop(0,tp.accent+"55");c.addColorStop(1,tp.accent+"00");ctx.fillStyle=c;ctx.fillRect(x-rad,y-rad,rad*2,rad*2);
  }
  ctx.save();ctx.font="160px system-ui, 'Noto Color Emoji', sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.globalAlpha=0.9;
  ctx.fillText(tp.emoji,W/2,(badge?H*0.2:H*0.3)+Math.sin(t*1.6)*14);ctx.restore();
 }
 // Marca GYSTE discreta y barra de progreso.
 ctx.save();ctx.font="700 30px system-ui, sans-serif";ctx.fillStyle="rgba(255,255,255,.85)";ctx.textBaseline="top";ctx.fillText("GYSTE",36,40);
 ctx.fillStyle=tp.accent;ctx.fillRect(36,82,64,5);ctx.fillStyle="rgba(255,255,255,.22)";ctx.fillRect(0,H-8,W,8);ctx.fillStyle=tp.accent;ctx.fillRect(0,H-8,W*p,8);ctx.restore();
 if(badge)drawBadge(ctx,badge,tp,t,!!img);
 if(title&&!img){ctx.save();ctx.font="800 46px system-ui, sans-serif";ctx.fillStyle="#fff";ctx.textAlign="center";wrapLines(ctx,title,W-140).slice(0,2).forEach((l,i)=>ctx.fillText(l,W/2,H*0.44+i*58));ctx.restore();}
 const cap=activeCaption(plan?.chunks||[],t);
 if(cap){
  const into=t-cap.start,len=cap.end-cap.start,fade=clamp(Math.min(into,len-into)/0.18,0,1);
  ctx.save();ctx.globalAlpha=fade;ctx.font="800 50px system-ui, 'Noto Color Emoji', sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
  const lines=wrapLines(ctx,cap.text,W-120),lh=64,boxH=lines.length*lh+40,boxY=H*0.74-boxH/2+(1-fade)*20;
  const boxW=Math.min(W-60,Math.max(...lines.map(l=>ctx.measureText(l).width))+70);
  ctx.fillStyle="rgba(4,14,22,.72)";rounded(ctx,(W-boxW)/2,boxY,boxW,boxH,28);ctx.fill();
  // Resalta la palabra que toca, estilo karaoke.
  const words=cap.text.split(" "),current=Math.min(words.length-1,Math.floor(into/len*words.length));let k=0;
  lines.forEach((l,li)=>{const y=boxY+20+lh/2+li*lh,parts=l.split(" "),total=ctx.measureText(l).width;let x=W/2-total/2;ctx.textAlign="left";
   for(const w of parts){ctx.fillStyle=k===current?tp.accent:"#ffffff";ctx.fillText(w,x,y);x+=ctx.measureText(w+" ").width;k++;}});
  ctx.restore();
 }
}
// Música propia generada en el teléfono: acordes suaves y, si la plantilla lo pide, un pulso.
export function scheduleMusic(ac,dest,template,duration){
 const tp=TEMPLATES[template]||TEMPLATES.frase,beat=60/tp.bpm,start=ac.currentTime+0.05,master=ac.createGain();
 master.gain.setValueAtTime(0.0001,start);master.gain.exponentialRampToValueAtTime(0.16,start+0.6);master.gain.setValueAtTime(0.16,start+Math.max(0.7,duration-0.9));master.gain.exponentialRampToValueAtTime(0.0001,start+duration);
 master.connect(dest);const nodes=[];
 const prog=[[0,[0,3,7]],[-4,[0,4,7]],[3,[0,4,7]],[-2,[0,4,7]]];
 for(let bar=0;bar*beat*4<duration;bar++){
  const [root,iv]=prog[bar%4],t0=start+bar*beat*4,len=beat*4;
  for(const s of iv){const o=ac.createOscillator(),g=ac.createGain();o.type="triangle";o.frequency.value=tp.root*2**((root+s)/12);
   g.gain.setValueAtTime(0.0001,t0);g.gain.exponentialRampToValueAtTime(0.25,t0+0.25);g.gain.exponentialRampToValueAtTime(0.0001,t0+len);o.connect(g).connect(master);o.start(t0);o.stop(t0+len+0.05);nodes.push(o);}
 }
 if(tp.kick)for(let b=0;b*beat<duration;b++){const t0=start+b*beat,o=ac.createOscillator(),g=ac.createGain();o.frequency.setValueAtTime(120,t0);o.frequency.exponentialRampToValueAtTime(45,t0+0.18);g.gain.setValueAtTime(0.7,t0);g.gain.exponentialRampToValueAtTime(0.0001,t0+0.22);o.connect(g).connect(master);o.start(t0);o.stop(t0+0.25);nodes.push(o);}
 return ()=>{for(const o of nodes){try{o.stop();}catch{}}try{master.disconnect();}catch{}};
}
// Graba el lienzo como vídeo en tiempo real. Devuelve un File listo para publicar.
export async function recordReel({canvas,render,duration,music=false,template="frase",saver=false,onProgress=()=>{},signal}){
 if(!canRecord())throw Error("Tu navegador no permite crear vídeos aquí.");
 const mime=pickMime(MediaRecorder,music)||pickMime(MediaRecorder,false);
 const stream=canvas.captureStream(30);let ac=null,stopMusic=null;
 try{
  if(music&&/opus|mp4a/.test(mime)&&typeof AudioContext==="function"){ac=new AudioContext();await ac.resume().catch(()=>{});const dest=ac.createMediaStreamDestination();{const vol=ac.createGain();vol.gain.value=.9;vol.connect(dest);cineMusic(ac,vol,TEMPLATES[template]?.kick?"bright":"calm",ac.currentTime+.05,duration);stopMusic=()=>vol.disconnect();};dest.stream.getAudioTracks().forEach(t=>stream.addTrack(t));}
  const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:saver?1200000:2500000,audioBitsPerSecond:96000});
  const chunks=[];rec.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data);};
  const done=new Promise((res,rej)=>{rec.onstop=res;rec.onerror=e=>rej(e.error||Error("Fallo al grabar"));});
  let cancelled=false,raf=0,timer=0;const t0=performance.now();
  const tick=()=>{const t=(performance.now()-t0)/1000;render(Math.min(t,duration));onProgress(Math.min(1,t/duration));if(t<duration&&!cancelled)raf=requestAnimationFrame(tick);};
  const abort=()=>{cancelled=true;cancelAnimationFrame(raf);clearTimeout(timer);if(rec.state!=="inactive")rec.stop();};
  signal?.addEventListener("abort",abort,{once:true});
  render(0);rec.start(1000);tick();
  timer=setTimeout(()=>{render(duration);if(rec.state!=="inactive")rec.stop();},duration*1000+120);
  await done;cancelAnimationFrame(raf);clearTimeout(timer);signal?.removeEventListener("abort",abort);
  if(cancelled||signal?.aborted)throw Object.assign(Error("Creación cancelada."),{name:"AbortError"});
  const blob=new Blob(chunks,{type:(mime||"video/webm").split(";")[0]});
  if(!blob.size)throw Error("No se pudo crear el vídeo.");
  return fileForBlob(blob);
 }finally{stopMusic?.();stream.getTracks().forEach(t=>t.stop());ac?.close().catch(()=>{});}
}
async function loadPhoto(file){
 if(!file||!/^image\//.test(file.type||"")&&!/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name||""))throw Error("Elige una foto (JPG, PNG o WebP).");
 if(file.size>MAX_PHOTO_BYTES)throw Error("La foto pesa más de 25 MB. Elige una más ligera.");
 let bmp=null;
 try{bmp=await createImageBitmap(file,{imageOrientation:"from-image"});}catch{
  bmp=await new Promise((res,rej)=>{const url=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(url);res(im);};im.onerror=()=>{URL.revokeObjectURL(url);rej(Error("x"));};im.src=url;}).catch(()=>null);
 }
 if(!bmp||!bmp.width)throw Error("No se pudo abrir esa foto. Prueba con JPG o PNG.");
 // Reduce fotos enormes para ahorrar memoria en teléfonos sencillos.
 const k=Math.min(1,1600/Math.max(bmp.width,bmp.height));if(k>=1)return bmp;
 const c=document.createElement("canvas");c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);bmp.close?.();return c;
}
const CSS=`.gyste-reel-editor{width:min(560px,100vw);max-width:100vw;max-height:100dvh;margin:auto;padding:0;border:1px solid #2a5568;border-radius:20px;background:#081722;color:#eaf6f8}
.gyste-reel-editor::backdrop{background:#000b}
.gyste-reel-editor [hidden]{display:none!important}
.gyste-reel-editor form{display:grid;gap:10px;padding:12px 14px 16px;overflow:auto;max-height:100dvh;box-sizing:border-box}
.gre-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.gre-head h2{margin:0;font-size:1.15rem}
.gre-stage{display:grid;place-items:center}.gre-stage canvas,.gre-stage video{height:min(46dvh,520px);aspect-ratio:9/16;width:auto;max-width:100%;border-radius:16px;background:#05090e;touch-action:none;box-shadow:0 6px 24px #0008}
.gre-chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}.gre-chips button{flex:0 0 auto;min-height:44px;border-radius:999px;border:1px solid #2f6075;background:#10283a;color:#eaf6f8;padding:6px 12px;font-weight:700}
.gre-chips button[aria-pressed=true]{background:#6ce6c4;color:#04131c;border-color:#6ce6c4}
.gre-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.gre-row>*{min-height:44px}
.gyste-reel-editor textarea{width:100%;min-height:84px;box-sizing:border-box;border-radius:12px;border:1px solid #2f6075;background:#0d2231;color:#eaf6f8;padding:10px;font:inherit}
.gre-count{font-size:.8rem;color:#9fc1cc}.gre-count.warn{color:#ffcf91}
.gre-status{min-height:1.2em;font-size:.9rem;color:#bfe3ea}.gre-status.error{color:#ff9a9a}
.gre-progress{height:8px;border-radius:8px;background:#163447;overflow:hidden}.gre-progress i{display:block;height:100%;width:0;background:linear-gradient(90deg,#6ce6c4,#a6a2f3)}
.gyste-reel-editor .gre-note{font-size:.8rem;color:#9fc1cc;margin:0}
.gyste-reel-editor button.gre-main{min-height:50px;border:0;border-radius:14px;font-weight:800;font-size:1rem;background:linear-gradient(120deg,#6ce6c4,#a6a2f3);color:#04131c}
.gyste-reel-editor button.gre-sec{border-radius:12px;border:1px solid #2f6075;background:#10283a;color:#eaf6f8;padding:6px 12px;font-weight:700}
.gyste-reel-editor button:disabled{opacity:.5}`;
// Abre el editor. onDone(file, texto) recibe el vídeo creado.
export function openReelEditor({onDone,saver=false,doc=document,preset=null}={}){
 if(!doc.getElementById("gyste-reel-editor-css")){const st=doc.createElement("style");st.id="gyste-reel-editor-css";st.textContent=CSS;doc.head.append(st);}
 doc.querySelector("dialog.gyste-reel-editor")?.remove();
 const dlg=doc.createElement("dialog");dlg.className="gyste-reel-editor";dlg.setAttribute("aria-labelledby","gre-title");
 dlg.innerHTML=`<form method="dialog" novalidate>
<div class="gre-head"><h2 id="gre-title">🎬 Crear reel</h2><button type="button" class="gre-sec" data-gre-close aria-label="Cerrar editor">✕</button></div>
<div class="gre-stage"><canvas width="${W}" height="${H}" aria-label="Vista previa del reel. Arrastra para mover la foto."></canvas><video hidden controls playsinline aria-label="Tu reel terminado"></video></div>
<div class="gre-chips" role="group" aria-label="Plantilla">${Object.entries(TEMPLATES).map(([k,t])=>`<button type="button" data-gre-template="${k}" aria-pressed="${k==="calistenia"}">${t.emoji} ${t.label}</button>`).join("")}</div>
<div class="gre-row"><button type="button" class="gre-sec" data-gre-photo>📷 Elegir foto</button><button type="button" class="gre-sec" data-gre-nophoto hidden>Quitar foto</button><label data-gre-zoomwrap hidden>Zoom <input type="range" min="1" max="3" step="0.05" value="1" data-gre-zoom aria-label="Zoom de la foto"></label><input type="file" accept="image/*" hidden data-gre-file></div>
<p class="gre-note" data-gre-draghint hidden>Arrastra la foto con el dedo para que no se corte ninguna cara.</p>
<label>Tu texto (aparece escrito como subtítulos; no crea imágenes: pon tu foto con «Elegir foto»)<textarea data-gre-text maxlength="2400" placeholder="Ej.: Hoy completé 20 dominadas. Constancia cada día."></textarea></label>
<div class="gre-row" style="justify-content:space-between"><span class="gre-count" data-gre-count>0 / ${MAX_CHARS}</span><span class="gre-note" data-gre-dur></span></div>
<div class="gre-row"><label><input type="checkbox" data-gre-music checked> 🎵 Música GYSTE</label><button type="button" class="gre-sec" data-gre-speak hidden>🔊 Escuchar texto</button></div>
<p class="gre-note" data-gre-speaknote hidden>La voz solo se oye aquí; no se guarda dentro del vídeo.</p>
<div class="gre-progress" hidden><i></i></div>
<p class="gre-status" role="status" aria-live="polite"></p>
<button type="button" class="gre-main" data-gre-make>🎬 Crear vídeo</button>
<div class="gre-row" data-gre-result hidden><button type="button" class="gre-main" data-gre-use style="flex:1">Siguiente: publicar mi reel ➜</button><button type="button" class="gre-sec" data-gre-back>Volver a editar</button></div>
<p class="gre-note">Se crea en tu teléfono. Para publicarlo: pulsa «Siguiente: publicar mi reel» y después «Compartir Reel».</p>
</form>`;
 doc.body.append(dlg);
 const $=s=>dlg.querySelector(s),canvas=$("canvas"),ctx=canvas.getContext("2d"),video=$("video"),text=$("[data-gre-text]"),status=$(".gre-status"),bar=$(".gre-progress"),make=$("[data-gre-make]");
 const pre=preset&&typeof preset==="object"?preset:{},badge=cleanBadge(pre.badge),startTemplate=TEMPLATES[pre.template]?pre.template:"calistenia";
 const st={template:startTemplate,img:null,focus:{x:.5,y:.5,zoom:1},plan:splitCaptions(""),file:null,url:"",busy:false,ctrl:null,raf:0,t0:performance.now(),closed:false};
 const say=(m,err=false)=>{status.textContent=m;status.classList.toggle("error",err);};
 const refresh=()=>{
  st.plan=splitCaptions(text.value);const n=graphemes(text.value).length;
  const c=$("[data-gre-count]");c.textContent=Math.min(n,MAX_CHARS)+" / "+MAX_CHARS;c.classList.toggle("warn",st.plan.truncated);
  if(st.plan.truncated)say("Tu texto es largo: solo se usarán las primeras "+MAX_CHARS+" letras.");else if(status.textContent.startsWith("Tu texto es largo"))say("");
  $("[data-gre-dur]").textContent="Duración: "+Math.round(st.plan.duration)+" s";
 };
 const preview=()=>{if(st.closed||st.busy)return;const t=((performance.now()-st.t0)/1000)%st.plan.duration;drawFrame(ctx,{img:st.img,focus:st.focus,template:st.template,plan:st.plan,t,badge});st.raf=requestAnimationFrame(preview);};
 const showResult=on=>{canvas.hidden=on;video.hidden=!on;$("[data-gre-result]").hidden=!on;make.hidden=on;};
 const clearResult=()=>{video.pause();video.removeAttribute("src");video.load?.();if(st.url)URL.revokeObjectURL(st.url);st.url="";st.file=null;showResult(false);};
 const close=()=>{if(st.closed)return;st.closed=true;st.ctrl?.abort();cancelAnimationFrame(st.raf);try{speechSynthesis?.cancel();}catch{}clearResult();st.img?.close?.();if(dlg.open)dlg.close();dlg.remove();doc.removeEventListener("visibilitychange",onHide);};
 const onHide=()=>{if(doc.visibilityState==="hidden"&&st.busy){st.ctrl?.abort();say("Creación detenida: mantén GYSTE abierto mientras se crea el vídeo.",true);}};
 doc.addEventListener("visibilitychange",onHide);
 dlg.addEventListener("cancel",e=>{e.preventDefault();close();});
 $("[data-gre-close]").onclick=close;
 dlg.querySelectorAll("[data-gre-template]").forEach(b=>b.onclick=()=>{if(st.busy)return;st.template=b.dataset.greTemplate;dlg.querySelectorAll("[data-gre-template]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));});
 text.addEventListener("input",refresh);
 const fileInput=$("[data-gre-file]");
 $("[data-gre-photo]").onclick=()=>{if(!st.busy)fileInput.click();};
 fileInput.onchange=async()=>{const f=fileInput.files?.[0];fileInput.value="";if(!f)return;say("Abriendo foto…");
  try{const img=await loadPhoto(f);if(st.closed){img.close?.();return;}st.img?.close?.();st.img=img;st.focus={x:.5,y:.5,zoom:1};$("[data-gre-zoom]").value="1";$("[data-gre-nophoto]").hidden=false;$("[data-gre-zoomwrap]").hidden=false;$("[data-gre-draghint]").hidden=false;say("Foto lista. Arrástrala para encuadrarla.");}
  catch(e){say(e.message||"No se pudo abrir la foto.",true);}};
 $("[data-gre-nophoto]").onclick=()=>{if(st.busy)return;st.img?.close?.();st.img=null;$("[data-gre-nophoto]").hidden=true;$("[data-gre-zoomwrap]").hidden=true;$("[data-gre-draghint]").hidden=true;};
 $("[data-gre-zoom]").oninput=e=>{st.focus={...st.focus,zoom:clamp(+e.target.value||1,1,3)};if(st.img)st.focus=dragFocus(st.focus,0,0,st.img.width,st.img.height,1,1);};
 let drag=null;
 canvas.addEventListener("pointerdown",e=>{if(!st.img||st.busy)return;drag={x:e.clientX,y:e.clientY};canvas.setPointerCapture?.(e.pointerId);});
 canvas.addEventListener("pointermove",e=>{if(!drag||!st.img)return;const r=canvas.getBoundingClientRect();st.focus=dragFocus(st.focus,e.clientX-drag.x,e.clientY-drag.y,st.img.width,st.img.height,r.width,r.height);drag={x:e.clientX,y:e.clientY};});
 const endDrag=()=>{drag=null;};canvas.addEventListener("pointerup",endDrag);canvas.addEventListener("pointercancel",endDrag);
 if(typeof speechSynthesis!=="undefined"&&typeof SpeechSynthesisUtterance==="function"){
  $("[data-gre-speak]").hidden=false;$("[data-gre-speaknote]").hidden=false;
  $("[data-gre-speak]").onclick=()=>{try{speechSynthesis.cancel();if(!st.plan.text)return say("Escribe un texto para escucharlo.");const u=new SpeechSynthesisUtterance(st.plan.text);u.lang="es-ES";speechSynthesis.speak(u);}catch{say("Tu teléfono no puede leer el texto en voz alta.",true);}};
 }
 if(!canRecord()){make.disabled=true;say("Tu navegador no permite crear vídeos aquí. Prueba con Chrome actualizado.",true);}
 make.onclick=async()=>{
  if(st.busy||make.disabled)return;
  if(!st.img&&!st.plan.text)return say("Escribe un texto o elige una foto.",true);
  st.busy=true;cancelAnimationFrame(st.raf);make.disabled=true;bar.hidden=false;bar.firstElementChild.style.width="0";say("Creando tu reel… mantén GYSTE abierto ("+Math.round(st.plan.duration)+" s).");
  dlg.querySelectorAll("[data-gre-template],[data-gre-photo],[data-gre-nophoto],[data-gre-music]").forEach(x=>x.disabled=true);text.readOnly=true;
  st.ctrl=new AbortController();
  const plan=st.plan,img=st.img,focus={...st.focus},template=st.template;
  try{
   const file=await recordReel({canvas,duration:plan.duration,music:$("[data-gre-music]").checked,template,saver,signal:st.ctrl.signal,
    render:t=>drawFrame(ctx,{img,focus,template,plan,t,badge}),onProgress:p=>{bar.firstElementChild.style.width=Math.round(p*100)+"%";}});
   if(st.closed)return;
   st.file=file;st.url=URL.createObjectURL(file);video.src=st.url;showResult(true);video.scrollIntoView?.({block:"nearest"});say("¡Reel creado ("+(file.size/1048576).toFixed(1)+" MB)! Revísalo y pulsa «Siguiente: publicar mi reel».");$("[data-gre-use]")?.scrollIntoView?.({block:"nearest"});
  }catch(e){if(!st.closed&&e?.name!=="AbortError")say(e?.message||"No se pudo crear el vídeo.",true);}
  finally{st.busy=false;st.ctrl=null;if(!st.closed){make.disabled=!canRecord();bar.hidden=true;text.readOnly=false;dlg.querySelectorAll("[data-gre-template],[data-gre-photo],[data-gre-nophoto],[data-gre-music]").forEach(x=>x.disabled=false);if(!st.file){st.t0=performance.now();preview();}}}
 };
 $("[data-gre-back]").onclick=()=>{clearResult();st.t0=performance.now();preview();};
 $("[data-gre-use]").onclick=async()=>{const file=st.file,caption=st.plan.text;if(!file)return;$("[data-gre-use]").disabled=true;st.file=null;close();await onDone?.(file,caption);};
 dlg.querySelectorAll("[data-gre-template]").forEach(x=>x.setAttribute("aria-pressed",String(x.dataset.greTemplate===st.template)));
 if(typeof pre.text==="string"&&pre.text.trim())text.value=cleanText(pre.text).text;
 if(badge)$("#gre-title").textContent="🎬 Tu reel del reto";
 refresh();dlg.showModal();preview();
 return {dialog:dlg,close,state:st};
}
