\set ON_ERROR_STOP 1
create table auth.sessions(id uuid primary key default gen_random_uuid(), user_id uuid);
create table auth.refresh_tokens(id bigserial primary key, user_id varchar, session_id uuid references auth.sessions on delete cascade);
create function auth.role() returns text language sql stable as $$ select coalesce(auth.jwt()->>'role', current_user::text) $$;
grant execute on function auth.role() to anon, authenticated, service_role;
alter table public.gyste_messages alter column recipient_id set not null;
create table public.reactions(post_id uuid references public.posts on delete cascade, user_id uuid references auth.users on delete cascade);
create table public.photo_reactions(post_id uuid, user_id uuid references auth.users on delete cascade);
create table public.gyste_reel_comment_hearts(comment_id uuid, user_id uuid references auth.users on delete cascade);
create schema if not exists storage;
create table if not exists storage.objects(bucket_id text, name text, owner_id text);
create schema net; create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int) returns bigint language plpgsql as $$ begin raise notice 'http_post % %', url, body->>'action'; return 1; end $$;
grant usage on schema auth to postgres;
grant insert, select on public.posts, public.gyste_comments, public.gyste_messages, public.gyste_follows, public.gyste_stories, public.reactions, public.gyste_call_invites to authenticated;
insert into auth.sessions(user_id) values ('a0000000-0000-4000-8000-00000000000a'),('a0000000-0000-4000-8000-00000000000a'),('b0000000-0000-4000-8000-00000000000b');
insert into auth.refresh_tokens(user_id, session_id) select user_id::text, id from auth.sessions;
insert into storage.objects values ('gyste-media','a0000000-0000-4000-8000-00000000000a/foto.jpg','a0000000-0000-4000-8000-00000000000a'),('gyste-media','b0000000-0000-4000-8000-00000000000b/foto.jpg','b0000000-0000-4000-8000-00000000000b'),('gyste-media','b0000000-0000-4000-8000-00000000000b/raro.jpg','a0000000-0000-4000-8000-00000000000a');
create policy ins_own on public.posts for insert to authenticated with check (user_id = auth.uid());
