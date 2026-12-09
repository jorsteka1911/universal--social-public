-- gyste-story-polls-v01.sql — Encuestas en historias (Instagram).
-- Autoría: Muse (2026-12-08). Ejecutar en Supabase (proyecto
-- fmmsfyenevlordrupzdw) ANTES de cablear el módulo gyste-story-polls-v01.mjs.
-- Idempotente: se puede ejecutar dos veces sin romper nada.
-- No borra nada ni toca las tablas existentes.

create table if not exists public.gyste_story_polls (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null,
  question text not null,
  options jsonb not null default '[]'::jsonb,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.gyste_story_poll_votes (
  poll_id uuid not null references public.gyste_story_polls(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  option_index integer not null,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create index if not exists gyste_story_polls_story_idx
  on public.gyste_story_polls (story_id);
create index if not exists gyste_story_poll_votes_poll_idx
  on public.gyste_story_poll_votes (poll_id);

alter table public.gyste_story_polls enable row level security;
alter table public.gyste_story_poll_votes enable row level security;

-- Lectura: cualquier usuario autenticado puede ver encuestas y votos
-- (las historias son públicas dentro de la red; si una historia es
-- privada, su visibilidad ya la controla la app).
drop policy if exists "gyste_story_polls_read" on public.gyste_story_polls;
create policy "gyste_story_polls_read" on public.gyste_story_polls
  for select to authenticated using (true);

drop policy if exists "gyste_story_poll_votes_read" on public.gyste_story_poll_votes;
create policy "gyste_story_poll_votes_read" on public.gyste_story_poll_votes
  for select to authenticated using (true);

-- Crear encuesta: solo el autor (created_by = quien la crea).
drop policy if exists "gyste_story_polls_create_own" on public.gyste_story_polls;
create policy "gyste_story_polls_create_own" on public.gyste_story_polls
  for insert to authenticated with check (created_by = auth.uid());

-- Votar: solo el propio voto (un voto por usuario y encuesta, lo
-- garantiza la clave primaria poll_id + user_id).
drop policy if exists "gyste_story_poll_votes_own" on public.gyste_story_poll_votes;
create policy "gyste_story_poll_votes_own" on public.gyste_story_poll_votes
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "gyste_story_poll_votes_update_own" on public.gyste_story_poll_votes;
create policy "gyste_story_poll_votes_update_own" on public.gyste_story_poll_votes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
