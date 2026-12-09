-- ════════════════════════════════════════════════════════════════════
-- GYSTE — gyste-call-invites-definitivo-v02.sql
-- MISIÓN DEFINITIVA DE LLAMADAS (r107). Sustituye a
-- push-call-invites-v01.sql de la Misión 1: NO ejecutar aquel si se
-- ejecuta este (este archivo crea la tabla si no existe y redefine
-- sus políticas, su trigger y sus vías de escritura por completo).
--
-- QUÉ RESUELVE (hechos confirmados por ChatGPT en el Supabase real):
--   1. gyste_notifications SOLO admite kind IN
--      ('follow','comment','like','message') y las políticas vivas
--      NO permiten al cliente insertar notificaciones de llamada.
--      → La migración amplía la restricción para admitir 'call' y
--        la ÚNICA vía de creación es el RPC SECURITY DEFINER
--        gyste_call_invite_create: ninguna política concede INSERT
--        al cliente sobre gyste_notifications ni sobre
--        gyste_call_invites. La función push v2.5 no cambia: lee
--        exactamente las dos filas que el RPC crea (su contrato,
--        readCallInvite, queda intacto).
--   2. DEFECTO PROPIO de la Misión 1 (detectado por ChatGPT): la
--      política SELECT de gyste_call_invites solo dejaba leer al
--      DESTINATARIO; el EMISOR no podía leer su propia invitación
--      (y por tanto no podía gestionarla ni cancelarla con
--      garantías). → SELECT v02: emisor Y destinatario. Y la
--      escritura directa del cliente desaparece: todo el ciclo de
--      vida pasa por RPC que verifican quién llama (auth.uid()).
--   3. La función real de contacto es
--      gyste_private.can_contact(other_id uuid) (con esquema). El
--      RPC de creación la exige, además del bloqueo bilateral en
--      gyste_blocks en AMBOS sentidos.
--   4. La caducidad la sella el SERVIDOR: expires_at = now() del
--      servidor + 45 s dentro del RPC. Esto cierra la pregunta
--      abierta del error 003 de la auditoría r106 (no existía una
--      vía autorizada de obtener la hora del servidor desde la
--      señalización; en la capa persistida sí: la pone el RPC).
--   5. Anti-duplicados: índice único parcial — como máximo UNA
--      invitación 'pending' por pareja ordenada (emisor →
--      destinatario) — más barrido perezoso de caducadas del par
--      dentro del propio RPC de creación.
--
-- DEPENDENCIAS YA INSTALADAS POR CHATGPT (NO se repiten aquí):
--   · Las 9 migraciones base de notificaciones y los permisos de
--     las 7 funciones internas.
--   · Las columnas de confirmación de recepción (push-receipts-v02)
--     y de prueba de posesión del dispositivo
--     (push-subscriptions-device-key-v01).
--   · La tabla viva gyste_blocks (blocker_id, blocked_id) y la
--     función gyste_private.can_contact(other_id uuid).
-- Este archivo solo toca: gyste_call_invites (tabla propia de la
-- Misión 1), la restricción de kinds de gyste_notifications y los
-- RPC nuevos gyste_call_invite_*.
--
-- Idempotente: se puede ejecutar más de una vez sin error.
-- Restauración: gyste-call-invites-definitivo-v02-rollback.sql.
-- ════════════════════════════════════════════════════════════════════

-- ── 0. Precondición: la función real de contacto existe con la
--       firma confirmada. Si no está, la migración se detiene SIN
--       haber cambiado nada (este bloque va primero a propósito).
do $$
begin
  if not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'gyste_private'
      and p.proname = 'can_contact'
      and pg_get_function_identity_arguments(p.oid) = 'other_id uuid'
  ) then
    raise exception 'gyste-call-invites-definitivo-v02: no se encontró gyste_private.can_contact(other_id uuid); migración detenida sin cambios.';
  end if;
end $$;

-- ── 1. Ampliar la restricción de kinds de gyste_notifications para
--       admitir 'call'. Defensivo: localiza la restricción CHECK
--       que gobierna kind (la que menciona 'follow') y la recrea
--       con el mismo nombre y la lista ampliada. Si kind fuera un
--       tipo enum, añade el valor al enum. Si 'call' ya está
--       admitido, no toca nada.
do $$
declare
  v_con record;
  v_enum_type oid;
  v_done boolean := false;
