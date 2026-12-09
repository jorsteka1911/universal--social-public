-- GYSTE: registro de suscripciones push ATÓMICO (límite sin carreras) — v01 (v2.4, corregido en v2.4.1)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Petición de ChatGPT (2026-12-09): el límite de 10
-- suscripciones por usuario se comprobaba con SELECT y luego INSERT, así
-- que dos peticiones simultáneas podían pasar las dos y superar el
-- límite.
--
-- CORRECCIÓN v2.4.1 (2026-12-09): ChatGPT confirmó en el Supabase real
-- que el device_id de la tabla de suscripciones es de tipo UUID, no
-- TEXT. El parámetro p_device_id de este RPC se compara e inserta
-- contra esa columna, así que también es uuid. El archivo es
-- IDEMPOTENTE: si el RPC ya se creó con la firma antigua (p_device_id
-- de tipo texto), el DROP de abajo lo elimina antes de crear el nuevo
-- (en Postgres, cambiar el tipo de un parámetro crea una SOBRECARGA en
-- vez de reemplazar la función, y PostgREST fallaría por ambigüedad).
-- PREGUNTA ABIERTA: ChatGPT no ha confirmado si ya ejecutó las
-- migraciones de la v2.4; si no, basta ejecutar este archivo corregido
-- una vez. Confirmarlo en la #15.
--
-- QUÉ ES: RPC `gyste_push_subscribe_upsert` que hace el registro
-- (upsert) y la comprobación del límite EN UNA SOLA TRANSACCIÓN:
--   1. Bloqueo por usuario (pg_advisory_xact_lock): serializa los
--      registros simultáneos del mismo usuario. Sin este bloqueo, dos
--      transacciones podrían contar 9 suscripciones a la vez e insertar
--      las dos. El bloqueo se libera solo al terminar la transacción.
--   2. Si el dispositivo ya existe, se actualiza (no cuenta como nuevo)
--      y devuelve 'ok'.
--   3. Si es nuevo, se cuenta dentro de la misma transacción (con el
--      bloqueo, el recuento no puede quedar obsoleto) y, si ya hay
--      p_limit o más, devuelve 'limit' sin insertar.
--   4. Si otra petición registró el mismo dispositivo a la vez, el
--      INSERT choca con el índice único (user_id, device_id) y se
--      actualiza en su lugar (unique_violation).
-- Devuelve 'ok' o 'limit' (texto). La función Edge traduce 'limit' en
-- 400 subscription_limit, como antes.
--
-- DEPENDE DE (confirmar antes de ejecutar):
--   * La tabla public.gyste_push_subscriptions con las columnas user_id,
--     device_id, endpoint, p256dh, auth, preview y updated_at. La v2.3
--     ya ordena las suscripciones por updated_at, así que esa columna
--     debe existir; si no, este RPC fallará (fail closed, no se registra
--     nada). Confirmar con la consulta de information_schema de la
--     migración push-subscriptions-v02-migracion-compatible.sql.
--   * El índice único (user_id, device_id) de esa misma migración v02:
--     es el que protege el upsert. Si no existe, el paso 4 no puede
--     detectar el duplicado simultáneo.
--
-- SEGURIDAD: la función es SECURITY DEFINER con search_path fijado a
-- public (no depende del search_path del llamante) y solo tiene permiso
-- de ejecución service_role (prohibido para public, anon y
-- authenticated). La tabla conserva su RLS y sus políticas: este RPC no
-- las toca. El límite p_limit lo pasa la función Edge
-- (PUSH_MAX_SUBSCRIPTIONS_PER_USER, 10 por defecto); no lo decide el
-- cliente.
--
-- No borra ni modifica ninguna otra tabla.

