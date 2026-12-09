-- GYSTE — Límite de registros push (avisos de prueba)
-- Fecha: 2026-12-09 (v2.3). Incidencias #14 y #15.
-- Para ChatGPT: ejecutar en el editor SQL de Supabase (proyecto
-- fmmsfyenevlordrupzdw). Independiente de las demás migraciones.
--
-- POR QUÉ: el aviso de prueba (kind "test") se enviaba sin límite al
-- registrar un dispositivo. Un usuario podía inundar el servicio push
-- con registros repetidos. Este límite (10 registros por hora y usuario)
-- protege contra ese abuso sin afectar a los registros legítimos
-- (un usuario normal registra un dispositivo pocas veces al día).
--
-- SEGURIDAD: la tabla tiene RLS activado y ninguna política para anon
-- ni authenticated: nadie salvo service_role puede leer ni tocar los
-- contadores. La función solo la llama la Edge Function con
-- service_role (permiso concedido explícitamente; prohibido para
-- public, anon y authenticated).

create table if not exists public.gyste_push_subscribe_rate_limits (
  user_id uuid not null primary key,
  window_start timestamptz not null default now(),
  count int not null default 1,
  updated_at timestamptz not null default now()
);

-- RLS activado en la tabla incluso cuando este archivo se ejecuta solo
-- (independiente de las demás migraciones).
alter table public.gyste_push_subscribe_rate_limits enable row level security;

create or replace function public.gyste_push_subscribe_rate_limit_check(
  p_user_id uuid,
  p_limit int
) returns boolean
language sql
security definer
set search_path = public
as $$
  -- Límite atómico en una sola sentencia: si no hay fila o la ventana
  -- caducó (> 1 h), reiniciar a 1 y permitir; si hay hueco, incrementar
  -- y permitir; si no, denegar sin tocar el contador.
  with upsert as (
    insert into public.gyste_push_subscribe_rate_limits
      (user_id, window_start, count, updated_at)
    values (p_user_id, now(), 1, now())
    on conflict (user_id) do update set
      window_start = case
        when gyste_push_subscribe_rate_limits.window_start < now() - interval '1 hour'
        then now()
        else gyste_push_subscribe_rate_limits.window_start
      end,
      count = case
        when gyste_push_subscribe_rate_limits.window_start < now() - interval '1 hour'
        then 1
        else gyste_push_subscribe_rate_limits.count + 1
      end,
      updated_at = now()
    returning count
  )
  select (select count from upsert) <= p_limit;
$$;

-- Solo la función Edge (service_role) la llama. Sin acceso para anon ni
-- authenticated: un usuario no puede consultar ni manipular su contador.
grant execute on function public.gyste_push_subscribe_rate_limit_check(uuid, int)
  to service_role;
revoke execute on function public.gyste_push_subscribe_rate_limit_check(uuid, int)
  from public, anon, authenticated;

-- Comprobación rápida (no cambia datos reales: usa un UUID de prueba).
-- Debe devolver true (primer registro dentro del límite).
select public.gyste_push_subscribe_rate_limit_check(
  '00000000-0000-0000-0000-000000000000', 10
) as primera_llamada_debe_ser_true;
-- Limpiar la fila de prueba.
delete from public.gyste_push_subscribe_rate_limits
where user_id = '00000000-0000-0000-0000-000000000000';
