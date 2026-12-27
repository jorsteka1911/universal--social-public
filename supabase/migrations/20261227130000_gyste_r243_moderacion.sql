-- GYSTE r243 · Moderación: filtro, revisión de cuentas nuevas, denuncias de comentarios/historias/perfiles, suspensión con motivo y reclamación.
-- Nada se oculta en secreto: la persona afectada ve siempre el estado y el motivo (art. 17 del Reglamento (UE) 2022/2065).
-- Los mensajes privados no los lee nadie: solo se rechazan automáticamente las amenazas y no se guarda su texto.

create table gyste_private.mod_terms(
  id bigint generated always as identity primary key,
  category text not null check (category in ('amenaza','odio','insulto','injuria')),
  pattern text not null unique,
  active boolean not null default true);
create table gyste_private.member_state(
  user_id uuid primary key references auth.users(id) on delete cascade,
  state text not null check (state in ('aprobado','suspendido')),
  reason text not null default '' check (char_length(reason) <= 500),
  decided_by uuid, decided_at timestamptz not null default now());
create table gyste_private.held(
  kind text not null check (kind in ('post','comment','story')),
  item_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  content text not null default '',
  cause text not null check (cause in ('cuenta_nueva','posible_injuria','denuncias')),
  status text not null default 'pendiente' check (status in ('pendiente','aprobado','rechazado')),
  note text not null default '',
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid,
  primary key (kind, item_id));
create index held_user_idx on gyste_private.held(user_id, created_at desc);
create index held_pending_idx on gyste_private.held(created_at) where status = 'pendiente';
create table gyste_private.content_reports(
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('comment','story','profile')),
  target_id uuid not null,
  target_user uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('bullying','sexual','violence','spam','privacy','other')),
  details text not null default '' check (char_length(details) <= 500),
  snapshot text not null default '',
  status text not null default 'pending' check (status in ('pending','resolved')),
  created_at timestamptz not null default now(),
  unique (reporter_id, kind, target_id));
create index content_reports_target_user_idx on gyste_private.content_reports(target_user);
create table gyste_private.appeals(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 5 and 1000),
  status text not null default 'pending' check (status in ('pending','resolved')),
  created_at timestamptz not null default now());
create unique index appeals_one_pending on gyste_private.appeals(user_id) where status = 'pending';
alter table gyste_private.mod_terms enable row level security;
alter table gyste_private.member_state enable row level security;
alter table gyste_private.held enable row level security;
alter table gyste_private.content_reports enable row level security;
alter table gyste_private.appeals enable row level security;
revoke all on gyste_private.mod_terms, gyste_private.member_state, gyste_private.held, gyste_private.content_reports, gyste_private.appeals from public, anon, authenticated;

-- Las cuentas que ya estaban quedan aprobadas.
insert into gyste_private.member_state(user_id, state, reason) select id, 'aprobado', 'Cuenta anterior a la revisión' from auth.users;

