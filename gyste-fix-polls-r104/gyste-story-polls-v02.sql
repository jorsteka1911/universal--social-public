-- gyste-story-polls-v02.sql — Encuestas en historias: AUTORIZACIÓN CORREGIDA.
-- Autoría: Muse (2026-12-09). Paquete gyste-fix-polls-r104.
--
-- SUSTITUYE por completo a gyste-story-polls-v01.sql (paquete r102).
-- Motivo (revisión de ChatGPT en la #15, comentario 7547972147): las
-- políticas SELECT de la v01 usaban USING(true), así que cualquier
-- usuario autenticado podía leer por API directa las preguntas y los
-- votos de encuestas de historias privadas, de autores bloqueados o
-- caducadas. La interfaz no es una medida de seguridad: todo lo de
-- este archivo vale contra acceso directo por API (PostgREST) con la
-- clave anónima o la de un usuario autenticado.
--
-- Qué garantiza este archivo:
--   1. Una encuesta (y sus resultados) solo es legible si la historia
--      madre es visible para quien consulta, con la misma regla que
--      usa producción para las historias (stories_visible: no
--      caducada, can_contact, autor / audiencia members / audiencia
--      mutual). La regla se aplica en el servidor, no en el cliente.
--   2. Solo el autor de la historia puede crear su encuesta, y solo
--      puede existir UNA encuesta por historia (UNIQUE story_id).
--   3. Validación en el servidor: pregunta 1..300 caracteres, 2..4
--      opciones de texto de 1..80 caracteres sin repetir, y voto con
--      option_index dentro del rango de opciones de la encuesta.
--   4. Nadie puede ver el voto de otro: las filas de votos solo las
--      lee su propio autor. Los resultados agregados salen de la
--      vista gyste_story_poll_counts, que NO expone user_id y que
--      aplica la misma visibilidad de la historia.
--   5. Nadie puede modificar el voto de otro ni cambiar un voto de
--      encuesta o de dueño (disparador de inmutabilidad); cambiar el
--      propio voto solo es posible mientras la historia sigue visible.
--   6. La encuesta caduca con la historia (expires_at de la madre) y
--      se borra en cascada si la historia se elimina (FK CASCADE).
--   7. RPC gyste_publish_story_with_poll: historia + encuesta se
--      insertan en UNA transacción (invoker: valen las RLS del
--      autor). Es idempotente con el mismo id de historia, para que
--      reintentar tras un corte de conexión no duplique nada.
--
-- Idempotente: se puede ejecutar dos veces. Si la v01 ya se ejecutó
-- (tablas creadas sin FK ni UNIQUE), este archivo añade lo que falta
-- y reemplaza TODAS las políticas. No borra filas.
--
-- COMPROBACIONES PREVIAS (solo si la v01 ya se ejecutó alguna vez;
-- si las tablas no existen, no hace falta): deben devolver 0 filas /
-- 0 huérfanas antes de añadir la FK y la UNIQUE; si no, la migración
-- fallará a propósito (fail closed) y hay que resolverlo a mano:
--   select story_id, count(*) from public.gyste_story_polls
--     group by 1 having count(*) > 1;                       -- duplicadas
--   select count(*) from public.gyste_story_polls p
--     where not exists (select 1 from public.gyste_stories s
--                       where s.id = p.story_id);           -- huérfanas

-- ============================================================
-- 1. Regla de visibilidad de una historia (única fuente de verdad)
-- ============================================================
-- Réplica explícita de la regla de producción (stories_visible):
-- no caducada; autor siempre; audiencia 'members' = cualquier
-- miembro autenticado; audiencia 'mutual' = seguimiento mutuo con el
-- autor (gyste_follows en ambos sentidos); cualquier otra audiencia
-- (p. ej. 'only_me' o un valor desconocido) = solo el autor.
-- Y sin bloqueo bilateral con el autor (gyste_blocks en ambos
-- sentidos). SECURITY INVOKER (el comportamiento por defecto): las
-- lecturas internas respetan las RLS del que consulta, incluida la
-- de gyste_stories cuando se usa gyste_story_visible(uuid).
create or replace function public.gyste_story_visible_for(s public.gyste_stories, uid uuid)
returns boolean
language sql
stable
as $$
  select uid is not null
    and s.expires_at > now()
    and (
      s.user_id = uid
      or s.audience = 'members'
      or (
        s.audience = 'mutual'
        and exists (select 1 from public.gyste_follows f
                    where f.follower_id = s.user_id and f.followed_id = uid)
        and exists (select 1 from public.gyste_follows f
                    where f.follower_id = uid and f.followed_id = s.user_id)
      )
    )
    and not exists (
      select 1 from public.gyste_blocks b
      where (b.blocker_id = s.user_id and b.blocked_id = uid)
         or (b.blocker_id = uid and b.blocked_id = s.user_id)
    )
$$;

-- ¿Puede el usuario actual (auth.uid()) ver la historia indicada?
-- La subconsulta sobre gyste_stories pasa además por la RLS propia
-- de la tabla de historias: doble puerta, la de producción y esta.
create or replace function public.gyste_story_visible(p_story_id uuid)
returns boolean
language sql
stable
as $$
  select exists (
    select 1 from public.gyste_stories s
    where s.id = p_story_id
      and public.gyste_story_visible_for(s, auth.uid())
  )
$$;

revoke all on function public.gyste_story_visible_for(public.gyste_stories, uuid) from public, anon;
grant execute on function public.gyste_story_visible_for(public.gyste_stories, uuid) to authenticated;
revoke all on function public.gyste_story_visible(uuid) from public, anon;
grant execute on function public.gyste_story_visible(uuid) to authenticated;

-- ============================================================
-- 2. Tablas (definición completa si se crean de nuevas)
-- ============================================================
create table if not exists public.gyste_story_polls (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.gyste_stories(id) on delete cascade,
  question text not null check (char_length(question) between 1 and 300),
  options jsonb not null default '[]'::jsonb
    check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 4),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint gyste_story_polls_story_unique unique (story_id)
);

