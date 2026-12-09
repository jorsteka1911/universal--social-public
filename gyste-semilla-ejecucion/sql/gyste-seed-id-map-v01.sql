-- gyste-seed-id-map-v01.sql
-- Tabla de mapa staging -> Auth de la Semilla Social de GYSTE.
--
-- ADITIVO: no toca ninguna tabla existente. Las columnas is_demo y
-- posts.is_virtual_author ya las creó la migración de ChatGPT
-- (gyste_seed_staging_and_attribution); aquí no se repiten.
--
-- La usa la función Edge `gyste-semilla-importar` para que la carga sea
-- reanudable y auditable: cada identidad y cada contenido importado
-- queda registrado con su UUID de destino, y el rollback se guía por
-- esta tabla (nunca por listas escritas a mano).
--
-- Seguridad: RLS activada y SIN políticas para clientes: ningún usuario
-- de la app puede leerla ni escribirla. Solo el rol de servicio
-- (service role, que usa la función Edge) la alcanza, porque bypassa
-- RLS. No contiene contraseñas ni secretos: solo UUID y marcas de
-- tiempo.
--
-- ESTADO: escrito, NO ejecutado en el entorno de Muse (sin
-- credenciales de Supabase, por diseño). Lo aplica ChatGPT (acceso SQL
-- administrativo) o Jorge desde el editor SQL del panel, ANTES de la
-- primera invocación de la función.

CREATE TABLE IF NOT EXISTS public.gyste_seed_id_map (
  seed_kind   text NOT NULL CHECK (seed_kind IN ('perfil', 'publicacion', 'historia')),
  seed_id     uuid NOT NULL,
  auth_user_id uuid,
  dest_id     uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (seed_kind, seed_id)
);

COMMENT ON TABLE public.gyste_seed_id_map IS
  'Mapa staging -> Auth/destino de la Semilla Social GYSTE. Solo service role. Sin datos personales ni secretos.';

ALTER TABLE public.gyste_seed_id_map ENABLE ROW LEVEL SECURITY;

-- Sin políticas a propósito: con RLS activada y ninguna política, el
-- acceso de clientes (anon/authenticated) queda denegado por completo
-- y solo el service role (bypass de RLS) puede operar la tabla.
