import test from "node:test";
import assert from "node:assert/strict";
import {GYSTE_WORLDS,matchingWorldSpace} from "../gyste-worlds-v01.mjs";
const by=id=>GYSTE_WORLDS.find(w=>w.id===id);
test("seven distinct worlds, every player is an allowed, attributed source",()=>{
 assert.deepEqual(GYSTE_WORLDS.map(w=>w.id),["calistenia","dibujo","pintura","artesania","ovnis","universo","espiritualidad"]);
 const allowed={embed:new Set(["www.youtube-nocookie.com","www.dvidshub.net"]),video:new Set(["svs.gsfc.nasa.gov"]),audio:new Set(["upload.wikimedia.org"])};
 for(const w of GYSTE_WORLDS){const u=new URL(w.src);assert.equal(u.protocol,"https:");assert(allowed[w.kind]?.has(u.hostname));assert(w.credit&&w.title&&w.source.startsWith("https://"))}
 assert.match(by("ovnis").intro,/no es prueba/);
 assert.match(by("universo").intro,/No es sonido grabado/);
 assert.match(by("espiritualidad").intro,/sin narración/);
});
test("reveals existing topic spaces without making unrelated or missing ones up",()=>{
 const wrong={slug:"dibujomania",name:"Dibujomanía"},right={slug:"un-curso-de-dibujo",name:"Un curso de dibujo"};
 assert.equal(matchingWorldSpace(by("dibujo"),[wrong,right]),right);
 assert.equal(matchingWorldSpace(by("dibujo"),[wrong]),null);
 assert.equal(matchingWorldSpace(by("espiritualidad"),[{name:"Meditación diaria"}])?.name,"Meditación diaria");
 assert.equal(matchingWorldSpace(by("ovnis"),[]),null);
});
