-- GYSTE r210 · Etiqueta «Contenido de IA» y visualizaciones de Reels (solo AÑADE; sin DROP, sin borrar ni cambiar datos).
-- 1) gyste_post_labels: el autor marca su publicación como hecha con IA. Solo cuenta si quien la marca es el autor.
-- 2) gyste_post_views: una visualización por persona y publicación (no se cuentan las propias). Nadie puede leer quién vio qué:
--    solo se devuelven totales, y solo de publicaciones que quien pregunta ya puede ver.
-- Reversión: 20261222_r210_ia_y_visualizaciones.down.sql (retira permisos; conserva los datos).

create table if not exists public.gyste_post_labels (
  post_id uuid not null,
  owner_id uuid not null default auth.uid(),
  ai boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (post_id, owner_id)
);
alter table public.gyste_post_labels enable row level security;
revoke all on public.gyste_post_labels from anon, authenticated;
grant select, insert on public.gyste_post_labels to authenticated;
grant select on public.gyste_post_labels to anon;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='gyste_post_labels' and policyname='labels_owner_insert') then
    create policy labels_owner_insert on public.gyste_post_labels for insert to authenticated
      with check (owner_id = (select auth.uid()));
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='gyste_post_labels' and policyname='labels_visible_read') then
    -- Se ve la etiqueta si es mía o si puedo ver la publicación (las reglas de posts se aplican dentro) y la puso su autor.
    create policy labels_visible_read on public.gyste_post_labels for select to anon, authenticated
      using (owner_id = (select auth.uid()) or exists (select 1 from public.posts p where p.id = gyste_post_labels.post_id and p.user_id = gyste_post_labels.owner_id));
  end if;
end $$;

create table if not exists public.gyste_post_views (
  post_id uuid not null,
  viewer_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (post_id, viewer_id)
);
alter table public.gyste_post_views enable row level security;
revoke all on public.gyste_post_views from anon, authenticated;

create or replace function gyste_private.post_view_add_v1(p_post uuid, p_viewer uuid)
returns void language sql security definer set search_path to ''
as $$ insert into public.gyste_post_views(post_id, viewer_id) values (p_post, p_viewer) on conflict do nothing $$;
revoke all on function gyste_private.post_view_add_v1(uuid, uuid) from public, anon;
grant execute on function gyste_private.post_view_add_v1(uuid, uuid) to authenticated;

create or replace function gyste_private.post_view_totals_v1(p_ids uuid[])
returns table(post_id uuid, views bigint) language sql stable security definer set search_path to ''
as $$ select v.post_id, count(*)::bigint from public.gyste_post_views v where v.post_id = any(coalesce(p_ids, '{}'::uuid[])) group by v.post_id $$;
revoke all on function gyste_private.post_view_totals_v1(uuid[]) from public;
grant execute on function gyste_private.post_view_totals_v1(uuid[]) to anon, authenticated;

-- Registrar: se ejecuta con los permisos de quien llama, así que solo cuenta si puede ver la publicación y no es suya.
create or replace function public.gyste_register_view_v1(p_post uuid)
returns boolean language plpgsql security invoker set search_path to ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or p_post is null then return false; end if;
  if not exists (select 1 from public.posts p where p.id = p_post and p.user_id <> v_uid) then return false; end if;
  perform gyste_private.post_view_add_v1(p_post, v_uid);
  return true;
end $$;
revoke all on function public.gyste_register_view_v1(uuid) from public, anon;
grant execute on function public.gyste_register_view_v1(uuid) to authenticated;

-- Totales: solo de las publicaciones que quien pregunta puede ver (máximo 200 por llamada).
create or replace function public.gyste_post_view_counts_v1(p_ids uuid[])
returns table(post_id uuid, views bigint) language sql stable security invoker set search_path to ''
as $$ select t.post_id, t.views from gyste_private.post_view_totals_v1(
  (select array_agg(p.id) from public.posts p where p.id = any((coalesce(p_ids, '{}'::uuid[]))[1:200]))) t $$;
revoke all on function public.gyste_post_view_counts_v1(uuid[]) from public;
grant execute on function public.gyste_post_view_counts_v1(uuid[]) to anon, authenticated;