insert into gyste_private.mod_terms(category, pattern) values
 ('amenaza','\m(te|os|la|lo|le) (voy|vamos|van) a (matar|reventar|partir la (cara|boca|cabeza)|quemar|apunalar|degollar|rajar)'),
 ('amenaza','\m(voy|vamos) a (matarte|matarlo|matarla|reventarte|quemarte|apunalarte|partirte la (cara|boca|cabeza))'),
 ('amenaza','\m(se donde vives|vas a morir|mereces morir|ojala te mueras|ojala te maten|matate|suicidate)\M'),
 ('odio','\m(negr[oa]s?|mor[oa]s?|gitan[oa]s?|judi[oa]s?|chin[oa]s?|cuban[oa]s?|rus[oa]s?|inmigrantes?) (de mierda|asqueros[oa]s?|apestos[oa]s?)'),
 ('odio','\m(sudacas?|maricon(es|azo)?|bolleras? de mierda|travelos?|subnormal(es)?|mongolic[oa]s?|retrasad[oa]s? mental(es)?)\M'),
 ('insulto','\mhij[oa]s? de (la gran )?(put[ai]|perra)|\mhijoputa|\mhdp\M'),
 ('insulto','\m(gilipollas|comemierdas?|mamaguev[oa]s?|malnacid[oa]s?|cabron(a|es|azo)?|zorra asquerosa|pedazo de mierda|puta de mierda|put[oa] (asqueros[oa]|barat[oa]))\M'),
 ('insulto','\m(eres|es) una? (puta|zorra|perra|guarra|mierda|escoria|cerd[oa]|rata)\M'),
 ('injuria','\m(eres|es|son|sois|siendo) (solo |simplemente |todo )?(un|una|unos|unas)?( gran| pobre| autentic[oa]| verdader[oa]| perfect[oa])? ?(estafador(a|es)?|ladron(a|es)?|farsantes?|charlatan(a|es)?|embuster[oa]s?|mentiros[oa]s?|impostor(a|es)?|sinverguenzas?|delincuentes?|ignorantes?|analfabet[oa]s?|inutil(es)?|idiotas?|imbecil(es)?|estupid[oa]s?|tont[oa]s?|payas[oa]s?|ridicul[oa]s?|fracasad[oa]s?|mediocres?|parasit[oa]s?|don nadie|muert[oa]s? de hambre|fraude|basura|verguenza)\M'),
 ('injuria','\m(menud[oa]|vaya|valiente|pedazo de|so|que) (estafador(a)?|ladron(a)?|farsante|charlatan(a)?|sinverguenza|ignorante|inutil|idiota|imbecil|estupid[oa]|payas[oa]|fracasad[oa]|mediocre)\M'),
 ('injuria','\m(das|dais|da) (pena|asco|lastima|verguenza ajena)\M|\mno vales (nada|para nada)\M|\mno sirves para nada\M|\mno tienes (cerebro|cultura|educacion|verguenza|dignidad)\M'),
 ('injuria','\m(esta|la) (red|red social|aplicacion|app|pagina)( social)? es (un|una)? ?(estafa|timo|fraude|robo|mierda|basura)\M|\m(os|te|nos) (estafa|roba|enga[nñ]a)n? (a todos|el dinero|los datos)'),
 ('injuria','\m(limitacion|pobreza|miseria|escasez) (intelectual|mental|cultural)\M|\mcoeficiente intelectual (de|bajo|nulo)|\mpseudo ?(intelectual|empresari[oa]|creador(a)?)\M|\mde medio pelo\M|\mde poca monta\M|\mse cree (alguien|importante|empresari[oa])\M'),
 ('injuria','\m(puta|puto|zorra|escoria|gentuza|chusma)\M');

create function gyste_private.mod_normalize(p text) returns text language sql immutable set search_path to '' as $$
  select regexp_replace(regexp_replace(regexp_replace(
    translate(lower(coalesce(p,'')), 'áàäâéèëêíìïîóòöôúùüû@$', 'aaaaeeeeiiiioooouuuuas'),
    '[\u200B-\u200F\u2060\uFEFF]', '', 'g'),
    '(.)\1{2,}', '\1', 'g'),
    '[^a-z0-9ñ]+', ' ', 'g') $$;
create function gyste_private.mod_category(p text) returns text language plpgsql stable security definer set search_path to '' as $$
declare n text := replace(gyste_private.mod_normalize(p), 'ñ', 'n'); l text; c text;
begin
  if n = '' then return null; end if;
  l := translate(n, '0134', 'oiea');
  if replace(l, ' ', '') ~ '(hijodeputa|hijadeputa|hijodelagranputa|hijoputa|gilipollas|comemierda|mamaguevo)' then return 'insulto'; end if; -- letras separadas
  select t.category into c from gyste_private.mod_terms t where t.active and (n ~ t.pattern or l ~ t.pattern)
   order by array_position(array['amenaza','odio','insulto','injuria'], t.category) limit 1;
  return c;
end $$;
create function gyste_private.member_status(p_user uuid) returns text language sql stable security definer set search_path to '' as $$
  select case when exists(select 1 from public.gyste_moderators m where m.user_id = p_user) then 'aprobado'
    else coalesce((select s.state from gyste_private.member_state s where s.user_id = p_user), 'nuevo') end $$;
