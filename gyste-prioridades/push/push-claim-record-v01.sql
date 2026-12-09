-- GYSTE: reclamación de trabajos push + registro persistente en UNA
-- SOLA TRANSACCIÓN (envoltorio atómico) — v01 (v2.4.1, 2026-12-09)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Corrección pedida por ChatGPT tras revisar la v2.4:
-- en la v2.4 la función llamaba a gyste_push_claim_v2 y DESPUÉS
-- insertaba en gyste_push_failed_deliveries; si el proceso moría entre
-- ambas llamadas, el trabajo quedaba consumido y sin registrar (se
-- perdía la notificación).
--
-- QUÉ ES: RPC NUEVO `gyste_push_claim_record_v1(job_token uuid)`, una
-- función de Postgres que hace las dos cosas DENTRO DE LA MISMA
-- TRANSACCIÓN:
--   1. Llama a gyste_push_claim_v2(job_token), el RPC existente.
--   2. Si devuelve un UUID (la notificación), inserta el registro del
--      trabajo en gyste_push_failed_deliveries (estado 'pending',
--      attempt_count 1) ANTES de devolver el UUID.
--   3. Si el INSERT falla, la transacción entera se revierte: también
--      se revierte lo que hizo el claim, y el trabajo NO se consume
--      (sigue reclamable hasta su caducidad de 10 minutos).
-- Si el trabajo no existe o ya se reclamó, devuelve lo que devuelva
-- gyste_push_claim_v2 (null, si ese es su contrato) y no registra nada.
--
-- ORDEN OBLIGATORIO: este archivo va DESPUÉS de
-- push-failed-deliveries-v01.sql (inserta en esa tabla) y ANTES de
-- desplegar el código de la función v2.4.1. Sin este RPC, la función
-- v2.4.1 responde 500 deployment_incomplete y NO reclama ningún trabajo
-- (no recurre a reclamar sin atomicidad): ningún trabajo se consume y
-- ninguna notificación se pierde, pero tampoco se envía nada hasta
-- ejecutar esta migración.
--
-- SUPOSICIÓN QUE CHATGPT DEBE CONFIRMAR (en la #15): que
-- gyste_push_claim_v2 es una función normal de Postgres, invocable
-- desde otra función dentro de la misma transacción (es decir: que NO
-- usa transacciones autónomas, dblink ni COMMIT/ROLLBACK internos, y que
-- el consumo del trabajo es un cambio en base de datos que participa en
-- la transacción del llamante). Si el claim hiciera su trabajo en una
-- transacción autónoma, la reversión del INSERT no desharía el consumo
-- y la atomicidad no se cumpliría. Con plpgsql normal (lo esperable),
-- la atomicidad es la del propio Postgres.
--
-- SEGURIDAD: SECURITY DEFINER con search_path fijado a public (no
-- depende del search_path del llamante) y permiso de ejecución SOLO a
-- service_role (prohibido para public, anon y authenticated): reclamar
-- trabajos es una operación interna de la función Edge. No crea tablas
-- ni borra ni modifica ninguna otra cosa: solo define la función.

create or replace function public.gyste_push_claim_record_v1(
  job_token uuid
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_notification_id uuid;
begin
  -- 1. Reclamar el trabajo con el RPC existente. Si no hay trabajo
  -- (no existe o ya se reclamó), el RPC devuelve null (o lanza error,
  -- que se propaga y revierte la transacción: tampoco se consume).
  v_notification_id := public.gyste_push_claim_v2(job_token);

  if v_notification_id is null then
    return null;
  end if;

  -- 2. Registrar el trabajo reclamado en la MISMA transacción. Si este
  -- INSERT falla, toda la transacción (incluido el consumo del paso 1)
  -- se revierte y el trabajo sigue reclamable.
  insert into public.gyste_push_failed_deliveries
    (job, notification_id, status, attempt_count)
  values (job_token, v_notification_id, 'pending', 1)
  on conflict (job) do nothing;

  return v_notification_id;
end;
$$;

-- Solo la función Edge (service_role) lo llama. Sin acceso para anon ni
-- authenticated: un usuario no puede reclamar trabajos de notificación.
grant execute on function public.gyste_push_claim_record_v1(uuid)
  to service_role;
revoke execute on function public.gyste_push_claim_record_v1(uuid)
  from public, anon, authenticated;

-- Comprobación rápida (no cambia datos reales: usa un UUID de trabajo
-- que no existe). Si gyste_push_claim_v2 devuelve null para trabajos
-- inexistentes, esta llamada debe devolver null y NO debe quedar
-- ninguna fila registrada para ese trabajo. Si gyste_push_claim_v2
-- lanza error para trabajos inexistentes, esta llamada también lo
-- lanzará (y la transacción se revertirá: el resultado es el mismo,
-- nada consumido ni registrado).
select public.gyste_push_claim_record_v1(
  '00000000-0000-0000-0000-0000000000ff'
) as trabajo_inexistente_debe_ser_null;
select count(*) as filas_registradas_debe_ser_0
  from public.gyste_push_failed_deliveries
 where job = '00000000-0000-0000-0000-0000000000ff';
