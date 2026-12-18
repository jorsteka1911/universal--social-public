-- Run only against a fresh disposable PostgreSQL/PGlite database.
-- Bootstrap then apply ops/gyste-reel-comment-hearts.sql before assertions below.
create role anon;
create role authenticated;
create schema auth;
create schema gyste_private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table public.gyste_blocks(blocker_id uuid, blocked_id uuid);
create function gyste_private.can_contact(other_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not exists(select 1 from public.gyste_blocks b where (b.blocker_id=auth.uid() and b.blocked_id=other_id) or (b.blocked_id=auth.uid() and b.blocker_id=other_id))
$$;
create table public.posts(id uuid primary key, user_id uuid, private boolean);
create table public.gyste_comments(id uuid primary key, post_id uuid references public.posts(id), user_id uuid);
grant usage on schema auth, gyste_private to authenticated;
grant select on public.gyste_comments, public.posts to authenticated;
alter table public.posts enable row level security;
alter table public.gyste_comments enable row level security;
create policy post_read on public.posts for select to authenticated using ((not private or user_id=auth.uid()) and gyste_private.can_contact(user_id));
create policy comment_visible_post on public.gyste_comments as restrictive for select to authenticated using (exists(select 1 from public.posts p where p.id=post_id));
create policy comments_block_guard on public.gyste_comments as restrictive for select to authenticated using (gyste_private.can_contact(user_id));
create policy gyste_comments_read on public.gyste_comments for select to authenticated using (true);
-- === MIGRATION HERE ===
insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
insert into public.posts values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',false),('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',true);
insert into public.gyste_comments values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001'),('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001');
set role authenticated;
set "request.jwt.claim.sub"='00000000-0000-0000-0000-000000000002';
do $$
declare c uuid:='20000000-0000-0000-0000-000000000001'; h uuid:='20000000-0000-0000-0000-000000000002'; r record;
begin
 select * into strict r from public.gyste_reel_comment_heart_state(array[c,h]);
 if r.comment_id<>c or r.hearts<>0 or r.liked then raise exception 'Unexpected initial state'; end if;
 select * into strict r from public.gyste_reel_comment_heart_set(c,true);
 if r.hearts<>1 or not r.liked then raise exception 'Adding failed'; end if;
 select * into strict r from public.gyste_reel_comment_heart_set(c,true);
 if r.hearts<>1 or not r.liked then raise exception 'Duplicate heart'; end if;
 begin perform public.gyste_reel_comment_heart_set(h,true); raise exception 'Private comment was accessible'; exception when insufficient_privilege then null; end;
 begin insert into public.gyste_reel_comment_hearts values(c,'00000000-0000-0000-0000-000000000003'); raise exception 'Spoof accepted'; exception when insufficient_privilege then null; end;
 begin perform public.gyste_reel_comment_heart_state(array_fill(c,array[301])); raise exception 'Oversized batch accepted'; exception when invalid_parameter_value then null; end;
end$$;
set "request.jwt.claim.sub"='00000000-0000-0000-0000-000000000003';
do $$
declare c uuid:='20000000-0000-0000-0000-000000000001'; r record;
begin
 select * into strict r from public.gyste_reel_comment_heart_set(c,false);
 if r.hearts<>1 or r.liked then raise exception 'Third party removed heart'; end if;
 select * into strict r from public.gyste_reel_comment_heart_set(c,true);
 if r.hearts<>2 or not r.liked then raise exception 'Adding a second account failed'; end if;
 select * into strict r from public.gyste_reel_comment_heart_set(c,false);
 if r.hearts<>1 or r.liked then raise exception 'Own heart was not deactivated'; end if;
 select * into strict r from public.gyste_reel_comment_heart_set(c,false);
 if r.hearts<>1 or r.liked then raise exception 'Deactivation not idempotent'; end if;
 if not exists(select 1 from public.gyste_reel_comment_hearts h where h.comment_id=c and h.user_id=auth.uid() and not h.active)
 then raise exception 'Inactive row was physically removed or hidden from owner'; end if;
 begin
   update public.gyste_reel_comment_hearts h set user_id='00000000-0000-0000-0000-000000000001' where h.comment_id=c and h.user_id=auth.uid();
   raise exception 'Actor column writable';
 exception when insufficient_privilege then null; end;
end$$;
set "request.jwt.claim.sub"='00000000-0000-0000-0000-000000000002';
do $$
declare c uuid:='20000000-0000-0000-0000-000000000001'; r record;
begin
 if exists(select 1 from public.gyste_reel_comment_hearts h where h.comment_id=c and not h.active) then raise exception 'Inactive heart leaked to third party'; end if;
 update public.gyste_reel_comment_hearts h set active=false where h.comment_id=c and h.user_id <> auth.uid();
 select * into strict r from public.gyste_reel_comment_heart_state(array[c]);
 if r.hearts<>1 or not r.liked then raise exception 'Third party altered a heart'; end if;
end$$;
set "request.jwt.claim.sub"='00000000-0000-0000-0000-000000000003';
do $$
declare c uuid:='20000000-0000-0000-0000-000000000001'; r record;
begin
 select * into strict r from public.gyste_reel_comment_heart_set(c,true);
 if r.hearts<>2 or not r.liked then raise exception 'Reactivation failed'; end if;
 if (select count(*) from public.gyste_reel_comment_hearts h where h.comment_id=c and h.user_id=auth.uid())<>1 then raise exception 'Reactivation created another row'; end if;
end$$;
reset role;
insert into public.gyste_blocks values ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000003');
set role authenticated;
do $$
declare c uuid:='20000000-0000-0000-0000-000000000001'; r record;
begin
 select * into strict r from public.gyste_reel_comment_heart_state(array[c]);
 if r.hearts<>1 or not r.liked then raise exception 'Blocked reactor visible'; end if;
 select * into strict r from public.gyste_reel_comment_heart_set(c,false);
 if r.hearts<>0 or r.liked then raise exception 'Removing own heart failed'; end if;
end$$;
reset role;
insert into public.gyste_blocks values ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003');
set role authenticated;
do $$
declare c uuid:='20000000-0000-0000-0000-000000000001';
begin
 if exists(select 1 from public.gyste_reel_comment_heart_state(array[c])) then raise exception 'Blocked comment visible'; end if;
 begin perform public.gyste_reel_comment_heart_set(c,true); raise exception 'Blocked comment write accepted'; exception when insufficient_privilege then null; end;
end$$;
set role anon;
do $$
begin
 begin perform public.gyste_reel_comment_heart_state(array[]::uuid[]); raise exception 'Anonymous read accepted'; exception when insufficient_privilege then null; end;
end$$;
reset role;

-- Only in this disposable database: remove synthetic owner/target fixtures
-- to confirm neither ghost counts nor identifiers survive legitimate privacy cleanup.
delete from auth.users where id='00000000-0000-0000-0000-000000000002';
do $$
begin
 if exists(select 1 from public.gyste_reel_comment_hearts h where h.user_id='00000000-0000-0000-0000-000000000002')
 then raise exception 'Removed account left behind reaction data'; end if;
end$$;
set role authenticated;
set "request.jwt.claim.sub"='00000000-0000-0000-0000-000000000001';
do $$
declare c uuid:='20000000-0000-0000-0000-000000000001'; r record;
begin
 select * into strict r from public.gyste_reel_comment_heart_state(array[c]);
 if r.hearts<>0 or r.liked then raise exception 'Removed account left a ghost count'; end if;
end$$;
reset role;
do $$
begin
 if not exists(select 1 from public.gyste_reel_comment_hearts h where h.comment_id='20000000-0000-0000-0000-000000000001' and not h.active)
 then raise exception 'Expected retained test reaction before comment removal'; end if;
end$$;
delete from public.gyste_comments where id='20000000-0000-0000-0000-000000000001';
do $$
begin
 if exists(select 1 from public.gyste_reel_comment_hearts h where h.comment_id='20000000-0000-0000-0000-000000000001')
 then raise exception 'Removed comment left behind reaction data'; end if;
end$$;
