-- Serialize call responses and recheck the original server deadline after wait.
-- Existing RPC signatures and invitation table/RLS remain unchanged.
-- No FCM or network configuration. Already-terminal or expired invites never reemit a transition.
CREATE OR REPLACE FUNCTION gyste_private.gyste_call_invite_transition(p_call_id uuid, p_target text)
RETURNS public.gyste_call_invites LANGUAGE plpgsql SECURITY INVOKER
SET search_path TO '' AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_invite public.gyste_call_invites;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'gyste_call_invite: no autenticado' USING ERRCODE = '42501';
  END IF;
  IF p_target IS NULL OR p_target NOT IN ('accepted','rejected','cancelled') THEN
    RAISE EXCEPTION 'gyste_call_invite: transición inválida' USING ERRCODE = '22023';
  END IF;
  -- Filter by role before acquiring a row lock; losing callers do not lock another user's invitation.
  SELECT i.* INTO v_invite FROM public.gyste_call_invites i
    WHERE i.call_id = p_call_id
      AND v_uid = CASE WHEN p_target = 'cancelled' THEN i.caller_id ELSE i.recipient_id END
    FOR UPDATE;
  IF NOT FOUND THEN
    IF EXISTS (SELECT 1 FROM public.gyste_call_invites WHERE call_id = p_call_id) THEN
      RAISE EXCEPTION 'gyste_call_invite: acción no autorizada' USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'gyste_call_invite: invitación no encontrada' USING ERRCODE = 'P0002';
  END IF;
  IF v_invite.expires_at <= clock_timestamp() THEN
    -- Do not UPDATE then RAISE: PostgreSQL would roll back the expiry.
    -- The existing create RPC lazily records expired pending rows before a new invitation.
    RAISE EXCEPTION 'gyste_call_invite: invitación caducada' USING ERRCODE = '23514';
  END IF;
  IF v_invite.status = p_target THEN
    -- Bounded retry for a response lost in transit: within the original lifetime only,
    -- actor still checked, and no new UPDATE (so no duplicate outbox event).
    RETURN v_invite;
  END IF;
  IF v_invite.status <> 'pending' THEN
    RAISE EXCEPTION 'gyste_call_invite: la invitación ya no está pendiente' USING ERRCODE = '23514';
  END IF;
  UPDATE public.gyste_call_invites AS i
    SET status = p_target
    WHERE i.call_id = p_call_id AND i.status = 'pending'
      AND i.expires_at > clock_timestamp()
      AND v_uid = CASE WHEN p_target = 'cancelled' THEN i.caller_id ELSE i.recipient_id END
    RETURNING i.* INTO v_invite;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'gyste_call_invite: invitación caducada' USING ERRCODE = '23514';
  END IF;
  RETURN v_invite;
END;
$function$;
REVOKE ALL ON FUNCTION gyste_private.gyste_call_invite_transition(uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gyste_call_invite_accept(p_call_id uuid)
RETURNS public.gyste_call_invites LANGUAGE sql SECURITY DEFINER
SET search_path TO '' SET lock_timeout TO '3s'
AS $function$
  SELECT gyste_private.gyste_call_invite_transition(p_call_id, 'accepted');
$function$;
REVOKE ALL ON FUNCTION public.gyste_call_invite_accept(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gyste_call_invite_accept(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gyste_call_invite_reject(p_call_id uuid)
RETURNS public.gyste_call_invites LANGUAGE sql SECURITY DEFINER
SET search_path TO '' SET lock_timeout TO '3s'
AS $function$
  SELECT gyste_private.gyste_call_invite_transition(p_call_id, 'rejected');
$function$;
REVOKE ALL ON FUNCTION public.gyste_call_invite_reject(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gyste_call_invite_reject(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gyste_call_invite_cancel(p_call_id uuid)
RETURNS public.gyste_call_invites LANGUAGE sql SECURITY DEFINER
SET search_path TO '' SET lock_timeout TO '3s'
AS $function$
  SELECT gyste_private.gyste_call_invite_transition(p_call_id, 'cancelled');
$function$;
REVOKE ALL ON FUNCTION public.gyste_call_invite_cancel(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gyste_call_invite_cancel(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gyste_call_invites_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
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
      if old.expires_at <= clock_timestamp() then
        raise exception 'gyste_call_invites: invitación caducada, no se puede cancelar' using errcode = '23514';
      end if;
      if auth.uid() is distinct from old.caller_id then
        raise exception 'gyste_call_invites: solo quien llama puede cancelar';
      end if;
    elsif new.status in ('accepted','rejected') then
      if auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo el destinatario puede aceptar o rechazar';
      end if;
      if old.expires_at <= clock_timestamp() then
        raise exception 'gyste_call_invites: invitación caducada, no se puede aceptar o rechazar' using errcode = '23514';
      end if;
    elsif new.status = 'expired' then
      if auth.uid() is distinct from old.caller_id
         and auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo una de las partes puede asentar la caducidad';
      end if;
      if old.expires_at > clock_timestamp() then
        raise exception 'gyste_call_invites: la invitación aún no ha caducado';
      end if;
    else
      raise exception 'gyste_call_invites: transición no permitida';
    end if;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$function$
;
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
   where status = 'pending' and expires_at <= clock_timestamp()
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
     clock_timestamp() + interval '45 seconds')
  returning * into v_invite;
  return v_invite;
end;
$function$
;

-- Native clients can feature-detect the guarded contract. No fallback to a
-- pre-migration legacy action if this authenticated-only entry point is absent.
CREATE OR REPLACE FUNCTION public.gyste_native_call_invite_reject_v1(p_call_id uuid)
RETURNS public.gyste_call_invites LANGUAGE sql SECURITY INVOKER
SET search_path TO '' SET lock_timeout TO '3s'
AS $function$
  SELECT public.gyste_call_invite_reject(p_call_id);
$function$;
REVOKE ALL ON FUNCTION public.gyste_native_call_invite_reject_v1(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.gyste_native_call_invite_reject_v1(uuid)
  TO authenticated;
