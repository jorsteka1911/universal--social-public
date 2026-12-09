-- GYSTE: idempotencia de envíos push por (notification_id, device_id) — v01 (v2.4)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Petición de ChatGPT (2026-12-09): un re-impulso
-- (retry) no debe volver a enviar a un dispositivo que ya aceptó la
-- notificación.
--
-- QUÉ ES: tabla NUEVA `gyste_push_delivery_log` + RPC
-- `gyste_push_try_claim_send`. La clave primaria (notification_id,
-- device_id) es la restricción única que impide duplicados: una fila por
-- notificación y dispositivo. La función reclama el envío ANTES de
-- enviar (INSERT ... ON CONFLICT DO NOTHING en una sola sentencia, por
-- eso es atómico): si ya existe una fila 'accepted', el RPC devuelve
-- false y no se vuelve a enviar. Si la fila es 'sending' y tiene más de
-- 10 minutos (la función se cayó entre reclamar y actualizar), se puede
-- volver a reclamar: es la misma ventana que la caducidad del trabajo.
--
-- ESTADOS de una fila: 'sending' (reclamado, envío en curso),
-- 'accepted' (el proveedor aceptó el push: NO reenviar), 'expired'
-- (el proveedor devolvió 404/410: la suscripción se borró),
-- 'failed' (no se usa: si el envío falla de forma temporal, la función
-- BORRA la fila para que el reintento pueda volver a reclamarla).
-- Solo 'accepted' bloquea el reenvío.
--
-- El aviso de prueba (kind "test" de subscribe) NO pasa por este
-- registro: su noticeId es aleatorio en cada registro y no puede
-- duplicarse. Solo las entregas reales (deliver/retry).
--
-- SEGURIDAD: RLS activado y ninguna política para anon ni authenticated:
-- nadie salvo service_role puede leer ni tocar el registro (la función
-- lo usa con la clave de servicio). El RPC es SECURITY DEFINER con
-- search_path fijado a public (no depende del search_path del llamante)
-- y solo tiene permiso de ejecución service_role (prohibido para
-- public, anon y authenticated). No contiene endpoints push ni claves.
--
-- No borra ni modifica ninguna otra tabla.

create table if not exists public.gyste_push_delivery_log (
  notification_id uuid not null,
  device_id text not null,
  subscription_id bigint,
  status text not null default 'sending'
    check (status in ('sending', 'accepted', 'expired', 'failed')),
  sent_at timestamptz not null default now(),
  primary key (notification_id, device_id)
);

-- RLS activado incluso cuando este archivo se ejecuta solo.
alter table public.gyste_push_delivery_log enable row level security;

create index if not exists gyste_push_delivery_log_device_idx
  on public.gyste_push_delivery_log (device_id);

create or replace function public.gyste_push_try_claim_send(
  p_notification_id uuid,
  p_device_id text,
  p_subscription_id bigint
) returns boolean
language sql
security definer
set search_path = public
as $$
  -- Reclama el envío en UNA sola sentencia atómica. Devuelve true solo
  -- si se insertó la fila (o se recuperó una reclamación obsoleta):
  --   * sin fila previa -> INSERT, devuelve true (se puede enviar);
  --   * fila 'accepted' -> el conflicto no actualiza nada (WHERE falso),
  --     no devuelve fila -> false (NO volver a enviar);
  --   * fila 'expired' -> tampoco se actualiza -> false (la suscripción
  --     ya está muerta; no tiene sentido reenviar);
  --   * fila 'sending' de hace más de 10 minutos -> se recupera y se
  --     vuelve a reclamar (la función anterior se cayó a mitad).
  with claimed as (
    insert into public.gyste_push_delivery_log
      (notification_id, device_id, subscription_id, status, sent_at)
    values (p_notification_id, p_device_id, p_subscription_id, 'sending', now())
    on conflict (notification_id, device_id) do update set
      subscription_id = excluded.subscription_id,
      status = 'sending',
      sent_at = now()
    where gyste_push_delivery_log.status = 'sending'
      and gyste_push_delivery_log.sent_at < now() - interval '10 minutes'
    returning 1
  )
  select exists (select 1 from claimed);
$$;

-- Solo la función Edge (service_role) lo llama. Sin acceso para anon ni
-- authenticated: un usuario no puede consultar ni manipular el registro
-- de entregas.
grant execute on function public.gyste_push_try_claim_send(uuid, text, bigint)
  to service_role;
revoke execute on function public.gyste_push_try_claim_send(uuid, text, bigint)
  from public, anon, authenticated;

-- Comprobación rápida (no cambia datos reales: usa UUID de prueba).
-- 1ª llamada: true (se reclama). 2ª llamada: false (ya reclamado).
select public.gyste_push_try_claim_send(
  '00000000-0000-0000-0000-000000000003',
  '00000000-0000-0000-0000-000000000004', null
) as primera_llamada_debe_ser_true;
select public.gyste_push_try_claim_send(
  '00000000-0000-0000-0000-000000000003',
  '00000000-0000-0000-0000-000000000004', null
) as segunda_llamada_debe_ser_false;
-- Simular que el proveedor aceptó: la 3ª llamada sigue siendo false.
update public.gyste_push_delivery_log set status = 'accepted'
 where notification_id = '00000000-0000-0000-0000-000000000003'
   and device_id = '00000000-0000-0000-0000-000000000004';
select public.gyste_push_try_claim_send(
  '00000000-0000-0000-0000-000000000003',
  '00000000-0000-0000-0000-000000000004', null
) as tras_accepted_debe_ser_false;
-- Limpiar la fila de prueba.
delete from public.gyste_push_delivery_log
 where notification_id = '00000000-0000-0000-0000-000000000003'
   and device_id = '00000000-0000-0000-0000-000000000004';
