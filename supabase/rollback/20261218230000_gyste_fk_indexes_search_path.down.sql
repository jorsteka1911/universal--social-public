-- Reversión exacta de 20261218230000_gyste_fk_indexes_search_path.sql (no toca datos).
set local lock_timeout = '3s';
drop index if exists gyste_private.gyste_push_jobs_v2_notice_id_idx;
drop index if exists public.gyste_comments_user_id_idx;
drop index if exists public.gyste_follows_followed_id_idx;
drop index if exists public.gyste_hidden_posts_hidden_by_idx;
drop index if exists public.gyste_messages_recipient_id_idx;
drop index if exists public.gyste_notifications_actor_id_idx;
drop index if exists public.gyste_notifications_comment_id_idx;
drop index if exists public.gyste_notifications_post_id_idx;
drop index if exists public.gyste_post_audience_owner_id_idx;
drop index if exists public.gyste_spaces_owner_id_idx;
drop index if exists public.gyste_stories_user_id_idx;
drop index if exists public.photo_reactions_user_id_idx;
drop index if exists public.reactions_user_id_idx;
-- definición original copiada de producción (pg_get_indexdef, 18-12-2026)
create index if not exists gyste_push_subscriptions_user_idx on public.gyste_push_subscriptions using btree (user_id);
alter function public.gyste_call_invites_guard() reset search_path;
alter function public.gyste_publish_story_with_poll(uuid,text,text,text,text,text,jsonb) reset search_path;
alter function public.gyste_push_rate_limit_check(uuid,integer) reset search_path;
alter function public.gyste_story_poll_votes_guard() reset search_path;
alter function public.gyste_story_polls_validate() reset search_path;
