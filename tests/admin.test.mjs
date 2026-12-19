import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {overviewHTML,peopleHTML,chartHTML,relTime,dotClass,loadOverview,fmtDay} from "../gyste-admin-v01.mjs";
const NOW=Date.parse("2026-12-19T12:00:00Z");
test("overview shows daily/weekly/monthly indicators and percentages",()=>{
 const h=overviewHTML({accounts:10,active_24h:5,active_7d:6,active_30d:7,inactive_30d:3,new_24h:1,new_7d:2,new_30d:5,open_sessions:47,pending_deletion:0},NOW);
 for(const t of ["Activos hoy (24 h)","Activos semana (7 d)","Activos mes (30 d)","50 % del total","70 % del total","Altas en 30 días","Sesiones abiertas"])assert.ok(h.includes(t),t);
});
test("people list escapes user text (no HTML injection) and has no email column",()=>{
 const h=peopleHTML([{username:'x"><img src=x onerror=alert(1)>',display_name:"<script>alert(1)</script>",joined:"2026-12-01",last_activity:"2026-12-19T11:00:00Z",provider:"email",open_sessions:1}],NOW);
 assert.doesNotMatch(h,/<script>|<img/);assert.match(h,/&lt;script&gt;/);
 assert.doesNotMatch(h,/@example|<th>Correo/);
 assert.match(h,/01\/12\/2026/);assert.match(h,/Hace 1 h/);assert.match(h,/1 sesión abierta/);
});
test("relTime, dots and day labels",()=>{
 assert.equal(relTime(null,NOW),"Sin actividad registrada");
 assert.equal(relTime("2026-12-17T12:00:00Z",NOW),"Hace 2 días");
 assert.equal(dotClass("2026-12-19T10:00:00Z",NOW),"on");assert.equal(dotClass("2026-12-15T10:00:00Z",NOW),"mid");assert.equal(dotClass("2026-10-01T10:00:00Z",NOW),"");
 assert.equal(fmtDay("2026-12-09"),"09/12");assert.equal(fmtDay("bad"),"");
});
test("chart handles empty and scales bars without dividing by zero",()=>{
 assert.match(chartHTML([]),/Sin datos/);
 const h=chartHTML([{day:"2026-12-18",signups:0,sessions_started:0},{day:"2026-12-19",signups:2,sessions_started:4}]);
 assert.match(h,/height:50%/);assert.match(h,/height:100%/);assert.doesNotMatch(h,/NaN/);
});
test("loadOverview returns null on error so the v1 panel is used",async()=>{
 assert.equal(await loadOverview({rpc:async()=>({error:{message:"x"}})}),null);
 assert.equal(await loadOverview({rpc:async()=>{throw new Error("offline");}}),null);
 assert.equal(await loadOverview({rpc:async()=>({data:{version:1}})}),null);
 assert.deepEqual(await loadOverview({rpc:async(n)=>({data:{version:2,fn:n}})}),{version:2,fn:"gyste_admin_account_overview_v2"});
});
test("index loads v2 lazily for moderators with v1 fallback",async()=>{
 const h=await readFile(new URL("../index.html",import.meta.url),"utf8");
 assert.match(h,/import\("\/gyste-admin-v01\.mjs\?v=r166"\)/);
 assert.match(h,/gyste_admin_account_overview_v1/);
 const i=h.indexOf('gyste-admin-v01.mjs'),role=h.indexOf('if(!role){shell(');assert.ok(role>0&&i>role,"module only after the moderator check");
});
