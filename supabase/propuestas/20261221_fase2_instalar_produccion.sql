-- Fase 2 · instalación para producción (PR 166): borrado.sql v1.1 + activar.sql = permisos originales aprobados por ChatGPT.
-- Instalar NO borra nada. El borrado solo lo haría la función de borde gyste-purge, que NO está desplegada.
-- Fase 2 v1.1 · Borrado definitivo de cuentas (28 días después de pedirlo). PROPUESTA: NO APLICADA.
-- Necesita: revisión de ChatGPT + autorización específica de Jorge. No se ejecuta sola: solo la llama la función de borde
-- «gyste-purge» (service_role) cuando el fundador pulsa «Procesar eliminaciones vencidas».
--
-- Qué hace con una cuenta cuyo plazo de 28 días ha vencido (modo 'delete'):
--   1. Se niega con la cuenta del fundador, sin solicitud, con modo 'deactivate' o antes de los 28 días.
--   2. El Patio: traspasa sus Patios al miembro activo más antiguo o los cierra (family_handover_v1).
--   3. BORRA lo que esa persona creó: publicaciones, comentarios, reacciones, historias, encuestas y votos, mensajes
--      que ELLA envió, negocio, productos y etiquetas, seguimientos y bloqueos, avisos, suscripciones de avisos,
--      ajustes, presencia, guardados, denuncias que hizo, opiniones, fecha de nacimiento, perfil antiguo y copias internas.
--   4. CONSERVA los mensajes que OTRAS personas le enviaron (la cuenta queda como «Usuario eliminado»), los espacios
--      públicos (quedan sin dueño) y los Patios de los demás.
--   5. No borra la fila de auth.users: después, la función de borde borra sus archivos con la API de Storage y
--      anonimiza la cuenta con la API de administración (borrado «suave»: sin correo, sin contraseña, sin sesiones).
--   6. Deja un registro SIN datos personales (huella con sal, etapa y número de filas).
-- Solo borra filas con WHERE sobre la cuenta concreta. Nada de DROP, TRUNCATE ni DELETE sin WHERE.
begin;

do $$
begin
  if to_regclass('gyste_private.account_purge_log') is not null
     or to_regprocedure('gyste_private.purge_account_v1(uuid, uuid)') is not null
     or to_regprocedure('gyste_private.purge_due_v1()') is not null
     or to_regprocedure('public.gyste_purge_account_v1(uuid, uuid)') is not null then
    raise exception 'fase2: ya existe algún objeto con estos nombres; no se aplica nada';
  end if;
  if to_regprocedure('gyste_private.is_founder_v1(uuid)') is null
     or to_regclass('public.gyste_account_deletion_requests') is null then
    raise exception 'fase2: falta la Fase 1; no se aplica nada';
  end if;
end $$;

-- Registro sin datos personales.
create table gyste_private.account_purge_log (
  id bigint generated always as identity primary key,
  run_id uuid not null,
  uid_hash text not null,           -- sha256(sal || uid): no permite recuperar la cuenta
  stage text not null,
  n_rows integer not null default 0,
  at timestamptz not null default now()
);
alter table gyste_private.account_purge_log enable row level security;
revoke all on gyste_private.account_purge_log from public, anon, authenticated;

-- Cuentas cuyo plazo venció (para la función de borde).
create function gyste_private.purge_due_v1()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select r.user_id from public.gyste_account_deletion_requests r
  where r.mode = 'delete' and r.purge_after <= now() and r.status in ('pending', 'processing')
    and not gyste_private.is_founder_v1(r.user_id)
  order by r.purge_after
  limit 20;
$$;

