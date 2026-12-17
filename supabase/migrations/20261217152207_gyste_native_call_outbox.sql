-- Staging only. No live scheduler, network call or Web Push mutation.
begin;
create table public.gyste_native_call_dispatch_settings_v1 (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false
);
insert into public.gyste_native_call_dispatch_settings_v1(enabled) values(false);
create table public.gyste_native_call_outbox_v1 (
  notification_id uuid not null,
  intent text not null check(intent in ('incoming','ended')),
  expires_at timestamptz not null,
  next_at timestamptz not null default pg_catalog.now(),
  attempts integer not null default 0,
  lease uuid,
  leased_until timestamptz,
  done boolean not null default false,
  primary key(notification_id,intent)
);
create index gyste_native_call_outbox_due_v1 on public.gyste_native_call_outbox_v1(next_at) where not done;
create table public.gyste_native_call_device_sends_v1 (
  notification_id uuid not null,
  intent text not null,
  installation_id uuid not null,
  lease uuid not null,
  outcome text not null check(outcome in ('sending','provider_accepted','retryable','not_sent')),
  primary key(notification_id,intent,installation_id),
  foreign key(notification_id,intent) references public.gyste_native_call_outbox_v1(notification_id,intent) on delete cascade
);
alter table public.gyste_native_call_dispatch_settings_v1 enable row level security;
alter table public.gyste_native_call_outbox_v1 enable row level security;
alter table public.gyste_native_call_device_sends_v1 enable row level security;
revoke all on public.gyste_native_call_dispatch_settings_v1, public.gyste_native_call_outbox_v1,
  public.gyste_native_call_device_sends_v1 from public, anon, authenticated, service_role;

create function public.gyste_native_invite_outbox_trigger_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare phase text;
begin
  if not exists(select 1 from public.gyste_native_call_dispatch_settings_v1 where enabled) then return new; end if;
  if tg_op = 'INSERT' and new.status = 'pending' then phase := 'incoming';
  elsif tg_op = 'UPDATE' then
    if old.status = 'pending' and new.status in ('accepted','rejected','cancelled','expired') then phase := 'ended'; end if;
  end if;
  if phase is null or new.caller_id = new.recipient_id or new.expires_at <= pg_catalog.clock_timestamp()
     or new.expires_at > pg_catalog.clock_timestamp() + interval '60 seconds' then return new; end if;
  insert into public.gyste_native_call_outbox_v1(notification_id,intent,expires_at)
    values(new.notification_id,phase,new.expires_at) on conflict do nothing;
  return new;
exception when others then
  -- Native opt-in must not take down existing invites. Do not log account/call IDs.
  raise log 'GYSTE native outbox unavailable: SQLSTATE %', sqlstate;
  return new;
end;
$$;
revoke all on function public.gyste_native_invite_outbox_trigger_v1() from public, anon, authenticated, service_role;
create trigger gyste_native_call_invites_outbox_v1 after insert or update of status on public.gyste_call_invites
  for each row execute function public.gyste_native_invite_outbox_trigger_v1();

create function public.gyste_native_outbox_lease_v1()
returns table(notification_id uuid,intent text,lease uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.gyste_native_call_dispatch_settings_v1 where enabled) then return; end if;
  delete from public.gyste_native_call_outbox_v1 d where (d.notification_id,d.intent) in (
    select q.notification_id,q.intent from public.gyste_native_call_outbox_v1 q
      where q.expires_at < pg_catalog.now()-interval '1 hour' limit 100 for update skip locked
  );
  return query with eligible as (
    select q.notification_id,q.intent from public.gyste_native_call_outbox_v1 q
     where not q.done and q.attempts < 5 and q.expires_at > pg_catalog.now()
       and q.next_at <= pg_catalog.now() and (q.leased_until is null or q.leased_until <= pg_catalog.now())
     order by q.expires_at, q.next_at limit 5 for update skip locked
  )
  update public.gyste_native_call_outbox_v1 d
     set lease=pg_catalog.gen_random_uuid(),leased_until=pg_catalog.now()+interval '20 seconds',attempts=d.attempts+1
     from eligible k where d.notification_id=k.notification_id and d.intent=k.intent
     returning d.notification_id,d.intent,d.lease;
end;
$$;

