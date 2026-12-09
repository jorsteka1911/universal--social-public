-- ════════════════════════════════════════════════════════════════════
-- GYSTE — gyste-call-invites-definitivo-v02-rollback.sql
-- Restauración de la migración gyste-call-invites-definitivo-v02.sql
-- (Misión Definitiva de Llamadas, r107). Devuelve el subsistema de
-- invitaciones a su estado de la Misión 1 (v01): políticas con
-- escritura directa del cliente y trigger de guarda v01.
--
-- ORDEN RECOMENDADO DE RESTAURACIÓN COMPLETA (ver
-- INSTRUCCIONES_CHATGPT.md): primero el CLIENTE (git revert del
-- commit que aplique gyste-llamadas-definitivo.patch y del que
-- aplique el r106 si también se revierte), después este SQL. Si el
-- cliente nuevo siguiera activo contra el SQL restaurado, sus RPC
-- fallarían en silencio (best-effort) y las llamadas seguirían por
-- Realtime, pero las invitaciones push no nacerían.
--
-- LO QUE ESTE ARCHIVO NO TOCA (instalado por ChatGPT o entregado en
-- otras misiones; queda exactamente como está):
--   · Las 9 migraciones base de notificaciones y los permisos de
--     las 7 funciones internas.
--   · gyste_push_* (tablas y RPC del push v2.4/v2.5), las columnas
--     de receipts (opened_at, via) y device_public_key.
--   · La función gyste_push_v2 desplegada y los secretos.
--   · gyste_blocks y gyste_private.can_contact.
--
-- NOTA sobre la restricción de kinds: el paso 4 intenta retirar
-- 'call' de la lista admitida SOLO si no existe ninguna
-- notificación kind='call'. Si existen, las deja (admitir 'call'
-- sin cliente nuevo es inocuo: ninguna política permite al cliente
-- crear esas filas) y avisa. Borrar notificaciones reales para
-- forzar la restauración es una decisión de datos de ChatGPT, no
-- de este script.
--
-- Idempotente.
-- ════════════════════════════════════════════════════════════════════

-- ── 1. Retirar los RPC del ciclo de vida v02.
drop function if exists public.gyste_call_invite_create(uuid, boolean, uuid);
drop function if exists public.gyste_call_invite_accept(uuid);
drop function if exists public.gyste_call_invite_reject(uuid);
drop function if exists public.gyste_call_invite_cancel(uuid);

-- ── 2. Retirar el índice anti-duplicados v02.
drop index if exists public.gyste_call_invites_one_live_per_pair;

-- ── 3. Restaurar las políticas y el trigger de la v01 (Misión 1).
drop policy if exists gyste_call_invites_select on public.gyste_call_invites;
drop policy if exists gyste_call_invites_insert on public.gyste_call_invites;
drop policy if exists gyste_call_invites_update on public.gyste_call_invites;

create policy gyste_call_invites_insert on public.gyste_call_invites
  for insert to authenticated
  with check (caller_id = auth.uid() and recipient_id <> auth.uid());

create policy gyste_call_invites_select on public.gyste_call_invites
  for select to authenticated
  using (recipient_id = auth.uid());

create policy gyste_call_invites_update on public.gyste_call_invites
  for update to authenticated
  using (recipient_id = auth.uid() or caller_id = auth.uid())
  with check (recipient_id = auth.uid() or caller_id = auth.uid());

grant insert, update on public.gyste_call_invites to authenticated;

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
    elsif new.status in ('accepted','rejected','expired') then
      if auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo el destinatario puede resolver la invitación';
      end if;
      if new.status = 'accepted' and old.expires_at <= now() then
        raise exception 'gyste_call_invites: invitación caducada, no se puede aceptar';
      end if;
      if new.status = 'expired' and old.expires_at > now() then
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
  'Misión 1 (ERROR 004): invitaciones de llamada persistidas. Una fila por notificación de tipo call; estado pending/accepted/rejected/expired/cancelled con transiciones guardadas por trigger; expires_at es la única caducidad (absoluta). Solo el destinatario la lee con su sesión; la función push la lee con service_role y verifica caller/recipient contra la notificación. El vale push NO autoriza aceptar: manda la sesión + invitación vigente.';

-- ── 4. Retirar 'call' de la restricción de kinds, SOLO si no hay
--       notificaciones de llamada. (Si kind es un enum, el valor
--       no se puede retirar en PostgreSQL: se deja y se avisa.)
do $$
declare
  v_con record;
  v_call_rows bigint;
begin
  select count(*) into v_call_rows
  from public.gyste_notifications where kind = 'call';
  if v_call_rows > 0 then
    raise notice 'gyste-call-invites-definitivo-v02-rollback: existen % notificaciones kind=''call''; la restricción de kinds NO se restaura (admitir ''call'' sin el cliente nuevo es inocuo).', v_call_rows;
    return;
  end if;
  for v_con in
    select c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.conrelid = 'public.gyste_notifications'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%kind%'
      and pg_get_constraintdef(c.oid) ilike '%''call''%'
  loop
    execute format('alter table public.gyste_notifications drop constraint %I', v_con.conname);
    execute format(
      'alter table public.gyste_notifications add constraint %I check (kind in (''follow'',''comment'',''like'',''message''))',
      v_con.conname);
    raise notice 'gyste-call-invites-definitivo-v02-rollback: restricción % restaurada sin ''call''.', v_con.conname;
  end loop;
end $$;

-- ── 5. (OPCIONAL, NO ejecutar por defecto) Si la tabla
--       gyste_call_invites NO existía antes de la migración v02
--       (es decir, push-call-invites-v01.sql nunca se ejecutó) y se
--       quiere una retirada total del subsistema:
--
--   drop table if exists public.gyste_call_invites;
--   drop function if exists public.gyste_call_invites_guard();
--
-- Ejecutarlo borra las invitaciones registradas. Decisión de
-- ChatGPT con conocimiento del estado real de la base.