create function gyste_private.not_held(p_kind text, p_id uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select not exists(select 1 from gyste_private.held h where h.kind = p_kind and h.item_id = p_id and h.status <> 'aprobado') $$;

create or replace function gyste_private.account_visible_v1(p_user uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select not exists(select 1 from public.gyste_account_deletion_requests r where r.user_id = p_user)
     and not exists(select 1 from gyste_private.member_state s where s.user_id = p_user and s.state = 'suspendido');
$$;

create function gyste_private.mod_guard_v1() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_kind text := tg_argv[0]; v_row jsonb := to_jsonb(new); v_text text; v_cat text; v_st text; v_cause text; v_reason text;
begin
  if v_uid is null then return new; end if;
  select s.reason into v_reason from gyste_private.member_state s where s.user_id = v_uid and s.state = 'suspendido';
  if found then raise exception 'gyste_mod: Tu cuenta está suspendida. Motivo: %. Puedes reclamar en Seguridad.', v_reason using errcode = '42501'; end if;
  if v_kind = 'message' then
    if gyste_private.mod_category(v_row->>'content') = 'amenaza' then
      raise exception 'gyste_mod: El mensaje no se ha enviado porque contiene una amenaza y las normas no lo permiten.' using errcode = '42501'; end if;
    return new;
  end if;
  if exists(select 1 from public.gyste_moderators m where m.user_id = v_uid) then return new; end if;
  v_text := case v_kind when 'profile' then concat_ws(' . ', v_row->>'username', v_row->>'display_name', v_row->>'bio')
    when 'poll' then concat_ws(' . ', v_row->>'question', v_row->>'options') else v_row->>'content' end;
  if v_kind = 'profile' and tg_op = 'UPDATE' and v_text is not distinct from concat_ws(' . ', to_jsonb(old)->>'username', to_jsonb(old)->>'display_name', to_jsonb(old)->>'bio') then return new; end if;
  v_cat := gyste_private.mod_category(v_text);
  if v_cat in ('amenaza','odio','insulto') or (v_cat is not null and v_kind in ('profile','poll')) then
    raise exception 'gyste_mod: No se publica porque incumple las normas (%). Cámbialo y vuelve a intentarlo.',
      case v_cat when 'amenaza' then 'amenazas' when 'odio' then 'odio o discriminación' else 'insultos u ofensas a personas' end using errcode = '42501';
  end if;
  if v_kind in ('profile','poll') then return new; end if;
  if coalesce(v_row->>'audience','public') not in ('public','friends','members') or v_row->>'repost_of' is not null then
    return new; -- lo privado (familia, personas elegidas, solo yo) no lo revisa nadie
  end if;
  v_st := gyste_private.member_status(v_uid);
  v_cause := case when v_cat = 'injuria' then 'posible_injuria' when v_st = 'nuevo' and v_kind <> 'story' then 'cuenta_nueva'
    when v_st = 'nuevo' and v_row->>'audience' = 'members' then 'cuenta_nueva' end;
  if v_cause is not null then
    insert into gyste_private.held(kind, item_id, user_id, content, cause) values (v_kind, new.id, v_uid, left(coalesce(v_text,''), 2000), v_cause)
    on conflict (kind, item_id) do nothing;
  end if;
  return new;
end $$;
create trigger gyste_a_moderacion before insert on public.posts for each row execute function gyste_private.mod_guard_v1('post');
create trigger gyste_a_moderacion before insert on public.gyste_comments for each row execute function gyste_private.mod_guard_v1('comment');
create trigger gyste_a_moderacion before insert on public.gyste_stories for each row execute function gyste_private.mod_guard_v1('story');
create trigger gyste_a_moderacion before insert on public.gyste_story_polls for each row execute function gyste_private.mod_guard_v1('poll');
create trigger gyste_a_moderacion before insert or update of username, display_name, bio on public.gyste_profiles for each row execute function gyste_private.mod_guard_v1('profile');
create trigger gyste_a_moderacion before insert on public.gyste_messages for each row execute function gyste_private.mod_guard_v1('message');

create policy gyste_held_posts on public.posts as restrictive for select to anon, authenticated using ((select auth.uid()) = user_id or gyste_private.not_held('post', id));
create policy gyste_held_comments on public.gyste_comments as restrictive for select to anon, authenticated using ((select auth.uid()) = user_id or gyste_private.not_held('comment', id));
create policy gyste_held_stories on public.gyste_stories as restrictive for select to anon, authenticated using ((select auth.uid()) = user_id or gyste_private.not_held('story', id));

-- Nadie recibe avisos de algo que está en revisión.
create function gyste_private.mod_notice_guard_v1() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if (new.comment_id is not null and not gyste_private.not_held('comment', new.comment_id))
     or (new.post_id is not null and not gyste_private.not_held('post', new.post_id)) then return null; end if;
  return new;
end $$;
create trigger gyste_a_moderacion_aviso before insert on public.gyste_notifications for each row execute function gyste_private.mod_notice_guard_v1();

-- Dos denuncias de personas distintas y aprobadas ponen el contenido en revisión hasta que se decida.
create function gyste_private.mod_after_post_report_v1() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_owner uuid; v_text text;
begin
  select p.user_id, p.content into v_owner, v_text from public.posts p where p.id = new.post_id;
  if v_owner is null or exists(select 1 from public.gyste_moderators m where m.user_id = v_owner) then return null; end if;
  if (select count(distinct r.reporter_id) from public.gyste_reports r where r.post_id = new.post_id and r.status = 'pending' and gyste_private.member_status(r.reporter_id) = 'aprobado') >= 2 then
    insert into gyste_private.held(kind, item_id, user_id, content, cause) values ('post', new.post_id, v_owner, left(coalesce(v_text,''),2000), 'denuncias') on conflict (kind, item_id) do nothing;
  end if;
  return null;
end $$;
create trigger gyste_mod_dos_denuncias after insert on public.gyste_reports for each row execute function gyste_private.mod_after_post_report_v1();

create function public.gyste_report_content_v1(p_kind text, p_id uuid, p_reason text, p_details text default '') returns text language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid(); v_owner uuid; v_text text;
begin
  if v_uid is null or not gyste_private.account_visible_v1(v_uid) then raise exception 'Unauthorized' using errcode='42501'; end if;
  if (select count(*) from gyste_private.content_reports r where r.reporter_id = v_uid and r.created_at > now() - interval '1 day') >= 20 then return 'limit'; end if;
  if p_kind = 'comment' then select c.user_id, c.content into v_owner, v_text from public.gyste_comments c where c.id = p_id;
  elsif p_kind = 'story' then select s.user_id, s.content into v_owner, v_text from public.gyste_stories s where s.id = p_id and public.gyste_story_visible(s.id);
  elsif p_kind = 'profile' then select p.user_id, concat_ws(' · ', p.display_name, p.username, p.bio) into v_owner, v_text from public.gyste_profiles p where p.user_id = p_id;
  end if;
  if v_owner is null or v_owner = v_uid then return 'invalid'; end if;
  insert into gyste_private.content_reports(reporter_id, kind, target_id, target_user, reason, details, snapshot)
  values (v_uid, p_kind, p_id, v_owner, p_reason, left(coalesce(p_details,''),500), left(coalesce(v_text,''),2000)) on conflict do nothing;
  if not found then return 'duplicate'; end if;
  perform gyste_private.modlog_append('denuncia_recibida', p_kind, p_id, null, jsonb_build_object('motivo', p_reason, 'denunciante_id', v_uid), jsonb_build_object('author_id', v_owner, 'content', v_text));
  if p_kind in ('comment','story') and not exists(select 1 from public.gyste_moderators m where m.user_id = v_owner) and
     (select count(distinct r.reporter_id) from gyste_private.content_reports r where r.kind = p_kind and r.target_id = p_id and r.status = 'pending' and gyste_private.member_status(r.reporter_id) = 'aprobado') >= 2 then
    insert into gyste_private.held(kind, item_id, user_id, content, cause) values (p_kind, p_id, v_owner, left(coalesce(v_text,''),2000), 'denuncias') on conflict do nothing;
  end if;
  return 'sent';
end $$;

create function public.gyste_my_moderation_v1() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return null; end if;
  return jsonb_build_object('version', 1, 'state', gyste_private.member_status(v_uid),
    'reason', (select s.reason from gyste_private.member_state s where s.user_id = v_uid and s.state = 'suspendido'),
    'appeal_pending', exists(select 1 from gyste_private.appeals a where a.user_id = v_uid and a.status = 'pending'),
    'items', coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'content', left(h.content, 140), 'cause', h.cause, 'status', h.status, 'note', h.note, 'created_at', h.created_at) order by h.created_at desc)
      from (select * from gyste_private.held h where h.user_id = v_uid and (h.status = 'pendiente' or (h.status = 'rechazado' and h.decided_at > now() - interval '30 days')) order by h.created_at desc limit 10) h), '[]'::jsonb));
