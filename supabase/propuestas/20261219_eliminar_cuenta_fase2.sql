-- r181 FASE 2 (NO APLICAR sin autorización expresa del fundador): borrado definitivo a los 28 días.
-- Requiere la Fase 1 ya aplicada. Una transacción. No borra nada al aplicarse: solo crea funciones,
-- una tabla de registro, una tabla de llaves de un solo uso y una tarea diaria gratuita (pg_cron).
-- El borrado real lo hace después la función gyste-account-purge, que además está APAGADA hasta que
-- se ponga GYSTE_PURGE_ENABLED=1 (interruptor de seguridad).
begin;

-- 1. Mensajes (corrección 1): permitir que un mensaje que otra persona envió a una cuenta ya eliminada
--    se conserve sin destinatario. Solo quita la obligación de tener destinatario; no cambia ninguna fila.
alter table public.gyste_messages alter column recipient_id drop not null;

-- 2. Registro de eliminaciones terminadas (sin datos personales: solo una huella irreversible del id y recuentos).
create table if not exists gyste_private.account_deletion_log(
  id bigint generated always as identity primary key,
  user_hash text not null,
  requested_at timestamptz,
  purged_at timestamptz not null default now(),
  counts jsonb not null default '{}'::jsonb
);
alter table gyste_private.account_deletion_log enable row level security;
revoke all on gyste_private.account_deletion_log from public, anon, authenticated;

