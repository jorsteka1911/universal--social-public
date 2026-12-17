// Run only on a fresh disposable local PostgreSQL database.
// Requires `pg` resolvable by Node and QA_PG_PORT / QA_PG_PASSWORD.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";

const port = Number(process.env.QA_PG_PORT);
assert(Number.isInteger(port) && port > 1024 && port < 65536, "Set QA_PG_PORT for disposable local DB");
assert(process.env.QA_PG_PASSWORD, "Set QA_PG_PASSWORD");
const make = () => new pg.Client({host:"127.0.0.1",port,user:"postgres",database:"postgres",password:process.env.QA_PG_PASSWORD,statement_timeout:5000});
const marker = "gyste-invite-sql disposable QA";
const migration = await readFile(new URL("../../supabase/migrations/20261217214500_gyste_call_invite_atomic_transitions.sql", import.meta.url), "utf8");
const rollback = await readFile(new URL("./gyste-call-invite-atomic-transitions.rollback.sql", import.meta.url), "utf8");
const alice = "72e3285b-ca30-4445-9bd4-bb48c7c20001";
const bob = "72e3285b-ca30-4445-9bd4-bb48c7c20002";
const outsider = "72e3285b-ca30-4445-9bd4-bb48c7c20003";
const call = "72e3285b-ca30-4445-9bd4-bb48c7c20004";
const missing = "72e3285b-ca30-4445-9bd4-bb48c7c20005";
const states = {accept:'accepted', reject:'rejected', cancel:'cancelled'};
const actor = method => method === "cancel" ? alice : bob;
const all = [make(), make(), make()];
const [control,winner,loser] = all;
let passed = 0;
const pass = label => { console.log("ok", ++passed, label); };

async function reset(seconds=30) {
  await control.query("delete from public.gyste_call_invites");
  await control.query("insert into public.gyste_call_invites values ($1,$2,$3,'pending',clock_timestamp()+make_interval(secs => $4))",[call,alice,bob,seconds]);
}
async function auth(conn, uid, role="authenticated") {
  assert(["authenticated","anon","service_role"].includes(role));
  await conn.query("begin");
  await conn.query("set local role " + role);
  await conn.query("select set_config('qa.uid',$1,true)", [uid || ""]);
}
function action(conn, method, id=call) {
  assert(Object.hasOwn(states,method));
  return conn.query("select (public.gyste_call_invite_"+method+"($1)).status as status",[id]);
}
async function waitForLock() {
  const end = Date.now()+2500;
  while (Date.now() < end) {
    const row=(await control.query("select wait_event_type from pg_stat_activity where pid=$1",[loser.processID])).rows[0];
    if (row?.wait_event_type === "Lock") return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw Error("No database lock observed; race not proven");
}
async function reportedState() {
  return (await control.query("select status from public.gyste_call_invites where call_id=$1",[call])).rows[0].status;
}
async function race(first, second, patched) {
  await reset();
  await auth(winner, actor(first));
  assert.equal((await action(winner,first)).rows[0].status, states[first]);
  await auth(loser, actor(second));
  const pending = action(loser,second).then(result=>({result}),error=>({error}));
  await waitForLock();
  await winner.query("commit");
  const {result,error} = await pending;
  if (patched) assert.equal(error?.code,"23514"); 
  else assert.equal(result?.rows[0].status,states[second]);
  await loser.query(patched?"rollback":"commit");
  assert.equal(await reportedState(), states[patched?first:second]);
  pass((patched?"preserved":"reproduced overwrite")+" "+first+" → "+second);
}
async function expectError(method, uid, code, id=call, role="authenticated") {
  await auth(loser,uid,role);
  try { await assert.rejects(action(loser,method,id),e=>e.code===code); }
  finally { await loser.query("rollback"); }
}
async function grants() {
  return (await control.query(`select proname,pg_get_userbyid(proowner) owner,proacl::text acl,prosecdef,proconfig
     from pg_proc where pronamespace='public'::regnamespace and proname like 'gyste_call_invite_%' order by proname`)).rows;
}
try {
  await Promise.all(all.map(c=>c.connect()));
  const result = await control.query("select shobj_description(oid, 'pg_database') as marker from pg_database where datname=current_database()");
  assert.equal(result.rows[0].marker, marker, "Refusing to modify DB without disposable fixture marker");
  console.log("PostgreSQL", (await control.query("show server_version")).rows[0].server_version);
  await control.query(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('qa.uid',true),'')::uuid
    $$;
    create table public.gyste_call_invites(
      call_id uuid primary key, caller_id uuid not null, recipient_id uuid not null,
      status text not null check(status in ('pending','accepted','cancelled','rejected','expired')),
      expires_at timestamptz not null
    );
    alter table public.gyste_call_invites enable row level security;
  `);
  await control.query(rollback);
  for (const method of Object.keys(states)) {
    await control.query("revoke execute on function public.gyste_call_invite_"+method+"(uuid) from public; grant execute on function public.gyste_call_invite_"+method+"(uuid) to authenticated, service_role");
  }
  const baseline = await grants();
  for (const [first,second] of [["accept","cancel"],["cancel","accept"],["reject","accept"]])
    await race(first,second,false);
  await control.query(migration);
  assert.deepEqual(await grants(),baseline);
  pass("owner, ACL, security definer and search_path unchanged");
  for (const [first,second] of [["accept","cancel"],["cancel","accept"],["reject","accept"],["accept","reject"],["cancel","reject"],["reject","cancel"]])
    await race(first,second,true);
  for (const method of Object.keys(states)) {
    await reset();
    await expectError(method, outsider, "42501");
    await expectError(method, null, "42501");
    await expectError(method, actor(method), "42501",call,"anon");
    await expectError(method, actor(method), "P0002",missing);
    assert.equal(await reportedState(), "pending");
    await reset(-1);
    await expectError(method, actor(method), "23514");
    pass(method+" actor, no identity, anon grant, missing, expired");
  }
  await reset(1.5);
  await winner.query("begin");
  await winner.query("select 1 from public.gyste_call_invites where call_id=$1 for update",[call]);
  await auth(loser,bob);
  const duringExpiry = action(loser,"accept").then(result=>({result}),error=>({error}));
  await waitForLock();
  await new Promise(resolve=>setTimeout(resolve,1600));
  await winner.query("commit");
  assert.equal((await duringExpiry).error?.code,"23514");
  await loser.query("rollback");
  assert.equal(await reportedState(),"pending");
  pass("expiration during wait checked after row acquired");
  await control.query(rollback);
  assert.deepEqual(await grants(),baseline);
  await race("accept","cancel",false);
  pass("rollback restores original transition behavior and preserved grants");
} finally {
  await Promise.allSettled(all.map(c=>c.end()));
}
