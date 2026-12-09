-- GYSTE: reclamación atómica de los trabajos de recuperación push —
-- v01 (v2.4.2, 2026-12-09)
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. ERROR 002 de ChatGPT tras revisar la v2.4.1: en el
-- camino de recuperación (acciones "retry" y "retry_due"), la LECTURA
-- del trabajo pendiente y el INCREMENTO del contador de intentos eran
-- operaciones separadas. Dos procesos simultáneos (dos retry_due
-- solapados — el cron llama cada 5 minutos y un lote puede durar
-- más —, o un retry manual durante el lote programado) podían leer
-- la misma fila 'pending', procesarla los dos y pisarse el resultado
-- con actualizaciones sin condiciones: contadores incorrectos (dos
-- procesamientos contados como uno), estados inconsistentes (el
-- último en escribir ganaba, aunque su foto de la fila fuera vieja) y
-- riesgo de repetir operaciones.
--
-- QUÉ ES: columnas de reclamación en la tabla EXISTENTE
-- `gyste_push_failed_deliveries` (no es una tabla nueva) + dos RPC:
--   * `gyste_push_claim_retry_v1(p_job, p_max_attempts, p_ttl_seconds)`
--     reclama UN trabajo para la acción "retry".
--   * `gyste_push_claim_due_retries_v1(p_limit, p_max_attempts,
--     p_ttl_seconds)` reclama EN LOTE los trabajos vencidos para la
--     acción "retry_due".
-- Reclamar significa, EN UNA SOLA OPERACIÓN ATÓMICA: comprobar que la
-- fila está 'pending', que no tiene una reclamación viva y que no ha
-- agotado los intentos; poner un TOKEN propietario nuevo (UUID
-- generado en el servidor: es la credencial del propietario temporal),
-- la hora de reclamación y su CADUCIDAD (300 s por defecto), e
-- incrementar attempt_count. Dos procesos nunca reciben la misma fila
-- con reclamación vigente: la reclamación individual bloquea la fila
-- (SELECT ... FOR UPDATE) y la de lote usa FOR UPDATE SKIP LOCKED.
-- Si los intentos están agotados, el propio RPC pasa la fila a 'dead'
-- en la misma transacción (resultado "exhausted"; en el lote, un
-- barrido acotado hace lo mismo con los vencidos agotados SIN
-- reclamación viva: nunca se marca 'dead' el trabajo que un
-- propietario está procesando en su último intento).
--
-- ESCRITURAS PROTEGIDAS: la función (index.ts v2.4.2) escribe el
-- resultado de un re-impulso con una actualización CONDICIONADA
-- (WHERE job AND claim_token = <token> AND claim_expires_at > ahora):
-- si el token no coincide o la reclamación caducó, la actualización
-- afecta a 0 filas y el proceso NO pisa el resultado del propietario
-- actual (responde retry_claim_lost). La reclamación se libera
-- (token a null) en la escritura final de cada procesamiento.
--
-- COMPATIBILIDAD: las columnas son NULLABLES y se añaden con IF NOT
-- EXISTS. Las filas creadas por la v2.4/v2.4.1 (sin reclamación)
-- quedan reclamables tal cual. La función v2.4.1 desplegada no usa
-- estas columnas y no se ve afectada. La función v2.4.2 SIN esta
-- migración responde 500 deployment_incomplete a retry/retry_due y no
-- procesa nada (no vuelve al camino sin reclamación): por eso este
-- archivo va DESPUÉS de push-failed-deliveries-v01.sql y ANTES de
-- desplegar el código v2.4.2 (ver INSTRUCCIONES_PUSH.md §4, paso 10).
--
-- SEGURIDAD: los dos RPC son SECURITY DEFINER con search_path fijado
-- a public y permiso de ejecución SOLO a service_role (prohibido para
-- public, anon y authenticated), como el resto de RPC del paquete. La
-- tabla ya tiene RLS activado y ninguna política para anon ni
-- authenticated (push-failed-deliveries-v01.sql). No se borra ni se
-- modifica ningún dato existente: las columnas nuevas nacen a null.