create table if not exists public.gyste_story_poll_votes (
  poll_id uuid not null references public.gyste_story_polls(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  option_index integer not null check (option_index >= 0),
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

create index if not exists gyste_story_poll_votes_poll_idx
  on public.gyste_story_poll_votes (poll_id);

-- ============================================================
-- 3. Si las tablas ya existían (v01 ejecutada): añadir lo que falta
-- ============================================================
-- 3a. FK polls.story_id -> gyste_stories(id) ON DELETE CASCADE.
do $$
begin
  if not exists (
    select 1 from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.gyste_story_polls'::regclass
      and c.contype = 'f' and a.attname = 'story_id'
  ) then
    alter table public.gyste_story_polls
      add constraint gyste_story_polls_story_fk
      foreign key (story_id) references public.gyste_stories(id) on delete cascade;
  end if;
end $$;

-- 3b. UNIQUE(story_id): una sola encuesta por historia.
do $$
begin
  if not exists (
    select 1 from pg_index i
    where i.indrelid = 'public.gyste_story_polls'::regclass
      and i.indisunique
      and (select array_agg(a.attname::text order by a.attname)
           from pg_attribute a
           where a.attrelid = i.indrelid and a.attnum = any (i.indkey)) = array['story_id']
  ) then
    alter table public.gyste_story_polls
      add constraint gyste_story_polls_story_unique unique (story_id);
  end if;
end $$;

-- 3c. CHECK de longitud de la pregunta.
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'gyste_story_polls_question_len'
                   and conrelid = 'public.gyste_story_polls'::regclass) then
    alter table public.gyste_story_polls
      add constraint gyste_story_polls_question_len
      check (char_length(question) between 1 and 300);
  end if;
end $$;

-- 3d. CHECK de forma de las opciones (array jsonb de 2..4).
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'gyste_story_polls_options_shape'
                   and conrelid = 'public.gyste_story_polls'::regclass) then
    alter table public.gyste_story_polls
      add constraint gyste_story_polls_options_shape
      check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 4);
  end if;
end $$;

-- 3e. CHECK option_index >= 0 en votos (el límite superior depende de
-- la encuesta: lo aplican la política y el disparador del punto 4).
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conname = 'gyste_story_poll_votes_option_nonneg'
                   and conrelid = 'public.gyste_story_poll_votes'::regclass) then
    alter table public.gyste_story_poll_votes
      add constraint gyste_story_poll_votes_option_nonneg
      check (option_index >= 0);
  end if;
end $$;

-- ============================================================
-- 4. Validación en el servidor (disparadores)
-- ============================================================
-- Contenido de las opciones: cada una debe ser texto de 1..80
-- caracteres (tras recortar) y no puede repetirse (sin distinguir
-- mayúsculas). Un CHECK no puede recorrer el array jsonb; esto sí.
create or replace function public.gyste_story_polls_validate()
returns trigger
language plpgsql
as $$
declare
  o jsonb;
  seen text[] := '{}';
  t text;
