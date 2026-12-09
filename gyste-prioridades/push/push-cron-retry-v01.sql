-- GYSTE: re-impulso programado de trabajos push fallidos (pg_cron +
-- pg_net llamando a la acción retry_due) — v01 (v2.4.1, 2026-12-09)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw,
-- SOLO si ChatGPT decide activar el re-impulso automático (ver
-- INSTRUCCIONES_PUSH.md §10). Incidencia #15.
--
-- QUÉ ES: un trabajo de pg_cron que cada 5 minutos llama por HTTP a la
-- Edge Function gyste-push-v2 con { "action": "retry_due" } y la
-- cabecera x-cron-secret. La función procesa los trabajos 'pending' de
-- gyste_push_failed_deliveries cuya hora de reintento ya llegó (máximo
-- 20 por llamada), reutilizando el mismo camino que la acción retry
-- (límite, bloqueo, suscripciones, envío con idempotencia y la
-- comprobación de receipts de la v2.4.1). La función en sí no ejecuta
-- ningún cron: sin este archivo (o sin un programador equivalente), el
-- re-impulso sigue siendo manual con la acción retry.
--
-- NO SE DA POR HECHO NADA DE ESTO (decisiones y comprobaciones de
-- ChatGPT antes de ejecutar):
--   1. pg_cron y pg_net NO se dan por activados: hay que activarlos en
--      el panel de Supabase (Database → Extensions) o con las sentencias
--      CREATE EXTENSION de abajo (si el editor SQL no tiene permiso,
--      hacerlo desde el panel). Confirmar en la #15 que están activos.
--   2. Hay que generar un secreto largo y aleatorio (el "secreto de
--      cron") y ponerlo en DOS sitios con EL MISMO VALOR:
--        a. Secreto de la función: PUSH_CRON_SECRET (ver
--           INSTRUCCIONES_PUSH.md §5). Sin él, retry_due responde 503
--           cron_not_configured y no procesa nada.
--        b. El marcador <RELLENAR: PUSH_CRON_SECRET> de abajo.
--      Este archivo NO contiene ningún secreto real: solo marcadores.
--   3. Rellenar también el marcador <RELLENAR: SUPABASE_ANON_KEY> con
--      la clave anónima del proyecto (la pública, la que ya usa el
--      cliente). La función está activa con verify_jwt: false, así que
--      la llamada pasa la puerta de enlace con la apikey; la
--      autorización real de retry_due es el secreto de cron.
--   4. Frecuencia: cada 5 minutos basta (el retroceso entre intentos es
--      1 min / 5 min / 15 min / 60 min; más frecuencia no acelera nada).
--
-- SEGURIDAD: el secreto viaja en una cabecera dentro de la llamada de
-- pg_net y queda guardado en la definición del trabajo de cron: solo
-- debe tener acceso a él quien administre la base de datos. Quien no
-- tenga el secreto recibe 401 y la función no procesa nada. Si se
-- sospecha que el secreto se ha filtrado: cambiarlo en los dos sitios
-- (secreto de la función y este trabajo de cron).
--
-- Para DESACTIVAR el re-impulso programado (p. ej. al hacer rollback a
-- la v1, que no conoce retry_due):
--   select cron.unschedule('gyste-push-retry-due');
--
-- No borra ni modifica ninguna tabla de la aplicación.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Si el trabajo ya existía (este archivo se ejecuta dos veces), quitar
-- el anterior para no duplicarlo.
select cron.unschedule('gyste-push-retry-due')
 where exists (
   select 1 from cron.job where jobname = 'gyste-push-retry-due'
 );

select cron.schedule(
  'gyste-push-retry-due',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://fmmsfyenevlordrupzdw.supabase.co/functions/v1/gyste-push-v2',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', '<RELLENAR: SUPABASE_ANON_KEY>',
      'x-cron-secret', '<RELLENAR: PUSH_CRON_SECRET>'
    ),
    body := jsonb_build_object('action', 'retry_due'),
    timeout_milliseconds := 120000
  );
  $$
);

-- Comprobación rápida (después de ejecutar): debe devolver una fila con
-- el trabajo activo.
select jobid, jobname, schedule, active
  from cron.job
 where jobname = 'gyste-push-retry-due';
-- Y tras unos minutos, las ejecuciones del trabajo:
--   select jobid, status, return_message, start_time
--     from cron.job_run_details
--    where jobid = (select jobid from cron.job
--                    where jobname = 'gyste-push-retry-due')
--    order by start_time desc limit 5;
-- El resultado de cada llamada (cuántos trabajos procesó retry_due) se
-- ve en los registros de la Edge Function en el panel de Supabase.
