-- Base mínima local para probar la migración r243 (no usar en producción).
do $$ begin create role anon; exception when others then null; end $$; do $$ begin create role authenticated; exception when others then null; end $$;
create schema auth; create schema gyste_private; grant usage on schema auth, gyste_private, public to anon, authenticated;
create table auth.users(id uuid primary key, created_at timestamptz default now(), deleted_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid',true),'')::uuid $$;
create table public.gyste_moderators(user_id uuid primary key);
create table public.gyste_profiles(user_id uuid primary key, username text, display_name text not null default 'Usuario', bio text not null default '', is_demo boolean not null default false);
create table public.posts(id uuid primary key default gen_random_uuid(), user_id uuid not null, content text not null, audience text not null default 'public', media_url text, media_type text, media_path text, repost_of uuid, created_at timestamptz default now());
create table public.gyste_comments(id uuid primary key default gen_random_uuid(), post_id uuid not null, user_id uuid not null, content text not null, attachment_path text, created_at timestamptz default now());
create table public.gyste_stories(id uuid primary key default gen_random_uuid(), user_id uuid not null, content text not null default '', audience text not null default 'mutual', media_path text, media_type text);
create table public.gyste_story_polls(id uuid primary key default gen_random_uuid(), story_id uuid, question text, options jsonb);
create table public.gyste_messages(id uuid primary key default gen_random_uuid(), sender_id uuid, recipient_id uuid, content text not null);
create table public.gyste_notifications(id uuid primary key default gen_random_uuid(), user_id uuid, actor_id uuid, kind text, post_id uuid, comment_id uuid, message text);
create table public.gyste_reports(id uuid primary key default gen_random_uuid(), reporter_id uuid, post_id uuid, reason text, status text default 'pending');
create table public.gyste_account_deletion_requests(user_id uuid);
create table public.gyste_moderation_log(seq bigint generated always as identity, action text, target_type text, target_id uuid);
create function gyste_private.modlog_append(a text,b text,c uuid,d uuid,e jsonb,f jsonb) returns void language sql security definer as $$ insert into public.gyste_moderation_log(action,target_type,target_id) values(a,b,c) $$;
create function gyste_private.is_moderator() returns boolean language sql stable security definer as $$ select exists(select 1 from public.gyste_moderators where user_id=auth.uid()) $$;
create function gyste_private.account_visible_v1(p_user uuid) returns boolean language sql stable security definer as $$ select true $$;
create function public.gyste_story_visible(p uuid) returns boolean language sql as $$ select true $$;
create function public.n() returns trigger language plpgsql security definer as $$ begin insert into public.gyste_notifications(user_id,actor_id,kind,post_id,comment_id) select p.user_id,new.user_id,'comment',p.id,new.id from public.posts p where p.id=new.post_id; return new; end $$;
create trigger gyste_comment_notification after insert on public.gyste_comments for each row execute function public.n();
grant select,insert,update on all tables in schema public to anon, authenticated;
do $$ declare t text; begin foreach t in array array['posts','gyste_comments','gyste_stories'] loop execute format('alter table public.%I enable row level security; create policy a on public.%I for select to anon, authenticated using (true); create policy b on public.%I for insert to authenticated with check (user_id=auth.uid())',t,t,t); end loop; end $$;
insert into auth.users(id) select ('00000000-0000-0000-0000-00000000000'||g)::uuid from generate_series(1,4) g; -- 1 fundador, 2-4 miembros
insert into public.gyste_moderators values('00000000-0000-0000-0000-000000000001');
insert into public.gyste_profiles(user_id,display_name) select id,'P'||right(id::text,1) from auth.users;
