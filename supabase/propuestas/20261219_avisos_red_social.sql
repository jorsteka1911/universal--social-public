-- PROPUESTA (NO APLICADA) — Avisos de red social: amistad, menciones y publicaciones de amigos.
-- Solo añade o reemplaza funciones/disparadores de avisos. No borra filas ni columnas.
-- Paso 0 (único que necesita autorización expresa porque usa DROP CONSTRAINT): ampliar los tipos de aviso permitidos.
-- Ninguna fila deja de ser válida: la lista nueva contiene todos los tipos anteriores.
begin;

alter table public.gyste_notifications drop constraint gyste_notifications_kind_check;
alter table public.gyste_notifications add constraint gyste_notifications_kind_check
  check (kind = any (array['follow','comment','like','message','call','friend','mention','post']));

-- Paso 1: solicitud de amistad / amistad aceptada (sustituye el texto «ha comenzado a seguirte»).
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

-- Paso 2: menciones con @usuario en publicaciones y comentarios (máx. 10 por texto; sin avisos a quien bloquea
-- o está bloqueado; en publicaciones no públicas, solo a amigos).
create or replace function gyste_private.notify_mentions(p_author uuid, p_text text, p_post uuid, p_comment uuid, p_public boolean)
returns void language plpgsql security definer set search_path to '' as $$
declare r record;
begin
  for r in
    select distinct pr.user_id
    from (select lower(m[1]) u from regexp_matches(coalesce(p_text,''), '@([A-Za-z0-9_.]{3,30})', 'g') m limit 10) x
    join public.gyste_profiles pr on lower(pr.username)=x.u
    where pr.user_id<>p_author
      and not exists(select 1 from public.gyste_blocks b where (b.blocker_id=pr.user_id and b.blocked_id=p_author) or (b.blocker_id=p_author and b.blocked_id=pr.user_id))
      and (p_public or (exists(select 1 from public.gyste_follows a where a.follower_id=p_author and a.followed_id=pr.user_id)
                    and exists(select 1 from public.gyste_follows c where c.follower_id=pr.user_id and c.followed_id=p_author)))
  loop
    insert into public.gyste_notifications(user_id, actor_id, kind, post_id, comment_id, message)
    values(r.user_id, p_author, 'mention', p_post, p_comment, case when p_comment is null then 'te mencionó en una publicación' else 'te mencionó en un comentario' end);
  end loop;
exception when others then return;  -- un aviso nunca debe impedir publicar
end;$$;

-- Paso 3: aviso a los amigos cuando publicas (máx. 200 amigos; no para publicaciones de demostración ni republicaciones).
create or replace function gyste_private.notify_post_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if coalesce(new.audience,'public') in ('public','friends') then
    perform gyste_private.notify_mentions(new.user_id, new.content, new.id, null, coalesce(new.audience,'public')='public');
  end if;
  -- Solo publicaciones públicas o para amigos; nunca «solo yo» ni audiencias seleccionadas.
  if coalesce(new.is_demo,false) or new.repost_of is not null or coalesce(new.audience,'public') not in ('public','friends') then return new; end if;
  insert into public.gyste_notifications(user_id, actor_id, kind, post_id, message)
  select a.followed_id, new.user_id, 'post', new.id, 'publicó algo nuevo'
  from public.gyste_follows a
  join public.gyste_follows c on c.follower_id=a.followed_id and c.followed_id=new.user_id
  where a.follower_id=new.user_id
    and not exists(select 1 from public.gyste_notifications n where n.post_id=new.id and n.user_id=a.followed_id and n.kind='mention')
  limit 200;
  return new;
exception when others then return new;
end;$$;

create or replace function gyste_private.notify_comment_mentions_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform gyste_private.notify_mentions(new.user_id, new.content, new.post_id, new.id, true);
  return new;
exception when others then return new;
end;$$;

create trigger gyste_post_notice_v1 after insert on public.posts for each row execute function gyste_private.notify_post_v1();
create trigger gyste_comment_mention_v1 after insert on public.gyste_comments for each row execute function gyste_private.notify_comment_mentions_v1();

revoke all on function gyste_private.notify_mentions(uuid,text,uuid,uuid,boolean) from public, anon, authenticated;
revoke all on function gyste_private.notify_post_v1() from public, anon, authenticated;
revoke all on function gyste_private.notify_comment_mentions_v1() from public, anon, authenticated;
commit;
