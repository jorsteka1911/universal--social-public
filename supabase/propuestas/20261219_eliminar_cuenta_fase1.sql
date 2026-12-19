-- r181 FASE 1 (versión 4: v3 + solicitudes solo mediante las funciones seguras): solicitud, desactivación, ocultación y recuperación.
-- SIN borrado definitivo (Fase 2, en otro archivo, con autorización aparte). Plazo de recuperación: 28 días.
-- Solo añade: columnas nuevas, funciones nuevas, políticas RESTRICTIVAS nuevas y disparadores de protección.
-- Al aplicarse no borra ni modifica ninguna fila, no cambia ninguna política, función ni disparador existente.
-- Usa CREATE sin «OR REPLACE»: si algún objeto con el mismo nombre ya existiera, todo se cancela.
-- Una sola transacción, con copia previa verificada registro a registro.
begin;

-- 0a. Protección contra sustituciones accidentales: si ya existe algún objeto con estos nombres, no se aplica nada.
do $$
declare v_conflictos text;
begin
  select string_agg(n.nspname || '.' || p.proname, ', ') into v_conflictos
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname, p.proname) in (
    ('gyste_private','is_founder_v1'), ('gyste_private','guard_founder_request_v1'), ('gyste_private','guard_founder_user_v1'),
    ('gyste_private','guard_founder_row_v1'), ('gyste_private','account_visible_v1'), ('gyste_private','recent_password_auth_v1'),
    ('gyste_private','session_alive_v1'), ('gyste_private','storage_owner_visible_v1'), ('gyste_private','block_hidden_account_v1'),
    ('public','gyste_account_status'), ('public','gyste_request_account_deletion'), ('public','gyste_cancel_account_deletion'));
  if v_conflictos is not null then
    raise exception 'ya existen funciones con estos nombres (%): no se aplica nada', v_conflictos;
  end if;
  select string_agg(tgname, ', ') into v_conflictos from pg_trigger
  where tgname in ('gyste_guard_founder_request','gyste_guard_founder_user','gyste_guard_founder_row','gyste_block_hidden_account');
  if v_conflictos is not null then
    raise exception 'ya existen disparadores con estos nombres (%): no se aplica nada', v_conflictos;
  end if;
  select string_agg(polname, ', ') into v_conflictos from pg_policy where polname like 'gyste_account_hidden%';
  if v_conflictos is not null then
    raise exception 'ya existen políticas con estos nombres (%): no se aplica nada', v_conflictos;
  end if;
end $$;

-- 0b. Copia previa: la tabla de solicitudes, todas las políticas y todos los disparadores.
--     Si quedó una copia de un intento anterior (tras una reversión), se RENOMBRA (no se borra) y se hace una nueva.
do $$ begin
  if exists(select 1 from pg_namespace where nspname='gyste_backup_20261219_r181') then
    execute format('alter schema gyste_backup_20261219_r181 rename to %I', 'gyste_backup_20261219_r181_' || to_char(clock_timestamp(),'YYYYMMDDHH24MISS'));
  end if;
end $$;
create schema gyste_backup_20261219_r181;
revoke all on schema gyste_backup_20261219_r181 from public, anon, authenticated;
create table gyste_backup_20261219_r181.deletion_requests as table public.gyste_account_deletion_requests;
create table gyste_backup_20261219_r181.politicas as
  select schemaname, tablename, policyname, permissive, roles::text as roles, cmd, qual, with_check from pg_policies;
create table gyste_backup_20261219_r181.disparadores as
  select c.oid::regclass::text as tabla, t.tgname, pg_get_triggerdef(t.oid) as definicion
  from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal;
revoke all on all tables in schema gyste_backup_20261219_r181 from public, anon, authenticated;

