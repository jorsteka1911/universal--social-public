-- Preparation only. No extensions enabled, no jobs scheduled, no live requests.
begin;
create schema gyste_native_cron;
revoke all on schema gyste_native_cron from public, anon, authenticated, service_role;
create table gyste_native_cron.wake_state_v1 (
  singleton boolean primary key default true check(singleton),
  last_queued_at timestamptz not null
);
revoke all on table gyste_native_cron.wake_state_v1 from public, anon, authenticated, service_role;

-- Runs as the restricted database jobs operator, never as a public RPC.
-- No long-lived credentials pass through the asynchronous HTTP queue.
create function gyste_native_cron.wake_v1(p_project_ref text)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  t_now timestamptz;
  epoch text;
  secret_material text;
  signature text;
  request_id bigint;
begin
  if p_project_ref is null or p_project_ref !~ '^[a-z]{20}$' then return null; end if;
  if not exists(select 1 from public.gyste_native_call_dispatch_settings_v1 where enabled) then return null; end if;
  if not pg_catalog.pg_try_advisory_xact_lock(1197036357, 2) then return null; end if;
  t_now := pg_catalog.clock_timestamp();
  if exists (select 1 from gyste_native_cron.wake_state_v1
    where last_queued_at > t_now - interval '4 seconds') then return null; end if;
  -- An idle tick never decrypts anything or invokes an Edge Function.
  if not exists(select 1 from public.gyste_native_call_outbox_v1 q
      where not q.done and q.attempts < 5 and q.expires_at > t_now
      and q.next_at <= t_now and (q.leased_until is null or q.leased_until <= t_now))
  then return null; end if;

  -- Exactly one Vault entry, named for the destination project.
  select case when pg_catalog.count(*) = 1 then pg_catalog.min(v.decrypted_secret) end
    into secret_material from vault.decrypted_secrets v
    where v.name = 'gyste_native_cron_v1_' || p_project_ref;
  if secret_material is null or secret_material !~ '^[0-9a-f]{64}$' then return null; end if;
  epoch := pg_catalog.floor(extract(epoch from pg_catalog.clock_timestamp()))::bigint::text;
  signature := pg_catalog.encode(extensions.hmac(
      pg_catalog.convert_to('gyste-native-dispatch:v1:' || p_project_ref || ':' || epoch, 'UTF8'),
      pg_catalog.convert_to(secret_material, 'UTF8'), 'sha256'), 'hex');
  select net.http_post(
      url := 'https://' || p_project_ref || '.supabase.co/functions/v1/gyste-native-dispatch',
      body := '{}'::jsonb,
      headers := pg_catalog.jsonb_build_object('content-type','application/json',
        'x-gyste-native-at',epoch,'x-gyste-native-signature',signature),
      timeout_milliseconds := 19000
  ) into request_id;
  if request_id is not null then
    insert into gyste_native_cron.wake_state_v1(singleton,last_queued_at) values(true,t_now)
      on conflict (singleton) do update set last_queued_at=excluded.last_queued_at;
  end if;
  return request_id;
end;
$$;
revoke all on function gyste_native_cron.wake_v1(text) from public, anon, authenticated, service_role;
commit;
