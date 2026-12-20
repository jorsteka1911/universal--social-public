-- r183 · Grupo familiar con un solo enlace.
-- Solo añade cosas nuevas: 2 tablas, 8 funciones, 2 políticas. No cambia ni borra nada que ya exista.
-- v2: SIN NINGUNA ORDEN DE BORRAR. Salir, quitar a alguien o cerrar un Patio solo MARCA la fila
--     (left_at / closed_at); nunca se borra nada.
--
-- Cómo funciona:
--  * Una persona crea su grupo familiar (nombre + emoji) y recibe un código secreto de 10 letras.
--    El enlace es https://gyste2025.vercel.app/?familia=CODIGO
--  * Quien abre el enlace ve «X te invita a 🏡 Familia…» y, al unirse, entra en el grupo y queda
--    siguiéndose mutuamente con todos los miembros: aparecen juntos en «Mi Círculo» al instante.
--    Se respetan los bloqueos (si dos personas se bloquean, no se crea el seguimiento entre ellas)
--    y las cuentas desactivadas (r181).
--  * Solo los miembros ven el grupo, sus miembros y el código. Nadie puede escribir en las tablas
--    directamente: todo pasa por funciones que comprueban quién llama.
--  * Las publicaciones «para la familia» usan el sistema que ya existe de «personas seleccionadas»
--    (gyste_publish_with_audience_v1): no hace falta tocar las publicaciones.
--  * Límites: 30 miembros por grupo, 3 grupos creados por persona, 10 grupos a los que pertenecer.
--  * Si una cuenta se borra definitivamente (Fase 2, todavía apagada), sus filas se van con ella
--    (regla de clave foránea ON DELETE CASCADE; no es una orden de borrar que se ejecute ahora).

begin;

do $$
begin
  if to_regclass('public.gyste_family_groups') is not null or to_regclass('public.gyste_family_members') is not null
     or exists (select 1 from pg_proc where proname like 'gyste_family%') then
    raise exception 'r183: ya existe algún objeto con estos nombres; no se aplica nada';
  end if;
end $$;

-- 1. Tablas.
create table public.gyste_family_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  emoji text not null default '🏡' check (char_length(emoji) between 1 and 8),
  -- Toda familia cuenta: de sangre, adoptiva, la que elegimos, o simplemente «familia».
  kind text not null default 'familia' check (kind in ('familia', 'sangre', 'adoptiva', 'elegida')),
  invite_code text not null unique check (invite_code ~ '^[a-z2-9]{10}$'),
  created_at timestamptz not null default now(),
  closed_at timestamptz            -- se marca al cerrar el Patio; nunca se borra
);
create index gyste_family_groups_owner_idx on public.gyste_family_groups(owner_id);

create table public.gyste_family_members (
  group_id uuid not null references public.gyste_family_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,             -- se marca al salir o al ser quitado; nunca se borra
  left_reason text check (left_reason in ('left', 'removed')),
  primary key (group_id, user_id)
);
create index gyste_family_members_user_idx on public.gyste_family_members(user_id);

alter table public.gyste_family_groups enable row level security;
alter table public.gyste_family_members enable row level security;
revoke all on public.gyste_family_groups, public.gyste_family_members from public, anon, authenticated;
grant select on public.gyste_family_groups, public.gyste_family_members to authenticated;

-- ¿Soy miembro de este grupo? (SECURITY DEFINER para no entrar en bucle con las políticas)
create function gyste_private.family_member_v1(p_group uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.gyste_family_members m join public.gyste_family_groups g on g.id = m.group_id
                 where m.group_id = p_group and m.user_id = auth.uid() and m.left_at is null and g.closed_at is null);
$$;
revoke all on function gyste_private.family_member_v1(uuid) from public, anon;
grant execute on function gyste_private.family_member_v1(uuid) to authenticated;

create policy gyste_family_groups_read on public.gyste_family_groups for select to authenticated
  using (gyste_private.family_member_v1(id));
create policy gyste_family_members_read on public.gyste_family_members for select to authenticated
  using (left_at is null and gyste_private.family_member_v1(group_id));

-- Código secreto: 10 caracteres sin letras confusas (sin 0, 1, o, l…).
create function gyste_private.family_code_v1()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet text := 'abcdefghijkmnpqrstuvwxyz23456789';
  b bytea := extensions.gen_random_bytes(10);
  out text := '';
begin
  for i in 0..9 loop
    out := out || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return out;
end $$;
revoke all on function gyste_private.family_code_v1() from public, anon, authenticated;

