-- gyste-story-polls-v03.sql — Encuestas en historias.
-- Autoría: Muse (2026-12-09). Paquete gyste-fix-polls-r105.
--
-- SUSTITUYE por completo a gyste-story-polls-v02.sql (paquete r104),
-- que a su vez sustituía a la v01 (paquete r102). Estado confirmado
-- por ChatGPT: ni la v01 ni la v02 se han ejecutado en producción ni
-- en la rama de pruebas, así que en la práctica ESTE es el archivo
-- de instalación: ejecútalo a él, no a los anteriores. Aun así, el
-- archivo es idempotente y seguro si la v02 se hubiera ejecutado en
-- algún entorno: crea lo que falte y reemplaza funciones, vista,
-- RPC y TODAS las políticas. No borra filas.
--
-- Qué corrige esta versión (correcciones quirúrgicas de ChatGPT,
-- un error = una corrección = un commit):
--   ERROR 009 (crítica): la autorización de los conteos ya no
--     reproduce las reglas de visibilidad con un predicado propio
--     que leía gyste_blocks/gyste_follows como SECURITY INVOKER
--     (un usuario solo puede ver los bloqueos que él mismo puso:
--     la dirección «el autor me bloqueó a mí» era invisible y la
--     vista de conteos podía servir resultados prohibidos). Ahora
--     la regla delega en las funciones de autorización que ya
--     existen en el servidor: can_contact y audience_allowed
--     (ver la SUPOSICIÓN A CONFIRMAR del punto 1).
--   ERROR 010: la política de lectura del voto propio exige ahora
--     además que la historia de la encuesta siga visible para el
--     votante (antes bastaba ser el dueño del voto: el voto de una
--     historia ya no disponible seguía siendo consultable).
--   ERROR 013: el RPC de publicación conjunta ya no hace «comprobar
--     si existe y después insertar» (dos solicitudes simultáneas
--     competían) ni devuelve éxito si un id se reutiliza con datos
--     diferentes: inserta con ON CONFLICT DO NOTHING y, si el id ya
--     existía, verifica que autor y contenido coinciden exactamente
--     con el reintento; si no coinciden, error explícito.
--
-- Se conserva todo lo demás de la v02: visibilidad ligada a la
-- historia madre (no caducada y visible para quien consulta), una
-- encuesta por historia (UNIQUE story_id), solo el autor crea la
-- encuesta de su historia, validación en el servidor (pregunta
-- 1..300, opciones 2..4 de 1..80 sin repetir, voto en rango,
-- inmutabilidad de poll_id/user_id), votos legibles solo por su
-- autor, conteos agregados sin user_id, caducidad con la historia,
-- borrado en cascada y RPC de publicación conjunta idempotente.
-- No se toca ninguna política general de historias, perfiles ni
-- bloqueos: solo las de las dos tablas de encuestas y esta vista.
--
-- COMPROBACIONES PREVIAS (solo si la v01 se ejecutó alguna vez;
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
-- ERROR 009: esta función ya NO reproduce la regla de producción
-- (stories_visible) leyendo gyste_blocks/gyste_follows por su
-- cuenta. Como SECURITY INVOKER, esas lecturas pasan por la RLS de
-- quien consulta, y ChatGPT ha confirmado en Supabase que un usuario
-- solo puede consultar los bloqueos que él mismo estableció: la
-- dirección «el autor me bloqueó a mí» quedaba invisible y una
-- historia prohibida podía contar como visible. La función delega
-- ahora en las funciones de autorización que ya existen en el
-- servidor (las que encarnan stories_visible): can_contact decide
-- el contacto sin bloqueo bilateral con el autor y
-- audience_allowed decide si la audiencia de la historia admite a
-- quien consulta. Aquí solo se comprueban la caducidad y la autoría,
-- que son datos de la propia fila. El parámetro uid debe ser el de
-- la sesión (auth.uid()): las funciones del servidor evalúan para
-- auth.uid(), así que cualquier otro uid devuelve false.
--
-- ============================================================
-- SUPOSICIÓN A CONFIRMAR (protocolo, fase 2) — LEER ANTES DE EJECUTAR
-- ============================================================
-- Las firmas exactas de can_contact y audience_allowed NO aparecen
-- en el repositorio (búsqueda de código sobre main y lectura de la
-- rama acumulativa de ChatGPT, 2026-12-09: lo único presente es
-- gyste_private.can_message(uuid) en
-- docs/gyste-call-v1-authorization.sql, con grant execute a
-- authenticated). Por analogía con can_message se ASUME:
--   gyste_private.can_contact(p_other uuid) returns boolean
--     -- ¿puede auth.uid() contactar con ese usuario (sin bloqueo
--     -- bilateral)? Evaluado en el servidor.
--   gyste_private.audience_allowed(p_audience text, p_author uuid)
--     returns boolean
--     -- ¿la audiencia indicada de una historia de p_author admite
--     -- a auth.uid() como lector (members / mutual / only_me)?
-- Si las firmas reales difieren (esquema, orden de parámetros o un
-- parámetro de lector explícito), SOLO cambia el cuerpo de esta
-- función: ninguna política, ni la vista, ni el RPC llaman a esas
-- funciones directamente. También debe existir grant execute sobre
-- ambas para el rol authenticated (como ya ocurre con can_message);
-- si no existiera, lo concede ChatGPT: este archivo no lo concede
-- porque no puede adivinar la firma.
create or replace function public.gyste_story_visible_for(s public.gyste_stories, uid uuid)
returns boolean
language sql
stable
as $$
  select uid is not null
    and uid = auth.uid()
    and s.expires_at > now()
    and (
      s.user_id = uid
      or (
        gyste_private.can_contact(s.user_id)
        and gyste_private.audience_allowed(s.audience, s.user_id)
      )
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
-- ERROR 010: además de ser el dueño del voto, la historia de la
-- encuesta debe seguir visible para el votante (la misma regla del
-- punto 1, vía gyste_story_visible): si la historia caducó, pasó a
-- ser privada o apareció un bloqueo, el voto propio también deja
-- de poder consultarse. Es el ÚNICO cambio de esta política.
create policy "gyste_story_poll_votes_select_own" on public.gyste_story_poll_votes
  for select to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.gyste_story_polls p
      where p.id = poll_id
        and public.gyste_story_visible(p.story_id)
    )
  );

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
-- RLS de las tablas al agregar (inevitable: la RLS de votos solo
-- deja leer los propios, y agregar exige leerlos todos; una vista
-- security_invoker contaría solo el voto de quien consulta). Su
-- ÚNICA puerta por usuario es la condición
-- gyste_story_visible_for(s, auth.uid()) del WHERE, que desde esta
-- v03 (error 009) ya NO reproduce la regla de visibilidad con un
-- predicado propio: delega en las funciones de autorización del
-- servidor (can_contact + audience_allowed). Si la historia no es
-- visible para ti, su encuesta no aparece ni en agregado.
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
-- cliente puede reintentar con el mismo p_id sin duplicar.
-- ERROR 013: el reintento ya no es «buscar si existe y luego
-- insertar» (la v02): las dos inserciones son atómicas con
-- ON CONFLICT DO NOTHING, y cuando el id ya existía se verifica que
-- el autor y TODO el contenido (historia y encuesta) coinciden con
-- lo que se está reintentando. Un id reutilizado con datos
-- diferentes produce un error explícito, nunca un éxito.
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
  v_new uuid;
  v_story public.gyste_stories%rowtype;
  v_poll_question text;
  v_poll_options jsonb;
