-- r208 · SOLO PARA LA BASE AISLADA DE PRUEBAS (nunca en producción). Esquema mínimo con las reglas de producción leídas el 22/12/2026.
create role anon nologin; create role authenticated nologin;
create schema auth; create schema gyste_private; create schema extensions;
create extension pgcrypto schema extensions;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true),'')::uuid $$;
grant usage on schema auth, public, gyste_private, extensions to anon, authenticated;
grant execute on all functions in schema auth to anon, authenticated;
create table public.gyste_moderators(user_id uuid primary key);
create function gyste_private.is_moderator() returns boolean language sql stable security definer set search_path to ''
as $$select auth.uid() is not null and exists(select 1 from public.gyste_moderators where user_id=auth.uid())$$;
create table public.posts(id uuid primary key, user_id uuid, content text, media_type text, media_path text, audience text, created_at timestamptz default now());
create table public.gyste_reports(id uuid primary key default gen_random_uuid(), reporter_id uuid, post_id uuid, reason text, details text, created_at timestamptz default now(), status text default 'pending');
create table public.gyste_hidden_posts(post_id uuid, hidden_by uuid, created_at timestamptz default now());
grant select, insert, update on public.gyste_reports to authenticated; grant select, insert, delete on public.gyste_hidden_posts to authenticated;
insert into public.gyste_moderators values ('00000000-0000-0000-0000-0000000000aa');
insert into public.posts values ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000b1','Contenido denunciado','image','b1/x.jpg','public');