-- 2. Crear un grupo.
create function public.gyste_family_create(p_name text, p_emoji text default '🏡', p_kind text default 'familia')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_code text;
begin
  if v_uid is null then raise exception 'GYSTE_SIN_SESION' using errcode = '42501'; end if;
  if (select count(*) from public.gyste_family_groups where owner_id = v_uid and closed_at is null) >= 3 then
    raise exception 'GYSTE_FAMILIA_LIMITE: puedes crear como máximo 3 grupos' using errcode = '54000';
  end if;
  if (select count(*) from public.gyste_family_members fx join public.gyste_family_groups gg on gg.id = fx.group_id
      where fx.user_id = v_uid and fx.left_at is null and gg.closed_at is null) >= 10 then
    raise exception 'GYSTE_FAMILIA_LIMITE: ya estás en 10 grupos' using errcode = '54000';
  end if;
  p_name := btrim(coalesce(p_name, ''));
  if char_length(p_name) < 1 or char_length(p_name) > 40 then
    raise exception 'GYSTE_FAMILIA_NOMBRE: el nombre debe tener entre 1 y 40 letras' using errcode = '22023';
  end if;
  p_emoji := coalesce(nullif(btrim(p_emoji), ''), '🏡');
  if char_length(p_emoji) > 8 then p_emoji := '🏡'; end if;
  p_kind := coalesce(nullif(btrim(p_kind), ''), 'familia');
  if p_kind not in ('familia', 'sangre', 'adoptiva', 'elegida') then
    raise exception 'GYSTE_FAMILIA_TIPO: tipo de familia no válido' using errcode = '22023';
  end if;
  loop
    v_code := gyste_private.family_code_v1();
    exit when not exists (select 1 from public.gyste_family_groups where invite_code = v_code);
  end loop;
  insert into public.gyste_family_groups(owner_id, name, emoji, kind, invite_code)
  values (v_uid, p_name, p_emoji, p_kind, v_code) returning id into v_id;
  insert into public.gyste_family_members(group_id, user_id, role) values (v_id, v_uid, 'owner');
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;
revoke all on function public.gyste_family_create(text, text, text) from public, anon;
grant execute on function public.gyste_family_create(text, text, text) to authenticated;

-- 3. Ver la invitación antes de unirse (también sin sesión, para la pantalla de bienvenida).
--    Solo devuelve nombre, emoji, nombre visible de quien creó el grupo y cuántos son.
create function public.gyste_family_preview(p_code text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', g.name, 'emoji', g.emoji, 'kind', g.kind,
    'owner', coalesce((select p.display_name from public.gyste_profiles p where p.user_id = g.owner_id), 'Alguien'),
    'members', (select count(*) from public.gyste_family_members m where m.group_id = g.id and m.left_at is null),
    'joined', exists (select 1 from public.gyste_family_members m where m.group_id = g.id and m.user_id = auth.uid() and m.left_at is null))
  from public.gyste_family_groups g
  where g.invite_code = lower(btrim(p_code)) and lower(btrim(p_code)) ~ '^[a-z2-9]{10}$' and g.closed_at is null;
$$;
revoke all on function public.gyste_family_preview(text) from public;
grant execute on function public.gyste_family_preview(text) to anon, authenticated;

