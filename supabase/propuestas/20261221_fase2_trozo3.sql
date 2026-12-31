begin;
create or replace function public.gyste_purge_due_v1()
returns setof uuid language sql stable security definer set search_path = '' as $f$ select * from gyste_private.purge_due_v1(); $f$;
create or replace function public.gyste_purge_account_v1(p_uid uuid, p_run uuid)
returns jsonb language sql volatile security definer set search_path = '' as $f$ select gyste_private.purge_account_v1(p_uid, p_run); $f$;
create or replace function public.gyste_purge_is_founder_v1(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $f$ select gyste_private.is_founder_v1(p_uid); $f$;
revoke all on function public.gyste_purge_due_v1(), public.gyste_purge_account_v1(uuid, uuid), public.gyste_purge_is_founder_v1(uuid) from public, anon, authenticated;
grant execute on function public.gyste_purge_due_v1(), public.gyste_purge_account_v1(uuid, uuid), public.gyste_purge_is_founder_v1(uuid) to service_role;
grant execute on function gyste_private.purge_due_v1(), gyste_private.purge_account_v1(uuid, uuid) to service_role;
select
has_function_privilege('authenticated', 'public.gyste_purge_account_v1(uuid, uuid)', 'execute') as usuario_puede_borrar,
has_function_privilege('anon', 'public.gyste_purge_account_v1(uuid, uuid)', 'execute') as anonimo_puede_borrar,
has_function_privilege('service_role', 'public.gyste_purge_account_v1(uuid, uuid)', 'execute') as servicio_interno;
commit;
