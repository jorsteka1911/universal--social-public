// r162 · Comercio: validación, enlaces seguros, privacidad de inactivos y cableado en index.html.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as C from "../gyste-comercio-v01.mjs";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const src=readFileSync(new URL("../gyste-comercio-v01.mjs",import.meta.url),"utf8");
const U=n=>`0b1e5700-0000-4000-8000-${String(n).padStart(12,"0")}`;

test("safeHttpsUrl solo acepta https reales y rechaza código o trampas",()=>{
 assert.equal(C.safeHttpsUrl("https://minegocio.com/tienda"),"https://minegocio.com/tienda");
 for(const bad of ["javascript:alert(1)","JaVaScRiPt:alert(1)"," javascript:alert(1)","data:text/html,<script>alert(1)</script>","vbscript:msgbox(1)","file:///etc/passwd","http://minegocio.com","https://banco.com@estafa.com","https://user:pass@x.com","https://localhost","https://x.com/\"><script>","https://x.com/<img>","https://x.com:8443/","https://"+"a".repeat(200)+".com","https://x.com/a b","//x.com",""])
  assert.equal(C.safeHttpsUrl(bad),null,bad);
});

test("normalizePhone: solo dígitos internacionales",()=>{
 assert.equal(C.normalizePhone("+53 5 123-4567"),"+5351234567");
 assert.equal(C.normalizePhone("(53) 5.123.4567"),"+5351234567");
 for(const bad of ["123","+1234567890123456","53abc1234567","javascript:1","tel:+5351234567",""])assert.equal(C.normalizePhone(bad),null,bad);
});

test("validateProduct limpia el texto y devuelve solo columnas permitidas",()=>{
 const v=C.validateProduct({business_id:U(1),title:"  Pulsera\u202e  de\nsemillas ",price_text:"500 CUP",contact_kind:"whatsapp",contact_value:"+53 5 1234567",owner_id:U(9),id:U(8)});
 assert.equal(v.ok,true);
 assert.deepEqual(Object.keys(v.row).sort(),["active","business_id","contact_kind","contact_value","price_text","title"]);
 assert.equal(v.row.title,"Pulsera de semillas");
 assert.equal(v.row.contact_value,"+5351234567");
 assert.equal(C.validateProduct({title:"x"}).ok,false);
 assert.equal(C.validateProduct({title:"Algo",contact_kind:"email"}).ok,false);
 assert.equal(C.validateProduct({title:"Algo",contact_kind:"enlace",contact_value:"javascript:alert(1)"}).ok,false);
 assert.equal(C.validateProduct({title:"Algo",contact_kind:"mensaje_gyste",contact_value:"lo que sea"}).row.contact_value,null);
 assert.equal(Array.from(C.validateProduct({title:"😀".repeat(100)}).row.title).length,80);
});

test("contactAction nunca crea enlaces peligrosos aunque la base de datos traiga basura",()=>{
 const base={id:U(1),business_id:U(2),owner_id:U(3),title:"Café",active:true};
 assert.equal(C.contactAction(C.cleanProduct({...base,contact_kind:"enlace",contact_value:"javascript:alert(document.cookie)"})),null);
 assert.equal(C.contactAction(C.cleanProduct({...base,contact_kind:"whatsapp",contact_value:"javascript:alert(1)"})),null);
 assert.equal(C.contactAction(C.cleanProduct({...base,contact_kind:"telefono",contact_value:"<script>"})),null);
 const wa=C.contactAction(C.cleanProduct({...base,contact_kind:"whatsapp",contact_value:"+5351234567"}));
 assert.match(wa.href,/^https:\/\/wa\.me\/5351234567\?text=/);assert.equal(wa.external,true);
 assert.equal(C.contactAction(C.cleanProduct({...base,contact_kind:"telefono",contact_value:"+5351234567"})).href,"tel:+5351234567");
 const web=C.contactAction(C.cleanProduct({...base,contact_kind:"enlace",contact_value:"https://cafe.cu/menu"}));
 assert.equal(web.host,"cafe.cu");
 assert.deepEqual(C.contactAction(C.cleanProduct({...base,contact_kind:"mensaje_gyste"})),{type:"chat",ownerId:U(3),label:"Escribir al negocio en GYSTE"});
 assert.equal(C.cleanProduct({...base,contact_kind:"otro"}).contact_kind,"mensaje_gyste");
});

test("las plantillas escapan todo el texto del negocio",()=>{
 const p=C.cleanProduct({id:U(1),business_id:U(2),owner_id:U(3),title:'<img src=x onerror=alert(1)>',price_text:'"><script>alert(1)</script>',contact_kind:"mensaje_gyste",active:true});
 const out=C.productCardHTML(p)+C.tagStripHTML([{product_id:U(1)}],new Map([[U(1),p]]));
 assert.doesNotMatch(out,/<img|<script/);assert.match(out,/&lt;img/);
});