create function gyste_private.purge_account_v1(p_uid uuid, p_run uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_req public.gyste_account_deletion_requests%rowtype;
  v_hash text;
  v_n int;
  v_total int := 0;
  v_out jsonb := '{}'::jsonb;
  t text;
  -- [tabla, columna] de las filas que pertenecen a la cuenta. Cada una con WHERE columna = la cuenta.
  v_targets text[][] := array[
    ['public.gyste_post_tags', 'owner_id'],
    ['public.gyste_products', 'owner_id'],
    ['public.gyste_businesses', 'owner_id'],
    ['public.gyste_story_poll_votes', 'user_id'],
    ['public.gyste_story_polls', 'created_by'],
    ['public.gyste_stories', 'user_id'],
    ['public.reactions', 'user_id'],
    ['public.photo_reactions', 'user_id'],
    ['public.gyste_reel_comment_hearts', 'user_id'],
    ['public.gyste_comments', 'user_id'],
    ['public.gyste_editorial_comments', 'user_id'],
    ['public.gyste_editorial_reactions', 'user_id'],
    ['public.gyste_editorial_bookmarks', 'user_id'],
    ['public.gyste_saved_posts', 'user_id'],
    ['public.gyste_hidden_posts', 'hidden_by'],
    ['public.gyste_post_audience', 'owner_id'],
    ['public.posts', 'user_id'],
    ['public.gyste_messages', 'sender_id'],
    ['public.gyste_call_invites', 'caller_id'],
    ['public.gyste_call_invites', 'recipient_id'],
    ['public.gyste_follows', 'follower_id'],
    ['public.gyste_follows', 'followed_id'],
    ['public.gyste_blocks', 'blocker_id'],
    ['public.gyste_blocks', 'blocked_id'],
    ['public.gyste_notifications', 'user_id'],
    ['public.gyste_push_subscriptions', 'user_id'],
    ['public.gyste_push_receipts', 'user_id'],
    ['public.gyste_push_subscribe_rate_limits', 'user_id'],
    ['public.gyste_push_rate_limits', 'sender_id'],
    ['public.gyste_push_failed_deliveries', 'sender_id'],
    ['public.gyste_push_failed_deliveries', 'recipient_id'],
    ['public.gyste_notice_prefs', 'user_id'],
    ['public.gyste_privacy_settings', 'user_id'],
    ['public.gyste_presence', 'user_id'],
    ['public.gyste_reports', 'reporter_id'],
    ['public.gyste_feedback', 'user_id'],
    ['public.gyste_moderators', 'user_id'],
    ['public.gyste_family_members', 'user_id'],
    ['gyste_private.birth_dates', 'user_id'],
    ['gyste_private.gyste_comments_backup_before_media_20261218', 'user_id'],
    ['gyste_private.gyste_comments_backup_before_replies_20261218', 'user_id'],
    ['public.perfiles', 'id'],
    ['public.gyste_profiles', 'user_id']
  ];
begin
  if p_uid is null or p_run is null then raise exception 'fase2: faltan datos' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('gyste_purge:' || p_uid::text, 0));
  if gyste_private.is_founder_v1(p_uid) then
    raise exception 'fase2: la cuenta del fundador está protegida' using errcode = '42501';
  end if;
  select * into v_req from public.gyste_account_deletion_requests where user_id = p_uid for update;
  if not found or v_req.mode <> 'delete' or v_req.purge_after is null or v_req.purge_after > now()
     or v_req.status not in ('pending', 'processing') then
    raise exception 'fase2: esta cuenta no tiene una eliminación vencida' using errcode = '55000';
  end if;
  -- A partir de aquí ya no se puede cancelar (la Fase 1 solo cancela en 'pending').
  update public.gyste_account_deletion_requests set status = 'processing', updated_at = now() where user_id = p_uid;
  v_hash := encode(extensions.digest('gyste-purge-v1:' || p_uid::text, 'sha256'), 'hex');

  -- El Patio: traspasar o cerrar antes de borrar nada (sus Patios no desaparecen para la familia).
  if to_regprocedure('gyste_private.family_handover_v1(uuid)') is not null then
    execute 'select gyste_private.family_handover_v1($1)' using p_uid;
  end if;
  -- Quitar su identificador de las audiencias de publicaciones de OTRAS personas.
  update public.gyste_post_audience a set member_ids = array_remove(a.member_ids, p_uid)
   where p_uid = any(a.member_ids) and a.owner_id <> p_uid;
  get diagnostics v_n = row_count;
  insert into gyste_private.account_purge_log(run_id, uid_hash, stage, n_rows) values (p_run, v_hash, 'audiencias_ajenas', v_n);

  for i in 1 .. array_length(v_targets, 1) loop
    t := v_targets[i][1];
    if to_regclass(t) is null then continue; end if;   -- tabla que aún no existe en esta base
    execute format('delete from %s where %I = $1', t, v_targets[i][2]) using p_uid;
    get diagnostics v_n = row_count;
    v_total := v_total + v_n;
    if v_n > 0 then
      v_out := v_out || jsonb_build_object(t || '.' || v_targets[i][2], v_n);
      insert into gyste_private.account_purge_log(run_id, uid_hash, stage, n_rows) values (p_run, v_hash, t || '.' || v_targets[i][2], v_n);
    end if;
  end loop;

  insert into gyste_private.account_purge_log(run_id, uid_hash, stage, n_rows) values (p_run, v_hash, 'datos_borrados', v_total);
  return jsonb_build_object('ok', true, 'rows', v_total, 'detail', v_out,
    'storage_prefix', p_uid::text || '/');   -- la función de borde borra con la API de Storage solo dentro de esta carpeta
