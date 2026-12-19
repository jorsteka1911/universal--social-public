import test from "node:test";
import assert from "node:assert/strict";
import {readFile,stat} from "node:fs/promises";
const read=f=>readFile(new URL("../"+f,import.meta.url),"utf8");
test("manifest has PNG 192/512 and maskable icons that exist",async()=>{
 const m=JSON.parse(await read("gyste.webmanifest"));
 for(const [size,purpose] of [["192x192","any"],["512x512","any"],["512x512","maskable"]]){
  const i=m.icons.find(x=>x.sizes===size&&x.type==="image/png"&&x.purpose===purpose);assert.ok(i,size+purpose);
  const buf=await readFile(new URL(".."+i.src,import.meta.url));
  assert.equal(buf.readUInt32BE(16),Number(size.split("x")[0]));
 }
 assert.ok(m.icons.some(i=>i.src==="/gyste-icon-512.svg"),"SVG icons kept");
});
test("privacy page documents push, calls, commerce/ECB, admin stats and Android",async()=>{
 const h=await read("privacidad.html");
 for(const s of ["10. Notificaciones","11. Llamadas","12. Comercio, precios y monedas","Banco Central Europeo","13. Estadísticas de administración","no muestra correos","14. Aplicación Android","9. Uso responsable"])assert.ok(h.includes(s),s);
});
test("secreto.html is offline-only with strict CSP and no external resources",async()=>{
 const h=await read("secreto.html");
 assert.match(h,/connect-src 'none'/);assert.match(h,/crypto\.getRandomValues/);
 assert.doesNotMatch(h,/https?:\/\/(?!www\.w3)/);assert.doesNotMatch(h,/localStorage|fetch\(/);
});
test("DB proposals are additive only",async()=>{
 for(const f of ["supabase/migrations/20261219120000_gyste_admin_overview_v2.sql","supabase/migrations/20261219121000_gyste_advisors_search_path.sql"]){
  const s=(await read(f)).split("\n").filter(l=>!l.trim().startsWith("--")).join("\n");
  assert.doesNotMatch(s,/\b(drop|truncate|delete)\b/i,f);
 }
});
