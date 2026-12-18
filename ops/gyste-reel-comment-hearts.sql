-- Apply only after disposable integration checks. Keep this additive schema
-- on UI rollback; never remove reactions just to hide a control.
begin;
create table if not exists public.gyste_reel_comment_hearts (
  comment_id uuid not null references public.gyste_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (comment_id,user_id)
);
create index if not exists gyste_reel_comment_hearts_user_idx on public.gyste_reel_comment_hearts(user_id);
alter table public.gyste_reel_comment_hearts enable row level security;
revoke all on public.gyste_reel_comment_hearts from public, anon, authenticated;
grant select,insert,delete on public.gyste_reel_comment_hearts to authenticated;
drop policy if exists heart_visible on public.gyste_reel_comment_hearts;
create policy heart_visible on public.gyste_reel_comment_hearts for select to authenticated
using (gyste_private.can_contact(user_id) and exists (
  select 1 from public.gyste_comments c where c.id = comment_id
));
drop policy if exists heart_insert_own on public.gyste_reel_comment_hearts;
create policy heart_insert_own on public.gyste_reel_comment_hearts for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.gyste_comments c where c.id = comment_id
));
drop policy if exists heart_delete_own on public.gyste_reel_comment_hearts;
create policy heart_delete_own on public.gyste_reel_comment_hearts for delete to authenticated
using (user_id = (select auth.uid()) and exists (
  select 1 from public.gyste_comments c where c.id = comment_id
));
create or replace function public.gyste_reel_comment_heart_state(p_comment_ids uuid[])
returns table(comment_id uuid, hearts integer, liked boolean)
language plpgsql stable security invoker set search_path = ''
as $func$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if cardinality(p_comment_ids) > 300 then raise exception 'Maximum 300 comments' using errcode = '22023'; end if;
  return query
    select c.id, count(h.user_id)::integer, coalesce(bool_or(h.user_id = auth.uid()), false)
    from public.gyste_comments c
    left join public.gyste_reel_comment_hearts h on h.comment_id = c.id
    where c.id = any(p_comment_ids)
    group by c.id;
end;
$func$;
create or replace function public.gyste_reel_comment_heart_set(p_comment_id uuid, p_liked boolean)
returns table(comment_id uuid, hearts integer, liked boolean)
language plpgsql volatile security invoker set search_path = ''
as $func$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not exists(select 1 from public.gyste_comments c where c.id = p_comment_id)
    then raise insufficient_privilege; end if;
  if p_liked is null then raise exception 'Missing desired state' using errcode = '22023'; end if;
  if p_liked then
    insert into public.gyste_reel_comment_hearts values (p_comment_id,v_uid) on conflict do nothing;
  else
    delete from public.gyste_reel_comment_hearts h where h.comment_id=p_comment_id and h.user_id=v_uid;
  end if;
  return query select * from public.gyste_reel_comment_heart_state(array[p_comment_id]);
end;
$func$;
revoke execute on function public.gyste_reel_comment_heart_state(uuid[]) from public, anon;
revoke execute on function public.gyste_reel_comment_heart_set(uuid,boolean) from public, anon;
grant execute on function public.gyste_reel_comment_heart_state(uuid[]) to authenticated;
grant execute on function public.gyste_reel_comment_heart_set(uuid,boolean) to authenticated;
commit;
