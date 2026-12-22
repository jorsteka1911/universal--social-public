-- GYSTE r208 · Registro de pruebas de moderación (solo AÑADE; no cambia ni borra nada existente).
-- Cada denuncia recibida, cada cambio de estado de una denuncia y cada publicación ocultada o restaurada
-- queda anotada automáticamente, con una copia de la publicación en ese momento (la prueba) y una
-- huella SHA-256 encadenada con la anotación anterior: si alguien cambiara o borrara una línea,
-- la verificación lo detecta. Nadie puede editar ni borrar el registro (ni siquiera los moderadores).
-- Sin ninguna sentencia DROP: todo es CREATE ... IF NOT EXISTS / OR REPLACE sobre objetos nuevos.
-- Reversión: 20261222_r208_registro_pruebas.down.sql (quita los disparadores; conserva el registro).

create table if not exists public.gyste_moderation_log (
  seq bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  action text not null,
  target_type text not null,
  target_id uuid,
  report_id uuid,
  detail jsonb not null default '{}'::jsonb,
  evidence jsonb,
  prev_hash text not null,
  hash text not null unique
);
alter table public.gyste_moderation_log enable row level security;
revoke all on public.gyste_moderation_log from anon, authenticated;
grant select on public.gyste_moderation_log to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='gyste_moderation_log' and policyname='modlog_moderator_read') then
    create policy modlog_moderator_read on public.gyste_moderation_log for select to authenticated
      using ((select gyste_private.is_moderator()));
  end if;
end $$;

-- Huella de una línea (la misma fórmula la usa la verificación).
create or replace function gyste_private.modlog_hash(p_prev text, p_at timestamptz, p_actor uuid, p_action text,
  p_type text, p_target uuid, p_report uuid, p_detail jsonb, p_evidence jsonb)
returns text language sql immutable set search_path to ''
as $$ select encode(extensions.digest(
  concat_ws('|', p_prev, to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    coalesce(p_actor::text,'-'), p_action, p_type, coalesce(p_target::text,'-'), coalesce(p_report::text,'-'),
    p_detail::text, coalesce(p_evidence::text,'-')), 'sha256'), 'hex') $$;

-- Única forma de escribir: añade una línea al final de la cadena.
create or replace function gyste_private.modlog_append(p_action text, p_type text, p_target uuid, p_report uuid,
  p_detail jsonb, p_evidence jsonb)
returns void language plpgsql security definer set search_path to ''
as $$
declare v_prev text; v_at timestamptz := clock_timestamp(); v_actor uuid := auth.uid();
begin
  perform pg_advisory_xact_lock(hashtext('gyste_moderation_log'));
  select l.hash into v_prev from public.gyste_moderation_log l order by l.seq desc limit 1;
  v_prev := coalesce(v_prev, 'GYSTE-INICIO');
  insert into public.gyste_moderation_log(at, actor_id, action, target_type, target_id, report_id, detail, evidence, prev_hash, hash)
  values (v_at, v_actor, p_action, p_type, p_target, p_report, coalesce(p_detail,'{}'::jsonb), p_evidence, v_prev,
          gyste_private.modlog_hash(v_prev, v_at, v_actor, p_action, p_type, p_target, p_report, coalesce(p_detail,'{}'::jsonb), p_evidence));
end $$;
revoke all on function gyste_private.modlog_append(text,text,uuid,uuid,jsonb,jsonb) from public, anon, authenticated;

-- Copia de la publicación en el momento (prueba).
create or replace function gyste_private.modlog_post_snapshot(p_post uuid)
returns jsonb language sql stable security definer set search_path to ''
as $$ select jsonb_build_object('post_id', p.id, 'author_id', p.user_id, 'content', p.content, 'media_type', p.media_type,
  'media_path', p.media_path, 'audience', p.audience, 'created_at', p.created_at)
  from public.posts p where p.id = p_post $$;
revoke all on function gyste_private.modlog_post_snapshot(uuid) from public, anon, authenticated;

-- El registro no se puede modificar ni borrar.
create or replace function gyste_private.modlog_immutable() returns trigger language plpgsql set search_path to ''
as $$ begin raise exception 'El registro de pruebas de GYSTE no se puede modificar ni borrar'; end $$;
create or replace trigger gyste_modlog_no_update before update or delete on public.gyste_moderation_log
  for each row execute function gyste_private.modlog_immutable();
create or replace trigger gyste_modlog_no_truncate before truncate on public.gyste_moderation_log
  for each statement execute function gyste_private.modlog_immutable();

-- Disparadores: denuncias.
create or replace function gyste_private.modlog_on_report() returns trigger language plpgsql security definer set search_path to ''
as $$ begin
  if tg_op = 'INSERT' then
    perform gyste_private.modlog_append('denuncia_recibida', 'post', new.post_id, new.id,
      jsonb_build_object('motivo', new.reason, 'detalles', new.details, 'denunciante_id', new.reporter_id),
      gyste_private.modlog_post_snapshot(new.post_id));
  elsif new.status is distinct from old.status then
    perform gyste_private.modlog_append('denuncia_' || coalesce(new.status,'sin_estado'), 'post', new.post_id, new.id,
      jsonb_build_object('estado_anterior', old.status, 'estado_nuevo', new.status, 'motivo', new.reason),
      gyste_private.modlog_post_snapshot(new.post_id));
  end if;
  return null;
end $$;
create or replace trigger gyste_modlog_reports after insert or update of status on public.gyste_reports
  for each row execute function gyste_private.modlog_on_report();

-- Disparadores: publicaciones ocultadas / restauradas.
create or replace function gyste_private.modlog_on_hidden() returns trigger language plpgsql security definer set search_path to ''
as $$ begin
  if tg_op = 'INSERT' then
    perform gyste_private.modlog_append('publicacion_ocultada', 'post', new.post_id, null,
      jsonb_build_object('ocultada_por', new.hidden_by), gyste_private.modlog_post_snapshot(new.post_id));
  else
    perform gyste_private.modlog_append(case when auth.uid() is null then 'ocultacion_retirada_por_sistema' else 'publicacion_restaurada' end,
      'post', old.post_id, null, jsonb_build_object('ocultada_por', old.hidden_by, 'ocultada_el', old.created_at),
      gyste_private.modlog_post_snapshot(old.post_id));
  end if;
  return null;
end $$;
create or replace trigger gyste_modlog_hidden after insert or delete on public.gyste_hidden_posts
  for each row execute function gyste_private.modlog_on_hidden();

-- Verificación (solo moderadores): recalcula toda la cadena.
create or replace function public.gyste_moderation_log_verify_v1()
returns jsonb language plpgsql stable security definer set search_path to ''
as $$
declare r record; v_prev text := 'GYSTE-INICIO'; n bigint := 0;
begin
  if not gyste_private.is_moderator() then raise exception 'forbidden' using errcode = '42501'; end if;
  for r in select * from public.gyste_moderation_log order by seq loop
    n := n + 1;
    if r.prev_hash <> v_prev or r.hash <> gyste_private.modlog_hash(r.prev_hash, r.at, r.actor_id, r.action, r.target_type,
         r.target_id, r.report_id, r.detail, r.evidence) then
      return jsonb_build_object('ok', false, 'lineas', n, 'rota_en', r.seq);
    end if;
    v_prev := r.hash;
  end loop;
  return jsonb_build_object('ok', true, 'lineas', n, 'ultima_huella', v_prev, 'comprobado', now());
end $$;
revoke all on function public.gyste_moderation_log_verify_v1() from public, anon;
grant execute on function public.gyste_moderation_log_verify_v1() to authenticated;
