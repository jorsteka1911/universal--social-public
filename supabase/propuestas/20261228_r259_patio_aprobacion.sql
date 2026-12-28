-- r259 · El Patio: el enlace solo permite SOLICITAR la entrada. La persona responsable aprueba a cada una.
-- PROPUESTA: no aplicada. Requiere el permiso de Jorge.
-- Motivo: con r183, quien recibía un enlace reenviado entraba sin aprobación y veía todo lo anterior.
-- Los enlaces antiguos quedan cubiertos: cambia lo que hace unirse, no el código.
-- Solo añade una tabla y sustituye tres funciones. No borra filas. Quien ya es miembro no cambia.
begin;
do $$ begin
  if to_regclass('public.gyste_family_requests') is not null then raise exception 'r259: ya está aplicada'; end if;
  if to_regprocedure('public.gyste_family_join(text,boolean)') is null or to_regprocedure('gyste_private.family_audience_v1(uuid,uuid,boolean)') is null
    then raise exception 'r259: falta r183'; end if;
end $$;

create table public.gyste_family_requests (
  group_id uuid not null references public.gyste_family_groups(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  follow_family boolean not null default false,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (group_id, user_id)
);
create index gyste_family_requests_user_idx on public.gyste_family_requests(user_id);
alter table public.gyste_family_requests enable row level security;
revoke all on public.gyste_family_requests from public, anon, authenticated;
grant select on public.gyste_family_requests to authenticated;
-- Solo la persona responsable, con cuenta activa, ve quién pide entrar. Quien pide no ve la decisión ni a otras personas.
create policy gyste_family_requests_owner_read on public.gyste_family_requests for select to authenticated
  using (gyste_private.family_member_v1(group_id) and exists (
    select 1 from public.gyste_family_groups g where g.id = group_id and g.owner_id = (select auth.uid())));

-- Enlaces nuevos: 7 días. Los existentes conservan su fecha.
alter table public.gyste_family_groups alter column invite_expires_at set default now() + interval '7 days';

create or replace function public.gyste_family_preview(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_key text;
  g public.gyste_family_groups%rowtype;
begin
  if v_uid is not null then
    if not gyste_private.account_visible_v1(v_uid) then return null; end if;
    v_key := 'p:u:' || v_uid::text;
  else
    v_key := 'p:ip:' || md5(coalesce(split_part(nullif(current_setting('request.headers', true), '')::json->>'x-forwarded-for', ',', 1), 'sin-ip'));
  end if;
  if not gyste_private.family_rate_v1(v_key, 30, interval '10 minutes') then
    raise exception 'GYSTE_FAMILIA_DEMASIADOS: espera unos minutos' using errcode = '54000';
  end if;
  p_code := lower(btrim(coalesce(p_code, '')));
  if p_code !~ '^[a-z2-9]{10}$' then return null; end if;
  select * into g from public.gyste_family_groups
   where invite_code = p_code and closed_at is null and invites_open and invite_expires_at > now();
  if not found or not gyste_private.account_visible_v1(g.owner_id) then return null; end if;
  if v_uid is not null and not gyste_private.can_contact(g.owner_id) then return null; end if;
  return jsonb_build_object(
    'name', g.name, 'emoji', g.emoji, 'kind', g.kind,
    'owner', coalesce(nullif(split_part(btrim((select p.display_name from public.gyste_profiles p where p.user_id = g.owner_id)), ' ', 1), ''), 'Alguien'),
    'members', (select count(*) from public.gyste_family_members m where m.group_id = g.id and m.left_at is null),
    'expires_at', g.invite_expires_at,
    'requested', v_uid is not null and exists (select 1 from public.gyste_family_requests q where q.group_id = g.id and q.user_id = v_uid and q.status = 'pending'),
    'approval', true,
    'joined', v_uid is not null and exists (select 1 from public.gyste_family_members m where m.group_id = g.id and m.user_id = v_uid and m.left_at is null));
end $$;

create or replace function public.gyste_family_join(p_code text, p_follow boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := gyste_private.family_guard_v1();
  g public.gyste_family_groups%rowtype;
  v_prev public.gyste_family_members%rowtype;
  v_status text;
begin
  -- v4: el intento se cuenta SIEMPRE. Los fallos esperados no lanzan error (eso desharía el contador): devuelven
  -- {ok:false, error:...} y la transacción termina bien, con el intento ya anotado.
  if not gyste_private.family_rate_v1('j:' || v_uid::text, 20, interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_DEMASIADOS');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('gyste_family_user:' || v_uid::text, 0));
  select * into g from public.gyste_family_groups
   where invite_code = lower(btrim(coalesce(p_code, ''))) and closed_at is null
   for update;
  if not found or not g.invites_open or g.invite_expires_at <= now() or not gyste_private.account_visible_v1(g.owner_id) then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_NO_EXISTE');
  end if;
  select * into v_prev from public.gyste_family_members where group_id = g.id and user_id = v_uid;
  if found and v_prev.left_at is null then
    return jsonb_build_object('ok', true, 'id', g.id, 'already', true, 'linked', 0);
  end if;
  if found and v_prev.left_reason = 'removed' then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_NO_DISPONIBLE');
  end if;
  -- Bloqueos con CUALQUIER miembro activo (en los dos sentidos).
  if exists (select 1 from public.gyste_family_members fm join public.gyste_blocks b
       on (b.blocker_id = fm.user_id and b.blocked_id = v_uid) or (b.blocker_id = v_uid and b.blocked_id = fm.user_id)
     where fm.group_id = g.id and fm.left_at is null) then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_NO_DISPONIBLE');
  end if;
  if (select count(*) from public.gyste_family_members where group_id = g.id and left_at is null) >= 30 then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_LLENA');
  end if;
  if (select count(*) from public.gyste_family_members fx join public.gyste_family_groups gg on gg.id = fx.group_id
      where fx.user_id = v_uid and fx.left_at is null and gg.closed_at is null) >= 10 then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_LIMITE');
  end if;
  -- r259: el enlace YA NO da entrada. Solo deja una solicitud; quien no está aprobado no es miembro y no ve nada.
  select status into v_status from public.gyste_family_requests where group_id = g.id and user_id = v_uid;
  if v_status = 'rejected' then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_NO_DISPONIBLE');
  end if;
  if v_status is distinct from 'pending' and
     (select count(*) from public.gyste_family_requests where group_id = g.id and status = 'pending') >= 30 then
    return jsonb_build_object('ok', false, 'error', 'GYSTE_FAMILIA_LLENA');
  end if;
  insert into public.gyste_family_requests as r (group_id, user_id, follow_family) values (g.id, v_uid, coalesce(p_follow, false))
  on conflict (group_id, user_id) do update set status = 'pending', follow_family = excluded.follow_family,
    requested_at = case when r.status = 'pending' then r.requested_at else now() end, decided_at = null;
  return jsonb_build_object('ok', true, 'pending', true);
end $$;

create or replace function public.gyste_family_new_code(p_group uuid, p_days int default 7)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1(); v_code text; v_until timestamptz;
begin
  if not exists (select 1 from public.gyste_family_groups where id = p_group and owner_id = v_uid and closed_at is null for update) then
    raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501';
  end if;
  v_until := now() + make_interval(days => least(greatest(coalesce(p_days, 7), 1), 90));
  loop
    v_code := gyste_private.family_code_v1();
    exit when not exists (select 1 from public.gyste_family_groups where invite_code = v_code);
  end loop;
  update public.gyste_family_groups set invite_code = v_code, invite_expires_at = v_until, invites_open = true
   where id = p_group and owner_id = v_uid;
  return jsonb_build_object('code', v_code, 'expires_at', v_until);
end $$;

-- Aprobar o rechazar. Mismo orden de cerraduras que unirse: persona y después Patio.
create function public.gyste_family_decide(p_group uuid, p_user uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := gyste_private.family_guard_v1();
  v_req public.gyste_family_requests%rowtype;
  v_prev public.gyste_family_members%rowtype;
  v_linked int := 0;
begin
  if p_user is null or p_accept is null then raise exception 'GYSTE_FAMILIA_NO_PERMITIDO' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gyste_family_user:' || p_user::text, 0));
  if not exists (select 1 from public.gyste_family_groups where id = p_group and owner_id = v_uid and closed_at is null for update) then
    raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501';
  end if;
  select * into v_req from public.gyste_family_requests where group_id = p_group and user_id = p_user for update;
  if not found or v_req.status = 'approved' then raise exception 'GYSTE_FAMILIA_SIN_SOLICITUD' using errcode = 'P0002'; end if;
  if not p_accept then
    update public.gyste_family_requests set status = 'rejected', decided_at = now() where group_id = p_group and user_id = p_user;
    return jsonb_build_object('ok', true, 'accepted', false);
  end if;
  if not gyste_private.account_visible_v1(p_user) then raise exception 'GYSTE_FAMILIA_NO_PERMITIDO' using errcode = '22023'; end if;
  -- Se repiten las comprobaciones: pudo cambiar algo desde que se pidió.
  if exists (select 1 from public.gyste_family_members fm join public.gyste_blocks b
       on (b.blocker_id = fm.user_id and b.blocked_id = p_user) or (b.blocker_id = p_user and b.blocked_id = fm.user_id)
     where fm.group_id = p_group and fm.left_at is null) then
    raise exception 'GYSTE_FAMILIA_NO_PERMITIDO' using errcode = '22023';
  end if;
  if (select count(*) from public.gyste_family_members where group_id = p_group and left_at is null) >= 30 then
    raise exception 'GYSTE_FAMILIA_LLENA' using errcode = '54000';
  end if;
  if (select count(*) from public.gyste_family_members fx join public.gyste_family_groups gg on gg.id = fx.group_id
      where fx.user_id = p_user and fx.left_at is null and gg.closed_at is null) >= 10 then
    raise exception 'GYSTE_FAMILIA_LIMITE_PERSONA' using errcode = '54000';
  end if;
  select * into v_prev from public.gyste_family_members where group_id = p_group and user_id = p_user;
  if found and (v_prev.left_at is null or v_prev.left_reason = 'removed') then
    raise exception 'GYSTE_FAMILIA_NO_PERMITIDO' using errcode = '22023';
  end if;
  insert into public.gyste_family_members(group_id, user_id, role, follow_family) values (p_group, p_user, 'member', v_req.follow_family)
  on conflict (group_id, user_id) do update set left_at = null, left_reason = null, joined_at = now(), follow_family = excluded.follow_family;
  update public.gyste_family_requests set status = 'approved', decided_at = now() where group_id = p_group and user_id = p_user;
  if v_req.follow_family then v_linked := gyste_private.family_link_v1(p_group, p_user); end if;
  perform gyste_private.family_audience_v1(p_group, p_user, true);
  return jsonb_build_object('ok', true, 'accepted', true, 'linked', v_linked);
end $$;
revoke all on function public.gyste_family_decide(uuid, uuid, boolean) from public, anon;
grant execute on function public.gyste_family_decide(uuid, uuid, boolean) to authenticated;
commit;
