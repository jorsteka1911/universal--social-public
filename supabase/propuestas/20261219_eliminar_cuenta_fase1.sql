-- r181 FASE 1 (corregida tras ChatGPT y DeepSeek): solicitud, desactivación, ocultación, cancelación y recuperación.
-- SIN borrado definitivo (eso es la Fase 2, en otro archivo, con autorización aparte).
-- Solo añade: columnas nuevas, funciones nuevas, políticas RESTRICTIVAS nuevas y disparadores de protección.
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

-- 3. ¿Es esta cuenta del fundador? (protección especial: nunca se puede desactivar ni eliminar desde la app ni la web).
--    Doble comprobación: id FIJO del fundador escrito aquí (no depende de ninguna tabla) O la tabla de fundadores.
create or replace function gyste_private.is_founder_v1(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_user = '9eb36c12-ab61-423c-bb78-9296e1eef72c'::uuid
      or exists(select 1 from gyste_admin_private.founders f where f.user_id = p_user);
$$;

-- 3b. Protección en el servidor contra borrados accidentales o malintencionados de la cuenta del fundador:
--     aunque alguien llame a la base por otro camino, la solicitud y el borrado del usuario se rechazan.
create or replace function gyste_private.guard_founder_request_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if gyste_private.is_founder_v1(new.user_id) then
    raise exception 'gyste_account: la cuenta del fundador está protegida' using errcode='42501';
  end if;
  return new;
end;$$;
create or replace function gyste_private.guard_founder_user_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if gyste_private.is_founder_v1(old.id) then
    raise exception 'gyste_account: la cuenta del fundador no se puede borrar' using errcode='42501';
  end if;
  return old;
end;$$;
create or replace function gyste_private.guard_founder_row_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if old.user_id = '9eb36c12-ab61-423c-bb78-9296e1eef72c'::uuid then
    raise exception 'gyste_account: el registro del fundador está protegido' using errcode='42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;$$;

create or replace trigger gyste_guard_founder_request before insert or update on public.gyste_account_deletion_requests
  for each row execute function gyste_private.guard_founder_request_v1();

create or replace trigger gyste_guard_founder_user before delete on auth.users
  for each row execute function gyste_private.guard_founder_user_v1();

create or replace trigger gyste_guard_founder_row before delete or update on gyste_admin_private.founders
  for each row execute function gyste_private.guard_founder_row_v1();

-- 4. ¿Se puede mostrar esta cuenta a los demás? (falso mientras está desactivada o pendiente de eliminación).
create or replace function gyste_private.account_visible_v1(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select not exists(select 1 from public.gyste_account_deletion_requests r where r.user_id = p_user);
$$;

-- 5. Verificación de identidad en el servidor: la sesión debe venir de identificarse hace menos de 10 minutos,
--    con contraseña, o con un código/enlace enviado a su correo (para quien no recuerde o no tenga contraseña).
--    (Supabase guarda en el token «amr» el método y la hora del inicio de sesión; va firmado y no se puede falsificar.)
create or replace function gyste_private.recent_password_auth_v1()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((
    select bool_or((e->>'method') in ('password','otp','magiclink','recovery','email/signup')
                   and (e->>'timestamp')::bigint >= extract(epoch from now())::bigint - 600)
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
  -- Cerrar TODAS sus sesiones abiertas (otros móviles u ordenadores): solo las de esta cuenta.
  -- Los tokens que aún no han caducado tampoco pueden publicar, comentar ni escribir (punto 10).
  delete from auth.refresh_tokens where user_id = v_uid::text;
  delete from auth.sessions where user_id = v_uid;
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

-- 10. Una cuenta desactivada o pendiente de eliminación NO puede actuar, aunque tenga una sesión antigua abierta:
--     no publica, no comenta, no envía mensajes, no reacciona, no sigue, no sube historias, no vota, no llama.
--     Tampoco se le pueden enviar mensajes, llamadas ni seguimientos nuevos mientras está oculta.
--     Solo afecta a escrituras NUEVAS de esa cuenta; recuperar la cuenta (función 8) siempre funciona.
--     Las acciones del servidor (sin usuario) no se bloquean.
create or replace function gyste_private.block_hidden_account_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_target text;
begin
  if v_uid is not null and not gyste_private.account_visible_v1(v_uid) then
    raise exception 'gyste_account: tu cuenta está desactivada o pendiente de eliminación. Recupérala para seguir usando GYSTE.' using errcode='42501';
  end if;
  if tg_nargs > 0 then
    v_target := to_jsonb(new) ->> tg_argv[0];
    if v_target is not null and v_target::uuid <> coalesce(v_uid, '00000000-0000-0000-0000-000000000000'::uuid)
       and not gyste_private.account_visible_v1(v_target::uuid) then
      raise exception 'gyste_account: esta cuenta no está disponible' using errcode='42501';
    end if;
  end if;
  return new;
end;$$;
revoke all on function gyste_private.block_hidden_account_v1() from public, anon, authenticated;
revoke all on function gyste_private.guard_founder_request_v1() from public, anon, authenticated;
revoke all on function gyste_private.guard_founder_user_v1() from public, anon, authenticated;
revoke all on function gyste_private.guard_founder_row_v1() from public, anon, authenticated;

create or replace trigger gyste_block_hidden_account before insert on public.posts for each row execute function gyste_private.block_hidden_account_v1();

create or replace trigger gyste_block_hidden_account before insert on public.gyste_comments for each row execute function gyste_private.block_hidden_account_v1();

create or replace trigger gyste_block_hidden_account before insert on public.gyste_messages for each row execute function gyste_private.block_hidden_account_v1('recipient_id');

create or replace trigger gyste_block_hidden_account before insert on public.gyste_call_invites for each row execute function gyste_private.block_hidden_account_v1('recipient_id');

create or replace trigger gyste_block_hidden_account before insert on public.gyste_follows for each row execute function gyste_private.block_hidden_account_v1('followed_id');

create or replace trigger gyste_block_hidden_account before insert on public.gyste_stories for each row execute function gyste_private.block_hidden_account_v1();

create or replace trigger gyste_block_hidden_account before insert on public.reactions for each row execute function gyste_private.block_hidden_account_v1();

create or replace trigger gyste_block_hidden_account before insert on public.photo_reactions for each row execute function gyste_private.block_hidden_account_v1();

create or replace trigger gyste_block_hidden_account before insert on public.gyste_story_poll_votes for each row execute function gyste_private.block_hidden_account_v1();

create or replace trigger gyste_block_hidden_account before insert on public.gyste_reel_comment_hearts for each row execute function gyste_private.block_hidden_account_v1();

-- Comprobación final dentro de la misma transacción: el fundador sigue presente y la copia está completa.
do $$ begin
  if not exists(select 1 from gyste_admin_private.founders where user_id='9eb36c12-ab61-423c-bb78-9296e1eef72c'::uuid) then
    raise exception 'el id fijo del fundador no coincide con la tabla de fundadores: no se aplica nada';
  end if;
  if (select count(*) from gyste_backup_20261219_r181.deletion_requests) > (select count(*) from public.gyste_account_deletion_requests) then
    raise exception 'copia incompleta';
  end if;
end $$;
commit;
