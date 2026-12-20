-- r183 v5 · APAGADO seguro de «El Patio» (reversión SIN BORRAR NADA).
-- Quita TODOS los permisos de El Patio: funciones públicas y privadas, tablas. No borra tablas, filas, funciones
-- ni políticas. La app detecta el permiso denegado y muestra «El Patio llega muy pronto». Los datos quedan intactos
-- e inaccesibles. Las publicaciones familiares ya hechas siguen siendo visibles SOLO para su audiencia guardada
-- (reglas de publicaciones existentes); no se exponen a nadie más.
-- v5: la regla de lectura de posts (gyste_family_posts_guard) SE QUEDA y su función gyste_private.family_post_ok_v1
-- CONSERVA su permiso: si se le quitara, TODAS las consultas de publicaciones fallarían. Con El Patio apagado, la regla
-- sigue protegiendo las publicaciones familiares ya hechas (solo autora o miembros activos con cuenta activa).
-- Candado: solo actúa si están todos los objetos de r183 v5.
begin;
do $$
begin
  if to_regclass('public.gyste_family_groups') is null or to_regclass('public.gyste_family_members') is null
     or to_regclass('public.gyste_family_posts') is null or to_regclass('gyste_private.family_rate') is null
     or (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where (n.nspname = 'public' and p.proname in ('gyste_family_create','gyste_family_preview','gyste_family_join',
                 'gyste_family_set_follow','gyste_family_publish','gyste_family_leave','gyste_family_transfer',
                 'gyste_family_new_code','gyste_family_invites_off','gyste_family_remove'))
            or (n.nspname = 'gyste_private' and p.proname in ('family_guard_v1','family_rate_v1','family_member_v1',
                 'family_code_v1','family_link_v1','family_audience_v1','family_handover_v1','family_post_ok_v1'))) <> 18 then
    raise exception 'r183 apagado: no están todos los objetos de r183 v5; no se toca nada';
  end if;
end $$;
revoke select on public.gyste_family_groups, public.gyste_family_members, public.gyste_family_posts from authenticated;
revoke execute on function public.gyste_family_create(text, text, text, boolean), public.gyste_family_join(text, boolean),
  public.gyste_family_set_follow(uuid, boolean), public.gyste_family_publish(uuid, jsonb), public.gyste_family_leave(uuid),
  public.gyste_family_transfer(uuid, uuid), public.gyste_family_new_code(uuid, int), public.gyste_family_invites_off(uuid),
  public.gyste_family_remove(uuid, uuid) from authenticated;
revoke execute on function public.gyste_family_preview(text) from anon, authenticated;
revoke execute on function gyste_private.family_member_v1(uuid) from authenticated;
do $$
begin
  if has_function_privilege('authenticated', 'public.gyste_family_join(text, boolean)', 'execute')
     or has_function_privilege('anon', 'public.gyste_family_preview(text)', 'execute')
     or has_table_privilege('authenticated', 'public.gyste_family_members', 'select') then
    raise exception 'r183 apagado: quedó algún permiso; no se aplica';
  end if;
  if not has_function_privilege('authenticated', 'gyste_private.family_post_ok_v1(uuid, uuid)', 'execute') then
    raise exception 'r183 apagado: la regla de publicaciones necesita family_post_ok_v1; no se aplica';
  end if;
end $$;
commit;
-- Volver a encender (solo con autorización): ejecutar de nuevo el bloque 5 «Permisos» de 20261220_grupo_familiar.sql
-- y el grant select de las tablas.
