-- GYSTE: confirmación de recepción real en el teléfono (receipts) — v01 (v2.4)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Petición de ChatGPT (2026-12-09): distinguir "aceptado
-- por el proveedor" de "recibido en el teléfono".
--
-- HONESTIDAD: el servidor SOLO puede confirmar que el proveedor push
-- aceptó el envío (HTTP 201 de web-push). La recepción real en el
-- teléfono solo la sabe el cliente: el service worker (sw.js) tiene que
-- llamar a la función con action "receipt" cuando recibe el push (ver
-- INSTRUCCIONES_PUSH.md §6 paso 14 y el fragmento para sw.js). Ese
-- cambio en sw.js es un paso APARTE, para ChatGPT: no está en este
-- archivo ni en la función se puede confirmar la recepción sin él.
--
-- QUÉ ES: tabla NUEVA `gyste_push_receipts`. Una fila por notificación
-- y dispositivo (clave primaria notice_id + device_id): si el SW
-- confirma dos veces la misma recepción, el upsert no duplica. La
-- función solo registra la confirmación si la notificación pertenece al
-- llamante (comprueba user_id en gyste_notifications); si no, 404 sin
-- revelar el motivo. La confirmación es telemetría best-effort: si
-- falla (sin token, sin red), la entrega NO se ve afectada.
--
-- Para consultar si un usuario recibió una notificación:
--   select notice_id, device_id, received_at
--     from public.gyste_push_receipts
--    where notice_id = '<uuid de la notificación>';
-- Si hay fila para el dispositivo, el teléfono confirmó la recepción. Si
-- no hay fila pero la entrega devolvió "accepted", el proveedor aceptó
-- el push pero el teléfono (todavía) no confirmó haberlo recibido.
--
-- SEGURIDAD: RLS activado y ninguna política para anon ni authenticated:
-- nadie salvo service_role puede leer ni tocar las confirmaciones (la
-- función las usa con la clave de servicio). No contiene endpoints push,
-- claves ni contenido de mensajes: solo identificadores y la hora.
--
-- No borra ni modifica ninguna otra tabla.

create table if not exists public.gyste_push_receipts (
  notice_id uuid not null,
  device_id text not null,
  user_id uuid not null,
  kind text,
  received_at timestamptz not null default now(),
  primary key (notice_id, device_id)
);

-- RLS activado incluso cuando este archivo se ejecuta solo.
alter table public.gyste_push_receipts enable row level security;

create index if not exists gyste_push_receipts_user_idx
  on public.gyste_push_receipts (user_id, received_at desc);

-- Comprobación rápida (no cambia datos reales: usa UUID de prueba).
insert into public.gyste_push_receipts (notice_id, device_id, user_id, kind)
values ('00000000-0000-0000-0000-000000000009',
        '00000000-0000-0000-0000-00000000000a',
        '00000000-0000-0000-0000-00000000000b', 'message')
on conflict (notice_id, device_id) do nothing;
select notice_id, device_id, user_id, received_at
  from public.gyste_push_receipts
 where notice_id = '00000000-0000-0000-0000-000000000009';
-- Limpiar la fila de prueba.
delete from public.gyste_push_receipts
 where notice_id = '00000000-0000-0000-0000-000000000009';
