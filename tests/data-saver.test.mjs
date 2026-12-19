import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {shorts,shortSizeLabel} from "../gyste-cortos-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("Máximo is a stored level that also counts as data saver",()=>{
 assert.match(html,/if\(v==="on"\|\|v==="off"\|\|v==="max"\)return v;/);
 assert.match(html,/return pref==="on"\|\|pref==="max"\|\|pref==="auto"&&\(/);
 assert.match(html,/<option value="max" \$\{gysteConnectionPreference\(uid\)==="max"\?"selected":""\}>Máximo · casi solo texto<\/option>/);
 assert.equal((html.match(/\["auto","on","off","max"\]\.includes/g)||[]).length,2);
});
test("Inicio has the shortcut and the shorts follow the saver levels",()=>{
 assert.match(html,/id="gyste-saver-quick" class="gyste-saver-pill"/);
 assert.match(html,/createShortViewer\(document,\{saver:\(\)=>gysteDataSaver\(\)\}\)/);
 assert.match(html,/noPosters:\(\)=>gysteMaxSaver\(\)/);
 assert.match(html,/const imageURL=gysteDataSaver\(\)\?null:urls\.get\(st\.media_path\)/);
});
test("every short declares its real size, matching the file on disk",()=>{
 for(const s of shorts){
  const size=readFileSync(new URL(".."+s.src,import.meta.url)).length;
  assert.equal(s.bytes,size,s.id);
 }
 assert.equal(shortSizeLabel(128331),"125 KB");assert.equal(shortSizeLabel(2000000),"1,9 MB");assert.equal(shortSizeLabel(0),"");
});
test("the data meter is local and says what it cannot measure",()=>{
 const block=html.slice(html.indexOf("// r152 · Ahorro de datos"),html.indexOf("function appearanceView"));
 assert.doesNotMatch(block,/fetch\(|https?:\/\/|\.rpc\(|\.insert\(/);
 assert.match(block,/no de tu compañía telefónica/);
});
