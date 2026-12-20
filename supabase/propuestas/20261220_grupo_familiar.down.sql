-- r183 · REVERSIÓN segura de «El Patio». Quita las 7 funciones y las 2 políticas.
-- NO borra las tablas ni los grupos (se conservan, inaccesibles). Los seguimientos creados al unirse se conservan
-- (son seguimientos normales que cada persona puede quitar).
-- Candado: solo actúa si están todos los objetos de r183.
begin;
do $$
begin
  if to_regclass('public.gyste_family_groups') is null or to_regclass('public.gyste_family_members') is null
     or (select count(*) from pg_proc where proname in ('gyste_family_create','gyste_family_preview','gyste_family_join',
         'gyste_family_leave','gyste_family_new_code','gyste_family_remove','family_member_v1','family_code_v1')) <> 8 then
    raise exception 'r183 reversión: no están todos los objetos de r183; no se toca nada';
  end if;
end $$;
revoke all on public.gyste_family_groups, public.gyste_family_members from authenticated;
drop policy gyste_family_groups_read on public.gyste_family_groups;
drop policy gyste_family_members_read on public.gyste_family_members;
drop function public.gyste_family_create(text, text);
drop function public.gyste_family_preview(text);
drop function public.gyste_family_join(text);
drop function public.gyste_family_leave(uuid);
drop function public.gyste_family_new_code(uuid);
drop function public.gyste_family_remove(uuid, uuid);
drop function gyste_private.family_member_v1(uuid);
drop function gyste_private.family_code_v1();
commit;
