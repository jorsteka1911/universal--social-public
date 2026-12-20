-- r183 v3 · SOLO PARA LA BASE AISLADA DE PRUEBAS (nunca en producción).
-- Copia en la base aislada las reglas de producción que El Patio usa (definiciones leídas de producción el 2026-12-20):
-- bloqueos, audiencia de publicaciones, moderación y publicación con audiencia.
alter table auth.users add column if not exists raw_user_meta_data jsonb, add column if not exists aud text,
  add column if not exists role text, add column if not exists created_at timestamptz, add column if not exists updated_at timestamptz;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.gyste_follows'::regclass and contype = 'p') then
    alter table public.gyste_follows add primary key (follower_id, followed_id);
  end if;
end $$;
alter table public.posts add column if not exists media_url text, add column if not exists media_type text,
  add column if not exists media_path text, add column if not exists space_id uuid,
  add column if not exists created_at timestamptz default now();
create table if not exists public.gyste_hidden_posts (post_id uuid, hidden_by uuid, created_at timestamptz default now());
create or replace function gyste_private.post_not_hidden(pid uuid) returns boolean language sql stable security definer set search_path to ''
as $function$select not exists(select 1 from public.gyste_hidden_posts h where h.post_id=pid)$function$;
create or replace function gyste_private.can_contact(other_id uuid) returns boolean language sql stable security definer set search_path to ''
as $function$ select auth.uid() is not null and not exists(select 1 from public.gyste_blocks b where (b.blocker_id=auth.uid() and b.blocked_id=other_id) or (b.blocked_id=auth.uid() and b.blocker_id=other_id)) $function$;
create or replace function gyste_private.audience_allowed(pid uuid, owner uuid, mode text) returns boolean language sql stable security definer set search_path to ''
as $function$
select case
when mode='public' then true
when auth.uid() is null then false
when auth.uid()=owner then true
when mode='only_me' then false
when mode='friends' then exists(select 1 from public.gyste_follows f where f.follower_id=owner and f.followed_id=auth.uid()) and exists(select 1 from public.gyste_follows f where f.follower_id=auth.uid() and f.followed_id=owner)
when mode='selected' then exists(select 1 from public.gyste_post_audience a where a.post_id=pid and a.owner_id=owner and auth.uid()=any(a.member_ids))
when mode='except' then exists(select 1 from public.gyste_follows f where f.follower_id=owner and f.followed_id=auth.uid()) and exists(select 1 from public.gyste_follows f where f.follower_id=auth.uid() and f.followed_id=owner) and exists(select 1 from public.gyste_post_audience a where a.post_id=pid and a.owner_id=owner and not(auth.uid()=any(a.member_ids)))
else false end
$function$;
create or replace function public.gyste_publish_with_audience_v1(p_post jsonb, p_members uuid[]) returns uuid language plpgsql set search_path to ''
as $function$
declare v_uid uuid:=auth.uid(); v_id uuid; v_mode text;
begin
 if v_uid is null or p_post is null or (p_post->>'user_id')::uuid is distinct from v_uid then raise exception 'Unauthorized' using errcode='42501'; end if;
 v_id:=(p_post->>'id')::uuid; v_mode:=p_post->>'audience';
 if v_id is null or v_mode is null or v_mode not in ('selected','except') or p_members is null or cardinality(p_members)<1 or cardinality(p_members)>100 or array_position(p_members,null::uuid) is not null then raise exception 'Invalid audience' using errcode='22023'; end if;
 insert into public.posts(id,user_id,content,audience,media_url,media_type,media_path,space_id)
 values(v_id,v_uid,p_post->>'content',v_mode,p_post->>'media_url',p_post->>'media_type',p_post->>'media_path',(p_post->>'space_id')::uuid);
 insert into public.gyste_post_audience(post_id,owner_id,member_ids) values(v_id,v_uid,p_members);
 return v_id;
end;
$function$;
grant execute on function public.gyste_publish_with_audience_v1(jsonb, uuid[]) to authenticated;
alter table public.posts enable row level security;
alter table public.gyste_post_audience enable row level security;
grant select, insert on public.posts, public.gyste_post_audience to authenticated;
drop policy if exists posts_audience_member on public.posts;
create policy posts_audience_member on public.posts as restrictive for select to authenticated using (gyste_private.audience_allowed(id, user_id, audience));
drop policy if exists posts_block_guard on public.posts;
create policy posts_block_guard on public.posts as restrictive for select to authenticated using (gyste_private.can_contact(user_id));
drop policy if exists posts_moderation_guard on public.posts;
create policy posts_moderation_guard on public.posts as restrictive for select to anon, authenticated using (gyste_private.post_not_hidden(id));
drop policy if exists audience_owner_read on public.gyste_post_audience;
create policy audience_owner_read on public.gyste_post_audience for select to authenticated using (owner_id = (select auth.uid()));
