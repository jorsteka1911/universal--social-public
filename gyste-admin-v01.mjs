// GYSTE r166: panel de administrador v2 (solo moderadores; lo comprueba el servidor).
// Sin correos, IP, dispositivos ni ubicación: solo lo que devuelve gyste_admin_account_overview_v2.
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const n=v=>{const x=Number(v);return Number.isFinite(x)&&x>=0?Math.floor(x):0;};
const pct=(a,b)=>b>0?Math.round(a*100/b):0;
export function relTime(iso,now=Date.now()){
 if(!iso)return "Sin actividad registrada";
 const t=Date.parse(iso);if(!Number.isFinite(t))return "Sin actividad registrada";
 const h=Math.max(0,Math.round((now-t)/3600000));
 if(h<1)return "En la última hora";if(h<24)return `Hace ${h} h`;
 const d=Math.round(h/24);return d===1?"Hace 1 día":`Hace ${d} días`;
}
export function fmtDay(d){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d||""));return m?`${m[3]}/${m[2]}`:"";}
export const STYLE=`.gadm-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px;margin:12px 0}.gadm-kpi{background:rgba(93,225,195,.08);border:1px solid rgba(93,225,195,.25);border-radius:14px;padding:12px}.gadm-kpi b{display:block;font-size:1.6rem;line-height:1.1}.gadm-kpi span{font-size:.85rem;opacity:.85}.gadm-kpi small{display:block;opacity:.7;font-size:.75rem;margin-top:2px}.gadm-chart{display:flex;align-items:flex-end;gap:4px;height:120px;padding:8px 0;border-bottom:1px solid rgba(255,255,255,.15);overflow-x:auto}.gadm-col{flex:1 0 18px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:2px}.gadm-bar{width:100%;max-width:22px;border-radius:4px 4px 0 0;background:#5de1c3;min-height:2px}.gadm-bar.s{background:#7aa7ff}.gadm-col small{font-size:.6rem;opacity:.7;writing-mode:vertical-rl;transform:rotate(180deg)}.gadm-pair{display:flex;gap:2px;align-items:flex-end;height:100%;width:100%;justify-content:center}.gadm-legend{display:flex;gap:14px;font-size:.8rem;opacity:.85;margin:6px 0}.gadm-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;background:#5de1c3;margin-right:4px}.gadm-legend i.s{background:#7aa7ff}.gadm-list{width:100%;border-collapse:collapse;font-size:.9rem}.gadm-list th,.gadm-list td{text-align:left;padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.08);vertical-align:top}.gadm-list td small{display:block;opacity:.7}.gadm-scroll{overflow-x:auto}.gadm-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;background:#556}.gadm-dot.on{background:#5de1c3}.gadm-dot.mid{background:#f2c94c}.gadm-m{display:none}@media(max-width:560px){.gadm-list th:nth-child(4),.gadm-list td:nth-child(4){display:none}.gadm-m{display:block}}.gadm-search{width:100%;box-sizing:border-box;margin:8px 0;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:transparent;color:inherit;font:inherit}`;
export function injectStyles(doc=globalThis.document){if(!doc||doc.getElementById("gadm-style"))return;const s=doc.createElement("style");s.id="gadm-style";s.textContent=STYLE;doc.head.appendChild(s);}
function kpi(value,label,sub=""){return `<div class="gadm-kpi"><b>${n(value)}</b><span>${esc(label)}</span>${sub?`<small>${esc(sub)}</small>`:""}</div>`;}
export function chartHTML(daily){
 const days=Array.isArray(daily)?daily.slice(-14):[];
 if(!days.length)return '<p class="muted">Sin datos diarios.</p>';
 const max=Math.max(1,...days.map(d=>Math.max(n(d.signups),n(d.sessions_started))));
 return `<div class="gadm-legend"><span><i></i>Altas</span><span><i class="s"></i>Inicios de sesión</span></div><div class="gadm-chart" role="img" aria-label="Altas e inicios de sesión de los últimos ${days.length} días">${days.map(d=>`<div class="gadm-col" title="${esc(fmtDay(d.day))}: ${n(d.signups)} altas, ${n(d.sessions_started)} inicios"><div class="gadm-pair"><div class="gadm-bar" style="height:${Math.round(n(d.signups)*100/max)}%"></div><div class="gadm-bar s" style="height:${Math.round(n(d.sessions_started)*100/max)}%"></div></div><small>${esc(fmtDay(d.day))}</small></div>`).join("")}</div>`;
}
export function dotClass(iso,now=Date.now()){const t=Date.parse(iso||"");if(!Number.isFinite(t))return "";const h=(now-t)/3600000;return h<=24?"on":h<=24*7?"mid":"";}
const PROVIDERS={email:"Correo",google:"Google",apple:"Apple",phone:"Teléfono"};
export function peopleHTML(people,now=Date.now()){
 const list=Array.isArray(people)?people:[];
 if(!list.length)return '<p class="muted">No hay cuentas que mostrar.</p>';
 return `<input class="gadm-search" type="search" placeholder="Buscar por usuario o nombre" aria-label="Buscar cuentas" data-gadm-search><div class="gadm-scroll"><table class="gadm-list"><thead><tr><th>Cuenta</th><th>Alta</th><th>Última actividad</th><th>Acceso</th></tr></thead><tbody>${list.map(p=>{const user=p.username?"@"+p.username:"(sin usuario)";const key=(String(p.username||"")+" "+String(p.display_name||"")).toLowerCase();return `<tr data-gadm-row="${esc(key)}"><td><span class="gadm-dot ${dotClass(p.last_activity,now)}"></span>${esc(p.display_name||"Usuario de Gyste")}<small>${esc(user)}</small><small class="gadm-m">${esc(PROVIDERS[p.provider]||p.provider||"—")} · ${n(p.open_sessions)} ses.</small></td><td>${esc(p.joined?String(p.joined).split("-").reverse().join("/"):"—")}</td><td>${esc(relTime(p.last_activity,now))}</td><td>${esc(PROVIDERS[p.provider]||p.provider||"—")}<small>${n(p.open_sessions)} sesión${n(p.open_sessions)===1?"":"es"} abierta${n(p.open_sessions)===1?"":"s"}</small></td></tr>`;}).join("")}</tbody></table></div>`;
}
export function overviewHTML(s,now=Date.now()){
 s=s&&typeof s==="object"?s:{};const total=n(s.accounts);
 const gen=Date.parse(s.generated_at||"");
 return `<section class="panel gadm"><h2>Usuarios y actividad</h2><p class="muted">Solo administradores autorizados. Sin correos, teléfonos, IP, dispositivos ni ubicación. Perfiles de demostración excluidos.${Number.isFinite(gen)?` Datos de ${esc(new Date(gen).toLocaleString("es-ES",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Madrid"}))}.`:""}</p>
<h3>Actividad</h3><div class="gadm-kpis">${kpi(total,"Cuentas registradas")}${kpi(s.active_24h,"Activos hoy (24 h)",pct(n(s.active_24h),total)+" % del total")}${kpi(s.active_7d,"Activos semana (7 d)",pct(n(s.active_7d),total)+" % del total")}${kpi(s.active_30d,"Activos mes (30 d)",pct(n(s.active_30d),total)+" % del total")}${kpi(s.inactive_30d,"Sin actividad en 30 d")}</div>
<h3>Altas y accesos</h3><div class="gadm-kpis">${kpi(s.new_24h,"Altas en 24 h")}${kpi(s.new_7d,"Altas en 7 días")}${kpi(s.new_30d,"Altas en 30 días")}${kpi(s.open_sessions,"Sesiones abiertas")}${kpi(s.pending_deletion,"Bajas pendientes")}</div>
<h3>Últimos 14 días</h3>${chartHTML(s.daily)}
<h3>Cuentas</h3>${peopleHTML(s.people,now)}
<p class="muted">«Última actividad» combina inicio de sesión, renovación de sesión y presencia, redondeada a la hora. Supabase no registra los cierres de sesión: una sesión abierta no significa que la persona esté conectada ahora.</p><button class="secondary" data-tab="moderation">Actualizar estadísticas</button></section>`;
}
export function bindSearch(root){
 const input=root?.querySelector?.("[data-gadm-search]");if(!input)return;
 input.addEventListener("input",()=>{const q=input.value.trim().toLowerCase();for(const tr of root.querySelectorAll("[data-gadm-row]"))tr.hidden=!!q&&!tr.getAttribute("data-gadm-row").includes(q);});
}
export async function loadOverview(db){
 try{const r=await db.rpc("gyste_admin_account_overview_v2");if(r.error||!r.data||r.data.version!==2)return null;return r.data;}catch{return null;}
}
