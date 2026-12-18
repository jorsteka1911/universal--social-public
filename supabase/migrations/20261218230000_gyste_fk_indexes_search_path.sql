-- GYSTE · rendimiento y endurecimiento sin tocar datos (18-12-2026)
-- * 13 índices sobre claves foráneas sin índice (aviso 0001 de Supabase).
-- * Elimina un índice IDÉNTICO a otro: gyste_push_subscriptions_user_idx = gyste_push_subscriptions_user_id_idx
--   (ambos btree(user_id), ninguno respalda una restricción).
-- * search_path fijo en 5 funciones PL/pgSQL (aviso 0011). Se excluyen a propósito las funciones SQL
--   gyste_story_visible y gyste_story_visible_for: un SET impediría que PostgreSQL las inserte en línea
--   dentro de las políticas RLS de historias, y su cuerpo ya usa nombres con esquema.
-- No hay DELETE, UPDATE, TRUNCATE ni DROP TABLE. Reversión: supabase/rollback/20261218230000_gyste_fk_indexes_search_path.down.sql
set local lock_timeout = '3s';       -- si una tabla está ocupada, se cancela en vez de bloquear la app
set local statement_timeout = '60s';
create index if not exists gyste_push_jobs_v2_notice_id_idx on gyste_private.push_jobs_v2 (notice_id);
create index if not exists gyste_comments_user_id_idx on public.gyste_comments (user_id);
create index if not exists gyste_follows_followed_id_idx on public.gyste_follows (followed_id);
create index if not exists gyste_hidden_posts_hidden_by_idx on public.gyste_hidden_posts (hidden_by);
create index if not exists gyste_messages_recipient_id_idx on public.gyste_messages (recipient_id);
create index if not exists gyste_notifications_actor_id_idx on public.gyste_notifications (actor_id);
create index if not exists gyste_notifications_comment_id_idx on public.gyste_notifications (comment_id);
create index if not exists gyste_notifications_post_id_idx on public.gyste_notifications (post_id);
create index if not exists gyste_post_audience_owner_id_idx on public.gyste_post_audience (owner_id);
create index if not exists gyste_spaces_owner_id_idx on public.gyste_spaces (owner_id);
create index if not exists gyste_stories_user_id_idx on public.gyste_stories (user_id);
create index if not exists photo_reactions_user_id_idx on public.photo_reactions (user_id);
create index if not exists reactions_user_id_idx on public.reactions (user_id);
do $$ begin
  -- solo se elimina si su gemelo sigue existiendo
  if to_regclass('public.gyste_push_subscriptions_user_id_idx') is not null then
    drop index if exists public.gyste_push_subscriptions_user_idx;
  end if;
end $$;
alter function public.gyste_call_invites_guard() set search_path = public, extensions, pg_temp;
alter function public.gyste_publish_story_with_poll(uuid,text,text,text,text,text,jsonb) set search_path = public, extensions, pg_temp;
alter function public.gyste_push_rate_limit_check(uuid,integer) set search_path = public, extensions, pg_temp;
alter function public.gyste_story_poll_votes_guard() set search_path = public, extensions, pg_temp;
alter function public.gyste_story_polls_validate() set search_path = public, extensions, pg_temp;