end $$;
create function public.gyste_mod_appeal_v1(p_body text) returns text language plpgsql security definer set search_path to '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Unauthorized' using errcode='42501'; end if;
  if char_length(btrim(coalesce(p_body,''))) not between 5 and 1000 then return 'invalid'; end if;
  insert into gyste_private.appeals(user_id, body) values (v_uid, btrim(p_body)) on conflict do nothing;
  return case when found then 'sent' else 'duplicate' end;
end $$;

create function gyste_private.need_moderator() returns void language plpgsql stable security definer set search_path to '' as $$
begin if not gyste_private.is_moderator() then raise exception 'Acceso restringido' using errcode='42501'; end if; end $$;
create function public.gyste_mod_panel_v1() returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  perform gyste_private.need_moderator();
  return jsonb_build_object('version', 1,
    'held', coalesce((select jsonb_agg(jsonb_build_object('kind', h.kind, 'id', h.item_id, 'user_id', h.user_id, 'name', p.display_name, 'content', h.content, 'cause', h.cause, 'created_at', h.created_at,
        'media_url', po.media_url, 'media_type', coalesce(po.media_type, st.media_type), 'has_file', (cm.attachment_path is not null or st.media_path is not null or po.media_path is not null), 'member', gyste_private.member_status(h.user_id)) order by h.created_at)
      from (select * from gyste_private.held where status = 'pendiente' order by created_at limit 100) h
      left join public.gyste_profiles p on p.user_id = h.user_id
      left join public.posts po on h.kind = 'post' and po.id = h.item_id
      left join public.gyste_comments cm on h.kind = 'comment' and cm.id = h.item_id
      left join public.gyste_stories st on h.kind = 'story' and st.id = h.item_id
      where po.id is not null or cm.id is not null or st.id is not null), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'target_id', r.target_id, 'user_id', r.target_user, 'name', p.display_name, 'reason', r.reason, 'details', r.details, 'content', r.snapshot, 'created_at', r.created_at) order by r.created_at)
      from (select * from gyste_private.content_reports where status = 'pending' order by created_at limit 100) r left join public.gyste_profiles p on p.user_id = r.target_user), '[]'::jsonb),
    'appeals', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'user_id', a.user_id, 'name', p.display_name, 'body', a.body, 'created_at', a.created_at) order by a.created_at)
      from gyste_private.appeals a left join public.gyste_profiles p on p.user_id = a.user_id where a.status = 'pending'), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(jsonb_build_object('user_id', u.id, 'name', p.display_name, 'username', p.username, 'joined', u.created_at::date, 'state', gyste_private.member_status(u.id),
        'reason', (select s.reason from gyste_private.member_state s where s.user_id = u.id and s.state = 'suspendido'),
        'moderator', exists(select 1 from public.gyste_moderators m where m.user_id = u.id)) order by u.created_at desc)
      from (select * from auth.users where deleted_at is null order by created_at desc limit 200) u join public.gyste_profiles p on p.user_id = u.id and p.is_demo is not true), '[]'::jsonb));
