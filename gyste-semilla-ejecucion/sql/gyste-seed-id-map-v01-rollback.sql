-- gyste-seed-id-map-v01-rollback.sql
-- Retira SOLO lo que crea gyste-seed-id-map-v01.sql.
--
-- ORDEN SEGURO: ejecuta este rollback AL FINAL del rollback completo
-- de la importación (ver PROCEDIMIENTO_EJECUCION.md, sección
-- «Rollback completo»): primero se deshace la carga guiándose por
-- esta tabla y solo cuando ya no hace falta se borra la tabla.

DROP TABLE IF EXISTS public.gyste_seed_id_map;