begin
  for v_con in
    select c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.conrelid = 'public.gyste_notifications'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%kind%'
      and pg_get_constraintdef(c.oid) ilike '%follow%'
  loop
    if v_con.def ilike '%''call''%' then
      v_done := true;  -- ya admite 'call'
    else
      execute format('alter table public.gyste_notifications drop constraint %I', v_con.conname);
      execute format(
        'alter table public.gyste_notifications add constraint %I check (kind in (''follow'',''comment'',''like'',''message'',''call''))',
        v_con.conname);
      v_done := true;
    end if;
  end loop;
  if not v_done then
    -- ¿kind es un enum sin 'call'?
    select t.oid into v_enum_type
    from pg_type t
    join pg_attribute a on a.atttypid = t.oid
    where a.attrelid = 'public.gyste_notifications'::regclass
      and a.attname = 'kind' and t.typtype = 'e';
    if v_enum_type is not null then
      if not exists (select 1 from pg_enum where enumtypid = v_enum_type and enumlabel = 'call') then
        execute format('alter type %s add value ''call''', v_enum_type::regtype);
      end if;
      v_done := true;
    end if;
  end if;
  if not v_done then
    raise exception 'gyste-call-invites-definitivo-v02: no se localizó la restricción de kinds de gyste_notifications (ni CHECK sobre kind ni enum); migración detenida.';
  end if;
end $$;

-- ── 2. Tabla de invitaciones (definición de la Misión 1 v01, por si
--       aquel archivo nunca se ejecutó; si ya existe, se conserva).
create table if not exists public.gyste_call_invites (
  notification_id uuid primary key
    references public.gyste_notifications(id) on delete cascade,
  call_id uuid not null,
  caller_id uuid not null,
  recipient_id uuid not null,
  video boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','expired','cancelled')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.gyste_call_invites
  add column if not exists status text not null default 'pending';
alter table public.gyste_call_invites
  add column if not exists updated_at timestamptz not null default now();
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gyste_call_invites_status_check'
      and conrelid = 'public.gyste_call_invites'::regclass
  ) then
    alter table public.gyste_call_invites
      add constraint gyste_call_invites_status_check
      check (status in ('pending','accepted','rejected','expired','cancelled'));
  end if;
end $$;

create unique index if not exists gyste_call_invites_call_id_key
  on public.gyste_call_invites (call_id);
create index if not exists gyste_call_invites_recipient_idx
  on public.gyste_call_invites (recipient_id, created_at desc);

alter table public.gyste_call_invites enable row level security;

-- ── 3. Barrido previo al índice anti-duplicados: toda invitación
--       'pending' cuya caducidad ya pasó pasa a 'expired' (hecho,
--       no opinión: su expires_at manda). Sin esto, el índice único
--       parcial podría fallar sobre restos de la v01.
update public.gyste_call_invites
   set status = 'expired', updated_at = now()
 where status = 'pending' and expires_at <= now();

-- ── 4. Anti-duplicados: UNA invitación viva por pareja ordenada.
create unique index if not exists gyste_call_invites_one_live_per_pair
  on public.gyste_call_invites (caller_id, recipient_id)
  where status = 'pending';

-- ── 5. Políticas v02.
--    SELECT: EMISOR y DESTINATARIO (la corrección del defecto de la
--    Misión 1: el emisor sí puede leer su propia invitación).
--    INSERT/UPDATE/DELETE: SIN políticas → denegados al cliente.
--    Toda escritura pasa por los RPC SECURITY DEFINER del §7.
--    Además se revocan los privilegios directos de escritura.
drop policy if exists gyste_call_invites_insert on public.gyste_call_invites;
drop policy if exists gyste_call_invites_update on public.gyste_call_invites;
drop policy if exists gyste_call_invites_select on public.gyste_call_invites;
create policy gyste_call_invites_select on public.gyste_call_invites
  for select to authenticated
  using (recipient_id = auth.uid() or caller_id = auth.uid());