-- 4. Unirse con el código: entra en el grupo y se crean los seguimientos mutuos.
create function public.gyste_family_join(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  g public.gyste_family_groups%rowtype;
  m record;
  v_linked int := 0;
  v_prev public.gyste_family_members%rowtype;
begin
  if v_uid is null then raise exception 'GYSTE_SIN_SESION' using errcode = '42501'; end if;
  select * into g from public.gyste_family_groups where invite_code = lower(btrim(coalesce(p_code, ''))) and closed_at is null for update;
  if not found then raise exception 'GYSTE_FAMILIA_NO_EXISTE: el enlace no es válido o se ha cambiado' using errcode = 'P0002'; end if;
  select * into v_prev from public.gyste_family_members where group_id = g.id and user_id = v_uid;
  if found and v_prev.left_at is null then
    return jsonb_build_object('id', g.id, 'already', true, 'linked', 0);
  end if;
  if found and v_prev.left_reason = 'removed' then
    raise exception 'GYSTE_FAMILIA_NO_DISPONIBLE: no puedes unirte a este grupo' using errcode = '42501';
  end if;
  if exists (select 1 from public.gyste_blocks b
      where (b.blocker_id = g.owner_id and b.blocked_id = v_uid) or (b.blocker_id = v_uid and b.blocked_id = g.owner_id)) then
    raise exception 'GYSTE_FAMILIA_NO_DISPONIBLE: no puedes unirte a este grupo' using errcode = '42501';
  end if;
  if (select count(*) from public.gyste_family_members where group_id = g.id and left_at is null) >= 30 then
    raise exception 'GYSTE_FAMILIA_LLENA: el grupo ya tiene 30 miembros' using errcode = '54000';
  end if;
  if (select count(*) from public.gyste_family_members fx join public.gyste_family_groups gg on gg.id = fx.group_id
      where fx.user_id = v_uid and fx.left_at is null and gg.closed_at is null) >= 10 then
    raise exception 'GYSTE_FAMILIA_LIMITE: ya estás en 10 grupos' using errcode = '54000';
  end if;
  if v_prev.user_id is not null then
    update public.gyste_family_members set left_at = null, left_reason = null, joined_at = now()
     where group_id = g.id and user_id = v_uid;
  else
    insert into public.gyste_family_members(group_id, user_id, role) values (g.id, v_uid, 'member');
  end if;
  for m in select user_id from public.gyste_family_members where group_id = g.id and user_id <> v_uid and left_at is null loop
    continue when exists (select 1 from public.gyste_blocks b
      where (b.blocker_id = v_uid and b.blocked_id = m.user_id) or (b.blocker_id = m.user_id and b.blocked_id = v_uid));
    begin
      insert into public.gyste_follows(follower_id, followed_id) values (v_uid, m.user_id) on conflict do nothing;
      insert into public.gyste_follows(follower_id, followed_id) values (m.user_id, v_uid) on conflict do nothing;
      v_linked := v_linked + 1;
    exception when others then
      null; -- p. ej. cuenta desactivada (r181): no se enlaza, pero la persona sigue en el grupo
    end;
  end loop;
  return jsonb_build_object('id', g.id, 'already', false, 'linked', v_linked);
end $$;
revoke all on function public.gyste_family_join(text) from public, anon;
grant execute on function public.gyste_family_join(text) to authenticated;

-- 5. Salir del grupo (quien lo creó no puede salir mientras haya más miembros).
create function public.gyste_family_leave(p_group uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then raise exception 'GYSTE_SIN_SESION' using errcode = '42501'; end if;
  select fm.role into v_role from public.gyste_family_members fm join public.gyste_family_groups fg on fg.id = fm.group_id
   where fm.group_id = p_group and fm.user_id = v_uid and fm.left_at is null and fg.closed_at is null;
  if v_role is null then raise exception 'GYSTE_FAMILIA_NO_MIEMBRO' using errcode = 'P0002'; end if;
  if v_role = 'owner' then
    if (select count(*) from public.gyste_family_members where group_id = p_group and left_at is null) > 1 then
      raise exception 'GYSTE_FAMILIA_DUENO: quien creó el grupo no puede salir mientras haya más miembros' using errcode = '55000';
    end if;
    update public.gyste_family_groups set closed_at = now() where id = p_group and owner_id = v_uid and closed_at is null;
  end if;
  update public.gyste_family_members set left_at = now(), left_reason = 'left'
   where group_id = p_group and user_id = v_uid and left_at is null;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.gyste_family_leave(uuid) from public, anon;
grant execute on function public.gyste_family_leave(uuid) to authenticated;

-- 6. Quien creó el grupo: cambiar el código (si el enlace llegó a quien no debía) y quitar a alguien.
create function public.gyste_family_new_code(p_group uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
begin
  if not exists (select 1 from public.gyste_family_groups where id = p_group and owner_id = auth.uid() and closed_at is null) then
    raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501';
  end if;
  loop
    v_code := gyste_private.family_code_v1();
    exit when not exists (select 1 from public.gyste_family_groups where invite_code = v_code);
  end loop;
  update public.gyste_family_groups set invite_code = v_code where id = p_group and owner_id = auth.uid();
  return jsonb_build_object('code', v_code);
end $$;
revoke all on function public.gyste_family_new_code(uuid) from public, anon;
grant execute on function public.gyste_family_new_code(uuid) to authenticated;

create function public.gyste_family_remove(p_group uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.gyste_family_groups where id = p_group and owner_id = auth.uid() and closed_at is null) then
    raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501';
  end if;
  if p_user is null or p_user = auth.uid() then
    raise exception 'GYSTE_FAMILIA_NO_PERMITIDO' using errcode = '22023';
  end if;
  update public.gyste_family_members set left_at = now(), left_reason = 'removed'
   where group_id = p_group and user_id = p_user and role = 'member' and left_at is null;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.gyste_family_remove(uuid, uuid) from public, anon;
grant execute on function public.gyste_family_remove(uuid, uuid) to authenticated;

-- 7. Comprobaciones finales.
do $$
begin
  if has_table_privilege('anon', 'public.gyste_family_groups', 'select')
     or has_table_privilege('anon', 'public.gyste_family_members', 'select')
     or has_table_privilege('authenticated', 'public.gyste_family_groups', 'insert')
     or has_table_privilege('authenticated', 'public.gyste_family_members', 'insert')
     or has_table_privilege('authenticated', 'public.gyste_family_members', 'delete') then
    raise exception 'r183: permisos demasiado amplios';
  end if;
  if has_function_privilege('anon', 'public.gyste_family_join(text)', 'execute') then
    raise exception 'r183: anónimo puede unirse';
  end if;
end $$;

commit;