-- Si el RPC ya existía con la firma antigua (p_device_id de tipo
-- texto), eliminarlo: en Postgres, CREATE OR REPLACE con otro tipo de
-- parámetro crea una SOBRECARGA distinta y PostgREST no sabría cuál
-- llamar. Si no existía, este DROP no hace nada.
drop function if exists public.gyste_push_subscribe_upsert(uuid, text, text, text, text, boolean, int);

create or replace function public.gyste_push_subscribe_upsert(
  p_user_id uuid,
  p_device_id uuid,
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_preview boolean,
  p_limit int
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  -- 1. Bloqueo por usuario: serializa los registros simultáneos del
  -- mismo usuario (el bloqueo se libera al terminar la transacción).
  perform pg_advisory_xact_lock(
    hashtext('gyste_push_subscribe:' || p_user_id::text)
  );

  -- 2. Si el dispositivo ya existe, actualizarlo (no cuenta como nuevo).
  update public.gyste_push_subscriptions
     set endpoint = p_endpoint,
         p256dh = p_p256dh,
         auth = p_auth,
         preview = p_preview,
         updated_at = now()
   where user_id = p_user_id and device_id = p_device_id;
  if found then
    return 'ok';
  end if;

  -- 3. Dispositivo nuevo: contar dentro de la misma transacción (con el
  -- bloqueo, el recuento no puede quedar obsoleto por otra petición).
  select count(*) into v_count
    from public.gyste_push_subscriptions
   where user_id = p_user_id;
  if v_count >= p_limit then
    return 'limit';
  end if;

  -- 4. Insertar; si otra petición registró el mismo dispositivo a la
  -- vez, el índice único lo detecta y se actualiza en su lugar.
  begin
    insert into public.gyste_push_subscriptions
      (user_id, device_id, endpoint, p256dh, auth, preview, updated_at)
    values (p_user_id, p_device_id, p_endpoint, p_p256dh, p_auth, p_preview, now());
  exception when unique_violation then
    update public.gyste_push_subscriptions
       set endpoint = p_endpoint,
           p256dh = p_p256dh,
           auth = p_auth,
           preview = p_preview,
           updated_at = now()
     where user_id = p_user_id and device_id = p_device_id;
  end;
  return 'ok';
end;
$$;

-- Solo la función Edge (service_role) lo llama. Sin acceso para anon ni
-- authenticated: un usuario no puede registrar dispositivos de otro
-- usuario ni saltarse el límite.
grant execute on function public.gyste_push_subscribe_upsert(uuid, uuid, text, text, text, boolean, int)
  to service_role;
revoke execute on function public.gyste_push_subscribe_upsert(uuid, uuid, text, text, text, boolean, int)
  from public, anon, authenticated;

-- Comprobación rápida (no cambia datos reales: usa un UUID de prueba y
-- un límite de 2 para no tener que registrar 10 dispositivos).
-- 1º y 2º dispositivo: 'ok'. 3er dispositivo: 'limit'. Actualizar el 1º:
-- 'ok' (no cuenta como nuevo).
select public.gyste_push_subscribe_upsert(
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000006',
  'https://fcm.googleapis.com/fcm/send/prueba', 'p', 'a', true, 2
) as primero_debe_ser_ok;
select public.gyste_push_subscribe_upsert(
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000007',
  'https://fcm.googleapis.com/fcm/send/prueba', 'p', 'a', true, 2
) as segundo_debe_ser_ok;
select public.gyste_push_subscribe_upsert(
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000008',
  'https://fcm.googleapis.com/fcm/send/prueba', 'p', 'a', true, 2
) as tercero_debe_ser_limit;
select public.gyste_push_subscribe_upsert(
  '00000000-0000-0000-0000-000000000005',
  '00000000-0000-0000-0000-000000000006',
  'https://fcm.googleapis.com/fcm/send/prueba', 'p', 'a', false, 2
) as actualizar_primero_debe_ser_ok;
-- Limpiar las filas de prueba.
delete from public.gyste_push_subscriptions
 where user_id = '00000000-0000-0000-0000-000000000005';
