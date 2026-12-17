// Optional: set GYSTE_PGLITE_MODULE to pinned local @electric-sql/pglite dist/index.js.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const modulePath=process.env.GYSTE_PGLITE_MODULE;
if (!modulePath) throw Error("Set GYSTE_PGLITE_MODULE to a local @electric-sql/pglite dist/index.js");
const { PGlite } = await import(pathToFileURL(modulePath));
const pg=new PGlite();
const id=n=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const [A,B,SA,SB,N1,N2,N3,X,INSTALL,OTHER]=Array.from({length:10},(_,i)=>id(i+1));
let checks=0;
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
const q=(sql,args)=>pg.query(sql,args).then(x=>x.rows);
const lease=()=>q("select * from public.gyste_native_outbox_lease_v1()");
const context=j=>q("select public.gyste_native_outbox_context_v1($1,$2,$3) c",[j.notification_id,j.intent,j.lease]).then(x=>x[0].c);
const finish=(j,retry)=>q("select public.gyste_native_outbox_finish_v1($1,$2,$3,$4) c",[j.notification_id,j.intent,j.lease,retry]).then(x=>x[0].c);
const send=(j,dev,binding,result)=>q("select public.gyste_native_outbox_device_v1($1,$2,$3,$4,$5,$6) c",
 [j.notification_id,j.intent,j.lease,dev,binding,result]).then(x=>x[0].c);
const invite=(n,deadline="40 seconds")=>q("insert into public.gyste_call_invites values ($1,$2,$3,$4,'pending',now()+$5::interval)",[n,X,A,B,deadline]);
const token="gysteSyntheticRegistrationToken_".repeat(4);
const table="public.gyste_native_call_outbox_v1";
try {
 await pg.exec("create role anon;create role authenticated;create role service_role;create schema auth;"+
  "create table auth.users(id uuid primary key);"+
  "create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),created_at timestamptz,not_after timestamptz);"+
  "create table public.gyste_call_invites(notification_id uuid primary key,call_id uuid not null,caller_id uuid not null,"+
  "recipient_id uuid not null,status text not null,expires_at timestamptz not null);"+
  "create table public.gyste_blocks(blocker_id uuid,blocked_id uuid);");
 for(const name of ["20261217145840_gyste_native_enroll_registry.sql","20261217152207_gyste_native_call_outbox.sql"]){
  await pg.exec(await readFile(new URL("../supabase/migrations/"+name,import.meta.url),"utf8"));
 }
 await q("insert into auth.users values($1),($2)",[A,B]);
 await q("insert into auth.sessions values($1,$2,now(),null),($3,$4,now(),null)",[SA,A,SB,B]);
 await invite(N1);
 eq(await lease(),[]);
 eq((await q("select * from "+table)).length,0);
 for(const role of ["anon","authenticated"]){
  await pg.exec("set role "+role);
  await assert.rejects(lease(),e=>e.code==="42501");checks++;
  await assert.rejects(q("select * from "+table),e=>e.code==="42501");checks++;
  await pg.exec("reset role");
 }
 await pg.exec("update public.gyste_native_call_dispatch_settings_v1 set enabled=true");
 await q("select public.gyste_native_device_mutate_v1('register',$1,$2,$3,$4)",[B,SB,INSTALL,token]);
 await invite(N2);
 await invite(N3,"-1 second");
 await pg.exec("set role service_role");
 const jobs=await lease();
 eq(jobs.length,1);eq(jobs[0].notification_id,N2);eq(jobs[0].intent,"incoming");
 eq(await lease(),[]);
 const incoming=jobs[0], pending=await context(incoming);
 eq(pending.invite.recipient_id,B);
 eq(pending.devices.map(x=>x.fcm_token),[token]); // no browser tables exist in this test
 eq(await context({...incoming,lease:OTHER}),null);
 const bind=pending.devices[0].binding;
 eq(await send(incoming,INSTALL,"wrong",null),false);
 eq(await send(incoming,OTHER,bind,null),false);
 eq(await send(incoming,INSTALL,bind,null),true);
 eq(await send(incoming,INSTALL,bind,null),false);
 eq(await send(incoming,INSTALL,bind,"provider_accepted"),true);
 eq(await finish(incoming,true),true);
 await pg.exec("reset role");
 await q("update "+table+" set next_at=now() where notification_id=$1",[N2]);
 await pg.exec("set role service_role");
 const again=(await lease())[0];
 assert.notEqual(again.lease,incoming.lease);checks++;
 eq(await finish(incoming,false),false);
 eq(await send(again,INSTALL,bind,null),false); // accepted stays deduplicated across leases
 await pg.exec("reset role");
 await q("update public.gyste_call_invites set status='cancelled' where notification_id=$1",[N2]);
 await q("update public.gyste_call_invites set status='cancelled' where notification_id=$1",[N2]);
 await pg.exec("set role service_role");
 eq(await context(again),null); // stale incoming lease can never send
 const ended=(await lease())[0];
 eq(ended.intent,"ended");
 eq((await context(ended)).invite.status,"cancelled");
 eq(await send(ended,INSTALL,bind,null),true);
 eq(await send(ended,INSTALL,bind,"provider_accepted"),true);
 eq(await finish(ended,false),true);
 eq(await lease(),[]);
 await pg.exec("reset role");
 await q("insert into public.gyste_blocks values($1,$2)",[B,A]);
 await invite(id(11));
 await pg.exec("set role service_role");
 const blocked=(await lease())[0];
 eq(await context(blocked),null);
 eq(await finish(blocked,false),true);
 await pg.exec("reset role");
 await q("delete from public.gyste_blocks where blocker_id=$1",[B]);
 await invite(id(12));
 await pg.exec("set role service_role");
 const oldBind=(await lease())[0];
 const prior=await context(oldBind);
 await q("select public.gyste_native_device_mutate_v1('register',$1,$2,$3,$4)",[B,SB,INSTALL,token+"NEW"]);
 eq(await send(oldBind,INSTALL,prior.devices[0].binding,null),false);
 eq(await send(oldBind,INSTALL,(await context(oldBind)).devices[0].binding,null),true);
 await pg.exec("reset role");
 await pg.exec("update public.gyste_native_call_dispatch_settings_v1 set enabled=false");
 await pg.exec("set role service_role");
 eq(await context(oldBind),null);
 eq(await lease(),[]);
 console.log(checks+" PostgreSQL assertions passed: trigger, independent native queue, leases, dedupe, cancellation and ownership.");
} finally { await pg.close(); }
