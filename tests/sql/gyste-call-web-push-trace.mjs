import assert from "node:assert/strict";
import {appendFile, readFile, mkdtemp} from "node:fs/promises";
import EmbeddedPostgres from "embedded-postgres";
const dbdir=await mkdtemp("/tmp/gyste-trace-pg-");
const db=new EmbeddedPostgres({databaseDir:dbdir,port:55539,password:"local-fixture-17",user:"postgres",persistent:false,autoRehydrateSymlinks:true,onLog:()=>{}});
try {
 await db.initialise(); await appendFile(dbdir+"/postgresql.conf","\nunix_socket_directories = ''\nlisten_addresses = '127.0.0.1'\n"); await db.start();
 const c=db.getPgClient();await c.connect();
 try {
  console.log((await c.query("show server_version")).rows[0]);
  const sql=await readFile(new URL("../../docs/operations/gyste-call-web-push-trace.sql",import.meta.url),"utf8");
  const uid=s=>("663a0b0e-e6a1-4f2e-ac93-a6d92b83c40"+s);
  const [call,caller,recipient,notice,dev,job,other]=[1,2,3,4,5,6,7].map(uid);
  const run=async (match=true, target=recipient)=>(await c.query(match?sql.replace("(NULL::uuid, NULL::uuid, NULL::uuid)",`('${call}'::uuid,'${caller}'::uuid,'${target}'::uuid)`):sql))[2].rows[0];
  await c.query(`
    CREATE SCHEMA gyste_private; CREATE SCHEMA net;
    CREATE TABLE public.gyste_call_invites(notification_id uuid, call_id uuid, caller_id uuid, recipient_id uuid, status text, created_at timestamptz, expires_at timestamptz);
    CREATE TABLE gyste_private.push_jobs_v2(token uuid, notice_id uuid);
    CREATE TABLE public.gyste_push_failed_deliveries(job uuid, notification_id uuid);
    CREATE TABLE public.gyste_push_delivery_log(notification_id uuid, device_id uuid, status text, PRIMARY KEY(notification_id,device_id));
    CREATE TABLE public.gyste_push_subscriptions(user_id uuid, device_id uuid);
    CREATE TABLE public.gyste_push_receipts(notice_id uuid, user_id uuid, device_id uuid, kind text, received_at timestamptz, opened_at timestamptz);
    CREATE TABLE net._http_response(status_code integer,content text,created timestamptz);
  `);
  assert.equal((await run(false)).exact_match,"missing_or_invalid_test_parameters");
  assert.equal((await run()).exact_match,"no_matching_invite");
  await c.query("insert into gyste_call_invites values ($1,$2,$3,$4,'pending',now(),now()+interval '45 s')",[notice,call,caller,recipient]);
  assert.equal((await run(true,other)).exact_match,"no_matching_invite");
  let state=await run();
  assert.equal(state.current_web_push_devices,0);
  assert.equal(state.dispatch_trace,"no_retained_job");
  await c.query("insert into gyste_push_subscriptions values ($1,$2)",[recipient,dev]);
  state=await run();
  assert.equal(state.current_web_push_devices,1);
  assert.equal(state.dispatch_trace,"no_retained_job");
  await c.query("insert into gyste_private.push_jobs_v2 values ($1,$2)",[job,notice]);
  assert.equal((await run()).dispatch_trace,"unclaimed_job_present");
  await c.query("delete from gyste_private.push_jobs_v2");
  await c.query("insert into gyste_push_failed_deliveries values ($1,$2)",[job,notice]);
  const add=async (code,body)=>c.query("insert into net._http_response values ($1,$2,now())",[code,body]);
  await add(410,"<invalid json ð>");
  await add(404,JSON.stringify({job:other,url:"https://private.invalid"}));
  assert.equal((await run()).pg_net_trace,"no_correlatable_http_response");
  await add(200,JSON.stringify({job,token:"never print this"}));
  state=await run();
  assert.equal(state.dispatch_trace,"edge_job_recorded"); assert.deepEqual(state.exact_http_codes,[200]);
  assert(!JSON.stringify(state).includes(job)); assert(!JSON.stringify(state).includes("token")); assert(!JSON.stringify(state).includes(recipient));
  await c.query("insert into gyste_push_delivery_log values ($1,$2,'accepted')",[notice,dev]);
  state=await run();
  assert.equal(state.provider_accepted_devices,1); assert.equal(state.received_receipt_devices,0);
  await c.query("insert into gyste_push_receipts values ($1,$2,$3,'call',now(),null)",[notice,recipient,other]);
  state=await run(); assert.equal(state.received_receipt_devices,1); assert.equal(state.received_and_accepted_same_devices,0);
  await c.query("insert into gyste_push_receipts values ($1,$2,$3,'call',now(),now())",[notice,recipient,dev]);
  await c.query("update gyste_call_invites set status='accepted' where call_id=$1",[call]);
  state=await run(); assert.equal(state.invite_status_at_query,"accepted"); assert.equal(state.received_and_accepted_same_devices,1); assert.equal(state.opened_receipt_devices,1);
  console.log("OK: exact identity, wrong pair exclusions, absent/no trace/unclaimed/recorded states, safe malformed and unrelated responses, provider acceptance, receipt separation and same-device linkage, redaction.");
 } finally {await c.end();}
} finally {await db.stop();}
