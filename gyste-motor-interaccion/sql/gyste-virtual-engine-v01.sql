-- MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Migración
-- ADITIVA. Escrita por Muse; NO ejecutada en ningún Postgres desde
-- este entorno. ChatGPT debe revisarla contra el esquema vivo antes
-- de aplicarla (ver INSTRUCCIONES_CHATGPT.md).
--
-- Qué añade (todo nuevo, nada existente se modifica salvo UNA
-- columna justificada):
--   * gyste_virtual_config      — interruptor general y límites.
--   * gyste_virtual_personality — personalidad por perfil demo.
--   * gyste_virtual_jobs        — cola idempotente del motor.
--   * gyste_virtual_memory      — memoria de conversación acotada.
--   * gyste_virtual_log         — registro de respuestas y errores.
--   * posts.is_virtual_author   — ÚNICA columna sobre tabla existente.
--     Justificación: las publicaciones programadas del motor se
--     escriben en `posts`; esta marca permite separar SIEMPRE las
--     estadísticas de autoría virtual de las reales (junto a
--     is_demo) y filtrarlas en cualquier consulta. DEFAULT false:
--     todo lo real queda en false sin tocar filas existentes.
--     (Las respuestas en comentarios y mensajes usan las marcas
--     is_demo ya previstas por la semilla en sus tablas; los nombres
--     de esas tablas están A VERIFICAR en el esquema vivo, por eso
--     aquí no se altera ninguna otra tabla existente.)
--
-- SUPOSICIONES A VERIFICAR EN EL ESQUEMA VIVO (ChatGPT):
--   S1. La clave de gyste_profiles es `user_id` (así la usa la
--       inserción de la Semilla, semilla.sql). Si fuera otra, ajustar
--       las dos FK de este archivo antes de aplicar.
--   S2. `posts` admite la columna nueva sin conflicto de nombre.
--   S3. El patrón de «administrador» para la lectura del panel: se
--       deja SIN política de lectura para clientes (denegado por
--       defecto); el panel debe leer mediante service role en el
--       servidor o mediante una política que ChatGPT defina con el
--       mecanismo real de roles/admin de GYSTE (a verificar).

BEGIN;

-- 1) Columna aditiva justificada (ver cabecera).
ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS is_virtual_author boolean NOT NULL DEFAULT false;

-- 2) Configuración global del motor (fila única, id = 1).
--    El motor nace APAGADO: motor_activo = false por defecto.
CREATE TABLE IF NOT EXISTS gyste_virtual_config (
  id integer PRIMARY KEY CHECK (id = 1),
  motor_activo boolean NOT NULL DEFAULT false,
  limites jsonb NOT NULL DEFAULT '{
    "maxRespuestasPorUsuarioHora": 10,
    "maxAccionesPorPersonajeHora": 30,
    "maxAccionesPorPersonajeDia": 120,
    "maxAccionesGlobalHora": 200,
    "profundidadMaxHilo": 1,
    "maxTurnosConversacion": 20
  }'::jsonb,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
INSERT INTO gyste_virtual_config (id) VALUES (1)
  ON CONFLICT (id) DO NOTHING;

-- 3) Personalidad por personaje (derivada de la semilla).
CREATE TABLE IF NOT EXISTS gyste_virtual_personality (
  profile_id uuid PRIMARY KEY
    REFERENCES gyste_profiles(user_id) ON DELETE CASCADE, -- S1: verificar
  personalidad jsonb NOT NULL,
  activado boolean NOT NULL DEFAULT false,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- 4) Cola de trabajos idempotente.
CREATE TABLE IF NOT EXISTS gyste_virtual_jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clave_idempotencia text NOT NULL UNIQUE,
  tipo text NOT NULL,
  personaje_id uuid NOT NULL
    REFERENCES gyste_profiles(user_id) ON DELETE CASCADE, -- S1: verificar
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  estado text NOT NULL DEFAULT 'pendiente'
    CHECK (estado IN ('pendiente','en_curso','hecho','muerto')),
  intentos integer NOT NULL DEFAULT 0,
  proximo_intento_en timestamptz NOT NULL DEFAULT now(),
  ultimo_error text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  terminado_en timestamptz
);
CREATE INDEX IF NOT EXISTS gyste_virtual_jobs_listos_idx
  ON gyste_virtual_jobs (estado, proximo_intento_en);

-- 5) Memoria de conversación acotada (clave personaje+usuario+hilo).
CREATE TABLE IF NOT EXISTS gyste_virtual_memory (
  clave_conversacion text PRIMARY KEY,
  personaje_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  hilo_id text NOT NULL,
  turnos jsonb NOT NULL DEFAULT '[]'::jsonb,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- 6) Registro de respuestas y errores (origen siempre explícito).
CREATE TABLE IF NOT EXISTS gyste_virtual_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  personaje_id uuid,
  usuario_id uuid,
  evento_id text,
  accion text NOT NULL
    CHECK (accion IN ('responder','publicar','bienvenida','ninguna')),
  origen text
    CHECK (origen IS NULL OR origen IN ('jordaykat','fallback_determinista')),
  motivo text,
  creado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gyste_virtual_log_personaje_idx
  ON gyste_virtual_log (personaje_id, creado_en DESC);

-- 7) RLS: todo denegado por defecto para clientes. Sin políticas de
--    acceso para anon/authenticated: solo el service role del
--    servidor (que omite RLS) lee y escribe. La lectura del panel de
--    administración se hará por esa misma vía de servidor, o con la
--    política de administrador que ChatGPT defina según S3.
ALTER TABLE gyste_virtual_config      ENABLE ROW LEVEL SECURITY;
ALTER TABLE gyste_virtual_personality ENABLE ROW LEVEL SECURITY;
ALTER TABLE gyste_virtual_jobs        ENABLE ROW LEVEL SECURITY;
ALTER TABLE gyste_virtual_memory      ENABLE ROW LEVEL SECURITY;
ALTER TABLE gyste_virtual_log         ENABLE ROW LEVEL SECURITY;

COMMIT;