begin
  if char_length(btrim(new.question)) < 1 then
    raise exception 'La pregunta de la encuesta no puede estar vacía.';
  end if;
  for o in select value from jsonb_array_elements(new.options) loop
    if jsonb_typeof(o) <> 'string' then
      raise exception 'Las opciones de la encuesta deben ser texto.';
    end if;
    t := o #>> '{}';
    if char_length(btrim(t)) < 1 or char_length(t) > 80 then
      raise exception 'Cada opción debe tener entre 1 y 80 caracteres.';
    end if;
    if lower(btrim(t)) = any (seen) then
      raise exception 'Las opciones de la encuesta no pueden repetirse.';
    end if;
    seen := seen || lower(btrim(t));
  end loop;
  return new;
end;
$$;

drop trigger if exists gyste_story_polls_validate_trg on public.gyste_story_polls;
create trigger gyste_story_polls_validate_trg
  before insert or update on public.gyste_story_polls
  for each row execute function public.gyste_story_polls_validate();

-- Votos: option_index dentro del rango real de la encuesta, y un
-- voto nunca puede cambiar de encuesta ni de dueño vía UPDATE.
create or replace function public.gyste_story_poll_votes_guard()
returns trigger
language plpgsql
as $$
declare
  v_options jsonb;
begin
  if tg_op = 'UPDATE' and (new.poll_id <> old.poll_id or new.user_id <> old.user_id) then
    raise exception 'Un voto no puede cambiar de encuesta ni de votante.';
  end if;
  select options into v_options from public.gyste_story_polls where id = new.poll_id;
  if v_options is null then
    raise exception 'La encuesta del voto no existe.';
  end if;
  if new.option_index < 0 or new.option_index >= jsonb_array_length(v_options) then
    raise exception 'La opción del voto no existe en la encuesta.';
  end if;
  return new;
end;
$$;

drop trigger if exists gyste_story_poll_votes_guard_trg on public.gyste_story_poll_votes;
create trigger gyste_story_poll_votes_guard_trg
  before insert or update on public.gyste_story_poll_votes
  for each row execute function public.gyste_story_poll_votes_guard();

-- ============================================================
-- 5. RLS y políticas (sustituyen a TODAS las de la v01)
-- ============================================================
alter table public.gyste_story_polls enable row level security;
alter table public.gyste_story_poll_votes enable row level security;

-- Políticas de la v01 (las permisivas USING(true) incluidas):
drop policy if exists "gyste_story_polls_read" on public.gyste_story_polls;
drop policy if exists "gyste_story_poll_votes_read" on public.gyste_story_poll_votes;
drop policy if exists "gyste_story_polls_create_own" on public.gyste_story_polls;
drop policy if exists "gyste_story_poll_votes_own" on public.gyste_story_poll_votes;
drop policy if exists "gyste_story_poll_votes_update_own" on public.gyste_story_poll_votes;
-- Políticas de esta versión (por si se re-ejecuta):
drop policy if exists "gyste_story_polls_select_visible" on public.gyste_story_polls;
drop policy if exists "gyste_story_polls_insert_own_story" on public.gyste_story_polls;
drop policy if exists "gyste_story_poll_votes_select_own" on public.gyste_story_poll_votes;
drop policy if exists "gyste_story_poll_votes_insert_visible" on public.gyste_story_poll_votes;
drop policy if exists "gyste_story_poll_votes_update_own_visible" on public.gyste_story_poll_votes;

-- Leer una encuesta: solo si su historia es visible para quien lee.
create policy "gyste_story_polls_select_visible" on public.gyste_story_polls
  for select to authenticated
  using (public.gyste_story_visible(story_id));

-- Crear una encuesta: solo el autor de la historia, solo sobre su
-- propia historia y solo mientras no haya caducado.
create policy "gyste_story_polls_insert_own_story" on public.gyste_story_polls
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and exists (
      select 1 from public.gyste_stories s
      where s.id = story_id
        and s.user_id = auth.uid()
        and s.expires_at > now()
    )
  );

-- Sin políticas UPDATE/DELETE sobre encuestas: una vez creada no se
-- modifica; desaparece por cascada al borrarse la historia.

-- Leer votos: SOLO los propios. La identidad de los demás votantes
-- no se expone; los agregados salen de la vista del punto 6.
create policy "gyste_story_poll_votes_select_own" on public.gyste_story_poll_votes
  for select to authenticated
  using (user_id = auth.uid());

-- Votar: solo el voto propio, solo si la historia de la encuesta es
-- visible para el votante y solo con una opción que exista.
create policy "gyste_story_poll_votes_insert_visible" on public.gyste_story_poll_votes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.gyste_story_polls p
      where p.id = poll_id
        and public.gyste_story_visible(p.story_id)
        and option_index >= 0
        and option_index < jsonb_array_length(p.options)
    )
  );

