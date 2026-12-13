-- Run against GYSTE PostgreSQL. Read-only; no user records accessed.
BEGIN READ ONLY;
SELECT c.relname AS table_name
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity;
-- Expected: zero rows.
SELECT tablename, policyname, permissive, cmd, roles
FROM pg_policies WHERE schemaname='public'
AND tablename IN ('posts','gyste_messages','gyste_call_invites','gyste_notifications','photo_reactions')
ORDER BY tablename,policyname;
-- These critical guards must remain restrictive.
WITH expected(tablename,policyname) AS (VALUES
 ('posts','posts_audience_anon'),('posts','posts_audience_member'),
 ('posts','posts_block_guard'),('posts','posts_moderation_guard'),
 ('posts','repost_public_only'),('gyste_messages','messages_block_guard'),
 ('gyste_messages','messages_recipient_preferences'))
SELECT e.* FROM expected e WHERE NOT EXISTS (
 SELECT 1 FROM pg_policies p WHERE p.schemaname='public'
 AND p.tablename=e.tablename AND p.policyname=e.policyname AND p.permissive='RESTRICTIVE');
-- Expected: zero rows.
ROLLBACK;
