-- Fase 2 · ACTIVAR el permiso de ejecución (solo la función de borde, service_role). NO APLICADO.
-- Requisito: prueba previa con cuentas ficticias + autorización específica de Jorge.
begin;
grant execute on function public.gyste_purge_due_v1(), public.gyste_purge_account_v1(uuid, uuid), public.gyste_purge_is_founder_v1(uuid) to service_role;
grant execute on function gyste_private.purge_due_v1(), gyste_private.purge_account_v1(uuid, uuid) to service_role;
commit;
