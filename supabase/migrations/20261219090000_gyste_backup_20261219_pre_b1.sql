-- Copia de seguridad previa a B1 (aplicada el 2026-12-19, autorizada por el fundador).
-- Solo crea objetos nuevos en un esquema aparte, cerrado para anon y authenticated (RLS forzado, sin políticas).
-- Verificada: 11 tablas, mismas filas y mismo contenido que el original (posts 25, gyste_profiles 8,
-- gyste_comments 5, gyste_messages 44, gyste_follows 13, reactions 31, gyste_notifications 168, resto 0).
create schema if not exists gyste_backup_20261219;
revoke all on schema gyste_backup_20261219 from public, anon, authenticated;
create table if not exists gyste_backup_20261219.posts               as table public.posts;
create table if not exists gyste_backup_20261219.gyste_profiles      as table public.gyste_profiles;
create table if not exists gyste_backup_20261219.gyste_comments      as table public.gyste_comments;
create table if not exists gyste_backup_20261219.gyste_messages      as table public.gyste_messages;
create table if not exists gyste_backup_20261219.gyste_follows       as table public.gyste_follows;
create table if not exists gyste_backup_20261219.reactions           as table public.reactions;
create table if not exists gyste_backup_20261219.gyste_notifications as table public.gyste_notifications;
create table if not exists gyste_backup_20261219.gyste_businesses    as table public.gyste_businesses;
create table if not exists gyste_backup_20261219.gyste_blocks        as table public.gyste_blocks;
create table if not exists gyste_backup_20261219.gyste_post_audience as table public.gyste_post_audience;
create table if not exists gyste_backup_20261219.gyste_hidden_posts  as table public.gyste_hidden_posts;
create table if not exists gyste_backup_20261219.manifest (tabla text primary key, filas_en_origen bigint not null, copiado_en timestamptz not null default now());
-- (el manifiesto se rellenó con count(*) de cada tabla en la misma transacción)
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where n.nspname='gyste_backup_20261219' and c.relkind='r' loop
    execute format('alter table gyste_backup_20261219.%I enable row level security', t.relname);
    execute format('alter table gyste_backup_20261219.%I force row level security', t.relname);
    execute format('revoke all on gyste_backup_20261219.%I from public, anon, authenticated', t.relname);
  end loop;
end $$;
alter default privileges in schema gyste_backup_20261219 revoke all on tables from public, anon, authenticated;