begin
  if v_uid is null then
    raise exception 'Se requiere sesión para publicar.';
  end if;

  -- Inserción ATÓMICA de la historia: solo una solicitud inserta;
  -- las demás (reintentos o simultáneas) lo detectan por el
  -- RETURNING vacío y pasan a verificar, sin ventana de carrera.
  insert into public.gyste_stories (id, user_id, content, audience, media_path, media_type)
  values (p_id, v_uid, coalesce(p_content, ''), p_audience, p_media_path, p_media_type)
  on conflict (id) do nothing
  returning id into v_new;

  if v_new is null then
    -- El id ya existía: el reintento solo es válido si la historia
    -- es del mismo autor y con exactamente los mismos datos.
    select * into v_story from public.gyste_stories where id = p_id;
    if not found then
      -- Existe (el índice único lo acaba de decir) pero no es
      -- visible para quien llama: no es suya.
      raise exception 'El id de historia ya pertenece a otro usuario.';
    end if;
    if v_story.user_id <> v_uid then
      raise exception 'El id de historia ya pertenece a otro usuario.';
    end if;
    if v_story.content is distinct from coalesce(p_content, '')
       or v_story.audience is distinct from p_audience
       or v_story.media_path is distinct from p_media_path
       or v_story.media_type is distinct from p_media_type then
      raise exception 'El id de historia ya existe con datos diferentes.';
    end if;
  end if;

  -- La encuesta, con la misma regla: inserción atómica y, si ya
  -- existía, su contenido debe coincidir con el del reintento.
  insert into public.gyste_story_polls (story_id, question, options, created_by)
  values (p_id, p_question, p_options, v_uid)
  on conflict (story_id) do nothing
  returning id into v_new;

  if v_new is null then
    select question, options into v_poll_question, v_poll_options
    from public.gyste_story_polls where story_id = p_id;
    if not found then
      raise exception 'La historia ya tiene una encuesta diferente.';
    end if;
    if v_poll_question is distinct from p_question
       or v_poll_options is distinct from p_options then
      raise exception 'La historia ya tiene una encuesta diferente.';
    end if;
  end if;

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
