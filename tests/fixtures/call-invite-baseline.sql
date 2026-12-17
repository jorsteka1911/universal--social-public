CREATE SCHEMA auth;
CREATE SCHEMA gyste_private;
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
CREATE FUNCTION gyste_private.can_contact(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE public.gyste_blocks (blocker_id uuid, blocked_id uuid);
CREATE TABLE public.gyste_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, actor_id uuid, kind text, message text
);
CREATE TABLE public.gyste_call_invites (
 notification_id uuid PRIMARY KEY REFERENCES public.gyste_notifications(id),
 call_id uuid NOT NULL UNIQUE,
 caller_id uuid NOT NULL,
 recipient_id uuid NOT NULL,
 video boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','cancelled','expired')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.gyste_call_invites ENABLE ROW LEVEL SECURITY;
CREATE POLICY owns_invitation ON public.gyste_call_invites FOR SELECT TO authenticated
 USING (auth.uid() IN (caller_id,recipient_id));
GRANT USAGE ON SCHEMA public, auth, gyste_private TO anon, authenticated, service_role;
GRANT SELECT ON public.gyste_call_invites TO authenticated;
CREATE UNIQUE INDEX one_live ON public.gyste_call_invites (caller_id, recipient_id) WHERE status = 'pending';
CREATE OR REPLACE FUNCTION public.gyste_call_invite_accept(p_call_id uuid)
 RETURNS gyste_call_invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  select * into v_invite from public.gyste_call_invites where call_id = p_call_id;
  if not found then
    raise exception 'gyste_call_invite: invitación no encontrada' using errcode = 'P0002';
  end if;
  if v_invite.recipient_id <> v_uid then
    raise exception 'gyste_call_invite: solo el destinatario puede aceptar' using errcode = '42501';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'gyste_call_invite: la invitación ya no está pendiente' using errcode = '23514';
  end if;
  if v_invite.expires_at <= now() then
    update public.gyste_call_invites set status = 'expired' where call_id = p_call_id;
    raise exception 'gyste_call_invite: invitación caducada' using errcode = '23514';
  end if;
  update public.gyste_call_invites
     set status = 'accepted'
   where call_id = p_call_id
  returning * into v_invite;
  return v_invite;
end;
$function$;

CREATE OR REPLACE FUNCTION public.gyste_call_invite_cancel(p_call_id uuid)
 RETURNS gyste_call_invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  select * into v_invite from public.gyste_call_invites where call_id = p_call_id;
  if not found then
    raise exception 'gyste_call_invite: invitación no encontrada' using errcode = 'P0002';
  end if;
  if v_invite.caller_id <> v_uid then
    raise exception 'gyste_call_invite: solo quien llama puede cancelar' using errcode = '42501';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'gyste_call_invite: la invitación ya no está pendiente' using errcode = '23514';
  end if;
  if v_invite.expires_at <= now() then
    update public.gyste_call_invites set status = 'expired' where call_id = p_call_id;
    raise exception 'gyste_call_invite: invitación caducada' using errcode = '23514';
  end if;
  update public.gyste_call_invites
     set status = 'cancelled'
   where call_id = p_call_id
  returning * into v_invite;
  return v_invite;
end;
$function$;

CREATE OR REPLACE FUNCTION public.gyste_call_invite_create(p_recipient_id uuid, p_video boolean DEFAULT false, p_call_id uuid DEFAULT NULL::uuid)
 RETURNS gyste_call_invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_notification_id uuid;
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  if p_recipient_id is null or p_recipient_id = v_uid then
    raise exception 'gyste_call_invite: destinatario inválido' using errcode = '22023';
  end if;
  -- Contacto permitido según la función REAL del servidor.
  if gyste_private.can_contact(p_recipient_id) is distinct from true then
    raise exception 'gyste_call_invite: contacto no permitido' using errcode = '42501';
  end if;
  -- Bloqueo bilateral: cualquiera de los dos sentidos lo impide.
  if exists (
    select 1 from public.gyste_blocks
    where (blocker_id = v_uid and blocked_id = p_recipient_id)
       or (blocker_id = p_recipient_id and blocked_id = v_uid)
  ) then
    raise exception 'gyste_call_invite: existe un bloqueo entre los usuarios' using errcode = '42501';
  end if;
  -- Barrido perezoso del par: las pendientes ya caducadas se
  -- asientan como 'expired' (libera el índice anti-duplicados).
  update public.gyste_call_invites
     set status = 'expired'
   where status = 'pending' and expires_at <= now()
     and ((caller_id = v_uid and recipient_id = p_recipient_id)
       or (caller_id = p_recipient_id and recipient_id = v_uid));
  -- Duplicada viva: no nace una segunda.
  if exists (
    select 1 from public.gyste_call_invites
    where caller_id = v_uid and recipient_id = p_recipient_id
      and status = 'pending'
  ) then
    raise exception 'gyste_call_invite: ya existe una invitación pendiente para este destinatario' using errcode = '23505';
  end if;
  -- La notificación (la función push v2.5 la recoge por su
  -- mecanismo habitual y, al ser kind='call', adjunta los
  -- metadatos de la invitación: ver readCallInvite).
  insert into public.gyste_notifications (user_id, actor_id, kind, message)
  values (p_recipient_id, v_uid, 'call',
          case when p_video then 'te está llamando por vídeo'
               else 'te está llamando' end)
  returning id into v_notification_id;
  -- La invitación: caducidad sellada con el reloj del SERVIDOR
  -- (45 s, el INVITE_TTL_MS del motor de llamadas).
  insert into public.gyste_call_invites
    (notification_id, call_id, caller_id, recipient_id, video, expires_at)
  values
    (v_notification_id, coalesce(p_call_id, gen_random_uuid()),
     v_uid, p_recipient_id, coalesce(p_video, false),
     now() + interval '45 seconds')
  returning * into v_invite;
  return v_invite;
end;
$function$;

CREATE OR REPLACE FUNCTION public.gyste_call_invite_reject(p_call_id uuid)
 RETURNS gyste_call_invites
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_invite public.gyste_call_invites;
begin
  if v_uid is null then
    raise exception 'gyste_call_invite: no autenticado' using errcode = '42501';
  end if;
  select * into v_invite from public.gyste_call_invites where call_id = p_call_id;
  if not found then
    raise exception 'gyste_call_invite: invitación no encontrada' using errcode = 'P0002';
  end if;
  if v_invite.recipient_id <> v_uid then
    raise exception 'gyste_call_invite: solo el destinatario puede rechazar' using errcode = '42501';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'gyste_call_invite: la invitación ya no está pendiente' using errcode = '23514';
  end if;
  if v_invite.expires_at <= now() then
    update public.gyste_call_invites set status = 'expired' where call_id = p_call_id;
    raise exception 'gyste_call_invite: invitación caducada' using errcode = '23514';
  end if;
  update public.gyste_call_invites
     set status = 'rejected'
   where call_id = p_call_id
  returning * into v_invite;
  return v_invite;
end;
$function$;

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
CREATE TRIGGER gyste_call_invites_guard_trg BEFORE UPDATE ON public.gyste_call_invites
FOR EACH ROW EXECUTE FUNCTION public.gyste_call_invites_guard();
CREATE TABLE public.fixture_updates(call_id uuid, new_status text);
CREATE FUNCTION public.fixture_track_update() RETURNS trigger LANGUAGE plpgsql
AS $$ BEGIN INSERT INTO public.fixture_updates VALUES (new.call_id,new.status); RETURN NEW; END $$;
CREATE TRIGGER fixture_update_events AFTER UPDATE OF status ON public.gyste_call_invites
 FOR EACH ROW EXECUTE FUNCTION public.fixture_track_update();