-- Cambiar el propio voto: solo el propio, solo mientras la historia
-- sigue visible para el votante y solo a una opción que exista.
create policy "gyste_story_poll_votes_update_own_visible" on public.gyste_story_poll_votes
  for update to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.gyste_story_polls p
      where p.id = poll_id
        and public.gyste_story_visible(p.story_id)
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.gyste_story_polls p
      where p.id = poll_id
        and public.gyste_story_visible(p.story_id)
        and option_index >= 0
        and option_index < jsonb_array_length(p.options)
    )
  );

-- Sin política DELETE sobre votos: un voto no se borra (se cambia);
-- desaparece por cascada al borrarse la encuesta o la historia.

-- ============================================================
-- 6. Resultados agregados sin exponer identidades
-- ============================================================
-- Vista de conteos: poll_id, option_index, nº de votos. NO contiene
-- user_id. Se ejecuta como su dueño (postgres) y por tanto salta las
-- RLS de las tablas: su ÚNICA puerta por usuario es la condición
-- gyste_story_visible_for(s, auth.uid()) del WHERE, que reproduce la
-- visibilidad de la historia para quien consulta. Si la historia no
-- es visible para ti, su encuesta no aparece ni en agregado.
create or replace view public.gyste_story_poll_counts as
select v.poll_id as poll_id,
       v.option_index as option_index,
       count(*)::bigint as votes
from public.gyste_story_poll_votes v
join public.gyste_story_polls p on p.id = v.poll_id
join public.gyste_stories s on s.id = p.story_id
where public.gyste_story_visible_for(s, auth.uid())
group by v.poll_id, v.option_index;

revoke all on public.gyste_story_poll_counts from public, anon;
grant select on public.gyste_story_poll_counts to authenticated;

-- ============================================================
-- 7. Publicación conjunta historia + encuesta (RPC atómico)
-- ============================================================
-- SECURITY INVOKER: se ejecuta con los permisos y las RLS del autor
-- (la inserción de la historia pasa por la misma política que usa hoy
-- el cliente, y la de la encuesta por la del punto 5). Historia y
-- encuesta se insertan en la MISMA transacción: si la encuesta no
-- valida, no queda historia huérfana; si la conexión se corta, el
-- cliente puede reintentar con el mismo p_id sin duplicar (si ya se
-- había confirmado, el RPC lo detecta y solo asegura la encuesta).
-- La subida del medio NO forma parte del RPC: el cliente la hace
-- antes, como hoy, y conserva su limpieza si la publicación falla.
create or replace function public.gyste_publish_story_with_poll(
  p_id uuid,
  p_content text,
  p_audience text,
  p_media_path text,
  p_media_type text,
  p_question text,
  p_options jsonb
)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
begin
  if v_uid is null then
    raise exception 'Se requiere sesión para publicar.';
  end if;

  select user_id into v_owner from public.gyste_stories where id = p_id;
  if found then
    if v_owner <> v_uid then
      raise exception 'El id de historia ya pertenece a otro usuario.';
    end if;
    -- Reintento idempotente de una publicación ya confirmada:
    -- asegurar la encuesta y terminar sin duplicar la historia.
    insert into public.gyste_story_polls (story_id, question, options, created_by)
    values (p_id, p_question, p_options, v_uid)
    on conflict (story_id) do nothing;
    return p_id;
  end if;

  insert into public.gyste_stories (id, user_id, content, audience, media_path, media_type)
  values (p_id, v_uid, coalesce(p_content, ''), p_audience, p_media_path, p_media_type);

  insert into public.gyste_story_polls (story_id, question, options, created_by)
  values (p_id, p_question, p_options, v_uid)
  on conflict (story_id) do nothing;

  return p_id;
end;
$$;

revoke all on function public.gyste_publish_story_with_poll(uuid, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.gyste_publish_story_with_poll(uuid, text, text, text, text, text, jsonb) to authenticated;

-- ============================================================
-- 8. Comprobación final (ejecutar a mano tras aplicar)
-- ============================================================
-- Ninguna política de estas tablas debe ser permisiva:
--   select polname, polcmd,
--          pg_get_expr(polqual, polrelid) as using_expr,
--          pg_get_expr(polwithcheck, polrelid) as check_expr
--   from pg_policy
--   where polrelid in ('public.gyste_story_polls'::regclass,
--                      'public.gyste_story_poll_votes'::regclass)
--   order by polrelid::regclass::text, polname;
-- Deben aparecer exactamente las 5 políticas del punto 5 y ninguna
-- con using_expr = 'true'.
