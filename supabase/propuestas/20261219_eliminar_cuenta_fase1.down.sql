-- Reversión r181 FASE 1: deja GYSTE como estaba antes de «Eliminar mi cuenta».
-- Quita SOLO lo que añadió la Fase 1: 4 políticas restrictivas, 13 disparadores y las funciones nuevas.
-- Todas las cuentas vuelven a verse y a poder escribir. NO borra ninguna fila ni ninguna tabla:
-- conserva la tabla de solicitudes con sus columnas nuevas y la copia previa (esquema gyste_backup_20261219_r181).
begin;
drop policy if exists gyste_account_hidden_posts on public.posts;
drop policy if exists gyste_account_hidden_profiles on public.gyste_profiles;
drop policy if exists gyste_account_hidden_stories on public.gyste_stories;
drop policy if exists gyste_account_hidden_comments on public.gyste_comments;
drop trigger if exists gyste_block_hidden_account on public.posts;
drop trigger if exists gyste_block_hidden_account on public.gyste_comments;
drop trigger if exists gyste_block_hidden_account on public.gyste_messages;
drop trigger if exists gyste_block_hidden_account on public.gyste_call_invites;
drop trigger if exists gyste_block_hidden_account on public.gyste_follows;
drop trigger if exists gyste_block_hidden_account on public.gyste_stories;
drop trigger if exists gyste_block_hidden_account on public.reactions;
drop trigger if exists gyste_block_hidden_account on public.photo_reactions;
drop trigger if exists gyste_block_hidden_account on public.gyste_story_poll_votes;
drop trigger if exists gyste_block_hidden_account on public.gyste_reel_comment_hearts;
drop trigger if exists gyste_guard_founder_request on public.gyste_account_deletion_requests;
drop trigger if exists gyste_guard_founder_user on auth.users;
drop trigger if exists gyste_guard_founder_row on gyste_admin_private.founders;
drop function if exists gyste_private.block_hidden_account_v1();
drop function if exists gyste_private.guard_founder_request_v1();
drop function if exists gyste_private.guard_founder_user_v1();
drop function if exists gyste_private.guard_founder_row_v1();
drop function if exists public.gyste_request_account_deletion(text,text,text);
drop function if exists public.gyste_cancel_account_deletion();
drop function if exists public.gyste_account_status();
drop function if exists gyste_private.account_visible_v1(uuid);
drop function if exists gyste_private.recent_password_auth_v1();
drop function if exists gyste_private.is_founder_v1(uuid);
commit;
