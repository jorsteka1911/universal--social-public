-- Réplica aislada de los objetos de producción que toca la migración 20261218230000.
-- Tablas, restricciones, disparadores y funciones copiados de producción (consultas de solo lectura, 18-12-2026).
-- auth.uid() imita a Supabase; gyste_private.can_contact / audience_allowed son stubs que devuelven true.
create extension if not exists pgcrypto;
create schema auth; create schema gyste_private; create schema extensions;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create function gyste_private.can_contact(uuid) returns boolean language sql stable as $$ select true $$;
create function gyste_private.audience_allowed(uuid,uuid,text) returns boolean language sql stable as $$ select true $$;

create table public.gyste_call_invites(notification_id uuid primary key, call_id uuid, caller_id uuid, recipient_id uuid, video boolean default false, status text default 'pending' check (status = any (array['pending','accepted','rejected','expired','cancelled'])), expires_at timestamptz, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.gyste_push_rate_limits(sender_id uuid primary key, window_start timestamptz default now(), count integer default 1, updated_at timestamptz default now());
create table public.gyste_stories(id uuid primary key default gen_random_uuid(), user_id uuid, content text default '', audience text default 'mutual' check (audience = any (array['members','mutual','only_me'])), media_path text, media_type text, created_at timestamptz default now(), expires_at timestamptz default (now() + '24:00:00'::interval),
 check ((char_length(btrim(content)) > 0) or (media_path is not null)), check (expires_at = (created_at + '24:00:00'::interval)), check (char_length(content) <= 1000));
create table public.gyste_story_polls(id uuid primary key default gen_random_uuid(), story_id uuid unique, question text check ((char_length(question) >= 1) and (char_length(question) <= 300)), options jsonb default '[]' check ((jsonb_typeof(options) = 'array') and ((jsonb_array_length(options) >= 2) and (jsonb_array_length(options) <= 4))), created_by uuid default auth.uid(), created_at timestamptz default now());
create table public.gyste_story_poll_votes(poll_id uuid, user_id uuid default auth.uid(), option_index integer check (option_index >= 0), created_at timestamptz default now(), primary key(poll_id,user_id));

-- tablas con claves foráneas sin índice (solo las columnas necesarias)
create table gyste_private.push_jobs_v2(id bigserial primary key, notice_id uuid);
create table public.gyste_comments(id bigserial primary key, user_id uuid);
create table public.gyste_follows(id bigserial primary key, followed_id uuid);
create table public.gyste_hidden_posts(id bigserial primary key, hidden_by uuid);
create table public.gyste_messages(id bigserial primary key, recipient_id uuid);
create table public.gyste_notifications(id bigserial primary key, actor_id uuid, comment_id uuid, post_id uuid);
create table public.gyste_post_audience(id bigserial primary key, owner_id uuid);
create table public.gyste_spaces(id bigserial primary key, owner_id uuid);
create table public.photo_reactions(id bigserial primary key, user_id uuid);
create table public.reactions(id bigserial primary key, user_id uuid);
create table public.gyste_push_subscriptions(id bigserial primary key, user_id uuid, endpoint text, device_id text, unique(user_id,endpoint));
create unique index gyste_push_endpoint_unique_v2 on public.gyste_push_subscriptions using btree (endpoint);
create unique index gyste_push_subscriptions_user_device_uidx on public.gyste_push_subscriptions using btree (user_id, device_id);
create index gyste_push_subscriptions_user_id_idx on public.gyste_push_subscriptions using btree (user_id);
create index gyste_push_subscriptions_user_idx on public.gyste_push_subscriptions using btree (user_id);

-- ===== funciones de producción (pg_get_functiondef, literal) =====
CREATE OR REPLACE FUNCTION public.gyste_call_invites_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  if new.call_id is distinct from old.call_id
     or new.caller_id is distinct from old.caller_id
     or new.recipient_id is distinct from old.recipient_id
     or new.notification_id is distinct from old.notification_id
     or new.expires_at is distinct from old.expires_at then
    raise exception 'gyste_call_invites: campos de identidad inmutables';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'gyste_call_invites: la invitación ya no está pendiente';
    end if;
    if new.status = 'cancelled' then
      if auth.uid() is distinct from old.caller_id then
        raise exception 'gyste_call_invites: solo quien llama puede cancelar';
      end if;
    elsif new.status in ('accepted','rejected') then
      if auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo el destinatario puede aceptar o rechazar';
      end if;
      if new.status = 'accepted' and old.expires_at <= now() then
        raise exception 'gyste_call_invites: invitación caducada, no se puede aceptar';
      end if;
    elsif new.status = 'expired' then
      if auth.uid() is distinct from old.caller_id
         and auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo una de las partes puede asentar la caducidad';
      end if;
      if old.expires_at > now() then
        raise exception 'gyste_call_invites: la invitación aún no ha caducado';
      end if;
    else
      raise exception 'gyste_call_invites: transición no permitida';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.gyste_publish_story_with_poll(p_id uuid, p_content text, p_audience text, p_media_path text, p_media_type text, p_question text, p_options jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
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
  insert into public.gyste_stories (id, user_id, content, audience, media_path, media_type)
  values (p_id, v_uid, coalesce(p_content, ''), p_audience, p_media_path, p_media_type)
  on conflict (id) do nothing
  returning id into v_new;
  if v_new is null then
    select * into v_story from public.gyste_stories where id = p_id;
    if not found then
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
$function$;

CREATE OR REPLACE FUNCTION public.gyste_push_rate_limit_check(p_sender_id uuid, p_limit integer)
 RETURNS boolean
 LANGUAGE plpgsql
AS $function$
declare
  v_count int;
begin
  insert into public.gyste_push_rate_limits (sender_id, window_start, count)
  values (p_sender_id, now(), 1)
  on conflict (sender_id) do update
    set window_start = case
        when gyste_push_rate_limits.window_start < now() - interval '1 hour'
        then now()
        else gyste_push_rate_limits.window_start
      end,
      count = case
        when gyste_push_rate_limits.window_start < now() - interval '1 hour'
        then 1
        else gyste_push_rate_limits.count + 1
      end,
      updated_at = now()
  returning count into v_count;
  return v_count <= p_limit;
end;
$function$;

CREATE OR REPLACE FUNCTION public.gyste_story_poll_votes_guard()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.gyste_story_polls_validate()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.gyste_story_visible_for(s gyste_stories, uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  select uid is not null
    and uid = auth.uid()
    and s.expires_at > now()
    and gyste_private.can_contact(s.user_id)
    and (
      s.user_id = uid
      or s.audience = 'members'::text
      or (s.audience = 'mutual'::text
          and gyste_private.audience_allowed(s.id, s.user_id, 'friends'::text))
    )
$function$;

CREATE OR REPLACE FUNCTION public.gyste_story_visible(p_story_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
AS $function$
  select exists (
    select 1 from public.gyste_stories s
    where s.id = p_story_id
      and public.gyste_story_visible_for(s, auth.uid())
  )
$function$;

create trigger gyste_story_polls_validate_trg before insert or update on public.gyste_story_polls for each row execute function gyste_story_polls_validate();
create trigger gyste_story_poll_votes_guard_trg before insert or update on public.gyste_story_poll_votes for each row execute function gyste_story_poll_votes_guard();
create trigger gyste_call_invites_guard_trg before update on public.gyste_call_invites for each row execute function gyste_call_invites_guard();

-- datos sintéticos (≈ tamaño real de producción: 163 notificaciones, 97 invitaciones…)
insert into public.gyste_notifications(actor_id,comment_id,post_id) select gen_random_uuid(),gen_random_uuid(),gen_random_uuid() from generate_series(1,200);
insert into public.gyste_messages(recipient_id) select gen_random_uuid() from generate_series(1,50);
insert into public.gyste_follows(followed_id) select gen_random_uuid() from generate_series(1,20);
insert into public.reactions(user_id) select gen_random_uuid() from generate_series(1,40);
insert into public.gyste_push_subscriptions(user_id,endpoint,device_id) select gen_random_uuid(),'https://push.test/'||g,'d'||g from generate_series(1,5) g;
