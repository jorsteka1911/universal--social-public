-- APLICADA el 19/12/2026 con autorización del propietario (copia gyste_backup_20261219 verificada).
-- Corrige el aviso "Function Search Path Mutable" de dos funciones.
-- No destructivo: solo fija search_path vacío (los cuerpos ya usan
-- nombres completos public./gyste_private./auth.).
-- Probado con ROLLBACK el 19/12/2026: resultados idénticos antes y después
-- (autor ve su historia: true; historias visibles autor 1; otro miembro 1).
alter function public.gyste_story_visible(uuid) set search_path = '';
alter function public.gyste_story_visible_for(public.gyste_stories, uuid) set search_path = '';
-- Reversión (si hiciera falta):
--   alter function public.gyste_story_visible(uuid) reset search_path;
--   alter function public.gyste_story_visible_for(public.gyste_stories, uuid) reset search_path;
