-- APLICADA el 19/12/2026 (autorizada por el fundador: «Ok»). Incluye copia previa gyste_backup_20261219_r180. sha256 de este script: 5fd6e519…
-- Solo CREATE OR REPLACE de funciones de avisos y REVOKE de permisos sobrantes.
-- No borra filas, no toca tablas de datos ni políticas RLS. Una transacción.
begin;
-- Copia previa (r180): definiciones actuales y permisos de la tabla de avisos.
create schema if not exists gyste_backup_20261219_r180;
revoke all on schema gyste_backup_20261219_r180 from public, anon, authenticated;
create table gyste_backup_20261219_r180.definiciones as
  select p.oid::regprocedure::text objeto, pg_get_functiondef(p.oid) definicion
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where (n.nspname='gyste_private' and p.proname in ('notify_mentions','notify_post_v1','notify_comment_mentions_v1'))
     or (n.nspname='public' and p.proname='gyste_notify_follow');
create table gyste_backup_20261219_r180.permisos as
  select grantee, privilege_type from information_schema.role_table_grants
  where table_schema='public' and table_name='gyste_notifications';
revoke all on all tables in schema gyste_backup_20261219_r180 from public, anon, authenticated;
do $$ begin if (select count(*) from gyste_backup_20261219_r180.definiciones) <> 4 then raise exception 'copia incompleta'; end if; end $$;

-- 1. ¿Puede esta persona ver esta publicación? Misma regla que la política posts_audience_member,
--    pero con la persona indicada (no con quien escribe), más bloqueo y moderación.
create or replace function gyste_private.viewer_can_see_post_v1(p_viewer uuid, p_post uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists(
    select 1 from public.posts p
    where p.id = p_post and p_viewer is not null
      and gyste_private.post_not_hidden(p.id)
      and not exists(select 1 from public.gyste_blocks b where (b.blocker_id=p_viewer and b.blocked_id=p.user_id) or (b.blocker_id=p.user_id and b.blocked_id=p_viewer))
      and case coalesce(p.audience,'public')
        when 'public' then true
        when 'only_me' then p_viewer = p.user_id
        when 'friends' then p_viewer = p.user_id or (
             exists(select 1 from public.gyste_follows f where f.follower_id=p.user_id and f.followed_id=p_viewer)
         and exists(select 1 from public.gyste_follows f where f.follower_id=p_viewer and f.followed_id=p.user_id))
        when 'selected' then p_viewer = p.user_id or exists(select 1 from public.gyste_post_audience a where a.post_id=p.id and a.owner_id=p.user_id and p_viewer=any(a.member_ids))
        when 'except' then p_viewer = p.user_id or (
             exists(select 1 from public.gyste_follows f where f.follower_id=p.user_id and f.followed_id=p_viewer)
         and exists(select 1 from public.gyste_follows f where f.follower_id=p_viewer and f.followed_id=p.user_id)
         and exists(select 1 from public.gyste_post_audience a where a.post_id=p.id and a.owner_id=p.user_id and not(p_viewer=any(a.member_ids))))
        else false end);
$$;
revoke all on function gyste_private.viewer_can_see_post_v1(uuid,uuid) from public, anon, authenticated;

-- 2. Menciones: además de lo que ya había (máx. 5, sin uno mismo, sin bloqueados),
--    SOLO avisa a quien puede ver la publicación (cuerpo idéntico al aplicado el 19/12 + una línea).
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
      and gyste_private.viewer_can_see_post_v1(pr.user_id, p_post)  -- r180: solo quien puede ver la publicación
      and not exists(select 1 from public.gyste_notifications n where n.kind='mention' and n.user_id=pr.user_id and n.post_id is not distinct from p_post and n.comment_id is not distinct from p_comment)
    limit 5
  loop
    insert into public.gyste_notifications(user_id, actor_id, kind, post_id, comment_id, message)
    values(r.user_id, p_author, 'mention', p_post, p_comment, case when p_comment is null then 'te mencionó en una publicación' else 'te mencionó en un comentario' end);
  end loop;
exception when others then return;  -- un aviso nunca impide publicar
end;$$;
revoke all on function gyste_private.notify_mentions(uuid,text,uuid,uuid,boolean) from public, anon, authenticated;

-- 3. Publicaciones: las menciones ahora funcionan en todas las audiencias (la regla de arriba decide).
--    «Publicó algo nuevo» sigue igual (solo públicas o para amigos, 1 cada 12 h, máx. 50).
create or replace function gyste_private.notify_post_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform gyste_private.notify_mentions(new.user_id, new.content, new.id, null, coalesce(new.audience,'public')='public');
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
exception when others then return new;
end;$$;

-- 3b. Comentarios: antes se trataban siempre como públicos. Ahora usan la audiencia real de la publicación.
--     Antes, una mención en un comentario de una publicación privada avisaba a quien no podía verla
--     (no se veía el contenido, pero sí quién y que existía).
create or replace function gyste_private.notify_comment_mentions_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform gyste_private.notify_mentions(new.user_id, new.content, new.post_id, new.id,
    coalesce((select coalesce(p.audience,'public')='public' from public.posts p where p.id=new.post_id), false));
  return new;
exception when others then return new;
end;$$;
revoke all on function gyste_private.notify_comment_mentions_v1() from public, anon, authenticated;
revoke all on function gyste_private.notify_post_v1() from public, anon, authenticated;
revoke all on function public.gyste_notify_follow() from public, anon, authenticated;

-- 4. Solicitudes: seguir y dejar de seguir muchas veces ya no llena de avisos a nadie.
--    Como máximo un aviso de solicitud/amistad del mismo par cada 24 h.
create or replace function public.gyste_notify_follow()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if exists(select 1 from public.gyste_notifications n where n.user_id=new.followed_id and n.actor_id=new.follower_id and n.kind in ('follow','friend') and n.created_at>now()-interval '24 hours') then
    return new;
  end if;
  if exists(select 1 from public.gyste_follows f where f.follower_id=new.followed_id and f.followed_id=new.follower_id) then
    insert into public.gyste_notifications(user_id, actor_id, kind, message)
    values(new.followed_id, new.follower_id, 'friend', 'aceptó tu solicitud de amistad. Ya sois amigos');
  else
    insert into public.gyste_notifications(user_id, actor_id, kind, message)
    values(new.followed_id, new.follower_id, 'follow', 'te envió una solicitud de amistad');
  end if;
  return new;
end;$$;

-- 5. Permisos sobrantes en la tabla de avisos (las reglas RLS ya lo impedían; esto es una segunda cerradura).
--    Se conservan: leer y marcar como leído los propios avisos.
revoke insert, update, delete, truncate, references, trigger on public.gyste_notifications from anon;
revoke insert, delete, truncate, references, trigger on public.gyste_notifications from authenticated;

commit;
