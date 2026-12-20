-- r182 · REVERSIÓN segura. Quita los 2 disparadores y las 5 funciones de r182.
-- NO borra la tabla gyste_private.birth_dates ni las fechas guardadas (se conservan, inaccesibles para usuarios).
-- Candado: solo actúa si están exactamente los objetos de r182; si falta alguno, no toca nada.
begin;
do $$
begin
  if to_regclass('gyste_private.birth_dates') is null
     or to_regprocedure('gyste_private.birth_date_adult_v1(date)') is null
     or to_regprocedure('gyste_private.birth_date_signup_check_v1()') is null
     or to_regprocedure('gyste_private.birth_date_signup_store_v1()') is null
     or to_regprocedure('public.gyste_set_birth_date(date)') is null
     or to_regprocedure('public.gyste_my_birth_date()') is null
     or to_regprocedure('public.gyste_correct_birth_date(date)') is null
     or (select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass
         and tgname in ('gyste_birth_date_signup_check', 'gyste_birth_date_signup_store')) <> 2 then
    raise exception 'r182 reversión: no están todos los objetos de r182; no se toca nada';
  end if;
end $$;
drop trigger gyste_birth_date_signup_check on auth.users;
drop trigger gyste_birth_date_signup_store on auth.users;
drop function public.gyste_set_birth_date(date);
drop function public.gyste_my_birth_date();
drop function public.gyste_correct_birth_date(date);
drop function gyste_private.birth_date_signup_check_v1();
drop function gyste_private.birth_date_signup_store_v1();
drop function gyste_private.birth_date_adult_v1(date);
commit;
