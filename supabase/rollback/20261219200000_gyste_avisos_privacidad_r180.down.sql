-- Reversión de la propuesta r180: devuelve las 4 funciones EXACTAS aplicadas el 19/12/2026
-- (copiadas de supabase/migrations/20261219190000_gyste_avisos_red_social.sql), quita la función nueva
-- y devuelve los permisos tal como estaban. No borra avisos ni datos.
begin;
create or replace function public.gyste_notify_follow()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if exists(select 1 from public.gyste_follows f where f.follower_id=new.followed_id and f.followed_id=new.follower_id) then
    insert into public.gyste_notifications(user_id, actor_id, kind, message)
    values(new.followed_id, new.follower_id, 'friend', 'aceptó tu solicitud de amistad. Ya sois amigos');
  else
    insert into public.gyste_notifications(user_id, actor_id, kind, message)
    values(new.followed_id, new.follower_id, 'follow', 'te envió una solicitud de amistad');
  end if;
  return new;
end;$$;

create or replace function gyste_private.notify_mentions(p_author uuid, p_text text, p_post uuid, p_comment uuid, p_public boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  for r in
    select pr.user_id from (
      select distinct on (lower(m[1])) lower(m[1]) u
      from regexp_matches(coalesce(p_text,''), '@([A-Za-z0-9_.]{3,40})', 'g') m
    ) x
    join public.gyste_profiles pr on lower(pr.username)=x.u
    where pr.user_id<>p_author
      and not exists(select 1 from public.gyste_blocks b where (b.blocker_id=pr.user_id and b.blocked_id=p_author) or (b.blocker_id=p_author and b.blocked_id=pr.user_id))
      and (p_public or (exists(select 1 from public.gyste_follows a where a.follower_id=p_author and a.followed_id=pr.user_id)
                    and exists(select 1 from public.gyste_follows c where c.follower_id=pr.user_id and c.followed_id=p_author)))
      and not exists(select 1 from public.gyste_notifications n where n.kind='mention' and n.user_id=pr.user_id and n.post_id is not distinct from p_post and n.comment_id is not distinct from p_comment)
    limit 5
  loop
    insert into public.gyste_notifications(user_id, actor_id, kind, post_id, comment_id, message)
    values(r.user_id, p_author, 'mention', p_post, p_comment, case when p_comment is null then 'te mencionó en una publicación' else 'te mencionó en un comentario' end);
  end loop;
exception when others then return;  -- un aviso nunca impide publicar
end;$$;

create or replace function gyste_private.notify_post_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if coalesce(new.audience,'public') in ('public','friends') then
    perform gyste_private.notify_mentions(new.user_id, new.content, new.id, null, coalesce(new.audience,'public')='public');
  end if;
  if coalesce(new.is_demo,false) or new.repost_of is not null or coalesce(new.audience,'public') not in ('public','friends') then return new; end if;
  insert into public.gyste_notifications(user_id, actor_id, kind, post_id, message)
  select a.followed_id, new.user_id, 'post', new.id, 'publicó algo nuevo'
  from public.gyste_follows a
  join public.gyste_follows c on c.follower_id=a.followed_id and c.followed_id=new.user_id
  where a.follower_id=new.user_id
    and not exists(select 1 from public.gyste_blocks b where (b.blocker_id=a.followed_id and b.blocked_id=new.user_id) or (b.blocker_id=new.user_id and b.blocked_id=a.followed_id))
    and not exists(select 1 from public.gyste_notifications n where n.post_id=new.id and n.user_id=a.followed_id and n.kind='mention')
    and not exists(select 1 from public.gyste_notifications n where n.kind='post' and n.actor_id=new.user_id and n.user_id=a.followed_id and n.created_at>now()-interval '12 hours')
  limit 50;
  return new;
exception when others then return new;  -- un aviso nunca impide publicar
end;$$;

create or replace function gyste_private.notify_comment_mentions_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform gyste_private.notify_mentions(new.user_id, new.content, new.post_id, new.id, true);
  return new;
exception when others then return new;
end;$$;

drop function if exists gyste_private.viewer_can_see_post_v1(uuid,uuid);
grant insert, update, delete, truncate, references, trigger on public.gyste_notifications to anon;
grant insert, delete, truncate, references, trigger on public.gyste_notifications to authenticated;
commit;
