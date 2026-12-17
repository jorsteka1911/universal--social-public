-- Staging only. No changes to the existing Web Push/VAPID tables.
begin;
create table public.gyste_native_push_devices_v1 (
  installation_id uuid primary key,
  account_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  fcm_token text not null check (pg_catalog.octet_length(fcm_token) between 32 and 4096 and fcm_token !~ '[^A-Za-z0-9:_-]'),
  token_sha bytea not null check (pg_catalog.octet_length(token_sha) = 32),
  opted_in_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  unique (token_sha)
);
create index gyste_native_push_devices_v1_account_idx
  on public.gyste_native_push_devices_v1(account_id);
alter table public.gyste_native_push_devices_v1 enable row level security;
revoke all on public.gyste_native_push_devices_v1 from public, anon, authenticated, service_role;
comment on table public.gyste_native_push_devices_v1 is
  'Private native FCM credentials. No direct client or service_role table grants. Use the reviewed RPCs.';

create table public.gyste_native_push_enroll_rate_v1 (
  account_id uuid primary key references auth.users(id) on delete cascade,
  window_starts timestamptz not null,
  attempt_count integer not null check (attempt_count between 1 and 20)
);
alter table public.gyste_native_push_enroll_rate_v1 enable row level security;
revoke all on public.gyste_native_push_enroll_rate_v1 from public, anon, authenticated, service_role;

-- Owner needs to read private auth.sessions; exposed execution is service_role only.
create function public.gyste_native_device_mutate_v1(
  p_action text, p_account_id uuid, p_session_id uuid, p_installation_id uuid, p_token text
) returns text language plpgsql security definer set search_path = '' as $$
declare
  t_now timestamptz;
  p_sha bytea;
  lease_started timestamptz;
begin
  if p_action is null or p_action not in ('register', 'revoke')
     or p_account_id is null or p_session_id is null or p_installation_id is null
     or (p_action = 'register' and (p_token is null or pg_catalog.octet_length(p_token) not between 32 and 4096 or p_token ~ '[^A-Za-z0-9:_-]'))
     or (p_action = 'revoke' and p_token is not null) then
    return 'conflict';
  end if;
  -- Single narrow enrollment lock serializes device ownership, token transfer
  -- and account cap across different callers. Never held across network I/O.
  perform pg_catalog.pg_advisory_xact_lock(1197036357, 1);
  t_now := pg_catalog.clock_timestamp();
  select s.created_at into lease_started from auth.sessions s
    where s.id = p_session_id and s.user_id = p_account_id
      and (s.not_after is null or s.not_after > t_now)
    for key share;
  if not found then return 'inactive'; end if;

  -- Logout must remain possible when registration traffic is limited. Late
  -- revoke from an old session or another account cannot erase a newer binding.
  if p_action = 'revoke' then
    delete from public.gyste_native_push_devices_v1 d
      where d.installation_id = p_installation_id
        and d.account_id = p_account_id and d.session_id = p_session_id;
    return 'changed';
  end if;

  insert into public.gyste_native_push_enroll_rate_v1 as q
    (account_id, window_starts, attempt_count) values(p_account_id, t_now, 1)
  on conflict (account_id) do update set
    window_starts = case when q.window_starts <= t_now - interval '60 seconds'
                          then t_now else q.window_starts end,
    attempt_count = case when q.window_starts <= t_now - interval '60 seconds'
                          then 1 else q.attempt_count + 1 end
  where q.window_starts <= t_now - interval '60 seconds' or q.attempt_count < 20;
  if not found then return 'conflict'; end if;
  p_sha := pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'));

  -- A live binding cannot be commandeered by another account or installation.
  if exists (
    select 1 from public.gyste_native_push_devices_v1 d
      join auth.sessions s on s.id = d.session_id and s.user_id = d.account_id
      where (s.not_after is null or s.not_after > t_now)
        and (
          (d.installation_id = p_installation_id and (
             d.account_id <> p_account_id or (d.session_id <> p_session_id and
               (lease_started is null or s.created_at is null or lease_started <= s.created_at))))
            or (d.token_sha = p_sha and d.installation_id <> p_installation_id)
        )
  ) then return 'conflict'; end if;

  -- Discard stale private token bindings (not user content) before rotation.
  delete from public.gyste_native_push_devices_v1 d
    where (d.account_id = p_account_id or d.installation_id = p_installation_id or d.token_sha = p_sha)
      and not exists (
        select 1 from auth.sessions s where s.id = d.session_id and s.user_id = d.account_id
          and (s.not_after is null or s.not_after > t_now)
      );
  if (select count(*) from public.gyste_native_push_devices_v1 d
       where d.account_id = p_account_id and d.installation_id <> p_installation_id) >= 5 then
    return 'conflict';
  end if;
  insert into public.gyste_native_push_devices_v1
    (installation_id, account_id, session_id, fcm_token, token_sha, opted_in_at, updated_at)
    values (p_installation_id, p_account_id, p_session_id, p_token, p_sha, t_now, t_now)
    on conflict (installation_id) do update set
      session_id = excluded.session_id, fcm_token = excluded.fcm_token, token_sha = excluded.token_sha,
      updated_at = t_now;
  return 'changed';
end;
$$;
revoke all on function public.gyste_native_device_mutate_v1(text, uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.gyste_native_device_mutate_v1(text, uuid, uuid, uuid, text) to service_role;

create function public.gyste_native_devices_for_recipient_v1(p_account_id uuid)
returns table(installation_id uuid, account_id uuid, fcm_token text)
language sql stable security definer set search_path = '' as $$
  select d.installation_id, d.account_id, d.fcm_token
  from public.gyste_native_push_devices_v1 d
  join auth.sessions s on s.id = d.session_id and s.user_id = d.account_id
  where d.account_id = p_account_id and (s.not_after is null or s.not_after > pg_catalog.statement_timestamp())
  order by d.updated_at desc, d.installation_id
  limit 5;
$$;
revoke all on function public.gyste_native_devices_for_recipient_v1(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.gyste_native_devices_for_recipient_v1(uuid) to service_role;
commit;
