-- GYSTE — Rollback de gyste-demo-activo-v01.sql
-- ESCRITO, NO EJECUTADO. Retira SOLO lo que la migración añadió:
-- el índice parcial y la columna demo_activo. Ningún dato de perfiles,
-- publicaciones o fotos se ve afectado (la columna es el único
-- artefacto; los estados que guardaba desaparecen con ella, que es
-- exactamente el significado de deshacer esta migración).

BEGIN;

DROP INDEX IF EXISTS public.gyste_profiles_demo_activo_idx;

ALTER TABLE public.gyste_profiles
  DROP COLUMN IF EXISTS demo_activo;

COMMIT;
