-- Reversión r181: deja GYSTE como estaba antes de «Eliminar mi cuenta».
-- Quita las 4 políticas restrictivas y las funciones nuevas (todas las cuentas vuelven a verse).
-- NO borra filas: conserva la tabla de solicitudes con sus columnas nuevas, el registro y la copia previa.
begin;
drop policy if exists gyste_account_hidden_posts on public.posts;
drop policy if exists gyste_account_hidden_profiles on public.gyste_profiles;
drop policy if exists gyste_account_hidden_stories on public.gyste_stories;
drop policy if exists gyste_account_hidden_comments on public.gyste_comments;
drop function if exists public.gyste_request_account_deletion(text,text,text);
drop function if exists public.gyste_cancel_account_deletion();
drop function if exists public.gyste_account_status();
drop function if exists public.gyste_purge_prepare_v1(uuid);
drop function if exists public.gyste_purge_due_v1();
drop function if exists public.gyste_purge_log_v1(uuid,timestamptz,jsonb);
drop function if exists public.gyste_purge_caller_ok_v1(uuid);
drop function if exists public.gyste_purge_objects_v1(uuid);
drop function if exists gyste_private.account_visible_v1(uuid);
drop function if exists gyste_private.recent_password_auth_v1();
drop function if exists gyste_private.is_founder_v1(uuid);
commit;
