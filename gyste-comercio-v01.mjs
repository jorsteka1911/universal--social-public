// GYSTE · Comercio (r162): catálogos de negocios aprobados y etiquetas de productos en publicaciones.
// Tablas: gyste_products y gyste_post_tags (migración B1). La seguridad real la ponen las reglas RLS de
// Supabase; aquí se repite la validación para que la app nunca muestre ni abra nada peligroso.
// Ahorro de datos: solo texto (sin imágenes de producto), columnas mínimas, consultas por lotes,
// catálogos que se cargan al pulsar y memoria temporal para no repetir consultas.

import * as M from "./gyste-moneda-v01.mjs?v=20261219-catalog-price";
export {M as moneda};
let fxState={fx:null,stale:true},prefCurrency=M.DEFAULT_CURRENCY;
export async function ensureFx(meId,storage=globalThis.localStorage){prefCurrency=M.getPreference(storage,meId);try{fxState=await M.loadFx({storage});}catch{}return fxState;}
export function setFxState(state,pref){fxState=state||{fx:null,stale:true};prefCurrency=M.isCurrency(pref)?pref:M.DEFAULT_CURRENCY;}
export function productPrice(p){
 if(!p)return null;
 if(Number.isSafeInteger(p.price_minor)&&M.isCurrency(p.price_currency))return {minor:p.price_minor,currency:p.price_currency};
 return M.parsePriceText(p.price_text);
}
export const PRODUCT_COLUMNS="id,business_id,owner_id,title,price_text,contact_kind,contact_value,active,created_at";
export const TAG_COLUMNS="post_id,product_id,owner_id,media_index,x,y,hidden";
export const BUSINESS_COLUMNS="id,owner_id,name,category,city";
export const CONTACT_KINDS={mensaje_gyste:"Mensaje en GYSTE",whatsapp:"WhatsApp",telefono:"Llamada telefónica",enlace:"Enlace web (https)"};
export const CONTACT_ICONS={mensaje_gyste:"💬",whatsapp:"🟢",telefono:"📞",enlace:"🔗"};
export const MAX_CATALOG=50,MAX_TAGS_QUERY=200,PRODUCT_TTL=5*60e3,TAG_TTL=3*60e3;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid=v=>typeof v==="string"&&UUID.test(v);

export function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

// Texto limpio: sin caracteres de control ni direccionales invisibles, espacios normalizados, longitud por caracteres reales.
export function cleanText(v,max){
 const s=String(v??"").replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g," ").replace(/\s+/g," ").trim();
 const chars=Array.from(s);return chars.length>max?chars.slice(0,max).join(""):s;
}

// Teléfono / WhatsApp: solo dígitos, 7 a 15 (formato internacional E.164). Devuelve "+5355555555".
export function normalizePhone(v){
 const raw=String(v??"").trim();if(!raw||raw.length>30||/[^\d\s()+.\-]/.test(raw))return null;
 const digits=raw.replace(/\D/g,"");return digits.length>=7&&digits.length<=15?"+"+digits:null;
}