-- 0c. Verificación de la copia por IGUALDAD de registros y contenido (en los dos sentidos), no solo por cantidad.
do $$ begin
  if exists (select * from gyste_backup_20261219_r181.deletion_requests except all select * from public.gyste_account_deletion_requests)
  or exists (select * from public.gyste_account_deletion_requests except all select * from gyste_backup_20261219_r181.deletion_requests) then
    raise exception 'la copia de las solicitudes no es idéntica: no se aplica nada';
  end if;
  if exists (select * from gyste_backup_20261219_r181.politicas
             except all select schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies)
  or exists (select schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies
             except all select * from gyste_backup_20261219_r181.politicas) then
    raise exception 'la copia de las políticas no es idéntica: no se aplica nada';
  end if;
  if exists (select * from gyste_backup_20261219_r181.disparadores
             except all select c.oid::regclass::text, t.tgname, pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal)
  or exists (select c.oid::regclass::text, t.tgname, pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal
             except all select * from gyste_backup_20261219_r181.disparadores) then
    raise exception 'la copia de los disparadores no es idéntica: no se aplica nada';
  end if;
end $$;

-- 1. Ampliar la tabla de solicitudes que ya existía (solo ADD COLUMN; hoy tiene 0 filas).
--    (Si ya existen de una instalación anterior revertida, se reutilizan tal cual.)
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

