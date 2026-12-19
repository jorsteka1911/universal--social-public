-- Reversión de la propuesta de avisos de red social. Deja todo como estaba el 19/12/2026.
-- Los avisos ya creados con los tipos nuevos se conservan: se pasan a 'follow'/'comment' para que la regla antigua valga
-- (UPDATE con WHERE, solo filas de esos tipos).
begin;
drop trigger if exists gyste_post_notice_v1 on public.posts;
drop trigger if exists gyste_comment_mention_v1 on public.gyste_comments;
drop function if exists gyste_private.notify_post_v1();
drop function if exists gyste_private.notify_comment_mentions_v1();
drop function if exists gyste_private.notify_mentions(uuid,text,uuid,uuid,boolean);
create or replace function public.gyste_notify_follow()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  insert into public.gyste_notifications(user_id, actor_id, kind, message)
  values(new.followed_id, new.follower_id, 'follow', 'ha comenzado a seguirte');
  return new;
end;$$;
update public.gyste_notifications set kind='follow' where kind='friend';
update public.gyste_notifications set kind='comment' where kind in ('mention','post');
alter table public.gyste_notifications drop constraint gyste_notifications_kind_check;
alter table public.gyste_notifications add constraint gyste_notifications_kind_check
  check (kind = any (array['follow','comment','like','message','call']));
commit;
