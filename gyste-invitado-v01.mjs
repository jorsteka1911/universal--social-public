// GYSTE r212/r214 · Mirar sin cuenta.
// El primer día se puede mirar todo lo público; desde el segundo día, solo una muestra de cada parte.
// Menú «Lo mejor de GYSTE» para enganchar: fotos y vídeos, vídeos cortos, calistenia, calma, curiosidades y el dato del día.
// Solo lee publicaciones públicas con la clave pública (las reglas RLS siguen decidiendo qué se ve). No escribe nada.
// El límite se guarda en este navegador: es una invitación a registrarse, no una medida de seguridad.
export const GUEST_PAGE=30,SAMPLE_GRID=9,SAMPLE_OPEN=3,SAMPLE_LIBRARY=2;
export const FIRST_DAY_KEY="gyste-invitado-primer-dia-v1";
const el=(d,tag,cls,text)=>{const e=d.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
export function localDay(now=new Date()){return [now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");}
// Devuelve {free:true} el primer día (y si el navegador no deja guardar), {free:false} los días siguientes.
export function guestAccess(storage=globalThis.localStorage,now=new Date()){
 const today=localDay(now);let first=null;
 try{first=storage?.getItem(FIRST_DAY_KEY);if(!first||!/^\d{4}-\d{2}-\d{2}$/.test(first)){storage?.setItem(FIRST_DAY_KEY,today);first=today;}}catch{return{free:true,first:today,today};}
 return{free:first>=today,first,today};
}
export function safeMediaUrl(u){try{const x=new URL(String(u||""));return x.protocol==="https:"?x.href:"";}catch{return "";}}
export function toItems(rows){
 const list=(rows||[]).filter(p=>p&&!p.repost_of&&safeMediaUrl(p.media_url)&&/^(image|video)\//.test(p.media_type||"")).map(p=>{
  const t=String(p.content||"").replace(/\s+/g," ").trim();
  return{kind:"post",id:p.id,title:t.length>70?t.slice(0,69).trimEnd()+"…":t,author:"Miembro de GYSTE",cover:safeMediaUrl(p.media_url),isVideo:/^video\//.test(p.media_type),count:1,likes:0,text:String(p.content||""),type:p.media_type};
 });
 // Lo más llamativo primero: vídeos, después fotos con texto, después el resto (cada grupo en su orden).
 const rank=x=>x.isVideo?0:x.text.trim()?1:2;
 return list.map((x,i)=>[x,i]).sort((a,b)=>rank(a[0])-rank(b[0])||a[1]-b[1]).map(([x],index)=>({...x,index}));
}
export const STYLE=`.gyste-guest-view{max-width:760px;margin:0 auto;padding:8px}
.gyste-guest-bar{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.gyste-guest-gift{border-color:#ffd76a88}
/* r255 · Todos los botones a la vista: en una fila que se desliza, «Vídeos GYSTE» quedaba escondido. */
.gyste-guest-menu{display:flex;flex-wrap:wrap;gap:6px;padding:2px 0 8px}
.gyste-guest-menu button{flex:0 0 auto;border-radius:20px;white-space:nowrap}
.gyste-guest-lock{text-align:center;border-color:#5de1c388}
.gyste-guest-dialog{max-width:min(560px,96vw);width:96vw;padding:10px;border-radius:16px;border:1px solid var(--line,#2a4050);background:var(--panel,#0d1f2b);color:var(--txt,#eef)}
.gyste-guest-dialog img,.gyste-guest-dialog video{width:100%;max-height:70vh;object-fit:contain;border-radius:12px;background:#000}
.gyste-guest-dialog p{white-space:pre-wrap;overflow-wrap:anywhere}`;
export function query(db,page=0){
 return db.from("posts").select("id,content,media_url,media_type,repost_of,created_at").eq("audience","public").or("media_type.like.image/*,media_type.like.video/*").order("created_at",{ascending:false}).order("id",{ascending:false}).range(page*GUEST_PAGE,page*GUEST_PAGE+GUEST_PAGE);
}
export async function mountGuest(app,{db,onJoin,onLogin,grid,library,shorts=null,news=null,pages=null,novela=null,storage=globalThis.localStorage,now=new Date()}){
 const d=app.ownerDocument,access=guestAccess(storage,now),free=access.free;
 if(!d.getElementById("gyste-guest-style")){const s=d.createElement("style");s.id="gyste-guest-style";s.textContent=STYLE;d.head.appendChild(s);}
 const btn=(cls,text,fn)=>{const b=el(d,"button",cls,text);b.type="button";b.onclick=fn;return b;};
 const wrap=el(d,"main","gyste-guest-view");wrap.setAttribute("data-gyste-guest","");wrap.dataset.guestMode=free?"free":"sample";
 const bar=el(d,"section","panel gyste-guest-bar"+(free?" gyste-guest-gift":""));const intro=el(d,"div");
 intro.append(el(d,"strong",null,free?"🎁 Hoy puedes mirar GYSTE entero sin cuenta":"👀 Estás mirando una muestra de GYSTE"),
  el(d,"p","muted",free?"Disfruta todo lo público de hoy. Desde mañana, sin cuenta verás solo una muestra de cada parte. Con tu cuenta gratis lo verás siempre todo.":"Sin cuenta ves solo una parte de cada sección. Crea tu cuenta gratis en un minuto y verás todo, darás me gusta, comentarás y publicarás."));
 bar.append(intro,btn("primary","Crear mi cuenta gratis",()=>onJoin?.()),btn("secondary","Ya tengo cuenta: entrar",()=>onLogin?.()));
 // Menú «Lo mejor de GYSTE»: saltos rápidos a lo más llamativo.
 const menu=el(d,"nav","gyste-guest-menu");menu.setAttribute("aria-label","Lo mejor de GYSTE");
 const go=(id,bib)=>()=>{const t=d.getElementById(id);if(bib)t?.querySelector(`[data-bib=${bib}]`)?.click();t?.scrollIntoView({behavior:"smooth",block:"start"});};
 const dato=el(d,"section","panel");dato.id="gyste-guest-dato";
 const head=el(d,"section","panel");head.id="gyste-guest-fotos";head.append(el(d,"h2",null,"📸 Fotos y vídeos de la comunidad"),el(d,"p","muted",free?"Toca una para verla en grande.":`Muestra: ${SAMPLE_GRID} publicaciones. Toca una para verla en grande.`));
 const host=el(d,"div");host.id="gyste-guest-grid";const status=el(d,"p","muted","Cargando fotos y vídeos…");status.setAttribute("role","status");
 const more=el(d,"button","secondary full","Ver más");more.type="button";more.hidden=true;
 const lock=el(d,"section","panel gyste-guest-lock");lock.hidden=true;lock.append(el(d,"p",null,"🔒 Has visto la muestra de hoy. Hay muchas más fotos, vídeos y personas esperándote."),btn("primary full","Crear mi cuenta gratis y verlo todo",()=>onJoin?.()));
 const cortos=el(d,"section","panel");cortos.id="gyste-guest-cortos";
 const bib=el(d,"div");bib.id="gyste-guest-biblioteca";
 const noticias=el(d,"div");noticias.id="gyste-guest-noticias";
 if(shorts?.mountShortsRail)menu.append(btn("primary","🎬 Vídeos GYSTE",go("gyste-guest-cortos")));
 if(news?.mount)menu.append(btn("secondary","📰 Noticias",go("gyste-guest-noticias")));
 const paginas=el(d,"div");paginas.id="gyste-guest-paginas";const pagina=el(d,"div");pagina.id="gyste-guest-pagina";
 if(pages?.mountRail)menu.append(btn("secondary","✨ Páginas",go("gyste-guest-paginas")));
 menu.append(btn("secondary","💡 Dato del día",go("gyste-guest-dato")),btn("secondary","📸 Fotos y vídeos",go("gyste-guest-fotos")));
 if(library?.mount)menu.append(btn("secondary","💪 Calistenia",go("gyste-guest-biblioteca","calistenia")),btn("secondary","🌅 Calma",go("gyste-guest-biblioteca","calma")),btn("secondary","🔭 Curiosidades",go("gyste-guest-biblioteca","curiosidades")));
 const nov=el(d,"div");nov.id="gyste-guest-novela";
 wrap.append(bar,nov,menu,noticias,paginas,pagina,dato,head,status,host,more,lock,cortos,bib);app.replaceChildren(wrap);
 if(novela)void Promise.resolve(novela(nov)).catch(()=>nov.remove());
 if(pages?.mountRail)try{pages.mountRail(paginas,{storage,onFollow:()=>onJoin?.(),onOpen:id=>{void pages.mountPage(pagina,id,{onFollow:()=>onJoin?.()});pagina.scrollIntoView({behavior:"smooth",block:"start"});}});}catch{paginas.remove();}
 if(news?.mount)try{news.mount(noticias);}catch{noticias.remove();}
 // Dato del día: una curiosidad real distinta cada día.
 const cur=library?.library?.curiosidades?.items;
 if(cur?.length&&library.rotate){const x=library.rotate(cur,library.dayIndex?.(now))[0];dato.append(el(d,"small","gyste-bib-label",(library.LABEL||"📝 Escrito con IA · Equipo GYSTE")+" · 💡 Dato del día"),el(d,"h3",null,x.title),el(d,"p",null,x.body));}else dato.remove();
 if(shorts?.mountShortsRail){const rail=el(d,"div");cortos.append(rail);try{shorts.mountShortsRail(rail,{goReels:()=>onJoin?.()});}catch{cortos.remove();}}else cortos.remove();
 if(library?.mount)library.mount(bib,free?{}:{max:SAMPLE_LIBRARY,onLocked:()=>onJoin?.()});
 const dlg=el(d,"dialog","gyste-guest-dialog");dlg.setAttribute("aria-label","Publicación pública");d.body.append(dlg);
 let rows=[],page=0,opened=0;
 const items=()=>{const all=toItems(rows);return free?all:all.slice(0,SAMPLE_GRID);};
 const open=i=>{const it=items()[i];if(!it)return;
  if(!free&&opened>=SAMPLE_OPEN){lock.hidden=false;lock.scrollIntoView({behavior:"smooth",block:"center"});return;}
  opened++;const box=[];
  if(it.isVideo){const v=el(d,"video");v.controls=true;v.playsInline=true;v.setAttribute("playsinline","");v.preload="metadata";v.src=it.cover;box.push(v);}
  else{const img=el(d,"img");img.src=it.cover;img.alt=it.title||"Foto pública";box.push(img);}
  if(it.text)box.push(el(d,"p",null,it.text));
  box.push(btn("primary full","❤️ Crear mi cuenta para reaccionar",()=>{dlg.close();onJoin?.();}),btn("secondary full","Cerrar",()=>dlg.close()));
  dlg.replaceChildren(...box);dlg.addEventListener("close",()=>dlg.querySelectorAll("video").forEach(v=>v.pause()),{once:true});
  if(typeof dlg.showModal==="function")dlg.showModal();else dlg.setAttribute("open","");};
 const draw=()=>{const list=items();if(!list.length){host.replaceChildren(el(d,"p","panel muted","Todavía no hay fotos ni vídeos públicos. Mientras tanto, mira lo de abajo."));return;}
  grid.mountDiscoverGrid(host,{items:list,layout:"grid",onOpen:i=>open(i)});
  if(!free&&toItems(rows).length>SAMPLE_GRID){more.hidden=true;lock.hidden=false;}};
 const load=async()=>{const r=await query(db,page);if(r.error)throw r.error;const got=r.data||[];more.hidden=!free||got.length<=GUEST_PAGE;const seen=new Set(rows.map(x=>x.id));rows=[...rows,...got.slice(0,GUEST_PAGE).filter(x=>!seen.has(x.id))];};
 try{await load();status.textContent="";draw();}catch{status.textContent="No se pudieron cargar las fotos y vídeos. Comprueba tu conexión.";}
 more.onclick=async()=>{if(!free)return;more.disabled=true;page++;try{await load();draw();}catch{page--;status.textContent="No se pudieron cargar más.";}finally{more.disabled=false;}};
 return wrap;
}