revoke insert, update, delete on public.gyste_call_invites from anon, authenticated;
grant select on public.gyste_call_invites to authenticated;

-- ── 6. Trigger de guarda v02 (sustituye al de la v01): integridad
--    de la máquina de estados aunque alguien escribiera por otra
--    vía. Identidad y caducidad inmutables; el estado solo avanza
--    desde 'pending'; 'accepted' exige vigente; 'expired' exige
--    caducada de verdad; 'cancelled' solo el emisor;
--    'accepted'/'rejected' solo el destinatario; 'expired' lo puede
--    asentar cualquiera de las dos partes (es un hecho temporal, y
--    el RPC de creación lo usa en su barrido del par). Los RPC
--    SECURITY DEFINER verifican además el rol ANTES de escribir:
--    auth.uid() dentro de un definer sigue siendo el usuario del
--    JWT, así que ambas capas comprueban lo mismo.
create or replace function public.gyste_call_invites_guard()
returns trigger
language plpgsql
as $$
begin
  if new.call_id is distinct from old.call_id
     or new.caller_id is distinct from old.caller_id
     or new.recipient_id is distinct from old.recipient_id
     or new.notification_id is distinct from old.notification_id
     or new.expires_at is distinct from old.expires_at then
    raise exception 'gyste_call_invites: campos de identidad inmutables';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'gyste_call_invites: la invitación ya no está pendiente';
    end if;
    if new.status = 'cancelled' then
      if auth.uid() is distinct from old.caller_id then
        raise exception 'gyste_call_invites: solo quien llama puede cancelar';
      end if;
    elsif new.status in ('accepted','rejected') then
      if auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo el destinatario puede aceptar o rechazar';
      end if;
      if new.status = 'accepted' and old.expires_at <= now() then
        raise exception 'gyste_call_invites: invitación caducada, no se puede aceptar';
      end if;
    elsif new.status = 'expired' then
      if auth.uid() is distinct from old.caller_id
         and auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo una de las partes puede asentar la caducidad';
      end if;
      if old.expires_at > now() then
        raise exception 'gyste_call_invites: la invitación aún no ha caducado';
      end if;
    else
      raise exception 'gyste_call_invites: transición no permitida';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists gyste_call_invites_guard_trg on public.gyste_call_invites;
create trigger gyste_call_invites_guard_trg
  before update on public.gyste_call_invites
  for each row execute function public.gyste_call_invites_guard();

comment on table public.gyste_call_invites is
  'Llamadas definitivas (r107): invitaciones de llamada persistidas. Creación y resolución SOLO por los RPC gyste_call_invite_create/accept/reject/cancel (SECURITY DEFINER, con can_contact y bloqueo bilateral); lectura RLS para emisor y destinatario; expires_at único sellado por el servidor (now()+45 s). La función push v2.5 lee la fila con service_role y verifica caller/recipient contra la notificación kind=call. El vale push NO autoriza aceptar: manda la sesión + invitación vigente.';

-- ── 7. RPC del ciclo de vida ─────────────────────────────────────

