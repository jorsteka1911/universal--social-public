-- GYSTE: recuperación persistente de trabajos push fallidos — v01 (v2.4)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Petición de ChatGPT (2026-12-09): la v2.3 devuelve un
-- 500 si tras reclamar el trabajo fallan todos los reintentos, y ese
-- trabajo se pierde (el claim lo consume una sola vez).
--
-- QUÉ ES: tabla NUEVA `gyste_push_failed_deliveries`. La función registra
-- aquí cada trabajo reclamado (job + notification_id) ANTES de los pasos
-- arriesgados (leer la notificación, límite, bloqueo, suscripciones,
-- envíos). Si la entrega falla, la fila queda en estado 'pending' con el
-- contenido ya calculado (destinatario, remitente, título, cuerpo, tipo)
-- y la acción `retry` de la función puede re-impulsar la entrega desde
-- esa fila, sin volver a reclamar el trabajo (que ya está consumido).
-- NO es una tabla que ya existiera: se crea aquí por primera vez.
--
-- ESTADOS: 'pending' (se puede re-impulsar), 'sent' (al menos un
-- dispositivo aceptó el push, o ya se había aceptado antes),
-- 'dead' (terminal: bloqueo, contenido inválido, todos los dispositivos
-- expirados, intentos agotados). El re-impulso solo toca las 'pending'.
-- `attempt_count` cuenta los intentos (1 = la entrega inicial). A partir
-- de 5 intentos la fila pasa a 'dead' (MAX_DELIVERY_ATTEMPTS en la
-- función) y ya no se re-impulsa.
--
-- SEGURIDAD: RLS activado y ninguna política para anon ni authenticated:
-- nadie salvo service_role puede leer ni tocar estas filas (la función
-- las usa con la clave de servicio). No contiene endpoints push ni
-- claves: solo identificadores, el contenido ya calculado del aviso y
-- códigos cortos de error (nunca mensajes de proveedor).
--
-- No borra ni modifica ninguna otra tabla.

create table if not exists public.gyste_push_failed_deliveries (
  id uuid not null primary key default gen_random_uuid(),
  job uuid not null unique,
  notification_id uuid not null,
  recipient_id uuid,
  sender_id uuid,
  kind text not null default 'message',
  title text not null default '',
  body text not null default '',
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'dead')),
  attempt_count int not null default 0,
  last_error text,
  next_retry_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RLS activado incluso cuando este archivo se ejecuta solo.
alter table public.gyste_push_failed_deliveries enable row level security;

-- Índice para el re-impulso programado: trabajos pendientes cuya hora de
-- reintento ya llegó, los más antiguos primero (ver
-- INSTRUCCIONES_PUSH.md §10).
create index if not exists gyste_push_failed_deliveries_retry_idx
  on public.gyste_push_failed_deliveries (status, next_retry_at, created_at);

create index if not exists gyste_push_failed_deliveries_recipient_idx
  on public.gyste_push_failed_deliveries (recipient_id);

-- Comprobación rápida (no cambia datos reales: usa un UUID de prueba).
-- Debe devolver una fila en estado 'pending'.
insert into public.gyste_push_failed_deliveries (job, notification_id)
values ('00000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-000000000002')
on conflict (job) do nothing;
select job, notification_id, status, attempt_count
  from public.gyste_push_failed_deliveries
 where job = '00000000-0000-0000-0000-000000000001';
-- Limpiar la fila de prueba.
delete from public.gyste_push_failed_deliveries
 where job = '00000000-0000-0000-0000-000000000001';
