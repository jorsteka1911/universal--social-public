-- APLICADA el 19/12/2026 con autorización del propietario (copia gyste_backup_20261219 verificada).
-- Panel de administrador v2: solo aditivo (CREATE OR REPLACE de funciones
-- NUEVAS). No modifica tablas, no borra nada, no toca la v1.
-- Privacidad: solo moderadores (gyste_moderators). No devuelve correos,
-- teléfonos, IP, dispositivos ni ubicación. Actividad redondeada a la hora.
-- Fuentes: auth.users (alta, último inicio de sesión), auth.sessions
-- (sesiones abiertas: inicio y última renovación), gyste_presence
-- (última vez visto). Las cuentas demo y las eliminadas se excluyen.
-- "Salida": Supabase no registra cierres de sesión (auth.audit_log_entries
-- está vacío en este proyecto); se muestra la última actividad conocida.
create or replace function gyste_private.admin_account_overview_v2()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare result jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.gyste_moderators m where m.user_id=auth.uid()) then
    raise exception 'Acceso restringido' using errcode='42501';
  end if;
  with acc as (
    select u.id, u.created_at, u.last_sign_in_at,
      coalesce((select i.provider from auth.identities i where i.user_id=u.id order by i.created_at limit 1),'email') provider,
      (select max(greatest(s.created_at, coalesce(s.refreshed_at, s.created_at), coalesce(s.updated_at, s.created_at))) from auth.sessions s where s.user_id=u.id) session_seen,
      (select count(*) from auth.sessions s where s.user_id=u.id and (s.not_after is null or s.not_after>now())) open_sessions,
      (select pr.last_seen from public.gyste_presence pr where pr.user_id=u.id) presence_seen
    from auth.users u
    where u.deleted_at is null
      and not exists(select 1 from public.gyste_profiles p where p.user_id=u.id and p.is_demo is true)
  ), act as (
    select acc.*, greatest(acc.last_sign_in_at, acc.session_seen, acc.presence_seen) last_activity from acc
  ), days as (
    select generate_series((now() at time zone 'Europe/Madrid')::date - 13, (now() at time zone 'Europe/Madrid')::date, interval '1 day')::date d
  )
  select jsonb_build_object(
    'version', 2,
    'generated_at', date_trunc('minute', now()),
    'accounts', (select count(*) from act),
    'new_24h', (select count(*) from act where created_at>=now()-interval '24 hours'),
    'new_7d', (select count(*) from act where created_at>=now()-interval '7 days'),
    'new_30d', (select count(*) from act where created_at>=now()-interval '30 days'),
    'active_24h', (select count(*) from act where last_activity>=now()-interval '24 hours'),
    'active_7d', (select count(*) from act where last_activity>=now()-interval '7 days'),
    'active_30d', (select count(*) from act where last_activity>=now()-interval '30 days'),
    'inactive_30d', (select count(*) from act where last_activity is null or last_activity<now()-interval '30 days'),
    'open_sessions', (select coalesce(sum(open_sessions),0) from act),
    'pending_deletion', (select count(*) from public.gyste_account_deletion_requests d where d.status='pending'),
    'providers', (select coalesce(jsonb_object_agg(provider, n),'{}'::jsonb) from (select provider, count(*) n from act group by provider) x),
    'daily', (select jsonb_agg(jsonb_build_object(
        'day', d,
        'signups', (select count(*) from act where (created_at at time zone 'Europe/Madrid')::date=d),
        'sessions_started', (select count(*) from auth.sessions s join act on act.id=s.user_id where (s.created_at at time zone 'Europe/Madrid')::date=d)
      ) order by d) from days),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'username', p.username,
        'display_name', p.display_name,
        'joined', (act.created_at at time zone 'Europe/Madrid')::date,
        'last_activity', date_trunc('hour', act.last_activity),
        'provider', act.provider,
        'open_sessions', act.open_sessions
      ) order by act.last_activity desc nulls last), '[]'::jsonb)
      from (select * from act order by last_activity desc nulls last limit 200) act
      left join public.gyste_profiles p on p.user_id=act.id)
  ) into result;
  return result;
end $$;

revoke all on function gyste_private.admin_account_overview_v2() from public, anon;
grant execute on function gyste_private.admin_account_overview_v2() to authenticated; -- comprueba moderador dentro

create or replace function public.gyste_admin_account_overview_v2()
returns jsonb
language sql
stable
set search_path to ''
as $$ select gyste_private.admin_account_overview_v2(); $$;

revoke all on function public.gyste_admin_account_overview_v2() from public, anon;
grant execute on function public.gyste_admin_account_overview_v2() to authenticated;
