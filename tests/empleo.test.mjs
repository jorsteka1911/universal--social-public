import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import {compose,parse,privateData,TAG,COUNTRIES,TOPICS,guessCountry} from "../gyste-empleo-v01.mjs";
test("un anuncio se vuelve a leer igual, con y sin sueldo",()=>{
 const a={kind:"ofrezco",title:"Camarero",place:"Huelva",pay:"9 € la hora",more:"Con contrato"};assert.deepEqual(parse(compose(a)),a);
 const b={kind:"busco",title:"Limpieza",place:"Madrid",pay:"",more:""};assert.deepEqual(parse(compose(b)),b);
 assert.equal(parse("Hola "+TAG),null);assert.equal(compose({...b,title:"a\n"+TAG+"\nb"}).split(TAG).length,2);
});
test("avisa si se escapan datos personales y no molesta con sueldos u horarios",()=>{
 for(const x of ["llama al 612 34 56 78","+53 5 123 4567","yo@correo.es","12345678Z","X-1234567-L"])assert.ok(privateData(x),x);
 for(const x of ["9 € la hora","1.200 € al mes","de 9:00 a 14:00","lunes a viernes 8-15","2 años de experiencia"])assert.equal(privateData(x),"",x);
});
test("hay acceso en Inicio y en el menú",()=>{const h=readFileSync(new URL("../index.html",import.meta.url),"utf8");assert.equal((h.match(/data-tab="empleo"/g)||[]).length,3);assert.match(h,/if\(tab==="empleo"\)return empleoView\(\);/);});
test("cada país abre sus páginas: se adivina por la hora del teléfono",()=>{
 for(const [z,c] of [["Europe/Madrid","es"],["America/New_York","us"],["America/Indiana/Knox","us"],["America/Havana","cu"],["America/Mexico_City","mx"],["America/Bogota","co"],["America/Santiago","cl"],["Europe/Rome","eu"],["Asia/Tokyo","otro"],["","otro"]])assert.equal(guessCountry(z),c,z);
 for(const [z,c] of [["Asia/Colombo","lk"],["Asia/Dhaka","bd"],["America/Lima","pe"],["America/Guayaquil","ec"],["America/Santo_Domingo","do"],["America/Montevideo","uy"],["America/Argentina/Cordoba","ar"]])assert.equal(guessCountry(z),c,z);
});
test("solo enlaces de gobiernos u organismos públicos y pocos por tema",()=>{
 const ok=/(^|\.)(gob\.(es|cu|mx|ar|cl|pe|ec|do)|gov\.co|gub\.uy|gov|gov\.lk|gov\.bd|europa\.eu|sepe\.es|seg-social\.es|fundae\.es|sena\.edu\.co|careeronestop\.org)$/;
 for(const c of Object.values(COUNTRIES)){assert.ok(c.empleo.length||c.empleoNote);for(const t in TOPICS){const l=c[t]||[];assert.ok(l.length<=2);for(const [n,u] of l){const x=new URL(u);assert.equal(x.protocol,"https:");assert.match(x.hostname,ok,u);assert.ok(n);}}}
});
test("la revisión semanal solo da por roto lo que ya no existe",async()=>{
 const {gone,links}=await import("../tools/revisar-enlaces-oficiales.mjs");
 for(const r of [{status:404},{status:410},{status:0,code:"ENOTFOUND"}])assert.ok(gone(r));for(const r of [{status:200},{status:403},{status:503},{status:0,code:"TimeoutError"}])assert.ok(!gone(r));
 assert.ok(links().size>30);
});
