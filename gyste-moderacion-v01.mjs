// GYSTE r243: moderación. Panel del administrador, aviso a la persona afectada y denuncias de comentarios, historias y perfiles.
// Quien decide siempre es el servidor (supabase/migrations/20261227130000_gyste_r243_moderacion.sql); aquí solo se muestra.
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const KIND={post:"Publicación",comment:"Comentario",story:"Historia",profile:"Perfil"};
const CAUSE={cuenta_nueva:"Persona nueva",posible_injuria:"Posible ofensa",denuncias:"Varias denuncias"};
const REASON={bullying:"Acoso u ofensas",sexual:"Contenido sexual",violence:"Violencia o amenazas",spam:"Spam",privacy:"Privacidad",other:"Otro"};
const day=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString("es-ES",{dateStyle:"short",timeStyle:"short"}):"";};
const safeUrl=u=>/^https:\/\//.test(String(u||""))?String(u):"";
export const STYLE=`.gmod-list{display:grid;gap:12px;margin:10px 0}.gmod-card{border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:12px}.gmod-card p{margin:6px 0;overflow-wrap:anywhere}.gmod-card img,.gmod-card video{max-width:100%;max-height:260px;border-radius:10px;display:block}.gmod-tag{display:inline-block;border-radius:99px;padding:2px 10px;font-size:.8rem;background:rgba(242,201,76,.18);margin-right:6px}.gmod-tag.bad{background:rgba(255,99,99,.22)}.gmod-act{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.gmod-act button{min-height:44px}.gmod-dlg{width:min(92vw,430px);border:0;border-radius:14px;padding:18px;background:#14263b;color:#fff}.gmod-dlg::backdrop{background:rgba(0,0,0,.6)}.gmod-dlg textarea,.gmod-dlg select{width:100%;box-sizing:border-box;font-size:16px;margin:6px 0 10px;padding:10px;border-radius:10px}`;
export function injectStyles(doc=globalThis.document){if(!doc||doc.getElementById("gmod-style"))return;const s=doc.createElement("style");s.id="gmod-style";s.textContent=STYLE;doc.head.appendChild(s);}