// Enlace web: solo https, sin usuario/contraseña incrustados, sin espacios ni comillas, con dominio real.
// Así se descartan javascript:, data:, vbscript:, file:, http: y trucos como https://banco@estafa.com.
export function safeHttpsUrl(v){
 const s=String(v??"").trim();
 if(!s||s.length>200||/[\s<>"'`\\\u0000-\u001f\u007f]/.test(s))return null;
 let u;try{u=new URL(s);}catch{return null;}
 if(u.protocol!=="https:"||u.username||u.password||u.port&&u.port!=="443")return null;
 const host=u.hostname;if(!host||!host.includes(".")||host.startsWith(".")||host.endsWith(".")||host.length>100)return null;
 return u.href.length<=200?u.href:null;
}

// Valida lo que el dueño escribe en el formulario. Devuelve solo columnas permitidas por la base de datos.
export function validateProduct(input){
 const title=cleanText(input?.title,80),kind=String(input?.contact_kind||"mensaje_gyste");
 let price=cleanText(input?.price_text,40);
 if(input&&("price_amount" in input)){
  const raw=String(input.price_amount??"").trim(),cur=String(input.price_currency||M.DEFAULT_CURRENCY);
  if(!M.isCurrency(cur))return {ok:false,error:"Elige euros (€) o dólares ($)."};
  if(raw===""){price="";}
  else{const minor=M.toMinor(raw);if(minor===null)return {ok:false,error:"Escribe el precio con números, por ejemplo 12,50."};price=M.formatMinor(minor,cur);}
 }
 if(Array.from(title).length<2)return {ok:false,error:"El nombre del producto necesita al menos 2 letras."};
 if(!Object.hasOwn(CONTACT_KINDS,kind))return {ok:false,error:"Elige una forma de contacto válida."};
 let contact=null;
 if(kind==="whatsapp"||kind==="telefono"){contact=normalizePhone(input?.contact_value);if(!contact)return {ok:false,error:"Escribe el número con el prefijo del país, por ejemplo +53 5 1234567."};}
 else if(kind==="enlace"){contact=safeHttpsUrl(input?.contact_value);if(!contact)return {ok:false,error:"El enlace debe empezar por https:// y ser una dirección web válida."};}
 const row={title,price_text:price||null,contact_kind:kind,contact_value:contact,active:input?.active!==false};
 if(isUuid(input?.business_id))row.business_id=input.business_id;
 return {ok:true,row};
}

// Limpia una fila que llega de la base de datos. Nunca se confía en ella para construir enlaces.
export function cleanProduct(r){
 if(!r||!isUuid(r.id)||!isUuid(r.business_id))return null;
 const kind=Object.hasOwn(CONTACT_KINDS,r.contact_kind)?r.contact_kind:"mensaje_gyste";
 return {id:r.id,business_id:r.business_id,owner_id:isUuid(r.owner_id)?r.owner_id:null,title:cleanText(r.title,80)||"Producto",price_text:cleanText(r.price_text,40),...(Number.isSafeInteger(r.price_minor)&&r.price_minor>=0&&M.isCurrency(r.price_currency)?{price_minor:r.price_minor,price_currency:r.price_currency}:{}),contact_kind:kind,contact_value:typeof r.contact_value==="string"?r.contact_value.slice(0,200):"",active:r.active===true,created_at:r.created_at||null};
}

// Qué hace el botón «Contactar». Se recalcula al mostrarlo: si alguien guardó un valor raro saltándose la app, no se abre.
export function contactAction(p){
 if(!p)return null;const msg=encodeURIComponent("Hola, me interesa «"+cleanText(p.title,80)+"», lo vi en GYSTE.");
 if(p.contact_kind==="whatsapp"){const n=normalizePhone(p.contact_value);return n?{type:"link",href:"https://wa.me/"+n.slice(1)+"?text="+msg,label:"Escribir por WhatsApp",external:true,host:"wa.me"}:null;}
 if(p.contact_kind==="telefono"){const n=normalizePhone(p.contact_value);return n?{type:"link",href:"tel:"+n,label:"Llamar al "+n,external:false,host:""}:null;}
 if(p.contact_kind==="enlace"){const h=safeHttpsUrl(p.contact_value);return h?{type:"link",href:h,label:"Abrir la web del negocio",external:true,host:new URL(h).hostname}:null;}
 return p.owner_id?{type:"chat",ownerId:p.owner_id,label:"Escribir al negocio en GYSTE"}:null;
}

const num01=v=>v===null||v===undefined||v===""?null:Number.isFinite(+v)&&+v>=0&&+v<=1?Math.round(+v*1000)/1000:null;
export function groupTags(rows){
 const map=new Map();
 for(const t of rows||[]){
  if(!t||t.hidden===true||!isUuid(t.post_id)||!isUuid(t.product_id))continue;
  const mi=Number.isInteger(+t.media_index)&&+t.media_index>=0&&+t.media_index<=9?+t.media_index:0;
  const list=map.get(t.post_id)||[];if(list.some(x=>x.product_id===t.product_id))continue;
  list.push({post_id:t.post_id,product_id:t.product_id,owner_id:isUuid(t.owner_id)?t.owner_id:null,media_index:mi,x:num01(t.x),y:num01(t.y)});map.set(t.post_id,list);
 }
 return map;
}

export function createCache(ttl,clock=()=>Date.now()){
 const m=new Map();
 return {get(k){const e=m.get(k);if(!e)return undefined;if(clock()-e.at>ttl){m.delete(k);return undefined;}return e.v;},set(k,v){m.set(k,{v,at:clock()});return v;},drop(k){m.delete(k);},clear(){m.clear();},get size(){return m.size;}};
}
export const productCache=createCache(PRODUCT_TTL),businessCache=createCache(PRODUCT_TTL),tagCache=createCache(TAG_TTL),myCache=createCache(10*60e3);
export function forgetAll(){productCache.clear();businessCache.clear();tagCache.clear();myCache.clear();}

// ---------- Consultas (siempre por lotes, solo columnas necesarias) ----------
async function fetchMissing(db,table,cols,ids,cache,clean){
 const want=[...new Set(ids.filter(isUuid))],missing=want.filter(id=>cache.get(id)===undefined);
 for(let i=0;i<missing.length;i+=100){
  const part=missing.slice(i,i+100);const {data,error}=await db.from(table).select(cols).in("id",part);
  if(error)throw error;const found=new Set();
  for(const r of data||[]){const c=clean(r);if(c){cache.set(c.id,c);found.add(c.id);}}
  for(const id of part)if(!found.has(id))cache.set(id,null);// no visible: se recuerda para no volver a pedirlo
 }
 return new Map(want.map(id=>[id,cache.get(id)||null]));
}
const cleanBusiness=r=>r&&isUuid(r.id)?{id:r.id,owner_id:isUuid(r.owner_id)?r.owner_id:null,name:cleanText(r.name,80)||"Negocio",category:String(r.category||"otro"),city:cleanText(r.city,80)}:null;
export const loadProducts=(db,ids)=>fetchMissing(db,"gyste_products",PRODUCT_COLUMNS,ids,productCache,cleanProduct);
export const loadBusinesses=(db,ids)=>fetchMissing(db,"gyste_businesses",BUSINESS_COLUMNS,ids,businessCache,cleanBusiness);

export async function loadTags(db,postIds){
 const want=[...new Set(postIds.filter(isUuid))],missing=want.filter(id=>tagCache.get(id)===undefined);
 for(let i=0;i<missing.length;i+=50){
  const part=missing.slice(i,i+50);
  const {data,error}=await db.from("gyste_post_tags").select(TAG_COLUMNS).in("post_id",part).eq("hidden",false).limit(MAX_TAGS_QUERY);
  if(error)throw error;const g=groupTags(data);for(const id of part)tagCache.set(id,g.get(id)||[]);
 }
 return new Map(want.map(id=>[id,tagCache.get(id)||[]]));
}

export async function loadCatalog(db,businessId,{owner=false}={}){
 if(!isUuid(businessId))return [];
 let q=db.from("gyste_products").select(PRODUCT_COLUMNS).eq("business_id",businessId);
 if(!owner)q=q.eq("active",true);
 const {data,error}=await q.order("created_at",{ascending:false}).limit(MAX_CATALOG);
 if(error)throw error;
 const list=(data||[]).map(cleanProduct).filter(Boolean).filter(p=>owner||p.active);
 list.forEach(p=>productCache.set(p.id,p));return list;
}

export async function loadMyActive(db,meId){
 if(!isUuid(meId))return [];const hit=myCache.get(meId);if(hit)return hit;
 const {data,error}=await db.from("gyste_products").select(PRODUCT_COLUMNS).eq("owner_id",meId).eq("active",true).order("created_at",{ascending:false}).limit(MAX_CATALOG);
 if(error)return [];const list=(data||[]).map(cleanProduct).filter(p=>p&&p.active);return myCache.set(meId,list);
}

// ---------- Plantillas HTML (todo texto pasa por esc) ----------
export function priceInfo(p){const v=M.priceView(productPrice(p),prefCurrency,fxState.fx);return v;}
export function priceHTML(p,{detail=false}={}){
 const v=priceInfo(p);
 if(v)return `<span class="gyste-price">${esc(v.main)}</span>${v.secondary?`<small class="gyste-price-alt">${esc(v.secondary)}</small>`:""}${detail?`<small class="gyste-price-note">${esc(v.note)}${fxState.stale&&fxState.fx?" (último cambio conocido)":""}</small>`:""}`;
 return p?.price_text?`<span class="gyste-price">${esc(p.price_text)}</span>`:`<span class="gyste-price soft">Precio a consultar</span>`;
}
const chipPrice=p=>{const v=priceInfo(p);return v?v.main:p?.price_text||"";};
export function productCardHTML(p,{owner=false}={}){
 if(!p)return "";const k=CONTACT_ICONS[p.contact_kind]||"💬";
 return `<article class="gyste-product${p.active?"":" off"}" data-product-id="${esc(p.id)}"><div class="gyste-product-main"><h4>${esc(p.title)}</h4>${priceHTML(p)}</div><p class="gyste-product-meta"><span aria-hidden="true">${k}</span> ${esc(CONTACT_KINDS[p.contact_kind]||"Contacto")}${p.active?"":" · <b>Oculto</b>"}</p><div class="gyste-product-actions">${owner?`<button type="button" class="secondary" data-com-edit="${esc(p.id)}">✏️ Editar</button><button type="button" class="secondary" data-com-toggle="${esc(p.id)}" aria-pressed="${p.active}">${p.active?"🙈 Ocultar":"👁 Mostrar"}</button>`:`<button type="button" class="primary" data-com-open="${esc(p.id)}">Ver y contactar</button>`}</div></article>`;
}
export function catalogHTML(list,{owner=false,empty="Este negocio todavía no tiene productos publicados."}={}){
 return list?.length?`<div class="gyste-catalog-grid">${list.map(p=>productCardHTML(p,{owner})).join("")}</div>`:`<p class="muted">${esc(empty)}</p>`;
}
export function tagStripHTML(tags,products){
 const chips=(tags||[]).map(t=>({t,p:products.get(t.product_id)})).filter(x=>x.p&&x.p.active);
 if(!chips.length)return "";
 return `<div class="gyste-tag-strip" aria-label="Productos etiquetados"><span class="gyste-tag-title">🛍 En esta publicación</span>${chips.map(({p})=>`<button type="button" class="gyste-tag-chip" data-com-open="${esc(p.id)}"><b>${esc(p.title)}</b>${chipPrice(p)?`<span>${esc(chipPrice(p))}</span>`:""}</button>`).join("")}</div>`;
}

export const STYLE=`.gyste-tag-strip{display:flex;gap:6px;overflow-x:auto;padding:8px 2px;align-items:center;scrollbar-width:thin}
.gyste-tag-title{flex-shrink:0;font-size:12px;color:var(--muted)}
.gyste-tag-chip{flex-shrink:0;display:inline-flex;gap:6px;align-items:center;min-height:38px;border-radius:19px;border:1px solid var(--mint);background:rgba(54,199,178,.12);color:var(--txt);padding:6px 12px;font-size:13px;max-width:240px}
.gyste-tag-chip b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.gyste-tag-chip span{color:var(--mint);font-weight:800;white-space:nowrap}
.gyste-tag-pin{position:absolute;transform:translate(-50%,-50%);width:30px;height:30px;min-height:30px;padding:0;border-radius:50%;border:2px solid #fff;background:rgba(9,24,39,.78);color:#fff;font-size:15px;line-height:1;box-shadow:0 2px 8px rgba(0,0,0,.45);z-index:2}
.gyste-catalog-grid{display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));margin-top:8px}
.gyste-product{border:1px solid var(--line);border-radius:14px;padding:11px;background:rgba(255,255,255,.03);display:flex;flex-direction:column;gap:6px}
.gyste-product.off{opacity:.62;border-style:dashed}
.gyste-product h4{margin:0;font-size:15px;overflow-wrap:anywhere}
.gyste-product-main{display:flex;flex-direction:column;gap:4px}
.gyste-price{align-self:flex-start;background:var(--mint);color:#082b3a;font-weight:900;border-radius:9px;padding:3px 9px;font-size:14px}
.gyste-price-alt{display:block;color:var(--muted);font-size:12px;margin-top:2px}
.gyste-price-note{display:block;color:var(--muted);font-size:11px;margin-top:6px;line-height:1.35}
.gyste-price.soft{background:transparent;color:var(--muted);border:1px dashed var(--line);font-weight:600;font-size:12px}
.gyste-product-meta{margin:0;font-size:12px;color:var(--muted)}
.gyste-product-actions{display:flex;gap:6px;flex-wrap:wrap;margin-top:auto}.gyste-product-actions button{flex:1 1 auto;min-height:40px;font-size:13px;white-space:nowrap;padding:6px 8px}
.gyste-catalog-box{margin-top:10px}
.gyste-catalog-form{display:grid;gap:8px}.gyste-catalog-form .row{display:flex;gap:8px;flex-wrap:wrap}.gyste-catalog-form .row>label{flex:1;min-width:140px}
.gyste-com-dialog{width:min(94vw,460px);max-height:88dvh;overflow:auto;background:var(--panel);color:var(--txt);border:1px solid var(--line);border-radius:18px;padding:16px}
.gyste-com-dialog::backdrop{background:rgba(3,10,18,.72)}
.gyste-com-dialog h3{margin:0 0 6px;overflow-wrap:anywhere}
.gyste-com-dialog .gyste-price{font-size:17px}
.gyste-com-actions{display:grid;gap:8px;margin-top:12px}.gyste-com-actions a,.gyste-com-actions button{min-height:46px;display:flex;align-items:center;justify-content:center;text-decoration:none;border-radius:12px}
.gyste-com-actions a.primary{background:var(--mint);color:#082b3a;font-weight:800}
.gyste-com-note{font-size:12px;color:var(--muted);margin:10px 0 0}
.gyste-tag-picker{margin:10px 0;border-radius:12px;overflow:hidden;background:#000;display:flex;justify-content:center;touch-action:manipulation;cursor:crosshair}
.gyste-tag-inner{position:relative;display:inline-block;line-height:0}
.gyste-tag-picker img{display:block;width:auto;max-width:100%;max-height:52dvh}
.gyste-tag-picker .gyste-tag-pin{pointer-events:none}
.gyste-com-dialog [hidden]{display:none!important}`;
export function injectStyles(doc=globalThis.document){
 if(!doc||doc.getElementById("gyste-comercio-style"))return;const s=doc.createElement("style");s.id="gyste-comercio-style";s.textContent=STYLE;doc.head.appendChild(s);
}

// ---------- Ficha de producto (diálogo) ----------
export function openProductSheet({doc=globalThis.document,product,business,meId,onChat,onHideTag}={}){
 if(!product)return null;injectStyles(doc);
 doc.getElementById("gyste-product-sheet")?.remove();
 const d=doc.createElement("dialog");d.id="gyste-product-sheet";d.className="gyste-com-dialog";d.setAttribute("aria-labelledby","gyste-product-sheet-title");
 const act=contactAction(product),mine=product.owner_id&&product.owner_id===meId;
 d.innerHTML=`<h3 id="gyste-product-sheet-title">${esc(product.title)}</h3>${priceHTML(product,{detail:true})}${business?`<p class="muted" style="margin:8px 0 0">🏪 ${esc(business.name)}${business.city?" · "+esc(business.city):""}</p>`:""}<div class="gyste-com-actions" data-com-actions></div><p class="gyste-com-note">${esc(M.FEE_NOTE)} Acordad la compra directamente y desconfía de quien pida dinero por adelantado o tus contraseñas.</p><div class="gyste-com-actions"><button type="button" class="secondary" data-com-close>Cerrar</button></div>`;
 const box=d.querySelector("[data-com-actions]");
 if(mine){const p=doc.createElement("p");p.className="muted";p.textContent="Es tu producto. Así lo ven los demás.";box.appendChild(p);}
 if(act&&!mine){
  if(act.type==="link"){
   const a=doc.createElement("a");a.className="primary";a.href=act.href;a.textContent=(CONTACT_ICONS[product.contact_kind]||"")+" "+act.label;
   if(act.external){a.target="_blank";a.rel="noopener noreferrer nofollow";}
   box.appendChild(a);
   if(act.external&&act.host){const n=doc.createElement("p");n.className="gyste-com-note";n.textContent="Saldrás de GYSTE hacia "+act.host+".";box.appendChild(n);}
  }else if(typeof onChat==="function"){
   const b=doc.createElement("button");b.type="button";b.className="primary";b.textContent="💬 "+act.label;b.onclick=()=>{d.close();onChat(act.ownerId);};box.appendChild(b);
  }
 }else if(!act&&!mine){const p=doc.createElement("p");p.className="muted";p.textContent="Este producto no tiene un contacto válido.";box.appendChild(p);}
 if(typeof onHideTag==="function"){const h=doc.createElement("button");h.type="button";h.className="secondary";h.textContent="🏷 Quitar la etiqueta de esta publicación";h.onclick=async()=>{h.disabled=true;const ok=await onHideTag();if(ok)d.close();else h.disabled=false;};box.appendChild(h);}
 d.querySelector("[data-com-close]").onclick=()=>d.close();
 d.addEventListener("close",()=>d.remove());
 d.addEventListener("click",e=>{if(e.target===d)d.close();});
 doc.body.appendChild(d);if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","");
 return d;
}

// ---------- Etiquetar un producto en una publicación propia ----------
export function pickerPoint(rect,clientX,clientY){
 if(!rect||!(rect.width>0)||!(rect.height>0))return null;
 const x=(clientX-rect.left)/rect.width,y=(clientY-rect.top)/rect.height;
 if(!(x>=0&&x<=1&&y>=0&&y<=1))return null;return {x:Math.round(x*1000)/1000,y:Math.round(y*1000)/1000};
}
function cardImages(card){return Array.from(card?.querySelectorAll(".media-frame")||[]).map((f,i)=>{const img=f.querySelector("img.media");const src=img?.getAttribute("src")||img?.dataset?.photoSrc||"";return src?{index:i,src}:null;}).filter(Boolean);}

export async function saveTag(db,{postId,productId,mediaIndex=0,x=null,y=null}){
 if(!isUuid(postId)||!isUuid(productId))return {ok:false,error:"Datos no válidos."};
 const row={post_id:postId,product_id:productId,media_index:Number.isInteger(mediaIndex)&&mediaIndex>=0&&mediaIndex<=9?mediaIndex:0,x:num01(x),y:num01(y)};
 let {error}=await db.from("gyste_post_tags").insert(row);
 if(error&&String(error.code)==="23505"){// ya estaba etiquetado (quizá oculto): se vuelve a mostrar en la nueva posición
  ({error}=await db.from("gyste_post_tags").update({hidden:false,media_index:row.media_index,x:row.x,y:row.y}).eq("post_id",postId).eq("product_id",productId));
 }
 tagCache.drop(postId);
 return error?{ok:false,error:"No se pudo guardar la etiqueta."}:{ok:true};
}
export async function hideTag(db,postId,productId){
 if(!isUuid(postId)||!isUuid(productId))return false;
 const {data,error}=await db.from("gyste_post_tags").update({hidden:true}).eq("post_id",postId).eq("product_id",productId).select("post_id");
 tagCache.drop(postId);return !error&&Array.isArray(data)&&data.length===1;
}

export async function openTagDialog({doc=globalThis.document,db,meId,postId,card,say=()=>{},onDone}={}){
 injectStyles(doc);const mine=await loadMyActive(db,meId);
 if(!mine.length){say("Primero añade productos a tu catálogo en Negocios.",true);return null;}
 doc.getElementById("gyste-tag-dialog")?.remove();
 const imgs=cardImages(card);let point=null,index=imgs[0]?.index??0;
 const d=doc.createElement("dialog");d.id="gyste-tag-dialog";d.className="gyste-com-dialog";d.setAttribute("aria-labelledby","gyste-tag-title");
 d.innerHTML=`<h3 id="gyste-tag-title">🛍 Etiquetar producto</h3><label>Producto<select class="field" data-tag-product>${mine.map(p=>`<option value="${esc(p.id)}">${esc(p.title)}${chipPrice(p)?" · "+esc(chipPrice(p)):""}</option>`).join("")}</select></label>${imgs.length>1?`<label>Foto<select class="field" data-tag-photo>${imgs.map((m,i)=>`<option value="${m.index}">Foto ${i+1}</option>`).join("")}</select></label>`:""}${imgs.length?`<p class="muted" style="margin:8px 0 0">Toca la foto donde aparece el producto (opcional).</p><div class="gyste-tag-picker" data-tag-picker><span class="gyste-tag-inner"><img alt="Foto de tu publicación" decoding="async"><span class="gyste-tag-pin" data-tag-marker hidden>🛍</span></span></div>`:`<p class="muted">Tu publicación no tiene fotos: el producto aparecerá debajo del texto.</p>`}<p role="status" class="muted" data-tag-status></p><div class="gyste-com-actions"><button type="button" class="primary" data-tag-save>Guardar etiqueta</button><button type="button" class="secondary" data-tag-cancel>Cancelar</button></div>`;
 const img=d.querySelector("[data-tag-picker] img"),marker=d.querySelector("[data-tag-marker]"),status=d.querySelector("[data-tag-status]");
 const showImg=()=>{if(!img)return;const m=imgs.find(x=>x.index===index)||imgs[0];img.src=m.src;point=null;marker.hidden=true;};
 showImg();
 d.querySelector("[data-tag-photo]")?.addEventListener("change",e=>{index=+e.target.value;showImg();});
 d.querySelector("[data-tag-picker]")?.addEventListener("click",e=>{const pt=pickerPoint(img.getBoundingClientRect(),e.clientX,e.clientY);if(!pt)return;point=pt;marker.hidden=false;marker.style.left=pt.x*100+"%";marker.style.top=pt.y*100+"%";status.textContent="Posición marcada.";});
 d.querySelector("[data-tag-cancel]").onclick=()=>d.close();
 d.querySelector("[data-tag-save]").onclick=async e=>{
  const b=e.currentTarget;if(b.disabled)return;b.disabled=true;status.textContent="Guardando…";
  const r=await saveTag(db,{postId,productId:d.querySelector("[data-tag-product]").value,mediaIndex:imgs.length?index:0,x:point?.x??null,y:point?.y??null});
  if(r.ok){status.textContent="Etiqueta guardada.";say("Producto etiquetado.");d.close();onDone?.();}else{status.textContent=r.error;b.disabled=false;}
 };
 d.addEventListener("close",()=>d.remove());
 doc.body.appendChild(d);if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","");
 return d;
}

// ---------- Etiquetas en las tarjetas de publicaciones ----------
export async function hydrateTags({root,db,meId,onChat,say=()=>{},doc=globalThis.document}={}){
 if(!root||!db||!isUuid(meId))return 0;
 if(!root.querySelector("article[data-post-card]:not([data-gyste-tags])"))return 0;
 await ensureFx(meId);
 const cards=Array.from(root.querySelectorAll("article[data-post-card]")).filter(c=>c.dataset.gysteTags!=="1");
 if(!cards.length)return 0;injectStyles(doc);
 cards.forEach(c=>c.dataset.gysteTags="1");
 const src=c=>{const s=c.dataset.postSource||c.dataset.postCard;return isUuid(s)?s:null;};
 const ids=cards.map(src).filter(Boolean);
 let tags,mine=[];
 try{[tags,mine]=await Promise.all([loadTags(db,ids),loadMyActive(db,meId)]);}catch{cards.forEach(c=>delete c.dataset.gysteTags);return 0;}
 const productIds=[...new Set([...tags.values()].flat().map(t=>t.product_id))];
 let products=new Map(),businesses=new Map();
 try{products=productIds.length?await loadProducts(db,productIds):new Map();
  const bids=[...new Set([...products.values()].filter(Boolean).map(p=>p.business_id))];
  businesses=bids.length?await loadBusinesses(db,bids):new Map();}catch{}
 let shown=0;
 for(const card of cards){
  if(!card.isConnected)continue;
  card.querySelectorAll(".gyste-tag-strip,.gyste-tag-pin,[data-com-tag-menu]").forEach(n=>n.remove());
  const id=src(card),list=tags.get(id)||[],html=tagStripHTML(list,products);
  if(html){
   shown++;const anchor=card.querySelector(".media-gallery")||card.querySelector(".bodytext");
   if(anchor)anchor.insertAdjacentHTML("afterend",html);
   const frames=card.querySelectorAll(".media-gallery .media-frame");
   for(const t of list){const p=products.get(t.product_id);if(!p?.active||t.x===null||t.y===null)continue;const f=frames[t.media_index];if(!f)continue;
    f.insertAdjacentHTML("beforeend",`<button type="button" class="gyste-tag-pin" data-com-open="${esc(p.id)}" style="left:${t.x*100}%;top:${t.y*100}%" aria-label="${esc("Producto: "+p.title)}">🛍</button>`);}
  }
  const ownPost=!!card.querySelector("[data-deletepost]")&&!card.querySelector(".repost-label");
  if(ownPost&&mine.length){const items=card.querySelector(".post-menu-items");if(items)items.insertAdjacentHTML("afterbegin",`<button type="button" data-com-tag-menu="${esc(id)}">🛍 Etiquetar producto</button>`);}
  card.querySelectorAll("[data-com-open]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();const p=products.get(b.dataset.comOpen);if(!p)return;
   const tag=list.find(t=>t.product_id===p.id),canHide=ownPost&&tag&&tag.owner_id===meId;
   openProductSheet({doc,product:p,business:businesses.get(p.business_id)||null,meId,onChat,onHideTag:canHide?async()=>{const ok=await hideTag(db,id,p.id);say(ok?"Etiqueta quitada.":"No se pudo quitar la etiqueta.",!ok);if(ok){delete card.dataset.gysteTags;hydrateTags({root:card.parentElement||root,db,meId,onChat,say,doc});}return ok;}:null});});
  card.querySelectorAll("[data-com-tag-menu]").forEach(b=>b.onclick=()=>{b.closest("details")?.removeAttribute("open");openTagDialog({doc,db,meId,postId:id,card,say,onDone:()=>{delete card.dataset.gysteTags;hydrateTags({root:card.parentElement||root,db,meId,onChat,say,doc});}});});
 }
 return shown;
}

// ---------- Catálogo del dueño (en Negocios) ----------
export async function renderOwnerCatalog({host,db,meId,business,say=()=>{},valid=()=>true,doc=globalThis.document}={}){
 if(!host)return;injectStyles(doc);await ensureFx(meId);
 if(!business?.id){host.innerHTML=`<h2>🛍 Mi catálogo</h2><p class="muted">Crea tu ficha comercial y, cuando esté aprobada, podrás publicar productos con precio y etiquetarlos en tus fotos.</p>`;return;}
 if(business.status!=="approved"){host.innerHTML=`<h2>🛍 Mi catálogo</h2><p class="muted">Tu catálogo se activará cuando tu ficha esté <b>aprobada</b>. Ahora está: <b>${esc({draft:"borrador",pending:"en revisión",rejected:"rechazada"}[business.status]||"sin revisar")}</b>.</p>`;return;}
 host.innerHTML=`<h2>🛍 Mi catálogo</h2><p class="muted">Solo texto: carga rápido incluso con poca cobertura. Los productos ocultos no los ve nadie más. Si editas tu ficha, vuelve a revisión y el catálogo se oculta mientras tanto.</p><form class="gyste-catalog-form" data-com-form><input type="hidden" data-com-id><label>Producto o servicio<input class="field" data-com-title required minlength="2" maxlength="80" placeholder="Ej.: Pulsera de semillas"></label><div class="row"><label>Precio (opcional)<input class="field" data-com-price maxlength="12" inputmode="decimal" placeholder="Ej.: 12,50"></label><label>Moneda<select class="field" data-com-currency>${Object.values(M.CURRENCIES).map(c=>`<option value="${c.code}"${c.code===M.DEFAULT_CURRENCY?" selected":""}>${esc(c.symbol+" "+c.name)}</option>`).join("")}</select></label></div><div data-com-legacy-wrap hidden><p class="muted" data-com-legacy></p><label><input type="checkbox" data-com-remove> Quitar el precio anterior</label></div><p class="muted" style="margin:0;font-size:12px">Los clientes verán también el equivalente en la otra moneda con el cambio oficial del BCE. ${esc(M.FEE_NOTE)}</p><div class="row"><label>Contacto<select class="field" data-com-kind>${Object.entries(CONTACT_KINDS).map(([k,l])=>`<option value="${k}">${esc(l)}</option>`).join("")}</select></label></div><label data-com-value-wrap hidden><span data-com-value-label>Número</span><input class="field" data-com-value maxlength="200" autocomplete="off" inputmode="tel"></label><div class="row"><button class="primary" data-com-save>Añadir producto</button><button type="button" class="secondary" data-com-cancel hidden>Cancelar edición</button></div><p role="status" class="muted" data-com-status></p></form><p class="muted" data-com-count></p><div data-com-list></div>`;
 const form=host.querySelector("[data-com-form]"),kind=form.querySelector("[data-com-kind]"),wrap=form.querySelector("[data-com-value-wrap]"),val=form.querySelector("[data-com-value]"),lab=form.querySelector("[data-com-value-label]"),status=form.querySelector("[data-com-status]"),save=form.querySelector("[data-com-save]"),cancel=form.querySelector("[data-com-cancel]"),idf=form.querySelector("[data-com-id]");
 const syncKind=()=>{const k=kind.value;wrap.hidden=k==="mensaje_gyste";lab.textContent=k==="enlace"?"Dirección web (https://…)":"Número con prefijo del país";val.inputMode=k==="enlace"?"url":"tel";val.placeholder=k==="enlace"?"https://minegocio.com":"+53 5 1234567";};
 kind.onchange=syncKind;syncKind();
 let list=[],initialPrice=null;
 const amount=form.querySelector("[data-com-price]"),currency=form.querySelector("[data-com-currency]"),legacyWrap=form.querySelector("[data-com-legacy-wrap]"),legacy=form.querySelector("[data-com-legacy]"),remove=form.querySelector("[data-com-remove]");
 const syncPrice=()=>{amount.disabled=remove.checked;currency.disabled=remove.checked;};
 remove.onchange=syncPrice;
 const reset=()=>{form.reset();idf.value="";initialPrice=null;legacyWrap.hidden=true;legacy.textContent="";syncPrice();save.textContent="Añadir producto";cancel.hidden=true;syncKind();};
 const draw=()=>{if(!valid())return;host.querySelector("[data-com-count]").textContent=list.length+" de "+MAX_CATALOG+" productos";host.querySelector("[data-com-list]").innerHTML=catalogHTML(list,{owner:true,empty:"Aún no has añadido productos."});
  host.querySelectorAll("[data-com-edit]").forEach(b=>b.onclick=()=>{const p=list.find(x=>x.id===b.dataset.comEdit);if(!p)return;idf.value=p.id;form.querySelector("[data-com-title]").value=p.title;{const pr=productPrice(p);amount.value=pr?(pr.minor/100).toFixed(2).replace(".",","):"";currency.value=pr?pr.currency:M.DEFAULT_CURRENCY;const legacyPrice=!pr&&Boolean(p.price_text);initialPrice={id:p.id,amount:amount.value,currency:currency.value,legacy:legacyPrice};legacyWrap.hidden=!legacyPrice;legacy.textContent=legacyPrice?"Precio anterior: "+p.price_text+". Si no escribes uno nuevo, se conserva.":"";remove.checked=false;syncPrice();}kind.value=p.contact_kind;syncKind();val.value=p.contact_kind==="mensaje_gyste"?"":p.contact_value||"";save.textContent="Guardar cambios";cancel.hidden=false;form.scrollIntoView({block:"start"});});
  host.querySelectorAll("[data-com-toggle]").forEach(b=>b.onclick=async()=>{const p=list.find(x=>x.id===b.dataset.comToggle);if(!p||b.disabled)return;b.disabled=true;
   const {data,error}=await db.from("gyste_products").update({active:!p.active}).eq("id",p.id).eq("owner_id",meId).select(PRODUCT_COLUMNS).single();
   if(error||!data){b.disabled=false;say("No se pudo cambiar la visibilidad.",true);return;}
   const c=cleanProduct(data);list=list.map(x=>x.id===c.id?c:x);productCache.set(c.id,c);myCache.drop(meId);tagCache.clear();say(c.active?"Producto visible.":"Producto oculto para los demás.");draw();});
 };
 const load=async()=>{try{list=await loadCatalog(db,business.id,{owner:true});}catch{host.querySelector("[data-com-list]").innerHTML='<p class="muted">No se pudo cargar tu catálogo. Revisa tu conexión.</p>';return;}draw();};
 cancel.onclick=reset;
 form.onsubmit=async e=>{e.preventDefault();if(save.disabled||!valid())return;
  const editing=isUuid(idf.value);
  if(!editing&&list.length>=MAX_CATALOG){status.textContent="Has llegado al máximo de "+MAX_CATALOG+" productos. Oculta o edita alguno.";return;}
  const explicitRemove=editing&&initialPrice?.id===idf.value&&initialPrice.legacy&&remove.checked;
  const keepPrice=editing&&initialPrice?.id===idf.value&&!explicitRemove&&(initialPrice.legacy?!amount.value.trim():amount.value===initialPrice.amount&&currency.value===initialPrice.currency);
  const v=validateProduct({business_id:business.id,title:form.querySelector("[data-com-title]").value,...(keepPrice?{}:{price_amount:explicitRemove?"":amount.value,price_currency:currency.value}),contact_kind:kind.value,contact_value:val.value,active:true});
  if(!v.ok){status.textContent=v.error;return;}
  save.disabled=true;form.dataset.busy="true";status.textContent="Guardando…";
  try{
   const {business_id,active,...changes}=v.row;
   if(keepPrice)delete changes.price_text;
   const q=editing?db.from("gyste_products").update(changes).eq("id",idf.value).eq("owner_id",meId):db.from("gyste_products").insert(v.row);
   const {data,error}=await q.select(PRODUCT_COLUMNS).single();
   if(error||!data)throw error||Error("sin confirmar");
   const c=cleanProduct(data);if(!c)throw Error("respuesta no válida");
   list=editing?list.map(x=>x.id===c.id?c:x):[c,...list];productCache.set(c.id,c);myCache.drop(meId);
   status.textContent=editing?"Cambios guardados.":"Producto añadido.";say(status.textContent);reset();draw();
  }catch{status.textContent="No se pudo guardar. Revisa tu conexión y vuelve a intentarlo.";}
  finally{save.disabled=false;form.dataset.busy="false";}
 };
 await load();
}

// ---------- Catálogo público de una ficha (se carga solo al pulsar) ----------
export async function toggleListingCatalog({button,db,meId,onChat,doc=globalThis.document}={}){
 const id=button?.dataset?.businessCatalog;if(!isUuid(id))return;injectStyles(doc);await ensureFx(meId);
 const box=button.parentElement?.querySelector(".gyste-catalog-box");if(!box)return;
 if(!box.hidden){box.hidden=true;button.setAttribute("aria-expanded","false");button.textContent="🛍 Ver catálogo";return;}
 box.hidden=false;button.setAttribute("aria-expanded","true");button.textContent="🛍 Ocultar catálogo";box.innerHTML='<p class="muted">Cargando catálogo…</p>';
 try{
  const [list,biz]=await Promise.all([loadCatalog(db,id),loadBusinesses(db,[id])]);
  box.innerHTML=catalogHTML(list);
  box.querySelectorAll("[data-com-open]").forEach(b=>b.onclick=()=>{const p=list.find(x=>x.id===b.dataset.comOpen);if(p)openProductSheet({doc,product:p,business:biz.get(id),meId,onChat});});
 }catch{box.innerHTML='<p class="muted">No se pudo cargar el catálogo. Revisa tu conexión.</p>';}
}
