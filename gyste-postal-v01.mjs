// GYSTE · Postal de la semana (r186).
// Desde el resumen del domingo, cada persona puede crear una postal con SU semana: hasta 4 fotos SUYAS que
// ya publicó en público, cuántos momentos compartió, cuántas reacciones recibió y cuántas personas de su
// círculo estuvieron activas (solo el número: nunca nombres ni fotos de otras personas).
// Se dibuja en el teléfono (canvas) y solo se comparte si la persona lo decide. No escribe en la base de datos.
// Diseño propio de GYSTE: noche azul, menta y ámbar, con el sol del domingo.
export const W=1080,H=1350,MAX_PHOTOS=4;
const C={night:"#081722",panel:"#10283a",mint:"#36c7b2",amber:"#f4a259",text:"#f3f8f9",muted:"#aab8c5"};
const MONTHS=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
export function weekLabel(now=new Date()){const end=new Date(now.getFullYear(),now.getMonth(),now.getDate()),start=new Date(end);start.setDate(end.getDate()-6);
 return start.getMonth()===end.getMonth()?`${start.getDate()} al ${end.getDate()} de ${MONTHS[end.getMonth()]}`:`${start.getDate()} de ${MONTHS[start.getMonth()]} al ${end.getDate()} de ${MONTHS[end.getMonth()]}`;}