end $$;
create function public.gyste_mod_decide_v1(p_kind text, p_id uuid, p_approve boolean, p_note text default '') returns text language plpgsql security definer set search_path to '' as $$
declare h gyste_private.held; v_owner uuid;
begin
  perform gyste_private.need_moderator();
  if not p_approve and char_length(btrim(coalesce(p_note,''))) < 3 then return 'note_required'; end if;
  update gyste_private.held set status = case when p_approve then 'aprobado' else 'rechazado' end, note = left(btrim(coalesce(p_note,'')),300), decided_at = now(), decided_by = auth.uid()
   where kind = p_kind and item_id = p_id and status = 'pendiente' returning * into h;
  if h.item_id is null then return 'gone'; end if;
  update gyste_private.content_reports set status = 'resolved' where kind = p_kind and target_id = p_id and status = 'pending';
  perform gyste_private.modlog_append(case when p_approve then 'revision_aprobada' else 'revision_rechazada' end, p_kind, p_id, null, jsonb_build_object('causa', h.cause, 'nota', h.note), jsonb_build_object('author_id', h.user_id, 'content', h.content));
  if p_approve and h.kind = 'comment' and h.cause <> 'denuncias' then
    select p.user_id into v_owner from public.gyste_comments c join public.posts p on p.id = c.post_id where c.id = p_id;
    if v_owner is not null and v_owner <> h.user_id then
      insert into public.gyste_notifications(user_id, actor_id, kind, post_id, comment_id, message) select v_owner, h.user_id, 'comment', c.post_id, c.id, 'ha comentado tu publicación' from public.gyste_comments c where c.id = p_id;
    end if;
  end if;
  return 'ok';
