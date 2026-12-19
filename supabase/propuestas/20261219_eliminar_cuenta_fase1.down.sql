-- Reversión r181 FASE 1 (versión 3): quita SOLO lo que añadió la Fase 1.
-- 32 disparadores, 15 políticas y 12 funciones nuevas. Todas las cuentas vuelven a verse y a poder escribir.
-- NO borra ninguna fila ni tabla: conserva las columnas nuevas de la tabla de solicitudes y la copia
-- gyste_backup_20261219_r181. Si hubiera solicitudes de prueba, siguen guardadas (no se borran).
begin;
-- Candado: solo se revierte si la Fase 1 se aplicó de verdad (existe su copia). Así nunca quita objetos ajenos con el mismo nombre.
do $$ begin
  if not exists(select 1 from pg_namespace where nspname='gyste_backup_20261219_r181') then
    raise exception 'la Fase 1 no está aplicada (no existe gyste_backup_20261219_r181): no se revierte nada';
  end if;
end $$;
drop policy if exists gyste_account_hidden_posts on public.posts;
drop policy if exists gyste_account_hidden_profiles on public.gyste_profiles;
drop policy if exists gyste_account_hidden_stories on public.gyste_stories;
drop policy if exists gyste_account_hidden_comments on public.gyste_comments;
drop policy if exists gyste_account_hidden_presence on public.gyste_presence;
drop policy if exists gyste_account_hidden_follows on public.gyste_follows;
drop policy if exists gyste_account_hidden_businesses on public.gyste_businesses;
drop policy if exists gyste_account_hidden_products on public.gyste_products;
drop policy if exists gyste_account_hidden_editorial_comments on public.gyste_editorial_comments;
drop policy if exists gyste_account_hidden_storage_read on storage.objects;
drop policy if exists gyste_account_hidden_storage_insert on storage.objects;
drop policy if exists gyste_account_hidden_storage_update on storage.objects;
drop policy if exists gyste_account_hidden_storage_delete on storage.objects;
drop policy if exists gyste_account_hidden_realtime_send on realtime.messages;
drop policy if exists gyste_account_hidden_realtime_receive on realtime.messages;
drop trigger if exists gyste_block_hidden_account on public.posts;
drop trigger if exists gyste_block_hidden_account on public.gyste_comments;
drop trigger if exists gyste_block_hidden_account on public.gyste_messages;
drop trigger if exists gyste_block_hidden_account on public.gyste_call_invites;
drop trigger if exists gyste_block_hidden_account on public.gyste_follows;
drop trigger if exists gyste_block_hidden_account on public.gyste_stories;
drop trigger if exists gyste_block_hidden_account on public.reactions;
drop trigger if exists gyste_block_hidden_account on public.photo_reactions;
drop trigger if exists gyste_block_hidden_account on public.gyste_saved_posts;
drop trigger if exists gyste_block_hidden_account on public.gyste_story_poll_votes;
drop trigger if exists gyste_block_hidden_account on public.gyste_story_polls;
drop trigger if exists gyste_block_hidden_account on public.gyste_reel_comment_hearts;
drop trigger if exists gyste_block_hidden_account on public.gyste_profiles;
drop trigger if exists gyste_block_hidden_account on public.gyste_blocks;
drop trigger if exists gyste_block_hidden_account on public.gyste_businesses;
drop trigger if exists gyste_block_hidden_account on public.gyste_products;
drop trigger if exists gyste_block_hidden_account on public.gyste_spaces;
drop trigger if exists gyste_block_hidden_account on public.gyste_post_audience;
drop trigger if exists gyste_block_hidden_account on public.gyste_post_tags;
drop trigger if exists gyste_block_hidden_account on public.gyste_editorial_bookmarks;
drop trigger if exists gyste_block_hidden_account on public.gyste_editorial_comments;
drop trigger if exists gyste_block_hidden_account on public.gyste_editorial_reactions;
drop trigger if exists gyste_block_hidden_account on public.gyste_feedback;
drop trigger if exists gyste_block_hidden_account on public.gyste_reports;
drop trigger if exists gyste_block_hidden_account on public.gyste_privacy_settings;
drop trigger if exists gyste_block_hidden_account on public.gyste_notice_prefs;
drop trigger if exists gyste_block_hidden_account on public.gyste_notifications;
drop trigger if exists gyste_block_hidden_account on public.gyste_presence;
drop trigger if exists gyste_block_hidden_account on public.gyste_push_subscriptions;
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
drop function if exists gyste_private.storage_owner_visible_v1(text);
drop function if exists gyste_private.session_alive_v1();
drop function if exists gyste_private.recent_password_auth_v1();
drop function if exists gyste_private.account_visible_v1(uuid);
drop function if exists gyste_private.is_founder_v1(uuid);
commit;
