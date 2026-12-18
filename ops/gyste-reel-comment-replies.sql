-- Additive, manual migration. PostgreSQL 15+. Verify RLS in staging first.
begin;
set local lock_timeout = '2s';
set local statement_timeout = '20s';
alter table public.gyste_comments add column parent_comment_id uuid;
-- A reply can only point to a comment on its own post; deletion keeps the reply.
alter table public.gyste_comments
 add constraint gyste_comments_post_comment_unique unique (post_id,id),
 add constraint gyste_comments_not_own_parent check (parent_comment_id is distinct from id),
 add constraint gyste_comments_parent_fk foreign key (post_id,parent_comment_id)
  references public.gyste_comments (post_id,id) on delete set null (parent_comment_id);
create index gyste_comments_parent_idx on public.gyste_comments (post_id,parent_comment_id)
 where parent_comment_id is not null;
create function public.gyste_reel_comment_parent_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 if tg_op = 'UPDATE' then
  -- A reply cannot be reparented; the FK is allowed to detach.
  if new.parent_comment_id is not null and
     (new.parent_comment_id is distinct from old.parent_comment_id or
      new.post_id is distinct from old.post_id) then
    raise exception 'La respuesta no puede cambiar de comentario.' using errcode = '23514';
  end if;
  return new;
 end if;
 if new.parent_comment_id is null then return new; end if;
 -- Invoker SELECT observes both existing restrictive comment RLS policies.
 if not exists (
  select 1 from public.gyste_comments c
  where c.id = new.parent_comment_id and c.post_id = new.post_id
    and c.parent_comment_id is null
 ) then
  raise exception 'No se puede responder a este comentario.' using errcode = '23514';
 end if;
 return new;
end;
$$;
revoke all on function public.gyste_reel_comment_parent_guard() from public, anon, authenticated;
create trigger gyste_reel_comment_parent_guard
 before insert or update of parent_comment_id,post_id on public.gyste_comments
 for each row execute function public.gyste_reel_comment_parent_guard();
commit;
