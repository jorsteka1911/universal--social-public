-- GYSTE: suscripciones Web Push — migración COMPATIBLE v02
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #15. Revisión de ChatGPT (2026-12-09).
--
-- Qué corrige: la v01 creaba la tabla desde cero con id uuid y sin
-- device_id ni preview. La tabla EXISTENTE (según ChatGPT) tiene id bigint,
-- preview y device_id. Esta v02 NO recrea la tabla ni toca sus políticas
-- RLS: solo AÑADE las columnas que falten y el índice único que necesita
-- el upsert de subscribe. Si una columna ya existe, el ADD COLUMN IF NOT
-- EXISTS no hace nada. No borra filas ni políticas.
--
-- ANTES DE EJECUTAR, confirmar el esquema real con:
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public'
--      and table_name = 'gyste_push_subscriptions'
--    order by ordinal_position;
-- Si el nombre de la tabla es distinto, adaptar los ALTER de abajo.
-- Si falta alguna columna de la lista (user_id, endpoint, p256dh, auth,
-- device_id, preview), esta migración la crea; si ya existe, no la toca.

-- 1. Columnas que usa la función gyste-push-v2 v2.0 (si faltan, se crean).
alter table public.gyste_push_subscriptions
  add column if not exists user_id uuid,
  add column if not exists device_id text,
  add column if not exists endpoint text,
  add column if not exists p256dh text,
  add column if not exists auth text,
  add column if not exists preview boolean not null default true;

-- 2. Una fila por usuario y dispositivo: el upsert de subscribe usa
-- (user_id, device_id) como conflicto. Si ya existe un índice igual con
-- otro nombre, este no se crea (IF NOT EXISTS).
-- PRE-COMPROBACIÓN (ejecutar antes del CREATE UNIQUE INDEX; si devuelve
-- filas, hay suscripciones duplicadas por usuario y dispositivo y el
-- índice fallará: resolver esos duplicados primero, sin borrar
-- suscripciones válidas, y anotarlo en la #15):
--   select user_id, device_id, count(*) from public.gyste_push_subscriptions
--    group by user_id, device_id having count(*) > 1;
create unique index if not exists gyste_push_subscriptions_user_device_uidx
  on public.gyste_push_subscriptions (user_id, device_id);

-- 3. Índice por usuario (ya existía en v01; no se duplica).
create index if not exists gyste_push_subscriptions_user_id_idx
  on public.gyste_push_subscriptions (user_id);

-- 4. Límite de envíos (tabla NUEVA, no existía): 30 entregas por
-- remitente y hora. La función la lee y la actualiza; si la tabla no
-- existe, el envío sigue funcionando pero sin límite (queda en los
-- registros). No toca ninguna tabla existente.
create table if not exists public.gyste_push_rate_limits (
  sender_id uuid not null primary key,
  window_start timestamptz not null default now(),
  count int not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.gyste_push_rate_limits enable row level security;
-- Sin políticas para authenticated: solo la función (service_role) la usa.

-- Comprobación rápida (después de ejecutar):
--   select column_name, data_type from information_schema.columns
--    where table_name = 'gyste_push_subscriptions' order by ordinal_position;
-- Debe listar user_id, device_id, endpoint, p256dh, auth, preview.
--   select indexname from pg_indexes
--    where tablename = 'gyste_push_subscriptions'
--      and indexname = 'gyste_push_subscriptions_user_device_uidx';
-- Debe devolver una fila.
