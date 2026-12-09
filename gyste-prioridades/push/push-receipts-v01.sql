-- GYSTE: confirmación de recepción real en el teléfono (receipts) — v01 (v2.4, corregido en v2.4.1)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Petición de ChatGPT (2026-12-09): distinguir "aceptado
-- por el proveedor" de "recibido en el teléfono".
--
-- CORRECCIÓN v2.4.1 (2026-12-09): ChatGPT confirmó en el Supabase real
-- que el device_id de la tabla de suscripciones es de tipo UUID, no
-- TEXT. La columna device_id de esta tabla es el mismo identificador de
-- dispositivo, así que también es uuid (coherencia de tipos: la función
-- lo valida como UUID antes de registrar el receipt). El archivo es
-- IDEMPOTENTE: si la tabla ya se creó con device_id de tipo texto (por
-- haber ejecutado la versión anterior de este archivo), el bloque DO de
-- abajo corrige el tipo; la conversión exige que los valores existentes
-- sean UUID válidos (lo son por construcción). Si la conversión
-- fallara, NO la fuerces: avisa en la #15. PREGUNTA ABIERTA: ChatGPT no
-- ha confirmado si ya ejecutó las migraciones de la v2.4; si no, basta
-- ejecutar este archivo corregido una vez. Confirmarlo en la #15.
--
-- v2.4.1 — USO NUEVO DE ESTA TABLA: además de la telemetría, la función
-- consulta los receipts antes de reenviar a un dispositivo con una
-- reclamación de envío obsoleta ('sending' de hace más de 10 minutos en
-- gyste_push_delivery_log): si el teléfono confirmó la recepción, el
-- envío original SÍ llegó y no se reenvía (ver push-delivery-log-v01.sql
-- e INSTRUCCIONES_PUSH.md §8).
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
  device_id uuid not null,
  user_id uuid not null,
  kind text,
  received_at timestamptz not null default now(),
  primary key (notice_id, device_id)
);

-- Corrección de tipo idempotente (v2.4.1): si la tabla ya existía con
-- device_id de tipo texto (versión anterior de este archivo), pasarla a
-- uuid. Si ya es uuid, este bloque no hace nada.
do $$
begin
  if exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'gyste_push_receipts'
       and column_name = 'device_id'
       and data_type = 'text'
  ) then
    alter table public.gyste_push_receipts
      alter column device_id type uuid using device_id::uuid;
  end if;
end $$;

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
