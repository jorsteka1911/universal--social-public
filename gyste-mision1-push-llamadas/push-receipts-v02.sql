-- GYSTE: receipts v02 — estados "recibido" y "abierto" distinguidos
-- (v2.5, Misión 1 de ChatGPT, 2026-12-09).
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw,
-- DESPUÉS de push-receipts-v01.sql y ANTES de desplegar la función
-- v2.5. Incidencia #15.
--
-- QUÉ CAMBIA: la tabla gyste_push_receipts (v2.4) solo guardaba
-- received_at: bastaba para saber "el teléfono recibió el push", pero
-- la Misión 1 pide distinguir CUATRO estados — enviado, aceptado por
-- el proveedor, RECIBIDO por el dispositivo y ABIERTO por el usuario.
-- Los dos primeros ya viven en gyste_push_delivery_log ('sending' /
-- 'accepted'). Esta migración añade lo que faltaba:
--   * opened_at timestamptz: cuándo tocó el usuario el aviso (NULL
--     mientras no lo abra). received_at conserva su significado.
--   * via text: cómo se autorizó la confirmación ('token+device' =
--     vale de alcance limitado MÁS firma ECDSA del dispositivo,
--     prueba de posesión del ERROR 003; 'token' = solo el vale,
--     nivel menor cuando la suscripción no registró clave pública;
--     'jwt' = cliente de la app con su sesión). Solo auditoría; sin
--     valores sensibles.
--
-- MÁQUINA DE ESTADOS (la aplica la función, único escritor, con la
-- regla pura mergeReceipt de validators.ts):
--   - Las transiciones solo van hacia adelante: sin received_at no
--     hay "recibido"; opened_at implica también received_at (abrir
--     implica que llegó: si la confirmación de recepción se perdió,
--     la de apertura crea la fila con ambas horas).
--   - Cada transición se registra UNA sola vez: repetir la misma
--     confirmación con el mismo token es idempotente e inocuo (la
--     función responde duplicate:true y NO cambia las horas).
--   - Ninguna confirmación puede borrar ni retrasar una hora ya
--     registrada.
--
-- IDEMPOTENTE: se puede ejecutar varias veces; si las columnas ya
-- existen, no hace nada. No borra ni modifica filas existentes (las
-- filas de la v2.4 quedan con opened_at NULL y via NULL, que es la
-- verdad: de ellas no se sabe si se abrieron ni cómo confirmaron).
--
-- SEGURIDAD: sin cambios de RLS (la tabla ya tiene RLS activado y
-- ninguna política para anon/authenticated: solo service_role, es
-- decir la función, lee y escribe confirmaciones). No contiene
-- endpoints push, claves ni contenido: solo identificadores y horas.

alter table public.gyste_push_receipts
  add column if not exists opened_at timestamptz;

alter table public.gyste_push_receipts
  add column if not exists via text;

-- Comprobación rápida (no cambia datos reales: usa UUID de prueba).
insert into public.gyste_push_receipts (notice_id, device_id, user_id, kind, received_at, opened_at, via)
values ('00000000-0000-0000-0000-0000000000c1',
        '00000000-0000-0000-0000-0000000000c2',
        '00000000-0000-0000-0000-0000000000c3', 'call', now(), now(), 'token')
on conflict (notice_id, device_id) do nothing;
select notice_id, device_id, received_at, opened_at, via
  from public.gyste_push_receipts
 where notice_id = '00000000-0000-0000-0000-0000000000c1';
-- Limpiar la fila de prueba.
delete from public.gyste_push_receipts
 where notice_id = '00000000-0000-0000-0000-0000000000c1';
