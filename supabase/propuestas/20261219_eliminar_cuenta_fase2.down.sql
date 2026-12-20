-- Reversión r181 FASE 2: para la tarea diaria y quita las funciones de borrado definitivo.
-- NO borra filas ni tablas: conserva el registro de eliminaciones, la tabla de llaves (vacía) y los mensajes.
-- Nota honesta: si ya se conservó algún mensaje sin destinatario, la columna recipient_id debe seguir
-- admitiendo vacío (si no, habría que borrar esos mensajes, y eso NO se hace).
begin;
select cron.unschedule('gyste-account-purge-daily') where exists(select 1 from cron.job where jobname='gyste-account-purge-daily');
drop function if exists gyste_private.queue_account_purge_v1();
drop function if exists public.gyste_purge_claim_v1(uuid);
drop function if exists public.gyste_purge_objects_v1(uuid);
drop function if exists public.gyste_purge_caller_ok_v1(uuid);
drop function if exists public.gyste_purge_log_v1(uuid,timestamptz,jsonb);
drop function if exists public.gyste_purge_due_v1();
drop function if exists public.gyste_purge_prepare_v1(uuid);
do $$ begin
  if not exists(select 1 from public.gyste_messages where recipient_id is null) then
    alter table public.gyste_messages alter column recipient_id set not null;
  end if;
end $$;
commit;
