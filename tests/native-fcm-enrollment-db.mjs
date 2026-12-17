// Optional: set GYSTE_PGLITE_MODULE to pinned local @electric-sql/pglite dist/index.js.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const modulePath=process.env.GYSTE_PGLITE_MODULE;
if (!modulePath) throw Error("Set GYSTE_PGLITE_MODULE to a local @electric-sql/pglite dist/index.js");
const { PGlite } = await import(pathToFileURL(modulePath));
const pg=new PGlite();
const id=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const token=n=>"test_token_"+String(n).padStart(3,"0")+"_-:T".repeat(12);
const a=id(1), b=id(2), sa=id(3), sb=id(4), sa2=id(5), expired=id(6), ins=id(7);
const roles=["anon","authenticated","service_role"];
await pg.exec(roles.map(r=>"create role "+r).join(";")+
 ";create schema auth; create table auth.users(id uuid primary key);"+
 "create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id) on delete cascade, "+
 "created_at timestamptz,not_after timestamptz);");
await pg.query("insert into auth.users values ($1),($2)",[a,b]);
await pg.query("insert into auth.sessions values ($1,$5,now()-interval '2 minutes',null),($2,$6,now(),null),"+
 "($3,$5,now()-interval '1 minute',null),($4,$5,now()-interval '3 minutes',now()-interval '2 minutes')",
 [sa,sb,sa2,expired,a,b]);
await pg.exec(await readFile(new URL("../supabase/migrations/20261217145840_gyste_native_enroll_registry.sql",import.meta.url),"utf8"));
let checks=0;
function eq(actual,expected){assert.deepEqual(actual,expected);checks++;}
const mutate=(uid=a,s=sa,d=ins,t=token(1),action="register")=>
 pg.query("select public.gyste_native_device_mutate_v1($1,$2,$3,$4,$5) as outcome",[action,uid,s,d,t]).then(x=>x.rows[0].outcome);
const list=uid=>pg.query("select * from public.gyste_native_devices_for_recipient_v1($1)",[uid]).then(x=>x.rows);
try{
 for(const role of roles){
  await pg.exec("set role "+role);
  await assert.rejects(pg.query("select fcm_token from public.gyste_native_push_devices_v1"),e=>e.code==="42501");checks++;
  if(role!=="service_role"){
   await assert.rejects(list(a),e=>e.code==="42501");checks++;
   await assert.rejects(mutate(),e=>e.code==="42501");checks++;
  }
  await pg.exec("reset role");
 }
 await pg.exec("set role service_role");
 eq(await mutate(a,expired),"inactive");
 eq(await mutate(a,sb),"inactive");
 eq(await mutate(a,sa,ins,"short"),"conflict");
 eq(await mutate(),"changed");
 eq((await list(a)).map(r=>r.fcm_token),[token(1)]);
 eq((await list(b)).length,0);
 eq(await mutate(b,sb,ins,token(2)),"conflict"); // same installation, distinct token
 eq(await mutate(b,sb,id(8),token(1)),"conflict"); // same token, distinct installation
 eq(await mutate(a,sa,id(8),token(1)),"conflict");
 eq(await mutate(a,sa2,ins,token(2)),"changed");
 eq(await mutate(a,sa,ins,token(1)),"conflict"); // an older live lease cannot undo newer lease
 eq(await mutate(a,sa,ins,null,"revoke"),"changed"); // no effect
 eq((await list(a)).map(r=>r.fcm_token),[token(2)]);
 eq(await mutate(b,sb,ins,null,"revoke"),"changed"); // no effect, no ownership disclosure
 eq((await list(a)).map(r=>r.fcm_token),[token(2)]);
 eq(await mutate(a,sa2,ins,null,"revoke"),"changed");
 eq((await list(a)).length,0);
 eq(await mutate(b,sb,ins,token(3)),"changed");
 eq((await list(b)).length,1);
 await pg.exec("reset role");
 await pg.query("delete from auth.sessions where id=$1",[sb]); // server revocation, synthetic only
 await pg.exec("set role service_role");
 eq((await list(b)).length,0);
 eq(await mutate(a,sa2,ins,token(3)),"changed"); // ended prior lease, can reuse
 for(let n=10;n<14;n++)eq(await mutate(a,sa2,id(n),token(n)),"changed");
 eq((await list(a)).length,5);
 eq(await mutate(a,sa2,id(14),token(14)),"conflict");
 eq(await mutate(a,sa2,ins,"a".repeat(4096)),"changed"); // avoids oversized B-tree entry
 eq((await list(a)).some(r=>r.fcm_token.length===4096),true);
 await pg.exec("reset role");
 await pg.query("update public.gyste_native_push_enroll_rate_v1 set attempt_count=20 where account_id=$1",[a]);
 await pg.exec("set role service_role");
 eq(await mutate(a,sa2,ins,token(99)),"conflict");
 eq(await mutate(a,sa2,ins,null,"revoke"),"changed"); // logout stays possible after rate cap
 eq((await list(a)).length,4);
 console.log(checks+" PostgreSQL assertions passed: access, rotation, scope, limit and revoke.");
} finally { await pg.close(); }
