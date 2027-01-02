import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dayKey,prevKey,sinceISO,medal,computeStreaks,streakText} from "../gyste-rachas-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const src=readFileSync(new URL("../gyste-rachas-v01.mjs",import.meta.url),"utf8");
const ME="me",A="amigo-a",B="amigo-b";
const now=new Date(2026,11,19,15,0);
const at=(daysAgo,h=12)=>new Date(2026,11,19-daysAgo,h,0).toISOString();
const post=(u,d,h)=>({user_id:u,created_at:at(d,h)});

test("días locales y día anterior, también a fin de mes y de año",()=>{
 assert.equal(dayKey(now),"2026-12-19");
 assert.equal(prevKey("2026-03-01"),"2026-02-28");
 assert.equal(prevKey("2027-01-01"),"2026-12-31");
 assert.equal(dayKey("no-es-fecha"),"");
 assert.ok(new Date(sinceISO(now))<new Date(2026,10,20));
});
test("racha activa: los dos publicaron hoy y los días anteriores seguidos",()=>{
 const posts=[0,1,2].flatMap(d=>[post(ME,d),post(A,d)]);
 const [s]=computeStreaks(posts,ME,[A],now);
 assert.equal(s.state,"active");assert.equal(s.days,3);assert.equal(s.medal.icon,"🥉");
 assert.match(streakText(s),/3 días · activa hoy/);
});
test("racha en peligro: ayer sí, hoy falta alguien; dice a quién le falta",()=>{
 const posts=[1,2].flatMap(d=>[post(ME,d),post(A,d)]).concat(post(A,0));
 const [s]=computeStreaks(posts,ME,[A],now);
 assert.equal(s.state,"risk");assert.equal(s.days,2);
 assert.match(streakText(s,"Ana"),/Te falta publicar a ti/);
});
test("un día sin los dos rompe la racha; el récord se recuerda",()=>{
 const posts=[0,2,3,4,5].flatMap(d=>[post(ME,d),post(A,d)]);
 const [s]=computeStreaks(posts,ME,[A],now);
 assert.equal(s.days,1);assert.equal(s.best,4);
});
test("intenta romperlo: fechas basura, futuro, duplicados, yo mismo en la lista",()=>{
 const posts=[{user_id:A,created_at:"basura"},{user_id:A,created_at:null},post(ME,-3),post(A,-3),post(ME,0),post(ME,0,1),post(A,0,23),null];
 const out=computeStreaks(posts,ME,[A,A,ME,null],now);
 assert.equal(out.length,1);assert.equal(out[0].days,1);assert.equal(out[0].state,"active");
});
test("orden: primero las que están en peligro, luego las más largas; máximo 12",()=>{
 const posts=[post(ME,0),post(ME,1),post(A,0),post(A,1),post(B,1)];
 const out=computeStreaks(posts,ME,[A,B],now);
 assert.deepEqual(out.map(s=>s.friend),[B,A]);
 assert.equal(computeStreaks([],ME,Array.from({length:40},(_,i)=>"f"+i),now).length,12);
});
test("medallas 3, 7 y 30 días",()=>{
 assert.equal(medal(2),null);assert.equal(medal(7).icon,"🥇");assert.equal(medal(30).icon,"🏆");
});
test("no escribe en la base de datos ni usa red",()=>{
 assert.doesNotMatch(src,/\.(insert|upsert|update|delete|rpc|from)\s*\(|\bfetch\s*\(|innerHTML\s*=\s*[^a]/);
});
test("index.html: solo en Mi Círculo, consulta de lectura y ahorro de datos",()=>{
 assert.match(html,/id="gyste-rachas-slot"/);
 assert.match(html,/import\("\/gyste-rachas-v01\.mjs\?v=r158"\)/);
 assert.match(html,/db\.from\("posts"\)\.select\("user_id,created_at"\)\.in\("user_id",\[uid,\.\.\.friends\]\)/);
 assert.match(html,/const lite=gysteMaxSaver\(uid\)/);
 assert.match(html,/name="gyste-build" content="20[0-9]{2}-[0-9]{2}-[0-9]{2}-r[1-9][0-9]{2}/);
});