-- 7.1 CREACIÓN atómica: notificación kind='call' + invitación, en
--     una sola transacción, con todas las comprobaciones. Es la
--     ÚNICA vía por la que nace una invitación.
create or replace function public.gyste_call_invite_create(
  p_recipient_id uuid,
  p_video boolean default false,
  p_call_id uuid default null
)
returns public.gyste_call_invites
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_notification_id uuid;
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  if p_recipient_id is null or p_recipient_id = v_uid then
    raise exception 'gyste_call_invite: destinatario inválido' using errcode = '22023';
  end if;
  -- Contacto permitido según la función REAL del servidor.
  if gyste_private.can_contact(p_recipient_id) is distinct from true then
    raise exception 'gyste_call_invite: contacto no permitido' using errcode = '42501';
  end if;
  -- Bloqueo bilateral: cualquiera de los dos sentidos lo impide.
  if exists (
    select 1 from public.gyste_blocks
    where (blocker_id = v_uid and blocked_id = p_recipient_id)
       or (blocker_id = p_recipient_id and blocked_id = v_uid)
  ) then
    raise exception 'gyste_call_invite: existe un bloqueo entre los usuarios' using errcode = '42501';
  end if;
  -- Barrido perezoso del par: las pendientes ya caducadas se
  -- asientan como 'expired' (libera el índice anti-duplicados).
  update public.gyste_call_invites
     set status = 'expired'
   where status = 'pending' and expires_at <= now()
     and ((caller_id = v_uid and recipient_id = p_recipient_id)
       or (caller_id = p_recipient_id and recipient_id = v_uid));
  -- Duplicada viva: no nace una segunda.
  if exists (
    select 1 from public.gyste_call_invites
    where caller_id = v_uid and recipient_id = p_recipient_id
      and status = 'pending'
  ) then
    raise exception 'gyste_call_invite: ya existe una invitación pendiente para este destinatario' using errcode = '23505';
  end if;
  -- La notificación (la función push v2.5 la recoge por su
  -- mecanismo habitual y, al ser kind='call', adjunta los
  -- metadatos de la invitación: ver readCallInvite).
  insert into public.gyste_notifications (user_id, actor_id, kind, message)
  values (p_recipient_id, v_uid, 'call',
          case when p_video then 'te está llamando por vídeo'
               else 'te está llamando' end)
  returning id into v_notification_id;
  -- La invitación: caducidad sellada con el reloj del SERVIDOR
  -- (45 s, el INVITE_TTL_MS del motor de llamadas).
  insert into public.gyste_call_invites
    (notification_id, call_id, caller_id, recipient_id, video, expires_at)
  values
    (v_notification_id, coalesce(p_call_id, gen_random_uuid()),
     v_uid, p_recipient_id, coalesce(p_video, false),
     now() + interval '45 seconds')
  returning * into v_invite;
  return v_invite;
end;
$$;

-- 7.2 ACEPTAR: solo el destinatario, solo pending y vigente. Si ya
--     caducó, la asienta como 'expired' y lo dice: nadie acepta una
--     invitación muerta ni se queda en «Llamando…».
create or replace function public.gyste_call_invite_accept(p_call_id uuid)
returns public.gyste_call_invites
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  select * into v_invite from public.gyste_call_invites where call_id = p_call_id;
  if not found then
    raise exception 'gyste_call_invite: invitación no encontrada' using errcode = 'P0002';
  end if;
  if v_invite.recipient_id <> v_uid then
    raise exception 'gyste_call_invite: solo el destinatario puede aceptar' using errcode = '42501';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'gyste_call_invite: la invitación ya no está pendiente' using errcode = '23514';
  end if;
  if v_invite.expires_at <= now() then
    update public.gyste_call_invites set status = 'expired' where call_id = p_call_id;
    raise exception 'gyste_call_invite: invitación caducada' using errcode = '23514';
  end if;
  update public.gyste_call_invites
     set status = 'accepted'
   where call_id = p_call_id
  returning * into v_invite;
  return v_invite;
end;
$$;

-- 7.3 RECHAZAR: solo el destinatario, solo pending y vigente.
create or replace function public.gyste_call_invite_reject(p_call_id uuid)
returns public.gyste_call_invites
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  select * into v_invite from public.gyste_call_invites where call_id = p_call_id;
  if not found then
    raise exception 'gyste_call_invite: invitación no encontrada' using errcode = 'P0002';
  end if;
  if v_invite.recipient_id <> v_uid then
    raise exception 'gyste_call_invite: solo el destinatario puede rechazar' using errcode = '42501';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'gyste_call_invite: la invitación ya no está pendiente' using errcode = '23514';
  end if;
  if v_invite.expires_at <= now() then
    update public.gyste_call_invites set status = 'expired' where call_id = p_call_id;
    raise exception 'gyste_call_invite: invitación caducada' using errcode = '23514';
  end if;
  update public.gyste_call_invites
     set status = 'rejected'
   where call_id = p_call_id
  returning * into v_invite;
  return v_invite;
end;
$$;

