-- Fase 2 · APAGADO (reversión). No borra nada: quita los permisos para que nadie pueda volver a ejecutar el borrado.
-- Lo ya borrado NO se recupera (por eso la Fase 2 necesita autorización específica).
begin;
revoke all on function public.gyste_purge_due_v1(), public.gyste_purge_account_v1(uuid, uuid), public.gyste_purge_is_founder_v1(uuid) from public, anon, authenticated, service_role;
revoke all on function gyste_private.purge_due_v1(), gyste_private.purge_account_v1(uuid, uuid) from public, anon, authenticated, service_role;
do $$ begin
  if has_function_privilege('service_role', 'public.gyste_purge_account_v1(uuid, uuid)', 'execute') then raise exception 'fase2 apagado: no se quitaron los permisos'; end if;
end $$;
commit;
