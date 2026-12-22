// r213 · Tarjeta «Sigue a 10 personas» (idea de Bluesky adaptada).
import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import * as S from "../gyste-sigue-diez-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8"),src=readFileSync(new URL("../gyste-sigue-diez-v01.mjs",import.meta.url),"utf8");
test("se muestra hasta seguir a 10 y si no se ha ocultado",()=>{assert.equal(S.shouldShow({count:0}),true);assert.equal(S.shouldShow({count:9}),true);assert.equal(S.shouldShow({count:10}),false);assert.equal(S.shouldShow({count:3,hidden:true}),false);});
test("textos claros",()=>{assert.match(S.progressText(0),/Aún no sigues a nadie/);assert.equal(S.progressText(9),"¡Te falta 1 persona!");assert.equal(S.progressText(4),"Sigues a 4 de 10. Te faltan 6.");});
test("no toca la base de datos y se monta en Inicio",()=>{assert.doesNotMatch(src,/\.from\(|\.rpc\(|insert|delete/);assert.match(html,/import\("\/gyste-sigue-diez-v01\.mjs\?v=r213"\)/);assert.match(html,/m\.mount\(f,\{uid,count:following\.size\}\)/);});