alter table public.gyste_push_failed_deliveries
  add column if not exists claim_token uuid,
  add column if not exists claim_claimed_at timestamptz,
  add column if not exists claim_expires_at timestamptz;

-- Reclama UN trabajo de recuperación (acción "retry"). Devuelve un
-- jsonb con el resultado:
--   {"outcome":"claimed", job, notification_id, recipient_id,
--    sender_id, kind, title, body, attempt_count, claim_token}
--     -> el llamante es el propietario hasta que caduque la
--        reclamación; attempt_count YA viene incrementado.
--   {"outcome":"in_progress"}  -> otro proceso lo tiene reclamado.
--   {"outcome":"exhausted"}    -> intentos agotados; la fila YA quedó
--                                 marcada 'dead' en esta transacción.
--   {"outcome":"not_pending"}  -> no existe o ya no está 'pending'.
-- La reclamación de un retry manual NO exige que la hora de
-- reintento haya llegado (igual que en la v2.4.1: retry fuerza el
-- re-impulso); la del lote sí (ver el RPC siguiente).
create or replace function public.gyste_push_claim_retry_v1(
  p_job uuid,
  p_max_attempts int,
  p_ttl_seconds int
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.gyste_push_failed_deliveries%rowtype;
  v_token uuid;
  v_max int := greatest(coalesce(p_max_attempts, 5), 1);
  v_ttl int := greatest(coalesce(p_ttl_seconds, 300), 1);
begin
  -- Bloqueo de la fila: dos reclamaciones simultáneas del mismo
  -- trabajo se serializan aquí; la segunda espera y ve el resultado
  -- de la primera (su token vigente), no una foto antigua.
  select * into v_row
    from public.gyste_push_failed_deliveries
   where job = p_job
   for update;
  if not found or v_row.status <> 'pending' then
    return jsonb_build_object('outcome', 'not_pending');
  end if;
  -- Reclamación viva: otro proceso es el propietario. Va ANTES de la
  -- comprobación de intentos: el propietario puede estar procesando
  -- precisamente el último intento permitido.
  if v_row.claim_token is not null
     and v_row.claim_expires_at is not null
     and v_row.claim_expires_at > now() then
    return jsonb_build_object('outcome', 'in_progress');
  end if;
  -- Intentos agotados (y sin propietario vivo): la fila pasa a
  -- 'dead' en esta misma transacción y ya no se procesa.
  if v_row.attempt_count >= v_max then
    update public.gyste_push_failed_deliveries
       set status = 'dead',
           last_error = 'max_attempts_reached',
           next_retry_at = null,
           claim_token = null,
           claim_claimed_at = null,
           claim_expires_at = null,
           updated_at = now()
     where job = p_job;
    return jsonb_build_object('outcome', 'exhausted');
  end if;
  -- Reclamar: token nuevo generado en el servidor, contador
  -- incrementado y caducidad fijada, en la misma sentencia.
  v_token := gen_random_uuid();
  update public.gyste_push_failed_deliveries
     set attempt_count = attempt_count + 1,
         claim_token = v_token,
         claim_claimed_at = now(),
         claim_expires_at = now() + make_interval(secs => v_ttl),
         updated_at = now()
   where job = p_job
   returning * into v_row;
  return jsonb_build_object(
    'outcome', 'claimed',
    'job', v_row.job,
    'notification_id', v_row.notification_id,
    'recipient_id', v_row.recipient_id,
    'sender_id', v_row.sender_id,
    'kind', v_row.kind,
    'title', v_row.title,
    'body', v_row.body,
    'attempt_count', v_row.attempt_count,
    'claim_token', v_token
  );
end;
$$;

-- Reclama EN LOTE los trabajos vencidos (acción "retry_due"), con la
-- misma regla que isDueRetry/selectDueJobs de la v2.4.1 (pending,
-- intentos no agotados, hora de reintento llegada) MÁS la condición
-- de reclamación (sin reclamación viva). Primero barre a 'dead' los
-- vencidos agotados sin propietario vivo (acotado a 100 por llamada)
-- y después reclama hasta p_limit trabajos EN UNA SOLA SENTENCIA:
-- gen_random_uuid() se evalúa por fila, así que cada trabajo recibe
-- SU token. Devuelve {"claimed":[ {outcome:"claimed", job, ...,
-- claim_token}, ... ]} (array vacío si no hay nada que reclamar).
create or replace function public.gyste_push_claim_due_retries_v1(
  p_limit int,
  p_max_attempts int,
  p_ttl_seconds int
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_max int := greatest(coalesce(p_max_attempts, 5), 1);
  v_ttl int := greatest(coalesce(p_ttl_seconds, 300), 1);
  v_limit int := least(greatest(coalesce(p_limit, 20), 0), 100);
  v_claimed jsonb;
begin
  -- 1. Barrido acotado: vencidos con los intentos agotados y SIN
  -- reclamación viva pasan a 'dead' (nunca se reclamarán).
  update public.gyste_push_failed_deliveries
     set status = 'dead',
         last_error = 'max_attempts_reached',
         next_retry_at = null,
         claim_token = null,
         claim_claimed_at = null,
         claim_expires_at = null,
         updated_at = now()
   where job in (
     select job
       from public.gyste_push_failed_deliveries
      where status = 'pending'
        and attempt_count >= v_max
        and (next_retry_at is null or next_retry_at <= now())
        and (claim_token is null or claim_expires_at is null
             or claim_expires_at <= now())
      order by next_retry_at nulls first, created_at
      limit 100
      for update skip locked
   );
  -- 2. Reclamación en lote: una sola sentencia atómica. Dos lotes
  -- simultáneos no pueden recibir la misma fila: la selección usa
  -- FOR UPDATE SKIP LOCKED y la actualización pone el token en la
  -- misma sentencia.
  with picked as (
    select job
      from public.gyste_push_failed_deliveries
     where status = 'pending'
       and attempt_count < v_max
       and (next_retry_at is null or next_retry_at <= now())
       and (claim_token is null or claim_expires_at is null
            or claim_expires_at <= now())
     order by next_retry_at nulls first, created_at
     limit v_limit
     for update skip locked
  ), claimed as (
    update public.gyste_push_failed_deliveries f
       set attempt_count = f.attempt_count + 1,
           claim_token = gen_random_uuid(),
           claim_claimed_at = now(),
           claim_expires_at = now() + make_interval(secs => v_ttl),
           updated_at = now()
      from picked
     where f.job = picked.job
     returning f.job, f.notification_id, f.recipient_id, f.sender_id,
               f.kind, f.title, f.body, f.attempt_count, f.claim_token,
               f.next_retry_at, f.created_at
  )
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'outcome', 'claimed',
               'job', c.job,
               'notification_id', c.notification_id,
               'recipient_id', c.recipient_id,
               'sender_id', c.sender_id,
               'kind', c.kind,
               'title', c.title,
               'body', c.body,
               'attempt_count', c.attempt_count,
               'claim_token', c.claim_token
             ) order by c.next_retry_at nulls first, c.created_at
           ),
           '[]'::jsonb
         )
    into v_claimed
    from claimed c;
  return jsonb_build_object('claimed', v_claimed);