-- 2. ¿Es esta cuenta del fundador? Doble comprobación: id FIJO escrito aquí O la tabla de fundadores.
create function gyste_private.is_founder_v1(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_user = '9eb36c12-ab61-423c-bb78-9296e1eef72c'::uuid
      or exists(select 1 from gyste_admin_private.founders f where f.user_id = p_user);
$$;

-- 3. Protección permanente del fundador en el servidor (aunque se llame a la base por otro camino).
create function gyste_private.guard_founder_request_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if gyste_private.is_founder_v1(new.user_id) then
    raise exception 'gyste_account: la cuenta del fundador está protegida' using errcode='42501';
  end if;
  return new;
end;$$;
create function gyste_private.guard_founder_user_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if gyste_private.is_founder_v1(old.id) then
    raise exception 'gyste_account: la cuenta del fundador no se puede borrar' using errcode='42501';
  end if;
  return old;
end;$$;
create function gyste_private.guard_founder_row_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if old.user_id = '9eb36c12-ab61-423c-bb78-9296e1eef72c'::uuid then
    raise exception 'gyste_account: el registro del fundador está protegido' using errcode='42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;$$;
create trigger gyste_guard_founder_request before insert or update on public.gyste_account_deletion_requests
  for each row execute function gyste_private.guard_founder_request_v1();
create trigger gyste_guard_founder_user before delete on auth.users
  for each row execute function gyste_private.guard_founder_user_v1();
create trigger gyste_guard_founder_row before delete or update on gyste_admin_private.founders
  for each row execute function gyste_private.guard_founder_row_v1();

-- 4. ¿Se puede mostrar esta cuenta a los demás? (falso mientras está desactivada o pendiente de eliminación).
create function gyste_private.account_visible_v1(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select not exists(select 1 from public.gyste_account_deletion_requests r where r.user_id = p_user);
$$;

-- 5. Identidad reciente: identificarse hace menos de 10 minutos (contraseña, o código/enlace al correo).
create function gyste_private.recent_password_auth_v1()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((
    select bool_or((e->>'method') in ('password','otp','magiclink','recovery','email/signup')
                   and (e->>'timestamp')::bigint >= extract(epoch from now())::bigint - 600)
    from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) e), false);
$$;

-- 6. La sesión del token sigue viva (no ha sido cerrada). Una sesión revocada no puede pedir ni recuperar nada.
create function gyste_private.session_alive_v1()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(auth.jwt()->>'session_id', '') ~ '^[0-9a-fA-F-]{36}$'
     and exists(select 1 from auth.sessions s
                where s.id = (auth.jwt()->>'session_id')::uuid and s.user_id = auth.uid());
$$;

-- 7. Estado de MI cuenta (solo la propia: auth.uid()).
create function public.gyste_account_status()
returns jsonb language sql stable security definer set search_path to '' as $$
  select case when auth.uid() is null then null else coalesce((
    select jsonb_build_object('mode', r.mode, 'status', r.status, 'requested_at', r.requested_at, 'purge_after', r.purge_after)
    from public.gyste_account_deletion_requests r where r.user_id = auth.uid()),
    jsonb_build_object('mode', null, 'status', 'active')) end;
$$;

-- 8. Pedir la eliminación (28 días para arrepentirse) o la desactivación (sin plazo).
--    Solo la cuenta autenticada. Confirmación escrita + identidad reciente + sesión viva.
create function public.gyste_request_account_deletion(p_mode text, p_confirm text, p_source text default 'app')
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
  if not gyste_private.recent_password_auth_v1() or not gyste_private.session_alive_v1() then
    raise exception 'gyste_account: vuelve a identificarte' using errcode='42501';
  end if;
  if exists(select 1 from public.gyste_account_deletion_requests r where r.user_id=v_uid and r.status='processing') then
    raise exception 'gyste_account: la eliminación ya está en curso' using errcode='55000';
  end if;
  insert into public.gyste_account_deletion_requests as r(user_id, status, mode, purge_after, source, requested_at, updated_at)
  values (v_uid, 'pending', p_mode, case when p_mode='delete' then now() + interval '28 days' end, p_source, now(), now())
  on conflict (user_id) do update
    set mode = excluded.mode, purge_after = excluded.purge_after, source = excluded.source,
        requested_at = case when r.mode = excluded.mode then r.requested_at else now() end,
        updated_at = now()
    where r.status = 'pending'
  returning * into v_row;
  -- Cerrar TODAS las sesiones de ESTA cuenta (otros móviles u ordenadores). Solo v_uid, nunca otra cuenta.
  delete from auth.refresh_tokens where user_id = v_uid::text;
  delete from auth.sessions where user_id = v_uid;
  return jsonb_build_object('mode', v_row.mode, 'status', v_row.status, 'purge_after', v_row.purge_after);
end;$$;

-- 9. Recuperar la cuenta. Solo la propia, solo si aún no empezó el borrado, con identidad reciente y sesión viva:
--    un token de una sesión ya cerrada no puede reactivarla.
create function public.gyste_cancel_account_deletion()
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_n int;
begin
  if v_uid is null then raise exception 'gyste_account: no autenticado' using errcode='42501'; end if;
  if not gyste_private.recent_password_auth_v1() or not gyste_private.session_alive_v1() then
    raise exception 'gyste_account: vuelve a identificarte' using errcode='42501';
  end if;
  delete from public.gyste_account_deletion_requests where user_id = v_uid and status = 'pending';
  get diagnostics v_n = row_count;
  return v_n = 1;
end;$$;

-- 10. Archivos: ¿se puede mostrar el archivo de este dueño? (dueño vacío o no reconocible: se deja como está).
create function gyste_private.storage_owner_visible_v1(p_owner text)
returns boolean language sql stable security definer set search_path to '' as $$
  select case
    when p_owner is null or p_owner !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then true
    when p_owner = coalesce(auth.uid()::text, '') then true
    else gyste_private.account_visible_v1(p_owner::uuid) end;
$$;

-- 11. Bloqueo de escrituras: una cuenta desactivada o pendiente NO puede crear, cambiar ni borrar nada,
--     aunque tenga un token antiguo. Tampoco se le puede escribir, llamar, seguir, comentar ni reaccionar a lo suyo.
--     Las operaciones del servidor (sin usuario: altas, tareas internas, borrados en cascada) NO se bloquean.
create function gyste_private.block_hidden_account_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_target uuid; v_row jsonb;
begin
  if v_uid is not null and not gyste_private.account_visible_v1(v_uid) then
    raise exception 'gyste_account: tu cuenta está desactivada o pendiente de eliminación. Recupérala para seguir usando GYSTE.' using errcode='42501';
  end if;
  if tg_op = 'INSERT' and tg_nargs > 0 and v_uid is not null then
    v_row := to_jsonb(new);
    if tg_argv[0] = 'post_id' then
      select p.user_id into v_target from public.posts p where p.id = (v_row->>'post_id')::uuid;
    else
      v_target := (v_row->>tg_argv[0])::uuid;
    end if;
    if v_target is not null and v_target <> v_uid and not gyste_private.account_visible_v1(v_target) then
      raise exception 'gyste_account: esta cuenta no está disponible' using errcode='42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;$$;

-- Permisos: nada para anónimos, salvo las dos comprobaciones mínimas que usan las políticas (no devuelven datos).
revoke all on function gyste_private.is_founder_v1(uuid) from public, anon, authenticated;
revoke all on function gyste_private.guard_founder_request_v1() from public, anon, authenticated;
revoke all on function gyste_private.guard_founder_user_v1() from public, anon, authenticated;
revoke all on function gyste_private.guard_founder_row_v1() from public, anon, authenticated;
revoke all on function gyste_private.recent_password_auth_v1() from public, anon, authenticated;
revoke all on function gyste_private.session_alive_v1() from public, anon, authenticated;
revoke all on function gyste_private.block_hidden_account_v1() from public, anon, authenticated;
revoke all on function public.gyste_account_status() from public, anon;
revoke all on function public.gyste_request_account_deletion(text,text,text) from public, anon;
revoke all on function public.gyste_cancel_account_deletion() from public, anon;
grant execute on function public.gyste_account_status() to authenticated;
grant execute on function public.gyste_request_account_deletion(text,text,text) to authenticated;
grant execute on function public.gyste_cancel_account_deletion() to authenticated;
revoke all on function gyste_private.account_visible_v1(uuid) from public;
grant execute on function gyste_private.account_visible_v1(uuid) to anon, authenticated;
revoke all on function gyste_private.storage_owner_visible_v1(text) from public;
grant execute on function gyste_private.storage_owner_visible_v1(text) to anon, authenticated;

-- 12. Ocultar a los demás el contenido de una cuenta desactivada o pendiente (la propia persona sigue viéndolo).
--     Políticas RESTRICTIVAS nuevas: se suman a las existentes; no cambian ninguna.
create policy gyste_account_hidden_posts on public.posts as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_profiles on public.gyste_profiles as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_stories on public.gyste_stories as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_comments on public.gyste_comments as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_presence on public.gyste_presence as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));
create policy gyste_account_hidden_follows on public.gyste_follows as restrictive for select to anon, authenticated
  using ((follower_id = (select auth.uid()) or gyste_private.account_visible_v1(follower_id))
     and (followed_id = (select auth.uid()) or gyste_private.account_visible_v1(followed_id)));
