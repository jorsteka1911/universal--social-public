-- r183 v5 · «El Patio»: grupo familiar con un solo enlace. Para cualquier familia del mundo.
-- Solo añade cosas nuevas. Ninguna orden que elimine tablas, las vacíe o borre filas.
-- Salir, expulsar o cerrar solo MARCA filas (left_at, closed_at).
--
-- Cambios de v3 (revisión de ChatGPT sobre v2, commit ae7a8de):
--  1. Protección r181 en todas las funciones: una cuenta desactivada o pendiente de eliminación no puede crear,
--     unirse, cambiar códigos, expulsar, publicar ni leer El Patio (ni con un token antiguo).
--  2. Bloqueos entre TODOS los miembros: no puedes unirte a un Patio donde hay alguien con quien tienes un bloqueo;
--     si el bloqueo ocurre después, ninguno de los dos ve al otro en la lista ni sus publicaciones.
--  3. Seguimientos mutuos SOLO si la persona acepta (y solo con quien también lo aceptó). Se puede pertenecer sin ellos.
--  4. Transferencia de la propiedad. Quien creó el Patio no puede borrarse «por accidente» llevándose el Patio de
--     todos: la clave foránea del propietario NO es en cascada, y la Fase 2 debe llamar antes a
--     gyste_private.family_handover_v1 (traspasa al miembro más antiguo o, si no queda nadie, cierra el Patio).
--  5. Publicaciones solo para la familia registradas en gyste_family_posts. Quien sale o es expulsado deja de verlas;
--     quien entra ve la historia familiar. Los bloqueos y cuentas desactivadas ya los filtran las reglas de r181.
--  6. Límites (3 propios, 10 por persona, 30 miembros) protegidos ante solicitudes simultáneas: candado por persona
--     (pg_advisory_xact_lock) y bloqueo de la fila del Patio (FOR UPDATE) en unirse, expulsar, salir, cerrar y traspasar.
--  7. Sin capturas genéricas de errores: se comprueba antes y cualquier fallo inesperado se devuelve.
--  8. Código: alfabeto de 32 caracteres comprobado (256 es múltiplo de 32 → distribución uniforme) y longitud verificada.
--  9. Invitaciones: caducan (30 días por defecto, 1–90), se pueden apagar, límite de consultas (30 cada 10 min por
--     persona o por conexión) y de intentos de unirse (20 por hora); la invitación muestra solo el primer nombre.
-- 10. Reversión = apagado: quita TODOS los permisos (funciones públicas y privadas, tablas). No borra nada.
--
-- Cambios de v4 (revisión de ChatGPT sobre v3, commit 7c5d006):
--  A. Intentos fallidos SIEMPRE contados: gyste_family_join ya no lanza errores en los fallos esperados (enlace no
--     válido, caducado o apagado; expulsado; bloqueo; lleno; límite; demasiados intentos). Devuelve
--     {ok:false, error:'GYSTE_FAMILIA_…'} y la transacción se confirma con el intento anotado.
--  B. Publicar en familia y aceptar seguimientos también cierran la fila del Patio (FOR UPDATE), igual que unirse,
--     salir, expulsar y traspasar: la audiencia no puede cambiar a mitad de una publicación.
--  C. Propietario: en un Patio abierto siempre hay propietario (comprobación owner_open_chk), así que la cuenta no
--     puede eliminarse sin traspasar antes; en un Patio cerrado la referencia se vacía (ON DELETE SET NULL) y ya no
--     bloquea la futura eliminación. family_handover_v1 cierra los Patios sin sucesor.
--  D. Seguimientos mutuos DESACTIVADOS por defecto también al crear (p_follow default false), igual que al unirse.
--  E. Traspasar respeta el límite de 3 Patios propios de quien recibe, con su candado de persona.
--
-- Cambios de v5 (revisión de ChatGPT sobre v4):
--  F. No se puede entrar con una invitación cuya dueña tiene la cuenta desactivada o pendiente de eliminación
--     (unirse responde {ok:false, error:'GYSTE_FAMILIA_NO_EXISTE'}, igual que la vista previa, que ya no la mostraba).
--  G. Las publicaciones del Patio solo se leen con la cuenta ACTIVA, también fuera de El Patio (inicio, perfil,
--     enlace directo, consultas a mano con una sesión antigua): regla RESTRICTIVA nueva en public.posts que usa
--     gyste_private.family_post_ok_v1. Solo la autora o un miembro activo del Patio abierto, con la cuenta activa.
begin;

