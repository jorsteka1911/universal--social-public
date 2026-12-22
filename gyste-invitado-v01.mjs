// GYSTE r212 · Mirar sin cuenta: fotos y vídeos públicos en cuadrícula y la biblioteca, sin registrarse.
// Solo lee publicaciones públicas con la clave pública (las reglas RLS de la base de datos siguen decidiendo qué se ve).
// No escribe nada, no cuenta visualizaciones y no guarda datos del visitante.
export const GUEST_PAGE=30;
const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export function safeMediaUrl(u){try{const x=new URL(String(u||""));return x.protocol==="https:"?x.href:"";}catch{return "";}}
export function toItems(rows){
 return (rows||[]).filter(p=>p&&!p.repost_of&&safeMediaUrl(p.media_url)&&/^(image|video)\//.test(p.media_type||"")).map((p,index)=>{
  const t=String(p.content||"").replace(/\s+/g," ").trim();
  return{kind:"post",index,id:p.id,title:t.length>70?t.slice(0,69).trimEnd()+"…":t,author:"Miembro de GYSTE",cover:safeMediaUrl(p.media_url),isVideo:/^video\//.test(p.media_type),count:1,likes:0,text:String(p.content||""),type:p.media_type};
 });
}
export const STYLE=`.gyste-guest-bar{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.gyste-guest-view{max-width:760px;margin:0 auto;padding:8px}
.gyste-guest-dialog{max-width:min(560px,96vw);width:96vw;padding:10px;border-radius:16px;border:1px solid var(--line,#2a4050);background:var(--panel,#0d1f2b);color:var(--txt,#eef)}
.gyste-guest-dialog img,.gyste-guest-dialog video{width:100%;max-height:70vh;object-fit:contain;border-radius:12px;background:#000}
.gyste-guest-dialog p{white-space:pre-wrap;overflow-wrap:anywhere}`;
export function query(db,page=0){
 return db.from("posts").select("id,content,media_url,media_type,repost_of,created_at").eq("audience","public").or("media_type.like.image/*,media_type.like.video/*").order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*GUEST_PAGE,page*GUEST_PAGE+GUEST_PAGE);
}
export async function mountGuest(app,{db,onJoin,onLogin,grid,library}){
 const d=app.ownerDocument;
 if(!d.getElementById("gyste-guest-style")){const s=d.createElement("style");s.id="gyste-guest-style";s.textContent=STYLE;d.head.appendChild(s);}
 const wrap=el(d,"main","gyste-guest-view");wrap.setAttribute("data-gyste-guest","");
 const bar=el(d,"section","panel gyste-guest-bar");const intro=el(d,"div");
 intro.append(el(d,"strong",null,"👀 Estás mirando GYSTE sin cuenta"),el(d,"p","muted","Solo ves lo que la gente ha publicado como público. Para dar me gusta, comentar o publicar, crea tu cuenta gratis."));
 const join=el(d,"button","primary","Crear mi cuenta gratis");join.type="button";join.onclick=()=>onJoin?.();
 const login=el(d,"button","secondary","Ya tengo cuenta: entrar");login.type="button";login.onclick=()=>onLogin?.();
 bar.append(intro,join,login);
 const head=el(d,"section","panel");head.append(el(d,"h2",null,"Descubrir"),el(d,"p","muted","Fotos y vídeos públicos de la comunidad. Toca uno para verlo en grande."));
 const host=el(d,"div");host.id="gyste-guest-grid";const status=el(d,"p","muted","Cargando fotos y vídeos…");status.setAttribute("role","status");
 const more=el(d,"button","secondary full","Ver más");more.type="button";more.hidden=true;
 const bib=el(d,"div");bib.id="gyste-guest-biblioteca";
 wrap.append(bar,head,status,host,more,bib);app.replaceChildren(wrap);
 if(library?.mount)library.mount(bib);
 const dlg=el(d,"dialog","gyste-guest-dialog");dlg.setAttribute("aria-label","Publicación pública");d.body.append(dlg);
 let rows=[],page=0;
 const open=i=>{const it=items()[i];if(!it)return;const box=[];
  if(it.isVideo){const v=el(d,"video");v.controls=true;v.playsInline=true;v.setAttribute("playsinline","");v.preload="metadata";v.src=it.cover;box.push(v);}
  else{const img=el(d,"img");img.src=it.cover;img.alt=it.title||"Foto pública";box.push(img);}
  if(it.text)box.push(el(d,"p",null,it.text));
  const cta=el(d,"button","primary full","❤️ Crear mi cuenta para reaccionar");cta.type="button";cta.onclick=()=>{dlg.close();onJoin?.();};
  const close=el(d,"button","secondary full","Cerrar");close.type="button";close.onclick=()=>dlg.close();
  dlg.replaceChildren(...box,cta,close);dlg.addEventListener("close",()=>dlg.querySelectorAll("video").forEach(v=>v.pause()),{once:true});
  if(typeof dlg.showModal==="function")dlg.showModal();else dlg.setAttribute("open","");};
 const items=()=>toItems(rows);
 const draw=()=>{const list=items();if(!list.length){host.replaceChildren(el(d,"p","panel muted","Todavía no hay fotos ni vídeos públicos. Mientras tanto, mira la biblioteca de abajo."));return;}grid.mountDiscoverGrid(host,{items:list,layout:"grid",onOpen:i=>open(i)});};
 const load=async()=>{const r=await query(db,page);if(r.error)throw r.error;const got=r.data||[];more.hidden=got.length<=GUEST_PAGE;const seen=new Set(rows.map(x=>x.id));rows=[...rows,...got.slice(0,GUEST_PAGE).filter(x=>!seen.has(x.id))];};
 try{await load();status.textContent="";draw();}catch{status.textContent="No se pudieron cargar las fotos y vídeos. Comprueba tu conexión.";}
 more.onclick=async()=>{more.disabled=true;page++;try{await load();draw();}catch{page--;status.textContent="No se pudieron cargar más.";}finally{more.disabled=false;}};
 return wrap;
}
