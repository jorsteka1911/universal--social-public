import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import * as C from "../gyste-cine-v01.mjs";
const h=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("cada frase lleva un paisaje que encaja y nunca se repite seguido",()=>{
 const p=C.planScenes(["Hay abrazos que esperan al otro lado del mar.","Emigrar no es olvidar.","Es llevar a los tuyos en el pecho cada día."]);assert.deepEqual(p,["mar","camino","faroles"]);
 for(const n of [1,2,20]){const q=C.planScenes(Array(n).fill("El mar"));assert.equal(q.length,n);q.forEach((x,i)=>{assert.ok(C.NAMES.includes(x));if(i)assert.notEqual(x,q[i-1]);});}
 assert.ok(C.planScenes(["😀","","123"]).every(x=>C.NAMES.includes(x)));
});
test("se colorea una palabra con significado",()=>{assert.equal(C.keyWord("Si estás lejos, no estás solo."),2);assert.equal(C.keyWord("a b"),-1);});
test("el Estudio y el editor rápido usan el nuevo aspecto, sin red ni servicios",()=>{const c=readFileSync(new URL("../gyste-cine-v01.mjs",import.meta.url),"utf8"),e=readFileSync(new URL("../gyste-editor-reel-v01.mjs",import.meta.url),"utf8");
 assert.doesNotMatch(c,/fetch\(|https?:\/\//);assert.match(h,/window\.gysteCine\.paint\(/);assert.match(h,/await gysteCineReady\(\)/);assert.match(e,/paintCine\(/);});
