-- ⚠️ PROPUESTA — NO APLICADA. Requiere autorización expresa del propietario.
-- Timbre de 60 s (como WhatsApp) en lugar de 45 s.
-- No destructivo: reemplaza UNA función manteniendo firma, permisos (SECURITY DEFINER,
-- search_path vacío) y toda la lógica; el único cambio es interval '45 seconds' -> '60 seconds'.
-- Comprobado (solo lectura): la función push v2 y sw.js usan expires_at tal cual (sin 45 fijo);
-- index.html r172 ya acepta invitaciones de hasta 90 s. Después de aplicar se publica el cliente
-- con INVITE_TTL_MS = 60000 (gyste-call-reconnect-v01.mjs).
-- Reversión: supabase/propuestas/20261219_call_invite_60s.down.sql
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
  -- (60 s desde r172, el INVITE_TTL_MS del motor de llamadas).
  insert into public.gyste_call_invites
    (notification_id, call_id, caller_id, recipient_id, video, expires_at)
  values
    (v_notification_id, coalesce(p_call_id, gen_random_uuid()),
     v_uid, p_recipient_id, coalesce(p_video, false),
     now() + interval '60 seconds')
  returning * into v_invite;
  return v_invite;
end;
$function$;
