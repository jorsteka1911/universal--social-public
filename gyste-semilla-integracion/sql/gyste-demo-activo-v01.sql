-- GYSTE — Semilla Social: estado activo/inactivo de los perfiles demo
-- para la sustitución reversible (módulo gyste-semilla-sustitucion-v02).
--
-- ESCRITO, NO EJECUTADO. Lo aplica ChatGPT en Supabase tras revisarlo,
-- como el resto de migraciones de la semilla.
--
-- Diseño: una sola columna aditiva en gyste_profiles.
--   demo_activo boolean NOT NULL DEFAULT true
-- Solo tiene significado en filas con is_demo = true; en filas reales
-- se ignora por completo (la sustitución jamás las toca: la
-- salvaguarda del módulo aborta si una fila no demo entra en el plan).
-- DEFAULT true = los perfiles demo nacen activos, incluidos los que
-- cree el disparador de alta de ChatGPT (que no conoce esta columna).
-- Desactivar un personaje = poner demo_activo = false en SU fila.
-- Nada se borra: ni el perfil, ni sus publicaciones, ni sus fotos.
-- Reincorporar = volver a ponerlo a true. Totalmente reversible.
--
-- Alternativa descartada: tabla aparte de estados. Se prefirió la
-- columna porque el cliente de GYSTE necesita filtrar los perfiles
-- demo inactivos en listados y buscador leyendo gyste_profiles, y una
-- tabla en un esquema no expuesto no sería legible por la app.

BEGIN;

ALTER TABLE public.gyste_profiles
  ADD COLUMN IF NOT EXISTS demo_activo boolean NOT NULL DEFAULT true;

COMMENT ON COLUMN public.gyste_profiles.demo_activo IS
  'Semilla Social: estado de la sustitución reversible. Solo significativo si is_demo = true. false = personaje retirado temporalmente por la sustitución 1:1; su contenido y sus fotos se conservan.';

-- Índice parcial para el trabajo periódico de sustitución y para los
-- listados de la app: solo indexa las filas demo.
CREATE INDEX IF NOT EXISTS gyste_profiles_demo_activo_idx
  ON public.gyste_profiles (demo_activo)
  WHERE is_demo = true;

COMMIT;
