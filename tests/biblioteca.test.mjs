// r211 · Biblioteca de contenido real marcado como escrito con IA.
import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import * as B from "../gyste-biblioteca-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("36 tarjetas, 12 por tema, todas con título, texto y fuente",()=>{const ks=Object.keys(B.library);assert.deepEqual(ks,["calistenia","calma","curiosidades"]);for(const k of ks){assert.equal(B.library[k].items.length,12);for(const x of B.library[k].items){assert.ok(x.title.length>10&&x.body.length>60&&x.source,x.title);if(x.href)assert.match(x.href,/^https:\/\//);}}});
test("todas marcadas como escritas con IA",()=>{assert.equal(B.LABEL,"📝 Escrito con IA · Equipo GYSTE");});
test("no promete curar ni presenta creencias como hechos",()=>{const t=JSON.stringify(B.library);assert.doesNotMatch(t,/cura (el|la|los)|garantiza|milagro/i);assert.match(t,/no un hecho demostrado/);assert.match(t,/no sustituyen a un profesional/);});
test("la rotación diaria cambia el orden sin perder tarjetas",()=>{const a=[1,2,3,4];assert.deepEqual(B.rotate(a,1),[2,3,4,1]);assert.deepEqual(B.rotate(a,5),[2,3,4,1]);assert.deepEqual([...B.rotate(a,2)].sort(),a);assert.deepEqual(B.rotate([],3),[]);});
test("Inicio tiene el hueco y lo carga sin romperse si falla",()=>{assert.match(html,/<div id="gyste-starter-editorial"><\/div><div id="gyste-biblioteca"><\/div>/);assert.match(html,/import\("\/gyste-biblioteca-v01\.mjs\?v=r214"\)\.then\(b=>\{if\(valid\(\)&&bib\.isConnected\)b\.mount\(bib\);\}\)\.catch\(\(\)=>\{\}\);/);});
