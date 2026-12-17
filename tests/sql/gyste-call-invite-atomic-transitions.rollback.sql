-- Rollback for the invitation terminal transition migration.
-- First confirm there is no newer migration of these three functions.
begin;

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

commit;