do $$
begin
  if to_regclass('public.gyste_family_groups') is not null or to_regclass('public.gyste_family_members') is not null
     or to_regclass('public.gyste_family_posts') is not null or to_regclass('gyste_private.family_rate') is not null
     or exists (select 1 from pg_proc where proname like 'gyste_family%' or proname like 'family\_%\_v1' escape '\') then
    raise exception 'r183: ya existe algún objeto con estos nombres; no se aplica nada';
  end if;
  if to_regprocedure('gyste_private.account_visible_v1(uuid)') is null or to_regprocedure('gyste_private.can_contact(uuid)') is null
     or to_regprocedure('public.gyste_publish_with_audience_v1(jsonb,uuid[])') is null then
    raise exception 'r183: faltan las protecciones de r181 o la publicación con audiencia; no se aplica nada';
  end if;
end $$;

-- 1. Tablas (nuevas y vacías).
create table public.gyste_family_groups (
  id uuid primary key default gen_random_uuid(),
  -- v4: en un Patio ABIERTO siempre hay propietario (comprobación de abajo), así que la cuenta no puede eliminarse sin
  -- traspasar antes (family_handover_v1). En un Patio CERRADO la referencia se vacía y no bloquea la futura eliminación.
  owner_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  emoji text not null default '🏡' check (char_length(emoji) between 1 and 8),
  -- Toda familia cuenta: de sangre, adoptiva, la que elegimos, o simplemente «familia».
  kind text not null default 'familia' check (kind in ('familia', 'sangre', 'adoptiva', 'elegida')),
  invite_code text not null unique check (invite_code ~ '^[a-z2-9]{10}$'),
  invite_expires_at timestamptz not null default now() + interval '30 days',
  invites_open boolean not null default true,
  created_at timestamptz not null default now(),
  closed_at timestamptz,                                -- se marca al cerrar; nunca se borra
  constraint gyste_family_groups_owner_open_chk check (closed_at is not null or owner_id is not null)
);
create index gyste_family_groups_owner_idx on public.gyste_family_groups(owner_id);

create table public.gyste_family_members (
  group_id uuid not null references public.gyste_family_groups(id),
  user_id uuid not null references auth.users(id) on delete cascade,   -- regla para la Fase 2 (apagada); no se ejecuta ahora
  role text not null default 'member' check (role in ('owner', 'member')),
  follow_family boolean not null default false,        -- ¿acepta seguimientos mutuos con la familia?
  joined_at timestamptz not null default now(),
  left_at timestamptz,                                  -- se marca al salir o al ser expulsado; nunca se borra
  left_reason text check (left_reason in ('left', 'removed')),
  primary key (group_id, user_id)
);
create index gyste_family_members_user_idx on public.gyste_family_members(user_id);

create table public.gyste_family_posts (
  post_id uuid primary key references public.posts(id) on delete cascade,  -- si el autor borra su publicación
  group_id uuid not null references public.gyste_family_groups(id),
  created_at timestamptz not null default now()
);
create index gyste_family_posts_group_idx on public.gyste_family_posts(group_id);

create table gyste_private.family_rate (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

alter table public.gyste_family_groups enable row level security;
alter table public.gyste_family_members enable row level security;
alter table public.gyste_family_posts enable row level security;
alter table gyste_private.family_rate enable row level security;
revoke all on public.gyste_family_groups, public.gyste_family_members, public.gyste_family_posts from public, anon, authenticated;
revoke all on gyste_private.family_rate from public, anon, authenticated;
grant select on public.gyste_family_groups, public.gyste_family_members, public.gyste_family_posts to authenticated;

-- 2. Ayudantes privados.
-- Quien llama: con sesión y con la cuenta activa (r181).
create function gyste_private.family_guard_v1()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'GYSTE_SIN_SESION' using errcode = '42501'; end if;
  if not gyste_private.account_visible_v1(v_uid) then
    raise exception 'GYSTE_CUENTA_NO_ACTIVA: tu cuenta está desactivada o pendiente de eliminación' using errcode = '42501';
  end if;
  return v_uid;
end $$;

-- Límite de frecuencia por clave (ventana fija). Nunca borra: reinicia la ventana con UPDATE.
create function gyste_private.family_rate_v1(p_key text, p_max int, p_window interval)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare v_hits int;
begin
  insert into gyste_private.family_rate as r (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update
    set hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- ¿Soy miembro activo de este Patio abierto, con la cuenta activa? (usado por las políticas)
create function gyste_private.family_member_v1(p_group uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and gyste_private.account_visible_v1(auth.uid()) and exists (
    select 1 from public.gyste_family_members m join public.gyste_family_groups g on g.id = m.group_id
    where m.group_id = p_group and m.user_id = auth.uid() and m.left_at is null and g.closed_at is null);
$$;

-- Código secreto: 10 caracteres de un alfabeto de 32 (sin 0, 1, l, o). get_byte % 32 es uniforme porque 256 = 8 × 32.
create function gyste_private.family_code_v1()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'abcdefghijkmnpqrstuvwxyz23456789';
  b bytea := extensions.gen_random_bytes(10);
  v_out text := '';
begin
  if char_length(alphabet) <> 32 then raise exception 'r183: alfabeto del código incorrecto' using errcode = 'XX000'; end if;
  for i in 0..9 loop
    v_out := v_out || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  if v_out !~ '^[a-z2-9]{10}$' then raise exception 'r183: código generado no válido' using errcode = 'XX000'; end if;
  return v_out;
end $$;

-- Crea los seguimientos mutuos entre p_user y los miembros activos que TAMBIÉN aceptaron, sin bloqueos y con cuenta activa.
create function gyste_private.family_link_v1(p_group uuid, p_user uuid)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare m record; v_linked int := 0;
begin
  for m in
    select fm.user_id from public.gyste_family_members fm
    where fm.group_id = p_group and fm.user_id <> p_user and fm.left_at is null and fm.follow_family
      and gyste_private.account_visible_v1(fm.user_id)
      and not exists (select 1 from public.gyste_blocks b
        where (b.blocker_id = p_user and b.blocked_id = fm.user_id) or (b.blocker_id = fm.user_id and b.blocked_id = p_user))
  loop
    insert into public.gyste_follows(follower_id, followed_id) values (p_user, m.user_id) on conflict do nothing;
    insert into public.gyste_follows(follower_id, followed_id) values (m.user_id, p_user) on conflict do nothing;
    v_linked := v_linked + 1;
  end loop;
  return v_linked;
end $$;

-- Quita o añade a una persona en la audiencia de las publicaciones familiares de un Patio.
create function gyste_private.family_audience_v1(p_group uuid, p_user uuid, p_add boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_add then
    update public.gyste_post_audience a set member_ids = array_append(a.member_ids, p_user)
     where a.post_id in (select fp.post_id from public.gyste_family_posts fp where fp.group_id = p_group)
       and a.owner_id <> p_user and not (p_user = any(a.member_ids));
  else
    update public.gyste_post_audience a set member_ids = array_remove(a.member_ids, p_user)
     where a.post_id in (select fp.post_id from public.gyste_family_posts fp where fp.group_id = p_group)
       and p_user = any(a.member_ids);
  end if;
end $$;

-- Para la Fase 2 (APAGADA): antes de eliminar definitivamente una cuenta, traspasa sus Patios al miembro activo más
-- antiguo o, si no queda nadie, los cierra; y marca su salida de los demás. Sin permisos para usuarios.
create function gyste_private.family_handover_v1(p_user uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare g record; v_heir uuid; v_moved int := 0; v_closed int := 0;
begin
  for g in select id from public.gyste_family_groups where owner_id = p_user and closed_at is null for update loop
    select fm.user_id into v_heir from public.gyste_family_members fm
     where fm.group_id = g.id and fm.user_id <> p_user and fm.left_at is null and gyste_private.account_visible_v1(fm.user_id)
     order by fm.joined_at, fm.user_id limit 1;
    if v_heir is null then
      update public.gyste_family_groups set closed_at = now() where id = g.id;
      v_closed := v_closed + 1;
    else
      update public.gyste_family_groups set owner_id = v_heir where id = g.id;
      update public.gyste_family_members set role = 'owner' where group_id = g.id and user_id = v_heir;
      v_moved := v_moved + 1;
    end if;
  end loop;
  update public.gyste_family_members set role = 'member', left_at = now(), left_reason = 'left'
   where user_id = p_user and left_at is null;
  return jsonb_build_object('transferred', v_moved, 'closed', v_closed);
end $$;

-- v5: ¿puede quien llama leer esta publicación? Las que no son del Patio: sí (deciden las demás reglas).
-- Las del Patio: solo la autora o un miembro activo del Patio abierto, y siempre con la cuenta activa.
-- SECURITY DEFINER para que el resultado no dependa de lo que la persona pueda leer de las tablas del Patio.
create function gyste_private.family_post_ok_v1(p_post uuid, p_author uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.gyste_family_posts fp where fp.post_id = p_post)
      or (auth.uid() is not null and gyste_private.account_visible_v1(auth.uid()) and (
            p_author = auth.uid()
            or exists (select 1 from public.gyste_family_posts fp
                       join public.gyste_family_members m on m.group_id = fp.group_id and m.user_id = auth.uid() and m.left_at is null
                       join public.gyste_family_groups g on g.id = fp.group_id and g.closed_at is null
                       where fp.post_id = p_post)));
$$;

-- 3. Funciones públicas.
-- Crear un Patio.
create function public.gyste_family_create(p_name text, p_emoji text default '🏡', p_kind text default 'familia', p_follow boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := gyste_private.family_guard_v1();
  v_id uuid;
  v_code text;
begin
  perform pg_advisory_xact_lock(hashtextextended('gyste_family_user:' || v_uid::text, 0));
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
  insert into public.gyste_family_members(group_id, user_id, role, follow_family) values (v_id, v_uid, 'owner', coalesce(p_follow, false));
  return jsonb_build_object('id', v_id, 'code', v_code);
end $$;

-- Ver la invitación antes de unirse (también sin sesión). Solo: nombre, símbolo, tipo, PRIMER nombre de quien
-- invita, número de miembros, caducidad. Con límite de consultas. No revela nada si hay un bloqueo con quien invita.
create function public.gyste_family_preview(p_code text)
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

-- Unirse con el código. p_follow: ¿aceptas seguimientos mutuos con la familia? (por defecto NO)
create function public.gyste_family_join(p_code text, p_follow boolean default false)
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

-- Aceptar (o dejar de aceptar) los seguimientos mutuos con la familia. Al desactivar no se borra ningún seguimiento.
create function public.gyste_family_set_follow(p_group uuid, p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1(); v_linked int := 0;
begin
  -- v4: misma cerradura que unirse, salir y expulsar: los cambios del Patio van de uno en uno.
  perform 1 from public.gyste_family_groups where id = p_group and closed_at is null for update;
  if not gyste_private.family_member_v1(p_group) then raise exception 'GYSTE_FAMILIA_NO_MIEMBRO' using errcode = 'P0002'; end if;
  update public.gyste_family_members set follow_family = coalesce(p_on, false)
   where group_id = p_group and user_id = v_uid and left_at is null;
  if coalesce(p_on, false) then v_linked := gyste_private.family_link_v1(p_group, v_uid); end if;
  return jsonb_build_object('ok', true, 'linked', v_linked);
end $$;

-- Publicar solo para El Patio (usa la publicación con audiencia que ya existe y la registra como familiar).
create function public.gyste_family_publish(p_group uuid, p_post jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1(); v_members uuid[]; v_id uuid;
begin
  -- v4: se cierra la fila del Patio ANTES de mirar quién está, para que nadie entre, salga o sea expulsado entre
  -- el cálculo de la audiencia y el registro de la publicación familiar.
  perform 1 from public.gyste_family_groups where id = p_group and closed_at is null for update;
  if not gyste_private.family_member_v1(p_group) then raise exception 'GYSTE_FAMILIA_NO_MIEMBRO' using errcode = 'P0002'; end if;
  if coalesce(p_post->>'audience', '') <> 'selected' then raise exception 'GYSTE_FAMILIA_AUDIENCIA' using errcode = '22023'; end if;
  select array_agg(fm.user_id order by fm.joined_at) into v_members from public.gyste_family_members fm
   where fm.group_id = p_group and fm.user_id <> v_uid and fm.left_at is null and gyste_private.account_visible_v1(fm.user_id)
     and not exists (select 1 from public.gyste_blocks b
       where (b.blocker_id = v_uid and b.blocked_id = fm.user_id) or (b.blocker_id = fm.user_id and b.blocked_id = v_uid));
  if v_members is null then raise exception 'GYSTE_FAMILIA_SOLO: todavía no hay nadie más en el Patio' using errcode = '22023'; end if;
  v_id := public.gyste_publish_with_audience_v1(p_post, v_members);
  insert into public.gyste_family_posts(post_id, group_id) values (v_id, p_group);
  return v_id;
end $$;

-- Salir. Quien creó el Patio: si quedan más personas, primero debe traspasarlo; si está sola, lo cierra.
create function public.gyste_family_leave(p_group uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1(); v_role text;
begin
  perform 1 from public.gyste_family_groups where id = p_group and closed_at is null for update;
  select fm.role into v_role from public.gyste_family_members fm
   where fm.group_id = p_group and fm.user_id = v_uid and fm.left_at is null;
  if v_role is null then raise exception 'GYSTE_FAMILIA_NO_MIEMBRO' using errcode = 'P0002'; end if;
  if v_role = 'owner' then
    if (select count(*) from public.gyste_family_members where group_id = p_group and left_at is null) > 1 then
      raise exception 'GYSTE_FAMILIA_DUENO: traspasa el Patio a otra persona antes de salir' using errcode = '55000';
    end if;
    update public.gyste_family_groups set closed_at = now() where id = p_group and owner_id = v_uid and closed_at is null;
  end if;
  update public.gyste_family_members set left_at = now(), left_reason = 'left'
   where group_id = p_group and user_id = v_uid and left_at is null;
  perform gyste_private.family_audience_v1(p_group, v_uid, false);
  return jsonb_build_object('ok', true);
end $$;

-- Traspasar la propiedad a otro miembro activo (con la cuenta activa y sin bloqueo).
create function public.gyste_family_transfer(p_group uuid, p_new_owner uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1();
begin
  -- v4: primero la cerradura de la persona que recibe (el mismo orden que crear y unirse: persona y después Patio),
  -- para que no pueda crear otro Patio a la vez y pasar del límite.
  if p_new_owner is not null then
    perform pg_advisory_xact_lock(hashtextextended('gyste_family_user:' || p_new_owner::text, 0));
  end if;
  if not exists (select 1 from public.gyste_family_groups where id = p_group and owner_id = v_uid and closed_at is null for update) then
    raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501';
  end if;
  if p_new_owner is null or p_new_owner = v_uid or not gyste_private.account_visible_v1(p_new_owner) or not gyste_private.can_contact(p_new_owner)
     or not exists (select 1 from public.gyste_family_members where group_id = p_group and user_id = p_new_owner and left_at is null) then
    raise exception 'GYSTE_FAMILIA_NO_PERMITIDO' using errcode = '22023';
  end if;
  -- v4: quien recibe también respeta el límite de 3 Patios propios abiertos (ya es miembro: el de 10 no cambia).
  if (select count(*) from public.gyste_family_groups where owner_id = p_new_owner and closed_at is null) >= 3 then
    raise exception 'GYSTE_FAMILIA_LIMITE: esa persona ya tiene 3 grupos' using errcode = '54000';
  end if;
  update public.gyste_family_groups set owner_id = p_new_owner where id = p_group and owner_id = v_uid;
  update public.gyste_family_members set role = 'member' where group_id = p_group and user_id = v_uid;
  update public.gyste_family_members set role = 'owner' where group_id = p_group and user_id = p_new_owner;
  return jsonb_build_object('ok', true);
end $$;

-- Quien creó el Patio: enlace nuevo (con caducidad), apagar invitaciones, expulsar.
create function public.gyste_family_new_code(p_group uuid, p_days int default 30)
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

create function public.gyste_family_invites_off(p_group uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1();
begin
  update public.gyste_family_groups set invites_open = false where id = p_group and owner_id = v_uid and closed_at is null;
  if not found then raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501'; end if;
  return jsonb_build_object('ok', true);
end $$;

create function public.gyste_family_remove(p_group uuid, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := gyste_private.family_guard_v1();
begin
  if not exists (select 1 from public.gyste_family_groups where id = p_group and owner_id = v_uid and closed_at is null for update) then
    raise exception 'GYSTE_FAMILIA_SOLO_DUENO' using errcode = '42501';
  end if;
  if p_user is null or p_user = v_uid then
    raise exception 'GYSTE_FAMILIA_NO_PERMITIDO' using errcode = '22023';
  end if;
  update public.gyste_family_members set left_at = now(), left_reason = 'removed'
   where group_id = p_group and user_id = p_user and role = 'member' and left_at is null;
  perform gyste_private.family_audience_v1(p_group, p_user, false);
  return jsonb_build_object('ok', true);
end $$;

-- 4. Políticas de lectura.
create policy gyste_family_groups_read on public.gyste_family_groups for select to authenticated
  using (gyste_private.family_member_v1(id));
create policy gyste_family_members_read on public.gyste_family_members for select to authenticated
  using (left_at is null and gyste_private.family_member_v1(group_id)
         and (user_id = (select auth.uid()) or (gyste_private.account_visible_v1(user_id) and gyste_private.can_contact(user_id))));
create policy gyste_family_posts_read on public.gyste_family_posts for select to authenticated
  using (gyste_private.family_member_v1(group_id));

-- v5: regla RESTRICTIVA (se suma a todas las demás; no abre nada, solo cierra) para leer publicaciones del Patio.
create policy gyste_family_posts_guard on public.posts as restrictive for select to authenticated
  using (gyste_private.family_post_ok_v1(id, user_id));

-- 5. Permisos de las funciones: primero se quitan a todos y luego se dan solo los necesarios.
revoke all on function gyste_private.family_guard_v1(), gyste_private.family_rate_v1(text, int, interval),
  gyste_private.family_code_v1(), gyste_private.family_link_v1(uuid, uuid), gyste_private.family_audience_v1(uuid, uuid, boolean),
  gyste_private.family_handover_v1(uuid) from public, anon, authenticated;
revoke all on function gyste_private.family_member_v1(uuid) from public, anon;
grant execute on function gyste_private.family_member_v1(uuid) to authenticated;
revoke all on function gyste_private.family_post_ok_v1(uuid, uuid) from public, anon;
grant execute on function gyste_private.family_post_ok_v1(uuid, uuid) to authenticated;   -- la usa la regla de posts
revoke all on function public.gyste_family_create(text, text, text, boolean), public.gyste_family_join(text, boolean),
  public.gyste_family_set_follow(uuid, boolean), public.gyste_family_publish(uuid, jsonb), public.gyste_family_leave(uuid),
  public.gyste_family_transfer(uuid, uuid), public.gyste_family_new_code(uuid, int), public.gyste_family_invites_off(uuid),
  public.gyste_family_remove(uuid, uuid), public.gyste_family_preview(text) from public, anon;
grant execute on function public.gyste_family_create(text, text, text, boolean), public.gyste_family_join(text, boolean),
  public.gyste_family_set_follow(uuid, boolean), public.gyste_family_publish(uuid, jsonb), public.gyste_family_leave(uuid),
  public.gyste_family_transfer(uuid, uuid), public.gyste_family_new_code(uuid, int), public.gyste_family_invites_off(uuid),
  public.gyste_family_remove(uuid, uuid) to authenticated;
grant execute on function public.gyste_family_preview(text) to anon, authenticated;

-- 6. Comprobaciones finales.
do $$
begin
  if has_table_privilege('anon', 'public.gyste_family_groups', 'select')
     or has_table_privilege('anon', 'public.gyste_family_members', 'select')
     or has_table_privilege('anon', 'public.gyste_family_posts', 'select')
     or has_table_privilege('authenticated', 'public.gyste_family_groups', 'insert')
     or has_table_privilege('authenticated', 'public.gyste_family_groups', 'update')
     or has_table_privilege('authenticated', 'public.gyste_family_members', 'insert')
     or has_table_privilege('authenticated', 'public.gyste_family_members', 'update')
     or has_table_privilege('authenticated', 'public.gyste_family_members', 'delete')
     or has_table_privilege('authenticated', 'public.gyste_family_posts', 'insert')
     or has_table_privilege('authenticated', 'gyste_private.family_rate', 'select') then
    raise exception 'r183: permisos de tablas demasiado amplios';
  end if;
  if has_function_privilege('anon', 'public.gyste_family_join(text, boolean)', 'execute')
     or has_function_privilege('authenticated', 'gyste_private.family_handover_v1(uuid)', 'execute')
     or has_function_privilege('authenticated', 'gyste_private.family_link_v1(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'gyste_private.family_audience_v1(uuid, uuid, boolean)', 'execute')
     or has_function_privilege('authenticated', 'gyste_private.family_rate_v1(text, int, interval)', 'execute') then
    raise exception 'r183: permisos de funciones demasiado amplios';
  end if;
end $$;
commit;
