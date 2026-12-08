-- GYSTE: reacciones individuales por foto (incidencia #8) — migración v01
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Idempotente: se puede ejecutar más de una vez sin duplicar objetos.
-- No borra publicaciones, perfiles, cuentas ni reacciones existentes.
-- Si la tabla ya existe sin la clave única, el índice único de abajo fallará
-- cuando haya duplicados: revisar primero con la consulta de duplicados de
-- INSTRUCCIONES_CHATGPT.md y limpiar solo filas duplicadas exactas.

create table if not exists public.photo_reactions (
  post_id uuid not null,
  photo_path text not null,
  user_id uuid not null,
  reaction_type text not null check (reaction_type in ('like','love','haha','sad','wow','dislike','care','angry')),
  created_at timestamptz not null default now(),
  primary key (post_id, photo_path, user_id)
);

-- Garantiza una sola reacción por usuario y foto aunque la tabla ya existiera
-- sin clave primaria.
create unique index if not exists photo_reactions_unique
  on public.photo_reactions (post_id, photo_path, user_id);

alter table public.photo_reactions enable row level security;

-- Lectura: cualquier usuario autenticado puede ver las reacciones de una foto.
-- La visibilidad de la publicación la aplica la app (solo muestra publicaciones
-- que el usuario puede ver). Queda pendiente una política estricta por audiencia
-- (public/amigos/seleccionados/solo yo) con una función de visibilidad sobre
-- gyste_posts; no se inventa aquí.
drop policy if exists "photo_reactions_select" on public.photo_reactions;
create policy "photo_reactions_select" on public.photo_reactions
  for select to authenticated using (true);

-- Escritura: solo filas propias.
drop policy if exists "photo_reactions_insert" on public.photo_reactions;
create policy "photo_reactions_insert" on public.photo_reactions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "photo_reactions_update" on public.photo_reactions;
create policy "photo_reactions_update" on public.photo_reactions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "photo_reactions_delete" on public.photo_reactions;
create policy "photo_reactions_delete" on public.photo_reactions
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.photo_reactions to authenticated;