test("productos inactivos: no aparecen en las etiquetas ni en el catálogo público",async()=>{
 const on=C.cleanProduct({id:U(1),business_id:U(2),title:"Activo",active:true}),off=C.cleanProduct({id:U(4),business_id:U(2),title:"Inactivo",active:false});
 const strip=C.tagStripHTML([{product_id:U(1)},{product_id:U(4)}],new Map([[U(1),on],[U(4),off]]));
 assert.match(strip,/Activo/);assert.doesNotMatch(strip,/Inactivo/);
 assert.equal(C.tagStripHTML([{product_id:U(4)}],new Map([[U(4),off]])),"");
 // catálogo público: pide active=true y además filtra en el teléfono
 const calls=[];const db={from:t=>{const q={select(c){calls.push(["select",t,c]);return q;},eq(k,v){calls.push(["eq",k,v]);return q;},order(){return q;},limit(){return Promise.resolve({data:[{id:U(1),business_id:U(2),title:"Activo",active:true},{id:U(4),business_id:U(2),title:"Inactivo",active:false}],error:null});}};return q;}};
 C.forgetAll();const list=await C.loadCatalog(db,U(2));
 assert.deepEqual(list.map(p=>p.title),["Activo"]);
 assert.ok(calls.some(c=>c[0]==="eq"&&c[1]==="active"&&c[2]===true));
 const own=await C.loadCatalog(db,U(2),{owner:true});assert.equal(own.length,2);
});

test("groupTags: ignora ocultas, duplicados y coordenadas inválidas",()=>{
 const g=C.groupTags([{post_id:U(1),product_id:U(2),x:0.5,y:2,media_index:1},{post_id:U(1),product_id:U(2)},{post_id:U(1),product_id:U(3),hidden:true},{post_id:"x",product_id:U(2)},{post_id:U(1),product_id:U(4),media_index:42,x:"0.25",y:"0.75"}]);
 assert.deepEqual(g.get(U(1)).map(t=>[t.product_id,t.media_index,t.x,t.y]),[[U(2),1,0.5,null],[U(4),0,0.25,0.75]]);
});

test("pickerPoint calcula la posición dentro de la foto",()=>{
 assert.deepEqual(C.pickerPoint({left:10,top:20,width:200,height:100},110,70),{x:0.5,y:0.5});
 assert.equal(C.pickerPoint({left:0,top:0,width:100,height:100},150,50),null);
 assert.equal(C.pickerPoint({left:0,top:0,width:0,height:100},0,0),null);
});

test("caché: caduca y evita repetir consultas",async()=>{
 let now=0;const c=C.createCache(1000,()=>now);c.set("a",1);assert.equal(c.get("a"),1);now=1001;assert.equal(c.get("a"),undefined);
 C.forgetAll();let n=0;const db={from:()=>{const q={select(){return q;},in(){n++;return Promise.resolve({data:[{id:U(1),business_id:U(2),title:"Uno",active:true}],error:null});}};return q;}};
 await C.loadProducts(db,[U(1),U(5)]);await C.loadProducts(db,[U(1),U(5)]);assert.equal(n,1);
});

test("saveTag: si la etiqueta existía (oculta) la vuelve a mostrar con columnas permitidas",async()=>{
 const ops=[];const db={from:t=>({insert(r){ops.push(["insert",r]);return Promise.resolve({error:{code:"23505"}});},update(r){ops.push(["update",r]);const q={eq(){return q;},then(f){return Promise.resolve({error:null}).then(f);}};return q;}})};
 const r=await C.saveTag(db,{postId:U(1),productId:U(2),mediaIndex:1,x:0.3,y:0.4});
 assert.equal(r.ok,true);assert.deepEqual(Object.keys(ops[0][1]).sort(),["media_index","post_id","product_id","x","y"]);
 assert.deepEqual(Object.keys(ops[1][1]).sort(),["hidden","media_index","x","y"]);assert.equal(ops[1][1].hidden,false);
 assert.equal((await C.saveTag(db,{postId:"x",productId:U(2)})).ok,false);
});

test("el módulo solo lee y escribe sus dos tablas, nunca borra",()=>{
 assert.doesNotMatch(src,/\)\.delete\(|\.rpc\(|\.upsert\(/);
 const tables=[...src.matchAll(/from\("([a-z_]+)"\)/g)].map(m=>m[1]);
 assert.deepEqual([...new Set(tables)].sort(),["gyste_post_tags","gyste_products"]);
 assert.match(src,/fetchMissing\(db,"gyste_businesses",BUSINESS_COLUMNS/);// negocios: solo lectura por lotes
 assert.doesNotMatch(src,/from\("gyste_businesses"\)\.(insert|update)/);
 assert.doesNotMatch(src,/innerHTML\s*=\s*[^;]*\bcontact_value\b/);
 assert.match(src,/a\.rel="noopener noreferrer nofollow"/);
 assert.doesNotMatch(src,/#1877F2/i);
});

test("index.html: carga el módulo r162 bajo demanda y no toca lo existente",()=>{
 assert.match(html,/name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}/);
 assert.match(JSON.parse(readFileSync(new URL("../version.json",import.meta.url),"utf8")).build,/^20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}/);
 assert.match(html,/import\("\/gyste-comercio-v01\.mjs\?v=r16[2-9]"\)/);
 assert.match(html,/bind\("\[data-deletepost\]",b=>deletePost\(b\.dataset\.deletepost,b\)\);\n gysteHydrateComercio\(\);/);
 assert.match(html,/data-post-card="\$\{esc\(target\)\}" data-post-source="\$\{esc\(source\)\}"/);
 assert.match(html,/data-business-catalog="\$\{esc\(x\.id\)\}"/);
 assert.match(html,/id="gyste-catalog-slot"/);
 assert.match(html,/m\.renderOwnerCatalog\(\{host,db,meId:uid,business:p,say,valid\}\)/);
 assert.match(html,/gysteComercioMod\?\.then\(m=>m\?\.forgetAll\(\)\)/);
 // lo anterior sigue ahí
 for(const s of ['bind("[data-react]"','bind("[data-comments]"','id="business-form"','id="business-delete"','data-business-review'])assert.ok(html.includes(s),s);
});
