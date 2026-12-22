// GYSTE r208 · Registro de pruebas de moderación (solo moderadores; lo comprueba el servidor).
// Muestra las últimas anotaciones, verifica la cadena de huellas y descarga todas las pruebas en un archivo.
// No da acceso a conversaciones privadas: solo a lo que se ha denunciado u ocultado.
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const ACTIONS={denuncia_recibida:"Denuncia recibida",denuncia_reviewed:"Denuncia revisada",denuncia_resolved:"Denuncia resuelta",denuncia_pending:"Denuncia reabierta",publicacion_ocultada:"Publicación ocultada",publicacion_restaurada:"Publicación restaurada",ocultacion_retirada_por_sistema:"Ocultación retirada por el sistema"};
export const actionLabel=a=>ACTIONS[a]||String(a||"Acción");
export function fmtDate(iso){const t=Date.parse(iso||"");if(!Number.isFinite(t))return "—";const d=new Date(t),p=n=>String(n).padStart(2,"0");return `${p(d.getDate())}/${p(d.getMonth()+1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;}
const short=h=>String(h||"").slice(0,10);
export function rowsHTML(rows){
 const list=Array.isArray(rows)?rows:[];
 if(!list.length)return '<p class="muted">Todavía no hay anotaciones. Cada denuncia y cada decisión se anotará aquí sola.</p>';
 return `<ol class="gyste-pruebas-list">${list.map(r=>{const ev=r.evidence&&typeof r.evidence==="object"?r.evidence:null;const txt=ev?.content?String(ev.content).slice(0,140):"";return `<li><b>#${esc(r.seq)} · ${esc(actionLabel(r.action))}</b> <small>${esc(fmtDate(r.at))}</small>${r.detail?.motivo?`<small>Motivo: ${esc(r.detail.motivo)}</small>`:""}${txt?`<small>Prueba guardada: «${esc(txt)}${String(ev.content).length>140?"…":""}»</small>`:ev===null?'<small>Sin copia (la publicación ya no existía)</small>':""}<small class="gyste-pruebas-hash">Huella ${esc(short(r.hash))}…</small></li>`;}).join("")}</ol>`;
}
export function verifyText(v){
 if(!v||typeof v!=="object")return "No se pudo verificar. Inténtalo de nuevo.";
 if(v.ok===true)return `✅ Verificado: ${Number(v.lineas)||0} anotaciones intactas. Nadie ha cambiado ni borrado nada.`;
 if(v.ok===false)return `⚠️ ALERTA: la anotación #${esc(v.rota_en)} no coincide con su huella. Alguien ha manipulado el registro.`;
 return "No se pudo verificar. Inténtalo de nuevo.";
}
export const SECTION=`<section class="panel" id="gyste-pruebas"><h2>🧾 Registro de pruebas</h2><p class="muted">Cada denuncia, cada decisión y cada publicación ocultada queda anotada sola, con fecha, quién la tomó y una copia de lo denunciado. Cada anotación lleva una huella encadenada con la anterior: nadie (ni tú) puede cambiarla ni borrarla sin que se note. Sirve como prueba si algún día alguien reclama.</p><div class="actions"><button type="button" class="secondary" data-pruebas-verify>Verificar que nada se ha cambiado</button><button type="button" class="secondary" data-pruebas-download>Descargar todas las pruebas</button></div><p role="status" aria-live="polite" data-pruebas-status></p><div data-pruebas-list><p class="muted">Cargando el registro…</p></div></section>`;
export const STYLE=`.gyste-pruebas-list{padding-left:20px}.gyste-pruebas-list li{margin:0 0 10px}.gyste-pruebas-list small{display:block;opacity:.8;overflow-wrap:anywhere}.gyste-pruebas-hash{font-family:monospace;opacity:.6!important}`;
async function fetchAll(db){const out=[];for(let from=0;from<200000;from+=1000){const r=await db.from("gyste_moderation_log").select("*").order("seq",{ascending:true}).range(from,from+999);if(r.error)throw r.error;out.push(...(r.data||[]));if(!r.data||r.data.length<1000)break;}return out;}
export async function mount({db,host,doc=globalThis.document,valid=()=>true,download}){
 if(!host||!db)return;
 if(doc&&!doc.getElementById("gyste-pruebas-style")){const s=doc.createElement("style");s.id="gyste-pruebas-style";s.textContent=STYLE;doc.head.appendChild(s);}
 host.insertAdjacentHTML("beforeend",SECTION);
 const sec=host.querySelector("#gyste-pruebas"),list=sec.querySelector("[data-pruebas-list]"),status=sec.querySelector("[data-pruebas-status]");
 const r=await db.from("gyste_moderation_log").select("seq,at,action,detail,evidence,hash").order("seq",{ascending:false}).limit(30);
 if(!valid())return;
 list.innerHTML=r.error?'<p class="muted">El registro de pruebas todavía no está activado en el servidor.</p>':rowsHTML(r.data);
 sec.querySelector("[data-pruebas-verify]").onclick=async e=>{const b=e.currentTarget;b.disabled=true;status.textContent="Comprobando todas las huellas…";try{const v=await db.rpc("gyste_moderation_log_verify_v1");status.textContent=v.error?"No se pudo verificar. Inténtalo de nuevo.":verifyText(v.data);}catch{status.textContent="No se pudo verificar. Inténtalo de nuevo.";}finally{b.disabled=false;}};
 sec.querySelector("[data-pruebas-download]").onclick=async e=>{const b=e.currentTarget;b.disabled=true;status.textContent="Preparando el archivo…";try{const rows=await fetchAll(db);const v=await db.rpc("gyste_moderation_log_verify_v1");const file={gyste:"Registro de pruebas de moderación",generado:new Date().toISOString(),verificacion:v.data||null,formula_huella:"sha256(huella_anterior|fecha_UTC|actor|accion|tipo|objetivo|denuncia|detalle|prueba)",anotaciones:rows};const text=JSON.stringify(file,null,2);(download||defaultDownload)(text,`gyste-pruebas-${new Date().toISOString().slice(0,10)}.json`,doc);status.textContent=`Archivo descargado: ${rows.length} anotaciones. Guárdalo en un lugar seguro.`;}catch{status.textContent="No se pudo preparar el archivo. Inténtalo de nuevo.";}finally{b.disabled=false;}};
}
function defaultDownload(text,name,doc){const blob=new Blob([text],{type:"application/json"});const a=doc.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;doc.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);}
