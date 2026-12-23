import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import {compose,parse,privateData,TAG,COUNTRIES,guessCountry} from "../gyste-empleo-v01.mjs";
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
 for(const c of Object.values(COUNTRIES)){assert.ok(c.links.length||c.note);for(const [,u] of c.links)assert.equal(new URL(u).protocol,"https:");}
});
