-- GYSTE: límite de envíos push ATÓMICO (fail closed) — v01
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Revisión de ChatGPT (2026-12-09).
--
-- Qué es: la función gyste_push_rate_limit_check(p_sender_id, p_limit)
-- comprueba y actualiza el contador de envíos de un remitente en UNA SOLA
-- sentencia atómica (INSERT ... ON CONFLICT DO UPDATE ... RETURNING).
-- Dos peticiones simultáneas no pueden pasar las dos con el mismo contador:
-- el upsert bloquea la fila. Si la función falla (tabla ausente, error),
-- la Edge Function NO envía nada (fail closed): devuelve 500
-- rate_limit_unavailable.
--
-- Ventana fija de 1 hora, límite por defecto 30/hora (la función recibe
-- p_limit; la Edge Function pasa PUSH_RATE_LIMIT_PER_HOUR).
-- No borra ni modifica ninguna otra tabla. La tabla
-- gyste_push_rate_limits ya la crea la migración v02; aquí se crea
-- también por si se ejecuta este archivo solo (IF NOT EXISTS).

create table if not exists public.gyste_push_rate_limits (
  sender_id uuid not null primary key,
  window_start timestamptz not null default now(),
  count int not null default 1,
  updated_at timestamptz not null default now()
);

-- RLS activado en la tabla incluso cuando este archivo se ejecuta solo
-- (independiente de las demás migraciones). Sin políticas para anon ni
-- authenticated: nadie salvo service_role puede leer ni tocar los
-- contadores. La función solo la llama la Edge Function con service_role.
alter table public.gyste_push_rate_limits enable row level security;

create or replace function public.gyste_push_rate_limit_check(
  p_sender_id uuid,
  p_limit int
)
returns boolean
language plpgsql
as $$
declare
  v_count int;
begin
  insert into public.gyste_push_rate_limits (sender_id, window_start, count)
  values (p_sender_id, now(), 1)
  on conflict (sender_id) do update
    set window_start = case
        when gyste_push_rate_limits.window_start < now() - interval '1 hour'
        then now()
        else gyste_push_rate_limits.window_start
      end,
      count = case
        when gyste_push_rate_limits.window_start < now() - interval '1 hour'
        then 1
        else gyste_push_rate_limits.count + 1
      end,
      updated_at = now()
  returning count into v_count;

  return v_count <= p_limit;
end;
$$;

-- Solo la función Edge (service_role) la llama. Sin acceso para anon ni
-- authenticated: un usuario no puede consultar ni manipular su contador.
-- El permiso a service_role se concede explícitamente (la función se
-- ejecuta con la clave de servicio de la Edge Function).
grant execute on function public.gyste_push_rate_limit_check(uuid, int)
  to service_role;
revoke execute on function public.gyste_push_rate_limit_check(uuid, int)
  from public, anon, authenticated;

-- Comprobación rápida (después de ejecutar, con service_role o en el
-- editor SQL):
--   select public.gyste_push_rate_limit_check(gen_random_uuid(), 30);
-- Debe devolver true la primera vez. Repetir 30 veces con el mismo UUID
-- y la 31ª debe devolver false.