-- Exactly the active leased invite plus active native opt-ins. No browser subscription needed.
create function public.gyste_native_outbox_context_v1(p_notice uuid,p_intent text,p_lease uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'invite',pg_catalog.jsonb_build_object('notification_id',i.notification_id,'call_id',i.call_id,
      'caller_id',i.caller_id,'recipient_id',i.recipient_id,'status',i.status,
      'expires_at',i.expires_at),
    'devices',coalesce((
      select pg_catalog.jsonb_agg(d) from (
        select d.installation_id,d.account_id,d.fcm_token,pg_catalog.encode(d.token_sha,'hex') as binding
          from public.gyste_native_push_devices_v1 d join auth.sessions s
            on s.id=d.session_id and s.user_id=d.account_id
          where d.account_id=i.recipient_id and (s.not_after is null or s.not_after>pg_catalog.now())
          order by d.updated_at desc,d.installation_id limit 5
      ) d
    ),'[]'::jsonb)
  )
  from public.gyste_native_call_outbox_v1 o join public.gyste_call_invites i using(notification_id)
  where o.notification_id=p_notice and o.intent=p_intent and o.lease=p_lease and not o.done
    and o.leased_until>pg_catalog.now() and o.expires_at= i.expires_at
    and i.expires_at>pg_catalog.now() and i.caller_id<>i.recipient_id
    and ((p_intent='incoming' and i.status='pending')
      or (p_intent='ended' and i.status in ('accepted','rejected','cancelled','expired')))
    and exists(select 1 from public.gyste_native_call_dispatch_settings_v1 where enabled)
    and not exists(select 1 from public.gyste_blocks b where
      (b.blocker_id=i.caller_id and b.blocked_id=i.recipient_id)
      or (b.blocker_id=i.recipient_id and b.blocked_id=i.caller_id));
$$;

create function public.gyste_native_outbox_device_v1(
  p_notice uuid,p_intent text,p_lease uuid,p_installation uuid,p_binding text,p_outcome text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  if p_outcome is null then
    c:=public.gyste_native_outbox_context_v1(p_notice,p_intent,p_lease);
    if not exists(select 1 from pg_catalog.jsonb_array_elements(c->'devices') as d
      where d->>'installation_id'=p_installation::text and d->>'binding'=p_binding) then return false; end if;
    insert into public.gyste_native_call_device_sends_v1 as existing
      (notification_id,intent,installation_id,lease,outcome)
      values(p_notice,p_intent,p_installation,p_lease,'sending')
      on conflict (notification_id,intent,installation_id) do update set lease=p_lease,outcome='sending'
       where existing.lease<>p_lease and existing.outcome in ('sending','retryable');
    return found;
  end if;
  if p_outcome not in ('provider_accepted','retryable','not_sent') then return false; end if;
  update public.gyste_native_call_device_sends_v1 d set outcome=p_outcome
   where d.notification_id=p_notice and d.intent=p_intent and d.installation_id=p_installation
    and d.lease=p_lease and d.outcome='sending'
    and exists(select 1 from public.gyste_native_call_outbox_v1 q
      where q.notification_id=p_notice and q.intent=p_intent and q.lease=p_lease
       and q.leased_until>pg_catalog.now() and not q.done);
  return found;
end;
$$;

create function public.gyste_native_outbox_finish_v1(p_notice uuid,p_intent text,p_lease uuid,p_retry boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.gyste_native_call_outbox_v1 q
     set done=(not coalesce(p_retry,false) or q.attempts>=5 or q.expires_at<=pg_catalog.now()+interval '3 seconds'),
         next_at=pg_catalog.now()+interval '3 seconds',lease=null,leased_until=null
     where q.notification_id=p_notice and q.intent=p_intent and q.lease=p_lease
       and q.leased_until>pg_catalog.now() and not q.done;
  return found;
end;
$$;
revoke all on function public.gyste_native_outbox_lease_v1(),
  public.gyste_native_outbox_context_v1(uuid,text,uuid),
  public.gyste_native_outbox_device_v1(uuid,text,uuid,uuid,text,text),
  public.gyste_native_outbox_finish_v1(uuid,text,uuid,boolean) from public, anon, authenticated, service_role;
grant execute on function public.gyste_native_outbox_lease_v1(),
  public.gyste_native_outbox_context_v1(uuid,text,uuid),
  public.gyste_native_outbox_device_v1(uuid,text,uuid,uuid,text,text),
  public.gyste_native_outbox_finish_v1(uuid,text,uuid,boolean) to service_role;
commit;
