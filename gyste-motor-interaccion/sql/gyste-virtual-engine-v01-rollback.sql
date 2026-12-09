-- MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — ROLLBACK.
-- Retira SOLO lo añadido por gyste-virtual-engine-v01.sql, en orden
-- inverso. No toca ninguna tabla ni dato preexistente: la única
-- columna añadida sobre una tabla existente (posts.is_virtual_author)
-- se elimina; las filas reales de `posts` no se ven afectadas porque
-- la columna nació con DEFAULT false y nadie la necesitaba antes.
-- Escrito por Muse; no ejecutado. ChatGPT lo revisa y lo ejecuta
-- solo si decide revertir la migración.

BEGIN;

DROP TABLE IF EXISTS gyste_virtual_log;
DROP TABLE IF EXISTS gyste_virtual_memory;
DROP TABLE IF EXISTS gyste_virtual_jobs;
DROP TABLE IF EXISTS gyste_virtual_personality;
DROP TABLE IF EXISTS gyste_virtual_config;

ALTER TABLE posts DROP COLUMN IF EXISTS is_virtual_author;

COMMIT;
