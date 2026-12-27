// GYSTE r241 · «El Jardín de GYSTE» y los vídeos de JORSTEKA, arriba del todo para quien entre (con cuenta o sin ella).
// Solo lee publicaciones públicas cuyo vídeo está en /videos-gyste/: si Jorge borra una publicación, desaparece de aquí.
// Portada = mismo nombre en .jpg. El vídeo no se descarga hasta que alguien lo toca.
export const BASE="https://gyste-app.vercel.app/videos-gyste/";
const FILE=/^https:\/\/gyste-app\.vercel\.app\/videos-gyste\/([a-z0-9-]{1,60})\.mp4$/;
export function toVideos(rows){
 const seen=new Set(),out=[];
 for(const p of rows||[]){const m=FILE.exec(String(p?.media_url||""));if(!m||seen.has(m[1]))continue;seen.add(m[1]);
  const chapter=Number(/^capitulo-(\d{1,3})$/.exec(m[1])?.[1]||0),text=String(p.content||"").trim(),first=text.split("\n")[0].replace(/\s+/g," ").trim();
  out.push({id:p.id,chapter,src:`/videos-gyste/${m[1]}.mp4`,poster:`/videos-gyste/${m[1]}.jpg`,title:chapter?`Capítulo ${chapter}`:(first.length>48?first.slice(0,47).trimEnd()+"…":first||"Vídeo de JORSTEKA"),text});}
 // Los capítulos en su orden, para poder seguir la historia; después los demás vídeos, el más nuevo primero.
 return [...out.filter(v=>v.chapter).sort((a,b)=>a.chapter-b.chapter),...out.filter(v=>!v.chapter)];
}
export function query(db){return db.from("posts").select("id,content,media_url,created_at").eq("audience","public").like("media_url",BASE+"%").order("created_at",{ascending:false}).limit(60);}
export const STYLE=`.gyste-novela{overflow:hidden}.gyste-novela h2{margin:0 0 4px}.gyste-novela>p{margin:0 0 10px}
.gyste-novela-fila{display:flex;gap:10px;overflow-x:auto;padding-bottom:6px;scroll-snap-type:x proximity}
.gyste-novela-fila button{position:relative;flex:0 0 132px;height:234px;padding:0;border:1px solid var(--line,#2a4050);border-radius:14px;overflow:hidden;background:#0a1a22;scroll-snap-align:start;color:#fff;margin:0}
.gyste-novela-fila img{width:100%;height:100%;object-fit:cover;display:block}
.gyste-novela-fila i{position:absolute;left:50%;top:42%;transform:translate(-50%,-50%);width:46px;height:46px;border-radius:50%;background:#000a;display:grid;place-items:center;font-style:normal;font-size:19px}
.gyste-novela-fila span{position:absolute;left:0;right:0;bottom:0;padding:26px 8px 9px;background:linear-gradient(transparent,#000d);font-weight:800;font-size:14px;line-height:1.2;text-align:left;overflow-wrap:anywhere}
.gyste-novela-ver{width:min(560px,100vw);max-width:100vw;height:100dvh;max-height:100dvh;margin:0 auto;padding:8px;border:0;background:#050d12;color:#eef;overflow-y:auto;box-sizing:border-box}
.gyste-novela-ver::backdrop{background:#000d}.gyste-novela-ver video{display:block;width:100%;height:calc(100dvh - 176px);min-height:240px;object-fit:contain;background:#000;border-radius:12px}
.gyste-novela-ver header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}.gyste-novela-ver header button{min-width:48px;min-height:48px;margin:0}
.gyste-novela-ver p{white-space:pre-wrap;overflow-wrap:anywhere}`;
const el=(d,t,c,x)=>{const e=d.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;};
export function openPlayer(d,list,start=0){
 d.getElementById("gyste-novela-ver")?.remove();
 const dlg=el(d,"dialog","gyste-novela-ver");dlg.id="gyste-novela-ver";let i=start;
 const head=el(d,"header"),h=el(d,"strong"),x=el(d,"button","secondary","✕");x.type="button";x.setAttribute("aria-label","Cerrar el vídeo");head.append(h,x);
 const v=el(d,"video");v.controls=true;v.playsInline=true;v.setAttribute("playsinline","");v.preload="metadata";
 const err=el(d,"p","error","No se pudo cargar el vídeo. Comprueba tu conexión.");err.hidden=true;err.setAttribute("role","alert");
 const next=el(d,"button","primary full");next.type="button";const txt=el(d,"p","muted");
 const show=()=>{const it=list[i];dlg.setAttribute("aria-label",it.title);h.textContent=it.chapter?`El Jardín de GYSTE · ${it.title}`:it.title;err.hidden=true;v.poster=it.poster;v.src=it.src;txt.textContent=it.text;const n=list[i+1];next.hidden=!n;if(n)next.textContent=`▶ Siguiente: ${n.title}`;dlg.scrollTop=0;Promise.resolve(v.play?.()).catch(()=>{});};
 v.onerror=()=>{if(v.getAttribute("src"))err.hidden=false;};next.onclick=()=>{i++;show();};x.onclick=()=>dlg.close();
 dlg.addEventListener("close",()=>{v.pause();v.removeAttribute("src");v.load?.();dlg.remove();},{once:true});
 dlg.append(head,v,err,next,txt);d.body.append(dlg);if(typeof dlg.showModal==="function")dlg.showModal();else dlg.setAttribute("open","");show();return dlg;
}
export async function mountNovela(host,{db,active=()=>true}={}){
 if(!host)return 0;const d=host.ownerDocument;let list;
 try{const r=await query(db);if(r.error)throw r.error;list=toVideos(r.data);}catch{return 0;}
 if(!active()||!host.isConnected||!list.length)return 0;
 if(!d.getElementById("gyste-novela-style")){const s=el(d,"style",null,STYLE);s.id="gyste-novela-style";d.head.append(s);}
 const box=el(d,"section","panel gyste-novela");box.setAttribute("aria-label","El Jardín de GYSTE y vídeos de JORSTEKA");
 const row=el(d,"div","gyste-novela-fila");
 list.forEach((it,i)=>{const b=el(d,"button");b.type="button";b.setAttribute("aria-label",`Ver ${it.title}`);const img=el(d,"img");img.alt="";img.decoding="async";img.onerror=()=>img.remove();img.src=it.poster;b.append(img,el(d,"i",null,"▶"),el(d,"span",null,it.title));b.onclick=()=>openPlayer(d,list,i);row.append(b);});
 box.append(el(d,"h2",null,"🌿 El Jardín de GYSTE"),el(d,"p","muted","La plantinovela de JORSTEKA. Toca un capítulo para verlo."),row);host.replaceChildren(box);return list.length;
}
