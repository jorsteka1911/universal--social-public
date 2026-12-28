-- r259 · Reversión SIN BORRAR DATOS: vuelven las tres funciones de r183 y la tabla queda sin permisos.
-- OJO: al revertir, un enlace vuelve a dar entrada directa. Por eso se cierran antes todas las invitaciones abiertas;
-- la persona responsable puede crear un enlace nuevo cuando quiera.
begin;
update public.gyste_family_groups set invites_open = false where invites_open;
revoke all on function public.gyste_family_decide(uuid, uuid, boolean) from authenticated;
revoke select on public.gyste_family_requests from authenticated;
alter table public.gyste_family_groups alter column invite_expires_at set default now() + interval '30 days';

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
    'joined', v_uid is not null and exists (select 1 from public.gyste_family_members m where m.group_id = g.id and m.user_id = v_uid and m.left_at is null));
end $$;

create or replace function public.gyste_family_join(p_code text, p_follow boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := gyste_private.family_guard_v1();
  g public.gyste_family_groups%rowtype;
  v_prev public.gyste_family_members%rowtype;
  v_linked int := 0;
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
  if v_prev.user_id is not null then
    update public.gyste_family_members
       set left_at = null, left_reason = null, joined_at = now(), follow_family = coalesce(p_follow, false)
     where group_id = g.id and user_id = v_uid;
  else
    insert into public.gyste_family_members(group_id, user_id, role, follow_family) values (g.id, v_uid, 'member', coalesce(p_follow, false));
  end if;
  if coalesce(p_follow, false) then v_linked := gyste_private.family_link_v1(g.id, v_uid); end if;
  perform gyste_private.family_audience_v1(g.id, v_uid, true);
  return jsonb_build_object('ok', true, 'id', g.id, 'already', false, 'linked', v_linked);
end $$;

create or replace function public.gyste_family_new_code(p_group uuid, p_days int default 30)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1(); v_code text; v_until timestamptz;
begin
  if not exists (select 1 from public.gyste_family_groups where id = p_group and owner_id = v_uid and closed_at is null for update) then
    raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501';
  end if;
  v_until := now() + make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90));
  loop
    v_code := gyste_private.family_code_v1();
    exit when not exists (select 1 from public.gyste_family_groups where invite_code = v_code);
  end loop;
  update public.gyste_family_groups set invite_code = v_code, invite_expires_at = v_until, invites_open = true
   where id = p_group and owner_id = v_uid;
  return jsonb_build_object('code', v_code, 'expires_at', v_until);
end $$;
commit;