// 1 · Mensaje claro cuando el servidor no deja publicar.
export function modMessage(text){const m=/gyste_mod: ([^"\\]{3,400})/.exec(String(text||""));return m?m[1].trim():"";}
export function dialog({title,body="",area=null,options=null,ok="Entendido",cancel=""},doc=globalThis.document){
 injectStyles(doc);return new Promise(done=>{
  const d=doc.createElement("dialog");d.className="gmod-dlg";
  d.innerHTML=`<form method="dialog"><h3>${esc(title)}</h3>${body?`<p>${esc(body)}</p>`:""}${options?`<label>Motivo<select data-o>${Object.entries(options).map(([k,v])=>`<option value="${esc(k)}">${esc(v)}</option>`).join("")}</select></label>`:""}${area?`<label>${esc(area)}<textarea data-t rows="4" maxlength="500"></textarea></label>`:""}<div class="gmod-act"><button class="primary" value="ok">${esc(ok)}</button>${cancel?`<button class="secondary" value="no">${esc(cancel)}</button>`:""}</div></form>`;
  d.addEventListener("close",()=>{const r=d.returnValue==="ok"?{text:d.querySelector("[data-t]")?.value.trim()||"",option:d.querySelector("[data-o]")?.value||""}:null;d.remove();done(r);});
  doc.body.appendChild(d);d.showModal();
 });
}
let lastNotice=0;
export async function noticeFromResponse(res){
 try{const text=modMessage(await res.text());if(!text||Date.now()-lastNotice<1500)return false;lastNotice=Date.now();await dialog({title:"No se ha publicado",body:text});return true;}catch{return false;}
}

// 2 · Lo que ve la persona: en revisión, rechazado con motivo, o cuenta suspendida con derecho a reclamar.
export function bannerHTML(s){
 if(!s||s.version!==1)return "";
 if(s.state==="suspendido")return `<section class="panel" role="status"><h3>Tu cuenta está suspendida</h3><p>Motivo: ${esc(s.reason||"incumplimiento de las normas")}.</p><p class="muted">No puedes publicar ni escribir, y los demás no ven tu perfil. Si crees que es un error, puedes reclamar.</p>${s.appeal_pending?'<p>Tu reclamación está enviada y pendiente de revisar.</p>':'<button type="button" class="primary" data-gmod-appeal>Reclamar</button>'}</section>`;
 const items=Array.isArray(s.items)?s.items:[],wait=items.filter(i=>i.status==="pendiente"),no=items.filter(i=>i.status==="rechazado");
 if(!wait.length&&!no.length)return "";
 return `<details class="panel"><summary>${wait.length?`⏳ ${wait.length} en revisión`:""}${wait.length&&no.length?" · ":""}${no.length?`${no.length} sin publicar`:""}</summary><p class="muted">Lo que está en revisión solo lo ves tú hasta que se apruebe.${s.state==="nuevo"?" Las primeras publicaciones de una cuenta nueva se revisan siempre.":""}</p>${items.map(i=>`<p><b>${esc(KIND[i.kind]||"Contenido")}</b> «${esc(i.content||"sin texto")}» — ${i.status==="pendiente"?"en revisión":`no publicado. Motivo: ${esc(i.note)}`}</p>`).join("")}<button type="button" class="secondary" data-gmod-appeal>${s.appeal_pending?"Reclamación enviada":"Reclamar"}</button></details>`;
}
export async function mountBanner(host,{db,active=()=>true,say=()=>{}}){
 const {data,error}=await db.rpc("gyste_my_moderation_v1");if(error||!active()||!host.isConnected)return null;
 injectStyles();host.innerHTML=bannerHTML(data);
 const b=host.querySelector("[data-gmod-appeal]");if(b){b.disabled=!!data.appeal_pending;b.onclick=async()=>{const r=await dialog({title:"Reclamar",area:"Explica por qué crees que es un error",ok:"Enviar",cancel:"Cancelar"});if(!r)return;if(r.text.length<5){say("Escribe un poco más para poder revisarlo.",true);return;}b.disabled=true;const x=await db.rpc("gyste_mod_appeal_v1",{p_body:r.text});if(x.error){b.disabled=false;say("No se pudo enviar. Inténtalo de nuevo.",true);return;}say("Reclamación enviada.");void mountBanner(host,{db,active,say});};}
 return data;
}

// 3 · Denunciar comentarios, historias y perfiles.
export async function reportContent({db,kind,id,say}){
 if(!KIND[kind]||!id)return;
 const r=await dialog({title:"Denunciar "+KIND[kind].toLowerCase(),body:"Lo revisará el equipo de GYSTE. La otra persona no sabrá quién lo ha denunciado.",options:REASON,area:"Detalles (opcional)",ok:"Enviar denuncia",cancel:"Cancelar"});if(!r)return;
 const {data,error}=await db.rpc("gyste_report_content_v1",{p_kind:kind,p_id:id,p_reason:r.option,p_details:r.text});
 say(error?"No se pudo enviar la denuncia. Inténtalo de nuevo.":data==="sent"?"Denuncia enviada. Gracias por avisar.":data==="duplicate"?"Ya lo habías denunciado.":data==="limit"?"Has llegado al límite de denuncias de hoy.":"No se puede denunciar este contenido.",!!error||!["sent","duplicate"].includes(data));
}

// 4 · Panel del administrador.
const act=(a,label,data,cls="secondary")=>`<button type="button" class="${cls}" data-gmod="${a}"${Object.entries(data).map(([k,v])=>` data-${k}="${esc(v)}"`).join("")}>${esc(label)}</button>`;
export function panelHTML(p){
 const held=p.held||[],rep=p.reports||[],app=p.appeals||[],mem=p.members||[],fresh=mem.filter(m=>m.state==="nuevo"),out=mem.filter(m=>m.state==="suspendido"),okm=mem.filter(m=>m.state==="aprobado"&&!m.moderator);
 const media=h=>{const u=h.kind==="post"&&safeUrl(h.media_url);if(!u)return h.has_file?'<p class="muted">Lleva un archivo adjunto.</p>':"";return /video/.test(h.media_type||"")?`<video controls preload="none" src="${esc(u)}"></video>`:/^\[/.test(h.media_url)?"":`<img loading="lazy" alt="Imagen en revisión" src="${esc(u)}">`;};
 return `<section class="panel" id="gmod-panel"><h2>Protección de GYSTE</h2><p><b>${held.length}</b> por revisar · <b>${rep.length}</b> denuncias · <b>${app.length}</b> reclamaciones · <b>${fresh.length}</b> personas nuevas</p><p class="muted">Los insultos, el odio y las amenazas se rechazan solos. Aquí llega lo dudoso y lo de personas nuevas. A quien afecte se le dice el motivo.</p>
<h3>Por revisar</h3><div class="gmod-list">${held.map(h=>`<article class="gmod-card"><span class="gmod-tag${h.cause==="cuenta_nueva"?"":" bad"}">${esc(CAUSE[h.cause]||h.cause)}</span><b>${esc(h.name||"Miembro")}</b> · ${esc(KIND[h.kind])} · ${esc(day(h.created_at))}<p>${esc(h.content||"(sin texto)")}</p>${media(h)}<div class="gmod-act">${act("yes","✅ Publicar",{kind:h.kind,id:h.id},"primary")}${act("no","🚫 No publicar",{kind:h.kind,id:h.id})}${h.member==="nuevo"?act("trust","Aprobar a esta persona",{user:h.user_id,name:h.name}):""}${act("ban","Expulsar",{user:h.user_id,name:h.name})}</div></article>`).join("")||'<p class="muted">Nada pendiente.</p>'}</div>
${rep.length?`<h3>Denuncias</h3><div class="gmod-list">${rep.map(r=>`<article class="gmod-card"><span class="gmod-tag bad">${esc(REASON[r.reason]||r.reason)}</span>${esc(KIND[r.kind])} de <b>${esc(r.name||"Miembro")}</b> · ${esc(day(r.created_at))}<p>${esc(r.content||"(sin texto)")}</p>${r.details?`<p class="muted">Detalles: ${esc(r.details)}</p>`:""}<div class="gmod-act">${act("ban","Expulsar",{user:r.user_id,name:r.name})}${act("close","Está bien, cerrar",{what:"report",id:r.id})}</div></article>`).join("")}</div>`:""}
${app.length?`<h3>Reclamaciones</h3><div class="gmod-list">${app.map(a=>`<article class="gmod-card"><b>${esc(a.name||"Miembro")}</b> · ${esc(day(a.created_at))}<p>${esc(a.body)}</p><div class="gmod-act">${act("trust","Darle la razón",{user:a.user_id,name:a.name},"primary")}${act("close","Mantener la decisión",{what:"appeal",id:a.id})}</div></article>`).join("")}</div>`:""}
<h3>Personas nuevas</h3><div class="gmod-list">${fresh.map(m=>`<article class="gmod-card"><b>${esc(m.name||"Miembro")}</b> ${m.username?"@"+esc(m.username):""}<div class="gmod-act">${act("trust","✅ Aprobar",{user:m.user_id,name:m.name},"primary")}${act("ban","Expulsar",{user:m.user_id,name:m.name})}</div></article>`).join("")||'<p class="muted">Nadie esperando.</p>'}</div>
${out.length?`<h3>Expulsadas</h3><div class="gmod-list">${out.map(m=>`<article class="gmod-card"><b>${esc(m.name||"Miembro")}</b><p class="muted">Motivo: ${esc(m.reason||"")}</p>${act("trust","Volver a admitir",{user:m.user_id,name:m.name})}</article>`).join("")}</div>`:""}
<details><summary>Miembros aprobados (${okm.length})</summary><div class="gmod-list">${okm.map(m=>`<article class="gmod-card"><b>${esc(m.name||"Miembro")}</b> ${m.username?"@"+esc(m.username):""}<div class="gmod-act">${act("ban","Expulsar",{user:m.user_id,name:m.name})}</div></article>`).join("")}</div></details></section>`;
}
export async function mountPanel(host,{db,active=()=>true,say=()=>{}}){
 const {data,error}=await db.rpc("gyste_mod_panel_v1");if(!active()||!host.isConnected)return;
 injectStyles();if(error||data?.version!==1){host.innerHTML='<section class="panel"><h2>Protección de GYSTE</h2><p>No se pudo cargar. Inténtalo de nuevo.</p></section>';return;}
 host.innerHTML=panelHTML(data);const again=()=>mountPanel(host,{db,active,say});
 host.querySelectorAll("[data-gmod]").forEach(b=>b.onclick=async()=>{
  const d=b.dataset,a=d.gmod;let call,msg;
  if(a==="yes"){call=["gyste_mod_decide_v1",{p_kind:d.kind,p_id:d.id,p_approve:true,p_note:""}];msg="Publicado.";}
  else if(a==="no"){const r=await dialog({title:"No publicar",body:"La persona verá este motivo.",area:"Motivo",ok:"No publicar",cancel:"Cancelar"});if(!r)return;call=["gyste_mod_decide_v1",{p_kind:d.kind,p_id:d.id,p_approve:false,p_note:r.text||"Incumple las normas de convivencia"}];msg="No se publica. Se le ha indicado el motivo.";}
  else if(a==="trust"){call=["gyste_mod_member_v1",{p_user:d.user,p_state:"aprobado",p_reason:""}];msg=(d.name||"La persona")+" ya puede publicar.";}
  else if(a==="ban"){const r=await dialog({title:"Expulsar a "+(d.name||"esta persona"),body:"No podrá publicar ni escribir y nadie verá su perfil. Verá el motivo y podrá reclamar. Se puede deshacer.",area:"Motivo",ok:"Expulsar",cancel:"Cancelar"});if(!r)return;call=["gyste_mod_member_v1",{p_user:d.user,p_state:"suspendido",p_reason:r.text||"Ataques u ofensas a otras personas"}];msg="Cuenta expulsada.";}
  else if(a==="close"){call=["gyste_mod_close_v1",{p_what:d.what,p_id:d.id}];msg="Cerrado.";}
  else return;
  b.disabled=true;const x=await db.rpc(...call);if(!active())return;
  if(x.error||!["ok","gone"].includes(x.data)){b.disabled=false;say("No se pudo guardar. Inténtalo de nuevo.",true);return;}
  say(msg);await again();
 });
}
