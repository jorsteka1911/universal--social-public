-- Fase 2 · base aislada: completa las tablas que faltan en la copia (mismas columnas que producción, 20-12-2026).
create extension if not exists pgcrypto with schema extensions;
create table if not exists public.gyste_hidden_posts(post_id uuid not null, hidden_by uuid not null, created_at timestamptz not null default now());
create table if not exists public.gyste_moderators(user_id uuid not null);
create table if not exists gyste_private.birth_dates(user_id uuid primary key, birth_date date not null, source text not null default 'app', created_at timestamptz not null default now(), correction_count int not null default 0, corrected_at timestamptz);
create table if not exists public.perfiles(id uuid not null, nombre text, correo text);
do $$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if; end $$;
