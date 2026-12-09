-- ════════════════════════════════════════════════════════════════════
-- GYSTE — push-subscriptions-device-key-v01.sql (Misión 1, ERROR 003)
--
-- Prueba de posesión del dispositivo para las confirmaciones de
-- recepción (receipts). Al suscribirse, el cliente genera un par de
-- claves ECDSA P-256 con WebCrypto: la privada es NO extraíble y se
-- queda en el IndexedDB del navegador (la usa el service worker para
-- firmar); la pública (SPKI, base64url, 91 bytes) viaja en la acción
-- "subscribe" como devicePublicKey y la función la guarda en esta
-- columna con una actualización directa sobre la fila registrada.
--
-- Con la clave guardada, la acción "receipt" por vale EXIGE además la
-- firma del dispositivo sobre (noticeId, estado, instante): un vale
-- copiado a otro teléfono no puede firmarla. Sin clave guardada
-- (navegador sin WebCrypto al suscribirse, o suscripción anterior),
-- las confirmaciones quedan en el nivel "solo vale", documentado.
--
-- Idempotente: se puede ejecutar más de una vez sin error.
-- ════════════════════════════════════════════════════════════════════

alter table public.gyste_push_subscriptions
  add column if not exists device_public_key text;

comment on column public.gyste_push_subscriptions.device_public_key is
  'Misión 1 (ERROR 003): clave pública ECDSA P-256 (SPKI base64url) del dispositivo, para la prueba de posesión en las confirmaciones de recepción push. La privada nunca sale del dispositivo (WebCrypto, no extraíble). NULL = confirmaciones en nivel "solo vale".';

-- Comprobación: la columna existe y acepta el formato esperado.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'gyste_push_subscriptions'
      and column_name = 'device_public_key'
  ) then
    raise exception 'push-subscriptions-device-key-v01: la columna device_public_key no existe tras la migración';
  end if;
  raise notice 'push-subscriptions-device-key-v01: comprobación OK.';
end $$;
