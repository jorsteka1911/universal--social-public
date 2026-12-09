-- GYSTE: suscripciones Web Push (notificaciones) — migración v01
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Idempotente: se puede ejecutar más de una vez sin duplicar objetos.
-- No borra publicaciones, perfiles, cuentas, mensajes ni suscripciones existentes.
--
-- Qué es: cada fila es un dispositivo/navegador que aceptó las notificaciones
-- de un usuario. La Edge Function gyste-push-v2 lee esta tabla (con la clave
-- de servicio, que no está limitada por RLS) y envía a cada endpoint.
-- El cliente de GYSTE debe guardar aquí la suscripción cuando el usuario
-- acepta las notificaciones (permiso + service worker + suscripción VAPID).
-- Si el cliente ya guarda las suscripciones en otra tabla, adaptar el nombre
-- de la tabla y las columnas en la función (index.ts) en vez de crear esta.
-- Nunca guardar aquí la clave privada VAPID ni la clave de servicio.

create table if not exists public.gyste_push_subscriptions (
  id uuid not null default gen_random_uuid() primary key,
  user_id uuid not null,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (endpoint)
);

-- Un usuario puede tener varias suscripciones (móvil, ordenador...).
-- El endpoint es único: el mismo navegador no se registra dos veces.
create index if not exists gyste_push_subscriptions_user_id_idx
  on public.gyste_push_subscriptions (user_id);

alter table public.gyste_push_subscriptions enable row level security;

-- Lectura: cada usuario solo ve sus propias suscripciones.
drop policy if exists "gyste_push_subscriptions_select" on public.gyste_push_subscriptions;
create policy "gyste_push_subscriptions_select" on public.gyste_push_subscriptions
  for select to authenticated using (user_id = auth.uid());

-- Escritura: solo filas propias (el cliente registra su propio dispositivo).
drop policy if exists "gyste_push_subscriptions_insert" on public.gyste_push_subscriptions;
create policy "gyste_push_subscriptions_insert" on public.gyste_push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "gyste_push_subscriptions_update" on public.gyste_push_subscriptions;
create policy "gyste_push_subscriptions_update" on public.gyste_push_subscriptions
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Borrado: el propio usuario (al desactivar notificaciones) o la función
-- (cuando el servicio push responde 404/410, con la clave de servicio).
drop policy if exists "gyste_push_subscriptions_delete" on public.gyste_push_subscriptions;
create policy "gyste_push_subscriptions_delete" on public.gyste_push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.gyste_push_subscriptions to authenticated;

-- Comprobación rápida (después de ejecutar):
--   select count(*) from public.gyste_push_subscriptions;
-- Debe devolver 0 al principio (sin error). Las filas aparecen cuando un
-- usuario acepta las notificaciones en la app.