-- 7.4 CANCELAR: solo el EMISOR (la corrección del defecto de la
--     Misión 1: el emisor ahora lee su invitación —§5— y la cancela
--     por esta vía verificada), solo pending.
create or replace function public.gyste_call_invite_cancel(p_call_id uuid)
returns public.gyste_call_invites
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  select * into v_invite from public.gyste_call_invites where call_id = p_call_id;
  if not found then
    raise exception 'gyste_call_invite: invitación no encontrada' using errcode = 'P0002';
  end if;
  if v_invite.caller_id <> v_uid then
    raise exception 'gyste_call_invite: solo quien llama puede cancelar' using errcode = '42501';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'gyste_call_invite: la invitación ya no está pendiente' using errcode = '23514';
  end if;
  if v_invite.expires_at <= now() then
    update public.gyste_call_invites set status = 'expired' where call_id = p_call_id;
    raise exception 'gyste_call_invite: invitación caducada' using errcode = '23514';
  end if;
  update public.gyste_call_invites
     set status = 'cancelled'
   where call_id = p_call_id
  returning * into v_invite;
  return v_invite;
end;
$$;

-- Permisos de ejecución: solo usuarios autenticados; nunca anon ni
-- public. (Las funciones son SECURITY DEFINER: sin estos grants, el
-- cliente no podría ni invocarlas.)
revoke all on function public.gyste_call_invite_create(uuid, boolean, uuid) from public, anon;
revoke all on function public.gyste_call_invite_accept(uuid) from public, anon;
revoke all on function public.gyste_call_invite_reject(uuid) from public, anon;
revoke all on function public.gyste_call_invite_cancel(uuid) from public, anon;
grant execute on function public.gyste_call_invite_create(uuid, boolean, uuid) to authenticated;
grant execute on function public.gyste_call_invite_accept(uuid) to authenticated;
grant execute on function public.gyste_call_invite_reject(uuid) to authenticated;
grant execute on function public.gyste_call_invite_cancel(uuid) to authenticated;

-- ── 8. Verificación de catálogo (falla en voz alta si algo no
--       quedó como debe; no llama a ningún RPC ni toca datos).
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
  from pg_constraint c
  where c.conrelid = 'public.gyste_notifications'::regclass
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%kind%'
    and pg_get_constraintdef(c.oid) ilike '%follow%'
  limit 1;
  if v_def is null then
    -- Puede ser el camino enum: comprobar el valor en el enum.
    if not exists (
      select 1 from pg_enum e
      join pg_type t on t.oid = e.enumtypid
      join pg_attribute a on a.atttypid = t.oid
      where a.attrelid = 'public.gyste_notifications'::regclass
        and a.attname = 'kind' and e.enumlabel = 'call'
    ) then
      raise exception 'gyste-call-invites-definitivo-v02: verificación fallida — kind no admite ''call''.';
    end if;
  elsif v_def not ilike '%''call''%' then
    raise exception 'gyste-call-invites-definitivo-v02: verificación fallida — la restricción de kind sigue sin admitir ''call'': %', v_def;
  end if;
  if (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in
        ('gyste_call_invite_create','gyste_call_invite_accept',
         'gyste_call_invite_reject','gyste_call_invite_cancel')) <> 4 then
    raise exception 'gyste-call-invites-definitivo-v02: verificación fallida — faltan RPC gyste_call_invite_*.';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'gyste_call_invites'
      and policyname = 'gyste_call_invites_select' and cmd = 'SELECT'
      and qual ilike '%caller_id%'
  ) then
    raise exception 'gyste-call-invites-definitivo-v02: verificación fallida — la política SELECT no cubre al emisor.';
  end if;
  if exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'gyste_call_invites'
      and cmd in ('INSERT','UPDATE','DELETE')
  ) then
    raise exception 'gyste-call-invites-definitivo-v02: verificación fallida — queda una política de escritura directa en gyste_call_invites.';
  end if;
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and tablename = 'gyste_call_invites'
      and indexname = 'gyste_call_invites_one_live_per_pair'
  ) then
    raise exception 'gyste-call-invites-definitivo-v02: verificación fallida — falta el índice anti-duplicados.';
  end if;
  raise notice 'gyste-call-invites-definitivo-v02: verificación OK (kind admite call, 4 RPC, SELECT de ambas partes, sin escritura directa, índice anti-duplicados).';
end $$;