end;
$$;

-- Solo la función Edge (service_role) llama a estos RPC. Sin acceso
-- para anon ni authenticated: un usuario no puede reclamar trabajos
-- de recuperación ni interferir con su propietario.
grant execute on function public.gyste_push_claim_retry_v1(uuid, int, int)
  to service_role;
revoke execute on function public.gyste_push_claim_retry_v1(uuid, int, int)
  from public, anon, authenticated;
grant execute on function public.gyste_push_claim_due_retries_v1(int, int, int)
  to service_role;
revoke execute on function public.gyste_push_claim_due_retries_v1(int, int, int)
  from public, anon, authenticated;

-- Comprobación rápida (solo usa UUID de prueba; se limpia al final).
-- Escenario completo de la reclamación: reclamar, competir, escribir
-- con token ajeno (0 filas), caducar, volver a reclamar, lote y
-- agotamiento. Si alguna comprobación falla, el bloque lanza error.
do $$
declare
  v_first jsonb;
  v_second jsonb;
  v_batch jsonb;
  v_token uuid;
  v_rows int;
begin
  insert into public.gyste_push_failed_deliveries
    (job, notification_id, status, attempt_count)
  values ('00000000-0000-0000-0000-000000000007',
          '00000000-0000-0000-0000-000000000008', 'pending', 1)
  on conflict (job) do nothing;

  -- 1ª reclamación: 'claimed', contador 1 -> 2 y token no nulo.
  v_first := public.gyste_push_claim_retry_v1(
    '00000000-0000-0000-0000-000000000007', 5, 300);
  assert v_first ->> 'outcome' = 'claimed',
    'la primera reclamación debe ser claimed';
  assert (v_first ->> 'attempt_count')::int = 2,
    'el contador debe incrementarse al reclamar';
  v_token := (v_first ->> 'claim_token')::uuid;
  assert v_token is not null, 'la reclamación debe traer token';

  -- 2ª reclamación simultánea: 'in_progress' (no se duplica).
  v_second := public.gyste_push_claim_retry_v1(
    '00000000-0000-0000-0000-000000000007', 5, 300);
  assert v_second ->> 'outcome' = 'in_progress',
    'la segunda reclamación debe ser in_progress';

  -- Escritura con token AJENO: 0 filas (no pisa al propietario).
  update public.gyste_push_failed_deliveries
     set last_error = 'no_debe_aplicarse'
   where job = '00000000-0000-0000-0000-000000000007'
     and claim_token = gen_random_uuid()
     and claim_expires_at > now();
  get diagnostics v_rows = row_count;
  assert v_rows = 0, 'la escritura con token ajeno debe afectar a 0 filas';

  -- Escritura con el token del propietario: 1 fila.
  update public.gyste_push_failed_deliveries
     set last_error = 'del_propietario'
   where job = '00000000-0000-0000-0000-000000000007'
     and claim_token = v_token
     and claim_expires_at > now();
  get diagnostics v_rows = row_count;
  assert v_rows = 1, 'la escritura del propietario debe afectar a 1 fila';

  -- Caducidad forzada: otro proceso puede reclamar, con token nuevo.
  update public.gyste_push_failed_deliveries
     set claim_expires_at = now() - interval '1 second'
   where job = '00000000-0000-0000-0000-000000000007';
  v_second := public.gyste_push_claim_retry_v1(
    '00000000-0000-0000-0000-000000000007', 5, 300);
  assert v_second ->> 'outcome' = 'claimed',
    'una reclamación caducada debe poder reclamarse de nuevo';
  assert (v_second ->> 'claim_token')::uuid <> v_token,
    'la nueva reclamación debe tener un token distinto';

  -- Lote: con la reclamación viva, el lote NO lo reclama otra vez.
  v_batch := public.gyste_push_claim_due_retries_v1(5, 5, 300);
  assert not (v_batch -> 'claimed') @> jsonb_build_array(
    jsonb_build_object('job', '00000000-0000-0000-0000-000000000007')),
    'el lote no debe reclamar un trabajo con propietario vivo';

  -- Agotamiento: contador a 5 y reclamación liberada -> el barrido
  -- del lote lo pasa a 'dead' y no lo reclama.
  update public.gyste_push_failed_deliveries
     set attempt_count = 5, claim_token = null,
         claim_claimed_at = null, claim_expires_at = null,
         next_retry_at = null
   where job = '00000000-0000-0000-0000-000000000007';
  perform public.gyste_push_claim_due_retries_v1(5, 5, 300);
  assert (select status from public.gyste_push_failed_deliveries
           where job = '00000000-0000-0000-0000-000000000007') = 'dead',
    'el trabajo agotado debe pasar a dead en el barrido del lote';
end $$;
-- Limpiar la fila de prueba.
delete from public.gyste_push_failed_deliveries
 where job = '00000000-0000-0000-0000-000000000007';