-- 10. Preparar el borrado definitivo de UNA cuenta vencida. Solo lo puede ejecutar el servidor (service_role),
--     desde la función gyste-account-purge, nunca una persona desde la app (sin permiso para anon ni authenticated).
--     Borra SOLO filas de esa cuenta que no se borrarían solas al eliminar el usuario (tablas sin clave ajena).
--     Lo demás lo borra la base de datos al eliminar el usuario (ON DELETE CASCADE ya existente).
create or replace function public.gyste_purge_prepare_v1(p_user uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_req public.gyste_account_deletion_requests; c jsonb := '{}'::jsonb; n int;
begin
  if p_user is null then raise exception 'purga: sin usuario'; end if;
  if gyste_private.is_founder_v1(p_user) then raise exception 'purga: la cuenta del fundador está protegida'; end if;
  select * into v_req from public.gyste_account_deletion_requests where user_id = p_user for update;
  if not found or v_req.mode <> 'delete' or v_req.status not in ('pending','processing') or v_req.purge_after > now() then
    raise exception 'purga: no hay una eliminación vencida para esta cuenta';
  end if;
  update public.gyste_account_deletion_requests set status='processing', updated_at=now() where user_id = p_user;

  -- Mensajes privados (corrección 1): se borran los que ESTA cuenta envió (son sus datos).
  -- Los que OTRAS personas le enviaron se CONSERVAN para quien los escribió, como «Usuario eliminado» (solo lectura).
  delete from public.gyste_messages where sender_id = p_user;                                        get diagnostics n=row_count; c:=c||jsonb_build_object('messages_sent_deleted',n);
  update public.gyste_messages set recipient_id = null where recipient_id = p_user;                  get diagnostics n=row_count; c:=c||jsonb_build_object('messages_received_kept_for_senders',n);

  delete from public.gyste_call_invites where caller_id = p_user or recipient_id = p_user;          get diagnostics n=row_count; c:=c||jsonb_build_object('call_invites',n);
  delete from public.gyste_story_poll_votes where user_id = p_user;                                  get diagnostics n=row_count; c:=c||jsonb_build_object('poll_votes',n);
  delete from public.gyste_post_tags where owner_id = p_user;                                        get diagnostics n=row_count; c:=c||jsonb_build_object('post_tags',n);
  delete from public.gyste_products where owner_id = p_user;                                         get diagnostics n=row_count; c:=c||jsonb_build_object('products',n);
  delete from public.gyste_push_receipts where user_id = p_user;                                     get diagnostics n=row_count; c:=c||jsonb_build_object('push_receipts',n);
  delete from public.gyste_push_rate_limits where sender_id = p_user;                                get diagnostics n=row_count; c:=c||jsonb_build_object('push_rate',n);
  delete from public.gyste_push_subscribe_rate_limits where user_id = p_user;                        get diagnostics n=row_count; c:=c||jsonb_build_object('push_subscribe_rate',n);
  delete from public.gyste_push_failed_deliveries where recipient_id = p_user or sender_id = p_user; get diagnostics n=row_count; c:=c||jsonb_build_object('push_failed',n);
  -- Listas «publicación para personas elegidas» de OTRAS personas: solo se quita su id de la lista (la publicación se conserva).
  update public.gyste_post_audience set member_ids = array_remove(member_ids, p_user) where p_user = any(member_ids);
  get diagnostics n=row_count; c:=c||jsonb_build_object('audience_lists_cleaned',n);
  -- Republicaciones de OTRAS personas de sus publicaciones: se conservan (dejan de apuntar a la publicación borrada).
  update public.posts set repost_of = null
   where user_id <> p_user and repost_of in (select id from public.posts where user_id = p_user);
  get diagnostics n=row_count; c:=c||jsonb_build_object('reposts_kept',n);
  return c;
end;$$;
revoke all on function public.gyste_purge_prepare_v1(uuid) from public, anon, authenticated;
grant execute on function public.gyste_purge_prepare_v1(uuid) to service_role;

-- 11. Lista de eliminaciones vencidas (para la función del servidor y el panel del fundador).
create or replace function public.gyste_purge_due_v1()
returns table(user_id uuid, requested_at timestamptz, purge_after timestamptz, status text)
language sql stable security definer set search_path to '' as $$
  select r.user_id, r.requested_at, r.purge_after, r.status from public.gyste_account_deletion_requests r
  where r.mode='delete' and r.status in ('pending','processing') and r.purge_after <= now()
    and not gyste_private.is_founder_v1(r.user_id)
  order by r.purge_after limit 20;
$$;
revoke all on function public.gyste_purge_due_v1() from public, anon, authenticated;
grant execute on function public.gyste_purge_due_v1() to service_role;

-- 12. Registrar una eliminación terminada (solo servidor).
create or replace function public.gyste_purge_log_v1(p_user uuid, p_requested timestamptz, p_counts jsonb)
returns void language sql security definer set search_path to '' as $$
  insert into gyste_private.account_deletion_log(user_hash, requested_at, counts)
  values (encode(sha256(convert_to(p_user::text || ':gyste-borrado', 'UTF8')), 'hex'), p_requested, coalesce(p_counts,'{}'::jsonb));
$$;
revoke all on function public.gyste_purge_log_v1(uuid,timestamptz,jsonb) from public, anon, authenticated;
grant execute on function public.gyste_purge_log_v1(uuid,timestamptz,jsonb) to service_role;

-- 13. Solo servidor: ¿la persona que pulsa «Procesar» en el panel es el fundador?
create or replace function public.gyste_purge_caller_ok_v1(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select gyste_private.is_founder_v1(p_user);
$$;
revoke all on function public.gyste_purge_caller_ok_v1(uuid) from public, anon, authenticated;
grant execute on function public.gyste_purge_caller_ok_v1(uuid) to service_role;

-- 14. Solo servidor: archivos que pertenecen ÚNICAMENTE a esa cuenta (dueño = la cuenta Y carpeta = la cuenta).
--     Cualquier archivo dudoso (dueño y carpeta no coinciden) NO se lista y NO se borra.
create or replace function public.gyste_purge_objects_v1(p_user uuid)
returns table(bucket_id text, name text) language sql stable security definer set search_path to '' as $$
  select o.bucket_id, o.name from storage.objects o
  where o.owner_id = p_user::text and split_part(o.name, '/', 1) = p_user::text
    and exists(select 1 from public.gyste_account_deletion_requests r
               where r.user_id = p_user and r.mode = 'delete' and r.status = 'processing')
  order by 1, 2;
$$;
revoke all on function public.gyste_purge_objects_v1(uuid) from public, anon, authenticated;
grant execute on function public.gyste_purge_objects_v1(uuid) to service_role;

-- 15. Automatización GRATUITA (corrección 2): una tarea diaria de pg_cron (incluido en el plan gratuito).
--     Sin guardar ninguna clave: cada día crea una llave de un solo uso (vale 10 minutos) y llama a la función
--     del servidor solo si hay alguna eliminación vencida. Es el mismo método seguro que ya usan los avisos push.
create table if not exists gyste_private.purge_jobs_v1(
  token uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table gyste_private.purge_jobs_v1 enable row level security;
revoke all on gyste_private.purge_jobs_v1 from public, anon, authenticated;

create or replace function public.gyste_purge_claim_v1(p_token uuid)
returns boolean language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'not authorized' using errcode='42501'; end if;
  delete from gyste_private.purge_jobs_v1 where token = p_token and created_at > now() - interval '10 minutes';
  get diagnostics n = row_count;
  return n = 1;
end;$$;
revoke all on function public.gyste_purge_claim_v1(uuid) from public, anon, authenticated;
grant execute on function public.gyste_purge_claim_v1(uuid) to service_role;

create or replace function gyste_private.queue_account_purge_v1()
returns void language plpgsql security definer set search_path to '' as $$
declare job uuid;
begin
  delete from gyste_private.purge_jobs_v1 where created_at < now() - interval '10 minutes';
  if not exists(select 1 from public.gyste_purge_due_v1()) then return; end if;
  insert into gyste_private.purge_jobs_v1 default values returning token into job;
  perform net.http_post(
    url := 'https://fmmsfyenevlordrupzdw.supabase.co/functions/v1/gyste-account-purge',
    body := jsonb_build_object('action', 'purge', 'job', job),
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 60000);
end;$$;
revoke all on function gyste_private.queue_account_purge_v1() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('gyste-account-purge-daily', '17 3 * * *', 'select gyste_private.queue_account_purge_v1()');

commit;