// Solo fotos propias, públicas, de los últimos 7 días, con dirección https. Las privadas no salen de la app.
export function pickPhotos(posts,meId,now=new Date(),max=MAX_PHOTOS){
 const since=now.getTime()-7*864e5,seen=new Set();
 return (posts||[]).filter(p=>p&&p.user_id===meId&&p.audience==="public"&&/^image\//.test(String(p.media_type||""))&&/^https:\/\//.test(String(p.media_url||""))&&Number.isFinite(Date.parse(p.created_at))&&Date.parse(p.created_at)>since&&Date.parse(p.created_at)<=now.getTime())
  .sort((a,b)=>(Number(b.likes)||0)-(Number(a.likes)||0)||Date.parse(b.created_at)-Date.parse(a.created_at))
  .filter(p=>!seen.has(p.media_url)&&seen.add(p.media_url)).slice(0,max).map(p=>p.media_url);
}
export function phrase(stats){
 if(stats.posts>=5)return "Una semana llena de momentos.";
 if(stats.posts>=1)return stats.hearts>0?"Gracias a quienes estuvieron cerca.":"Pequeños momentos, grandes recuerdos.";
 return "Una semana tranquila, con mi gente cerca.";
}
export function fileName(now=new Date()){const p=n=>String(n).padStart(2,"0");return `gyste-postal-${now.getFullYear()}-${p(now.getMonth()+1)}-${p(now.getDate())}.png`;}
function cleanName(name){return String(name||"").replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,40)||"Mi semana";}
function round(ctx,x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function cover(ctx,img,x,y,w,h){const s=Math.max(w/img.width,h/img.height),sw=w/s,sh=h/s;ctx.drawImage(img,(img.width-sw)/2,(img.height-sh)/2,sw,sh,x,y,w,h);}
function fit(ctx,text,max,size,weight="700"){let s=size;do{ctx.font=`${weight} ${s}px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif`;s-=2;}while(ctx.measureText(text).width>max&&s>20);return text;}
// Dibuja la postal. images: imágenes ya cargadas (pueden faltar). Devuelve el canvas.
export function drawPostal(canvas,{name,stats,images=[],now=new Date()}){
 canvas.width=W;canvas.height=H;const ctx=canvas.getContext("2d");
 const g=ctx.createLinearGradient(0,0,W,H);g.addColorStop(0,"#0b2233");g.addColorStop(1,C.night);ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
 // sol del domingo (rayos propios de GYSTE)
 ctx.save();ctx.translate(W-150,150);ctx.fillStyle=C.amber;for(let i=0;i<12;i++){ctx.rotate(Math.PI/6);round(ctx,-8,-118,16,44,8);ctx.fill();}
 ctx.beginPath();ctx.arc(0,0,62,0,Math.PI*2);ctx.fill();ctx.restore();
 ctx.fillStyle=C.mint;ctx.font='800 44px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';ctx.fillText("GYSTE",72,110);
 ctx.fillStyle=C.muted;ctx.font='500 34px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';ctx.fillText("Postal de la semana",72,160);
 ctx.fillStyle=C.text;fit(ctx,cleanName(name),W-360,72,"800");ctx.fillText(cleanName(name),72,262);
 ctx.fillStyle=C.amber;ctx.font='600 36px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';ctx.fillText(weekLabel(now),72,316);
 // fotos: 0 → tarjeta de texto; 1 → grande; 2–4 → mosaico
 const top=370,box=W-144,bh=560,imgs=images.filter(Boolean).slice(0,MAX_PHOTOS);
 ctx.save();round(ctx,72,top,box,bh,36);ctx.clip();ctx.fillStyle=C.panel;ctx.fillRect(72,top,box,bh);
 if(!imgs.length){ctx.fillStyle=C.mint;ctx.font='800 120px system-ui,sans-serif';ctx.textAlign="center";ctx.fillText(String(stats.posts),W/2,top+bh/2+10);
  ctx.fillStyle=C.text;ctx.font='600 40px system-ui,sans-serif';ctx.fillText(stats.posts===1?"momento compartido":"momentos compartidos",W/2,top+bh/2+80);ctx.textAlign="left";}
 else{const gap=10,cols=imgs.length===1?1:2,rows=imgs.length<=2?1:2,cw=(box-gap*(cols-1))/cols,ch=(bh-gap*(rows-1))/rows;
  imgs.forEach((img,i)=>{const r=Math.floor(i/cols),c=i%cols,wide=imgs.length===3&&i===2;cover(ctx,img,72+c*(cw+gap),top+r*(ch+gap),wide?box:cw,ch);});}
 ctx.restore();
 // cifras
 const y=top+bh+70,cells=[[stats.posts,stats.posts===1?"momento":"momentos"],[stats.hearts,stats.hearts===1?"reacción":"reacciones"],[stats.people,stats.people===1?"persona activa":"personas activas"]];
 cells.forEach(([n,l],i)=>{const x=72+i*(box/3);ctx.fillStyle=C.mint;ctx.font='800 64px system-ui,sans-serif';ctx.fillText(String(Math.max(0,Math.floor(Number(n)||0))),x,y+20);
  ctx.fillStyle=C.muted;ctx.font='500 30px system-ui,sans-serif';ctx.fillText(l,x,y+64);});
 ctx.fillStyle=C.muted;ctx.font='400 26px system-ui,sans-serif';ctx.fillText("en mi círculo",72+2*(box/3),y+98);
 ctx.fillStyle=C.text;fit(ctx,phrase(stats),box,40,"600");ctx.fillText(phrase(stats),72,H-120);
 ctx.fillStyle=C.mint;ctx.font='600 30px system-ui,sans-serif';ctx.fillText("gyste2025.vercel.app",72,H-64);
 return canvas;
}
export function loadImage(url,timeout=8000){return new Promise(res=>{const img=new Image();let done=false;const end=v=>{if(!done){done=true;res(v);}};
 img.crossOrigin="anonymous";img.decoding="async";img.onload=()=>end(img.naturalWidth?img:null);img.onerror=()=>end(null);setTimeout(()=>end(null),timeout);img.src=url;});}
export function toBlob(canvas){return new Promise(res=>{try{canvas.toBlob(b=>res(b),"image/png");}catch{res(null);}});}
// Crea la postal: si una foto impide exportar (seguridad del navegador), se rehace sin fotos.
export async function makePostal({name,stats,urls=[],now=new Date(),doc=document}){
 const imgs=(await Promise.all(urls.slice(0,MAX_PHOTOS).map(u=>loadImage(u)))).filter(Boolean);
 let canvas=drawPostal(doc.createElement("canvas"),{name,stats,images:imgs,now}),blob=await toBlob(canvas),photos=imgs.length;
 if(!blob&&imgs.length){canvas=drawPostal(doc.createElement("canvas"),{name,stats,images:[],now});blob=await toBlob(canvas);photos=0;}
 return {blob,canvas,photos};
}
// Ventana con la vista previa: Compartir (WhatsApp, etc.), Guardar en el teléfono o Cerrar. Nada se publica solo.
export function showPostal({blob,photos,now=new Date(),doc=document,nav=navigator,onDone=()=>{}}){
 doc.getElementById("gyste-postal-dialog")?.remove();
 const url=URL.createObjectURL(blob),name=fileName(now);
 const d=doc.createElement("dialog");d.id="gyste-postal-dialog";d.className="gyste-postal-dialog";d.setAttribute("aria-labelledby","gyste-postal-title");
 const h=doc.createElement("h2");h.id="gyste-postal-title";h.textContent="🖼️ Tu postal de la semana";
 const img=doc.createElement("img");img.src=url;img.alt="Vista previa de tu postal de la semana";img.className="gyste-postal-img";
 const note=doc.createElement("p");note.className="muted";note.textContent=(photos?"Con tus fotos públicas de esta semana. ":"")+"Solo tus datos: nunca nombres ni fotos de otras personas. Nada se publica sin que tú lo decidas.";
 const st=doc.createElement("p");st.className="muted";st.setAttribute("role","status");st.setAttribute("aria-live","polite");
 const row=doc.createElement("div");row.className="gyste-postal-actions";
 const mk=(cls,text,fn)=>{const b=doc.createElement("button");b.type="button";b.className=cls;b.textContent=text;b.onclick=fn;row.append(b);return b;};
 const save=()=>{const a=doc.createElement("a");a.href=url;a.download=name;doc.body.append(a);a.click();a.remove();st.textContent="Postal guardada en tu teléfono (carpeta de descargas).";};
 let busy=false;
 const share=mk("primary","📤 Compartir",async()=>{if(busy)return;busy=true;share.disabled=true;
  try{const file=new File([blob],name,{type:"image/png"});
   if(typeof nav.share==="function"&&(!nav.canShare||nav.canShare({files:[file]}))){await nav.share({files:[file],title:"Mi semana en GYSTE",text:"Mi postal de la semana en GYSTE ☀️"});st.textContent="Postal compartida.";}
   else{save();}}
  catch(e){if(e?.name!=="AbortError")save();}finally{busy=false;share.disabled=false;}});
 mk("secondary","💾 Guardar en el teléfono",save);
 const close=()=>{d.close();};
 mk("secondary","Cerrar",close);
 d.addEventListener("close",()=>{URL.revokeObjectURL(url);d.remove();onDone();});
 d.append(h,img,note,row,st);doc.body.append(d);
 if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","");
 return d;
}