create policy gyste_account_hidden_businesses on public.gyste_businesses as restrictive for select to anon, authenticated
  using (owner_id = (select auth.uid()) or gyste_private.account_visible_v1(owner_id));
create policy gyste_account_hidden_products on public.gyste_products as restrictive for select to anon, authenticated
  using (owner_id = (select auth.uid()) or gyste_private.account_visible_v1(owner_id));
create policy gyste_account_hidden_editorial_comments on public.gyste_editorial_comments as restrictive for select to anon, authenticated
  using (user_id = (select auth.uid()) or gyste_private.account_visible_v1(user_id));

-- 12b. Las solicitudes de baja SOLO se crean, cambian o quitan mediante las funciones seguras (identificación reciente,
--      sesión viva y confirmación escrita). Ya existía una política que dejaba a cada persona BORRAR su solicitud
--      directamente: con un token antiguo podría reactivarse saltándose esas comprobaciones. Estas políticas
--      RESTRICTIVAS nuevas lo impiden sin cambiar la antigua. Las funciones (dueño postgres) no se ven afectadas.
create policy gyste_account_hidden_requests_no_insert on public.gyste_account_deletion_requests as restrictive for insert to anon, authenticated
  with check (false);
create policy gyste_account_hidden_requests_no_update on public.gyste_account_deletion_requests as restrictive for update to anon, authenticated
  using (false) with check (false);
create policy gyste_account_hidden_requests_no_delete on public.gyste_account_deletion_requests as restrictive for delete to anon, authenticated
  using (false);

-- 13. Storage: no se pueden leer ni firmar archivos de una cuenta oculta (salvo su dueño),
--     y una cuenta oculta no puede subir, cambiar ni borrar archivos.
--     (Los buckets PÚBLICOS sirven sus enlaces directos sin pasar por estas reglas: ver documentación.)
create policy gyste_account_hidden_storage_read on storage.objects as restrictive for select to anon, authenticated
  using (gyste_private.storage_owner_visible_v1(owner_id));