end $$;
create function public.gyste_mod_member_v1(p_user uuid, p_state text, p_reason text default '') returns text language plpgsql security definer set search_path to '' as $$
begin
  perform gyste_private.need_moderator();
  if p_state not in ('aprobado','suspendido') or not exists(select 1 from auth.users u where u.id = p_user) then return 'invalid'; end if;
  if exists(select 1 from public.gyste_moderators m where m.user_id = p_user) then return 'moderator'; end if;
  if p_state = 'suspendido' and char_length(btrim(coalesce(p_reason,''))) < 3 then return 'note_required'; end if;
  insert into gyste_private.member_state(user_id, state, reason, decided_by) values (p_user, p_state, left(btrim(coalesce(p_reason,'')),500), auth.uid())
  on conflict (user_id) do update set state = excluded.state, reason = excluded.reason, decided_by = excluded.decided_by, decided_at = now();
  if p_state = 'aprobado' then
    update gyste_private.held set status = 'aprobado', decided_at = now(), decided_by = auth.uid() where user_id = p_user and status = 'pendiente' and cause = 'cuenta_nueva';
    update gyste_private.appeals set status = 'resolved' where user_id = p_user and status = 'pending';
  end if;
  perform gyste_private.modlog_append('cuenta_' || p_state, 'user', p_user, null, jsonb_build_object('motivo', p_reason), null);
  return 'ok';
end $$;
create function public.gyste_mod_close_v1(p_what text, p_id uuid) returns text language plpgsql security definer set search_path to '' as $$
begin
  perform gyste_private.need_moderator();
  if p_what = 'report' then update gyste_private.content_reports set status = 'resolved' where id = p_id and status = 'pending';
  elsif p_what = 'appeal' then update gyste_private.appeals set status = 'resolved' where id = p_id and status = 'pending';
  else return 'invalid'; end if;
  if not found then return 'gone'; end if;
  perform gyste_private.modlog_append(p_what || '_cerrada', p_what, p_id, null, '{}'::jsonb, null);
  return 'ok';
end $$;

revoke all on function gyste_private.mod_normalize(text), gyste_private.mod_category(text), gyste_private.member_status(uuid), gyste_private.not_held(text,uuid), gyste_private.mod_guard_v1(), gyste_private.mod_notice_guard_v1(), gyste_private.mod_after_post_report_v1(), gyste_private.need_moderator() from public, anon, authenticated;
grant execute on function gyste_private.not_held(text,uuid) to anon, authenticated;
revoke all on function public.gyste_report_content_v1(text,uuid,text,text), public.gyste_my_moderation_v1(), public.gyste_mod_appeal_v1(text), public.gyste_mod_panel_v1(), public.gyste_mod_decide_v1(text,uuid,boolean,text), public.gyste_mod_member_v1(uuid,text,text), public.gyste_mod_close_v1(text,uuid) from public, anon;
grant execute on function public.gyste_report_content_v1(text,uuid,text,text), public.gyste_my_moderation_v1(), public.gyste_mod_appeal_v1(text), public.gyste_mod_panel_v1(), public.gyste_mod_decide_v1(text,uuid,boolean,text), public.gyste_mod_member_v1(uuid,text,text), public.gyste_mod_close_v1(text,uuid) to authenticated;
