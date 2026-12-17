\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create schema extensions;
create extension pgcrypto schema extensions;
create schema auth;
create table auth.users(id uuid primary key);
create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id),created_at timestamptz,not_after timestamptz);
create table public.gyste_blocks(blocker_id uuid,blocked_id uuid);
create table public.gyste_call_invites(notification_id uuid primary key,call_id uuid not null,caller_id uuid not null,recipient_id uuid not null,status text not null,expires_at timestamptz not null);

-- Real PostgreSQL with intentionally offline replicas of Vault and pg_net's SQL contract.
create schema vault;
create table vault.decrypted_secrets(name text,decrypted_secret text);
create schema net;
create table net.requests(id bigint generated always as identity,url text, body jsonb,headers jsonb,timeout_milliseconds integer);
create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds integer)
returns bigint language sql as $$
  insert into net.requests(url,body,headers,timeout_milliseconds) values($1,$2,$3,$4) returning id;
$$;
\ir ../supabase/migrations/20261217145840_gyste_native_enroll_registry.sql
\ir ../supabase/migrations/20261217152207_gyste_native_call_outbox.sql
\ir ../supabase/migrations/20261217192100_gyste_native_signed_wake.sql
insert into vault.decrypted_secrets values ('gyste_native_cron_v1_abcdefghijklmnopqrst', repeat('a',64));

do $test$
declare r record;
  h text;
  s constant text := 'abcdefghijklmnopqrst';
  n constant uuid := '10000000-0000-4000-8000-000000000004';
  p constant uuid := '10000000-0000-4000-8000-000000000003';
  a constant uuid := '10000000-0000-4000-8000-000000000001';
  b constant uuid := '10000000-0000-4000-8000-000000000002';
begin
  foreach h in array array['anon','authenticated','service_role'] loop
    if pg_catalog.has_schema_privilege(h,'gyste_native_cron','USAGE') or
       pg_catalog.has_function_privilege(h,'gyste_native_cron.wake_v1(text)','EXECUTE')
    then raise exception 'broad access: %',h; end if;
  end loop;
  if gyste_native_cron.wake_v1(s) is not null then raise exception 'default enabled'; end if;
  update public.gyste_native_call_dispatch_settings_v1 set enabled=true;
  if gyste_native_cron.wake_v1(s) is not null then raise exception 'idle wake'; end if;
  insert into public.gyste_call_invites values (n,p,a,b,'pending',clock_timestamp()+interval '40 seconds');
  if gyste_native_cron.wake_v1('https://outside.invalid') is not null then raise exception 'invalid ref'; end if;
  if gyste_native_cron.wake_v1('bcdefghijklmnopqrstu') is not null then raise exception 'missing vault entry'; end if;
  insert into vault.decrypted_secrets values ('gyste_native_cron_v1_'||s, repeat('a',64));
  if gyste_native_cron.wake_v1(s) is not null then raise exception 'ambiguous vault entry'; end if;
  delete from vault.decrypted_secrets;
  insert into vault.decrypted_secrets values ('gyste_native_cron_v1_'||s, repeat('a',64));
  if gyste_native_cron.wake_v1(s) is null then raise exception 'no wake for due invite'; end if;
  if gyste_native_cron.wake_v1(s) is not null then raise exception 'duplicate wake'; end if;
  select * into strict r from net.requests;
  if r.url <> 'https://abcdefghijklmnopqrst.supabase.co/functions/v1/gyste-native-dispatch' or
     r.body <> '{}'::jsonb or r.timeout_milliseconds <> 19000 or
     r.headers ? 'x-gyste-native-cron' or r.headers::text like '%'||repeat('a',64)||'%' then
    raise exception 'request crossed boundary or included secret';
  end if;
  h := r.headers->>'x-gyste-native-signature';
  if h is distinct from encode(extensions.hmac(
      'gyste-native-dispatch:v1:'||s||':'||(r.headers->>'x-gyste-native-at'),
      repeat('a',64),'sha256'),'hex')
  then raise exception 'incorrect HMAC'; end if;
  update gyste_native_cron.wake_state_v1 set last_queued_at=clock_timestamp()-interval '10 seconds';
  update public.gyste_native_call_outbox_v1 set leased_until=clock_timestamp()+interval '20 seconds';
  if gyste_native_cron.wake_v1(s) is not null then raise exception 'wake for already leased invite'; end if;
  update public.gyste_native_call_outbox_v1 set leased_until=null,expires_at=clock_timestamp()-interval '1 second';
  if gyste_native_cron.wake_v1(s) is not null then raise exception 'wake for expired invite'; end if;
  update public.gyste_native_call_outbox_v1 set expires_at=clock_timestamp()+interval '20 seconds';
  update public.gyste_native_call_dispatch_settings_v1 set enabled=false;
  if gyste_native_cron.wake_v1(s) is not null then raise exception 'rollback switch ignored'; end if;
end
$test$;
select 'signed wake: true PostgreSQL, no external HTTP' as result;