end $$;

-- Puertas públicas SOLO para la función de borde (service_role). Nadie con sesión puede usarlas.
create function public.gyste_purge_due_v1()
returns setof uuid language sql stable security definer set search_path = '' as $$ select * from gyste_private.purge_due_v1(); $$;
create function public.gyste_purge_account_v1(p_uid uuid, p_run uuid)
returns jsonb language sql volatile security definer set search_path = '' as $$ select gyste_private.purge_account_v1(p_uid, p_run); $$;
create function public.gyste_purge_is_founder_v1(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$ select gyste_private.is_founder_v1(p_uid); $$;
revoke all on function public.gyste_purge_due_v1(), public.gyste_purge_account_v1(uuid, uuid), public.gyste_purge_is_founder_v1(uuid) from public, anon, authenticated;
-- Instalado SIN permiso de ejecución (condición de ChatGPT). El permiso se da con 20261221_fase2_activar.sql.
revoke all on function public.gyste_purge_due_v1(), public.gyste_purge_account_v1(uuid, uuid), public.gyste_purge_is_founder_v1(uuid) from service_role;

revoke all on function gyste_private.purge_due_v1(), gyste_private.purge_account_v1(uuid, uuid) from public, anon, authenticated;
revoke all on function gyste_private.purge_due_v1(), gyste_private.purge_account_v1(uuid, uuid) from service_role;

do $$
begin
  if has_function_privilege('authenticated', 'gyste_private.purge_account_v1(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'gyste_private.purge_account_v1(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'gyste_private.purge_due_v1()', 'execute')
     or has_function_privilege('authenticated', 'public.gyste_purge_account_v1(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.gyste_purge_account_v1(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.gyste_purge_due_v1()', 'execute')
     or has_function_privilege('authenticated', 'public.gyste_purge_is_founder_v1(uuid)', 'execute')
     or has_function_privilege('service_role', 'public.gyste_purge_account_v1(uuid, uuid)', 'execute')
     or has_function_privilege('service_role', 'gyste_private.purge_account_v1(uuid, uuid)', 'execute')
     or has_table_privilege('authenticated', 'gyste_private.account_purge_log', 'select') then
    raise exception 'fase2: permisos demasiado amplios';
  end if;
end $$;
grant execute on function public.gyste_purge_due_v1(), public.gyste_purge_account_v1(uuid, uuid), public.gyste_purge_is_founder_v1(uuid) to service_role;
grant execute on function gyste_private.purge_due_v1(), gyste_private.purge_account_v1(uuid, uuid) to service_role;
commit;
