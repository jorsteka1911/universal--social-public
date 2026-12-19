-- PROPUESTA r181 (NO APLICADA): «Eliminar mi cuenta» y «Desactivar temporalmente».
-- Solo añade: columnas nuevas, funciones nuevas, políticas RESTRICTIVAS nuevas y una tabla de registro.
-- No borra ninguna fila, no cambia políticas existentes, no toca la cuenta de nadie al aplicarse.
-- Una transacción, con copia previa.
begin;

-- 0. Copia previa de lo que se amplía (la tabla de solicitudes está vacía hoy; se comprueba).
create schema if not exists gyste_backup_20261219_r181;
revoke all on schema gyste_backup_20261219_r181 from public, anon, authenticated;
create table if not exists gyste_backup_20261219_r181.deletion_requests as table public.gyste_account_deletion_requests;
create table if not exists gyste_backup_20261219_r181.politicas as
  select schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies
  where schemaname='public' and tablename in ('posts','gyste_profiles','gyste_stories','gyste_comments','gyste_account_deletion_requests');
revoke all on all tables in schema gyste_backup_20261219_r181 from public, anon, authenticated;

-- 1. Ampliar la tabla de solicitudes que ya existía (solo ADD COLUMN).
alter table public.gyste_account_deletion_requests
  add column if not exists mode text not null default 'delete',
  add column if not exists purge_after timestamptz,
  add column if not exists source text not null default 'app',
  add column if not exists updated_at timestamptz not null default now();
do $$ begin
  if not exists(select 1 from pg_constraint where conname='gyste_account_deletion_requests_mode_check') then
    alter table public.gyste_account_deletion_requests
      add constraint gyste_account_deletion_requests_mode_check check (mode in ('delete','deactivate')),
      add constraint gyste_account_deletion_requests_source_check check (source in ('app','web')),
      add constraint gyste_account_deletion_requests_purge_check check ((mode='delete') = (purge_after is not null));
  end if;
end $$;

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

-- 3. ¿Es esta cuenta del fundador? (protección especial: nunca se puede desactivar ni eliminar desde la app ni la web).
create or replace function gyste_private.is_founder_v1(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists(select 1 from gyste_admin_private.founders f where f.user_id = p_user);
$$;

-- 4. ¿Se puede mostrar esta cuenta a los demás? (falso mientras está desactivada o pendiente de eliminación).
create or replace function gyste_private.account_visible_v1(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select not exists(select 1 from public.gyste_account_deletion_requests r where r.user_id = p_user);
$$;

-- 5. Verificación de identidad en el servidor: la sesión debe venir de escribir la contraseña hace menos de 10 minutos.
--    (Supabase guarda en el token «amr» el método y la hora del inicio de sesión; no se puede falsificar.)
create or replace function gyste_private.recent_password_auth_v1()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((
    select bool_or((e->>'method') = 'password' and (e->>'timestamp')::bigint >= extract(epoch from now())::bigint - 600)
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) e), false);
$$;

-- 6. Estado de MI cuenta (solo la propia: auth.uid()).
create or replace function public.gyste_account_status()
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when auth.uid() is null then null else coalesce((
    select jsonb_build_object('mode', r.mode, 'status', r.status, 'requested_at', r.requested_at, 'purge_after', r.purge_after)
    from public.gyste_account_deletion_requests r where r.user_id = auth.uid()),
    jsonb_build_object('mode', null, 'status', 'active')) end;
$$;

-- 7. Pedir la eliminación (30 días para arrepentirse) o la desactivación (sin plazo).
--    Solo la cuenta autenticada; nunca otra. Doble confirmación: palabra escrita + contraseña reciente.
create or replace function public.gyste_request_account_deletion(p_mode text, p_confirm text, p_source text default 'app')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_row public.gyste_account_deletion_requests;
begin
  if v_uid is null then raise exception 'gyste_account: no autenticado' using errcode='42501'; end if;
  if p_mode not in ('delete','deactivate') then raise exception 'gyste_account: modo no válido' using errcode='22023'; end if;
  if p_source not in ('app','web') then raise exception 'gyste_account: origen no válido' using errcode='22023'; end if;
  if gyste_private.is_founder_v1(v_uid) then
    raise exception 'gyste_account: la cuenta del fundador está protegida' using errcode='42501';
  end if;
  if (p_mode='delete' and p_confirm is distinct from 'ELIMINAR') or (p_mode='deactivate' and p_confirm is distinct from 'DESACTIVAR') then
    raise exception 'gyste_account: falta la confirmación escrita' using errcode='22023';
  end if;
  if not gyste_private.recent_password_auth_v1() then
    raise exception 'gyste_account: vuelve a escribir tu contraseña' using errcode='42501';
  end if;
  if exists(select 1 from public.gyste_account_deletion_requests r where r.user_id=v_uid and r.status='processing') then
    raise exception 'gyste_account: la eliminación ya está en curso' using errcode='55000';
  end if;
  insert into public.gyste_account_deletion_requests as r(user_id, status, mode, purge_after, source, requested_at, updated_at)
  values (v_uid, 'pending', p_mode, case when p_mode='delete' then now() + interval '30 days' end, p_source, now(), now())
  on conflict (user_id) do update
    set mode = excluded.mode, purge_after = excluded.purge_after, source = excluded.source,
        requested_at = case when r.mode = excluded.mode then r.requested_at else now() end,
        updated_at = now()
    where r.status = 'pending'
  returning * into v_row;
  return jsonb_build_object('mode', v_row.mode, 'status', v_row.status, 'purge_after', v_row.purge_after);
end;$$;

-- 8. Recuperar la cuenta (cancelar eliminación o reactivar). Solo la propia y solo si aún no empezó el borrado.
create or replace function public.gyste_cancel_account_deletion()
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_n int;
begin
  if v_uid is null then raise exception 'gyste_account: no autenticado' using errcode='42501'; end if;
  delete from public.gyste_account_deletion_requests where user_id = v_uid and status = 'pending';
  get diagnostics v_n = row_count;
  return v_n = 1;
end;$$;

revoke all on function gyste_private.is_founder_v1(uuid) from public, anon, authenticated;
revoke all on function gyste_private.recent_password_auth_v1() from public, anon, authenticated;
revoke all on function public.gyste_account_status() from public, anon;
revoke all on function public.gyste_request_account_deletion(text,text,text) from public, anon;
revoke all on function public.gyste_cancel_account_deletion() from public, anon;
grant execute on function public.gyste_account_status() to authenticated;
grant execute on function public.gyste_request_account_deletion(text,text,text) to authenticated;
grant execute on function public.gyste_cancel_account_deletion() to authenticated;
-- account_visible_v1 se usa dentro de políticas RLS: debe poder ejecutarse por quien lee.
revoke all on function gyste_private.account_visible_v1(uuid) from public;
grant execute on function gyste_private.account_visible_v1(uuid) to anon, authenticated;

-- 9. Mientras la cuenta está desactivada o pendiente: los demás no ven su perfil, publicaciones, historias ni comentarios.
--    Políticas RESTRICTIVAS nuevas (se suman a las que hay; no cambian ninguna). La propia persona sigue viéndolo todo.
create policy gyste_account_hidden_posts on public.posts as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_profiles on public.gyste_profiles as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_stories on public.gyste_stories as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_comments on public.gyste_comments as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));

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

do $$ begin
  if (select count(*) from gyste_backup_20261219_r181.deletion_requests) > (select count(*) from public.gyste_account_deletion_requests) then
    raise exception 'copia incompleta';
  end if;
end $$;
commit;
