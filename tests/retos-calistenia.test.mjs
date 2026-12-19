import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {challenges,cleanRecord,progress,markDone,startChallenge,dayKey,shareText,reelPreset} from "../gyste-retos-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const mod=readFileSync(new URL("../gyste-retos-v01.mjs",import.meta.url),"utf8");
test("three challenges of exactly 7 days with exercises",()=>{
 assert.equal(challenges.length,3);
 for(const c of challenges){assert.equal(c.days.length,7,c.id);for(const d of c.days)assert.ok(d.length>=2&&d.every(t=>typeof t==="string"&&t.length>3));}
});
test("one day per calendar day, streak and medal on day 7",()=>{
 let r=startChallenge(null,"primeros-pasos");
 let res=markDone(r,"primeros-pasos","2026-12-19");assert.ok(res.changed);r=res.record;
 assert.equal(markDone(r,"primeros-pasos","2026-12-19").changed,false,"twice the same day is refused");
 assert.deepEqual(progress(r,"primeros-pasos","2026-12-19"),{done:1,day:1,doneToday:true,completed:false,streak:1,missed:false});
 for(const d of ["2026-12-20","2026-12-21","2026-12-22","2026-12-23","2026-12-24"]){r=markDone(r,"primeros-pasos",d).record;}
 assert.equal(progress(r,"primeros-pasos","2026-12-24").streak,6);
 r=markDone(r,"primeros-pasos","2026-12-25").record;
 const p=progress(r,"primeros-pasos","2026-12-26");assert.ok(p.completed);assert.equal(r.medals["primeros-pasos"],"2026-12-25");
 assert.equal(markDone(r,"primeros-pasos","2026-12-26").changed,false,"no day 8");
});
test("missing days keeps progress and resets only the streak",()=>{
 let r=markDone(startChallenge(null,"core-equilibrio"),"core-equilibrio","2026-12-01").record;
 r=markDone(r,"core-equilibrio","2026-12-02").record;
 const p=progress(r,"core-equilibrio","2026-12-06");
 assert.equal(p.done,2);assert.equal(p.day,3);assert.equal(p.streak,0);assert.ok(p.missed);
});
test("clock going backwards does not allow a second mark",()=>{
 const r=markDone(startChallenge(null,"empuje-brazos"),"empuje-brazos","2026-12-19").record;
 assert.ok(progress(r,"empuje-brazos","2026-12-18").doneToday);
 assert.equal(markDone(r,"empuje-brazos","2026-12-18").changed,false);
});
test("broken or hostile stored data is cleaned, never trusted",()=>{
 assert.deepEqual(cleanRecord("{no json"),{active:null,runs:{},medals:{}});
 const r=cleanRecord({active:"hack",runs:{"primeros-pasos":{done:["2026-12-01","2026-12-01","<img>",5,...Array.from({length:20},(_,i)=>"2026-11-"+String(i+1).padStart(2,"0"))]},evil:{done:["2026-12-01"]}},medals:{"primeros-pasos":"<script>","core-equilibrio":"2026-12-02"}});
 assert.equal(r.active,null);assert.equal(r.runs["primeros-pasos"].done.length,7);assert.ok(!("evil" in r.runs));
 assert.deepEqual(r.medals,{"core-equilibrio":"2026-12-02"});
});
test("restarting a completed challenge keeps the medal",()=>{
 let r={active:"primeros-pasos",runs:{"primeros-pasos":{done:["2026-12-01","2026-12-02","2026-12-03","2026-12-04","2026-12-05","2026-12-06","2026-12-07"]}},medals:{"primeros-pasos":"2026-12-07"}};
 r=startChallenge(r,"primeros-pasos");assert.equal(r.runs["primeros-pasos"].done.length,0);assert.equal(r.medals["primeros-pasos"],"2026-12-07");
});
test("local only: no network or database, text rendered as text",()=>{
 assert.doesNotMatch(mod,/fetch\(|supabase|\.rpc\(|XMLHttpRequest|innerHTML|https?:\/\//);
 assert.match(html,/<div id="gyste-retos-slot"><\/div>/);
 assert.match(html,/import\("\/gyste-retos-v01\.mjs\?v=r1[5-9]\d"\)/);
 assert.equal(dayKey(new Date(2026,0,5,23,59)),"2026-01-05");
 assert.match(shareText(challenges[0]),/Primeros pasos/);
});
test("sharing never publishes by itself and never overwrites a draft",()=>{
 assert.match(html,/if\(input&&!input\.value\.trim\(\)\)\{input\.value=text;/);
 const block=html.slice(html.indexOf('import("/gyste-retos-v01.mjs'),html.indexOf('void loadHomeStories(valid).then(()=>shortsModule)'));
 assert.doesNotMatch(block,/\.insert\(|submit\(|click\(\)/);
});
test("r160 · reel del reto: texto y tarjeta solo cuando el día está hecho",()=>{
 const c=challenges[1];
 assert.equal(reelPreset(c,{done:2,day:3,doneToday:false,completed:false,streak:2}),null,"sin marcar hoy: no hay reel");
 const p=reelPreset(c,{done:3,day:3,doneToday:true,completed:false,streak:3});
 assert.match(p.text,/^Día 3 de 7 · Reto «Empuje y brazos» 💪 ¡Sigo sin fallar! 🔥 3 días seguidos\. #calistenia #GYSTE$/);
 assert.deepEqual(p.badge,{title:"Empuje y brazos",day:3,total:7,completed:false});
 assert.equal(p.template,"calistenia");
 const w=reelPreset(c,{done:7,day:7,doneToday:true,completed:true,streak:7});
 assert.match(w.text,/7 de 7 días/);assert.equal(w.badge.completed,true);assert.equal(w.badge.day,7);
 assert.match(html,/makeReel:preset=>\{if\(valid\(\)&&me\?\.id===uid&&preset\)void gysteOpenReelEditor\(preset\);\}/);
});
test("r160 · fechas imposibles guardadas no cuentan como días hechos",()=>{
 const r=cleanRecord({active:"core-equilibrio",runs:{"core-equilibrio":{done:["2026-99-99","2026-02-30","2026-02-28"]}},medals:{"core-equilibrio":"2026-13-01"}});
 assert.deepEqual(r.runs["core-equilibrio"].done,["2026-02-28"]);assert.equal(r.medals["core-equilibrio"],undefined);
});