create policy gyste_account_hidden_storage_insert on storage.objects as restrictive for insert to authenticated
  with check (gyste_private.account_visible_v1((select auth.uid())));
create policy gyste_account_hidden_storage_update on storage.objects as restrictive for update to authenticated
  using (gyste_private.account_visible_v1((select auth.uid())));
create policy gyste_account_hidden_storage_delete on storage.objects as restrictive for delete to authenticated
  using (gyste_private.account_visible_v1((select auth.uid())));

-- 14. Realtime (señalización de llamadas): una cuenta oculta no puede enviar ni recibir.
create policy gyste_account_hidden_realtime_send on realtime.messages as restrictive for insert to authenticated
  with check (gyste_private.account_visible_v1((select auth.uid())));
create policy gyste_account_hidden_realtime_receive on realtime.messages as restrictive for select to authenticated
  using (gyste_private.account_visible_v1((select auth.uid())));

-- 15. Disparadores de bloqueo de escrituras (INSERT, UPDATE y DELETE) en todas las tablas con datos de usuarios.
--     Entre paréntesis, la columna de la otra persona/publicación que también debe estar visible al crear.
create trigger gyste_block_hidden_account before insert or update or delete on public.posts for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_comments for each row execute function gyste_private.block_hidden_account_v1('post_id');
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_messages for each row execute function gyste_private.block_hidden_account_v1('recipient_id');
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_call_invites for each row execute function gyste_private.block_hidden_account_v1('recipient_id');
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_follows for each row execute function gyste_private.block_hidden_account_v1('followed_id');
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_stories for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.reactions for each row execute function gyste_private.block_hidden_account_v1('post_id');
create trigger gyste_block_hidden_account before insert or update or delete on public.photo_reactions for each row execute function gyste_private.block_hidden_account_v1('post_id');
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_saved_posts for each row execute function gyste_private.block_hidden_account_v1('post_id');
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_story_poll_votes for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_story_polls for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_reel_comment_hearts for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_profiles for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_blocks for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_businesses for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_products for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_spaces for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_post_audience for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_post_tags for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_editorial_bookmarks for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_editorial_comments for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_editorial_reactions for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_feedback for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_reports for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_privacy_settings for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_notice_prefs for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update or delete on public.gyste_notifications for each row execute function gyste_private.block_hidden_account_v1();
-- Presencia y suscripciones push: se bloquea crear o actualizar; quitar la suscripción del propio móvil sigue permitido.
create trigger gyste_block_hidden_account before insert or update on public.gyste_presence for each row execute function gyste_private.block_hidden_account_v1();
create trigger gyste_block_hidden_account before insert or update on public.gyste_push_subscriptions for each row execute function gyste_private.block_hidden_account_v1();

-- 16. Comprobación final: id del fundador correcto, nada existente cambiado (políticas y disparadores anteriores intactos).
do $$ begin
  if not exists(select 1 from gyste_admin_private.founders where user_id='9eb36c12-ab61-423c-bb78-9296e1eef72c'::uuid) then
    raise exception 'el id fijo del fundador no coincide con la tabla de fundadores: no se aplica nada';
  end if;
  if exists (select * from gyste_backup_20261219_r181.politicas
             except all select schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies) then
    raise exception 'alguna política existente cambió: no se aplica nada';
  end if;
  if exists (select * from gyste_backup_20261219_r181.disparadores
             except all select c.oid::regclass::text, t.tgname, pg_get_triggerdef(t.oid) from pg_trigger t join pg_class c on c.oid = t.tgrelid where not t.tgisinternal) then
    raise exception 'algún disparador existente cambió: no se aplica nada';
  end if;
  if (select count(*) from public.gyste_account_deletion_requests) <> (select count(*) from gyste_backup_20261219_r181.deletion_requests) then
    raise exception 'cambió el número de solicitudes: no se aplica nada';
  end if;
end $$;
commit;
