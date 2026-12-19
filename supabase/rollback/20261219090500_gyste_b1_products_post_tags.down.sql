-- Reversión de B1 (NO ejecutar sin autorización expresa del fundador).
-- Paso 1 (no destructivo, preferido): desactivar las tablas nuevas sin borrar nada.
revoke all on public.gyste_products, public.gyste_post_tags from authenticated;
-- Paso 2 (DESTRUCTIVO, solo con permiso expreso y tras copiar ambas tablas a gyste_backup_*):
-- drop table if exists public.gyste_post_tags;
-- drop table if exists public.gyste_products;
-- Paso 3: si algo existente se dañara, restaurar desde gyste_backup_20261219 (consultar antes).
