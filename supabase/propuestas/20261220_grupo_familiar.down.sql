-- r183 v2 · APAGADO seguro de «El Patio» (reversión sin borrar nada).
-- No borra tablas, filas, funciones ni políticas: solo QUITA LOS PERMISOS, así El Patio deja de funcionar
-- para todo el mundo y la app muestra «El Patio llega muy pronto». Los datos quedan intactos e inaccesibles.
-- Para volver a encenderlo basta con volver a dar los mismos permisos (ver el final del archivo).
-- Los seguimientos creados al unirse se conservan (son seguimientos normales que cada persona puede quitar).
-- Candado: solo actúa si están todos los objetos de r183.
begin;
do $$
begin
  if to_regclass('public.gyste_family_groups') is null or to_regclass('public.gyste_family_members') is null
     or (select count(*) from pg_proc where proname in ('gyste_family_create','gyste_family_preview','gyste_family_join',
         'gyste_family_leave','gyste_family_new_code','gyste_family_remove','family_member_v1','family_code_v1')) <> 8 then
    raise exception 'r183 apagado: no están todos los objetos de r183; no se toca nada';
  end if;
end $$;
revoke select on public.gyste_family_groups, public.gyste_family_members from authenticated;
revoke execute on function public.gyste_family_create(text, text, text) from authenticated;
revoke execute on function public.gyste_family_preview(text) from anon, authenticated;
revoke execute on function public.gyste_family_join(text) from authenticated;
revoke execute on function public.gyste_family_leave(uuid) from authenticated;
revoke execute on function public.gyste_family_new_code(uuid) from authenticated;
revoke execute on function public.gyste_family_remove(uuid, uuid) from authenticated;
commit;
-- Volver a encender (solo con autorización):
--   grant select on public.gyste_family_groups, public.gyste_family_members to authenticated;
--   grant execute on function public.gyste_family_create(text, text, text), public.gyste_family_join(text),
--     public.gyste_family_leave(uuid), public.gyste_family_new_code(uuid), public.gyste_family_remove(uuid, uuid) to authenticated;
--   grant execute on function public.gyste_family_preview(text) to anon, authenticated;
