-- r182 · Escenario de pruebas (base aislada o producción dentro de un bloque que se deshace).
-- Usa solo cuentas ficticias @gyste.invalid. Termina con RAISE EXCEPTION: todo se deshace.
-- Producción 2026-12-20 tras aplicar: 34/34 como se esperaba (R1–R33 + R4b); 0 cuentas ficticias después.
do $do$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); m uuid := gen_random_uuid(); x uuid := gen_random_uuid(); e uuid := gen_random_uuid();
  ahora bigint := extract(epoch from now())::bigint; r text := ''; v text; n bigint;
  adulto text := to_char(current_date - interval '30 years', 'YYYY-MM-DD');
  menor text := to_char(current_date - interval '17 years', 'YYYY-MM-DD');
  justo text := to_char(current_date - interval '18 years', 'YYYY-MM-DD');
begin
  -- R1 registro adulto con fecha
  begin
    insert into auth.users(id, email, aud, role, created_at, updated_at, raw_user_meta_data) values (a, 'r182-a@gyste.invalid', 'authenticated', 'authenticated', now(), now(), jsonb_build_object('display_name','A','birth_date',adulto));
    r := r || E'\nR1 registro adulto → OK';
  exception when others then r := r || E'\nR1 registro adulto → RECHAZADO (MAL): ' || sqlerrm; end;
  select count(*) into n from gyste_private.birth_dates where user_id = a and birth_date = adulto::date and source = 'signup';
  r := r || E'\nR2 fecha guardada en tabla privada (esperado 1) → ' || n;
  select coalesce((raw_user_meta_data ? 'birth_date')::text,'null') into v from auth.users where id = a;
  r := r || E'\nR3 fecha quitada de los datos de la cuenta/token (esperado false) → ' || v;
  select raw_user_meta_data->>'display_name' into v from auth.users where id = a;
  r := r || E'\nR4 nombre conservado (esperado A) → ' || coalesce(v,'null');
  -- R4b solo en producción (la base aislada no tiene la tabla de perfiles con su disparador):
  -- select count(*) into n from public.gyste_profiles where user_id = a; → esperado 1 (salió 1 el 2026-12-20)
  -- R5 menor rechazado
  begin
    insert into auth.users(id, email, aud, role, created_at, updated_at, raw_user_meta_data) values (m, 'r182-m@gyste.invalid', 'authenticated', 'authenticated', now(), now(), jsonb_build_object('birth_date',menor));
    r := r || E'\nR5 registro de menor (17) → ACEPTADO (MAL)';
  exception when others then r := r || E'\nR5 registro de menor (17) → RECHAZADO: ' || left(sqlerrm,80); end;
  select count(*) into n from auth.users where id = m; r := r || E'\nR6 cuenta del menor no creada (esperado 0) → ' || n;
  -- R7 18 justos hoy
  begin
    insert into auth.users(id, email, aud, role, created_at, updated_at, raw_user_meta_data) values (x, 'r182-x@gyste.invalid', 'authenticated', 'authenticated', now(), now(), jsonb_build_object('birth_date',justo));
    r := r || E'\nR7 cumple 18 hoy → OK';
  exception when others then r := r || E'\nR7 cumple 18 hoy → RECHAZADO (MAL): ' || sqlerrm; end;
  -- R8 fecha basura
  begin
    insert into auth.users(id, email, aud, role, created_at, updated_at, raw_user_meta_data) values (gen_random_uuid(), 'r182-z@gyste.invalid', 'authenticated', 'authenticated', now(), now(), jsonb_build_object('birth_date','2000-02-31'));
    r := r || E'\nR8 fecha imposible → ACEPTADA (MAL)';
  exception when others then r := r || E'\nR8 fecha imposible 2000-02-31 → RECHAZADO: ' || left(sqlerrm,70); end;
  begin
    insert into auth.users(id, email, aud, role, created_at, updated_at, raw_user_meta_data) values (gen_random_uuid(), 'r182-z2@gyste.invalid', 'authenticated', 'authenticated', now(), now(), jsonb_build_object('birth_date','1850-01-01'));
    r := r || E'\nR9 fecha 1850 → ACEPTADA (MAL)';
  exception when others then r := r || E'\nR9 fecha 1850 → RECHAZADO: ' || left(sqlerrm,70); end;
  -- R10 registro antiguo sin fecha (versión vieja de la app): permitido, sin inventar fecha
  insert into auth.users(id, email, aud, role, created_at, updated_at, raw_user_meta_data) values (b, 'r182-b@gyste.invalid', 'authenticated', 'authenticated', now(), now(), '{"display_name":"B"}');
  select count(*) into n from gyste_private.birth_dates where user_id = b;
  r := r || E'\nR10 registro sin fecha permitido y SIN fecha inventada (esperado 0) → ' || n;
  -- R11 inicio de sesión / recuperación: cambios normales de la cuenta no se ven afectados
  begin
    update auth.users set email = email where id in (a, b);
    -- En producción además: update auth.users set last_sign_in_at = now(), recovery_token = '' where id in (a, b); → OK
    update auth.users set raw_user_meta_data = raw_user_meta_data || '{"x":1}' where id in (a, b);
    r := r || E'\nR11 cambios normales de la cuenta (inicio de sesión, recuperación, datos) → OK';
  exception when others then r := r || E'\nR11 cambios normales → FALLO (MAL): ' || sqlerrm; end;
  -- R12 meter una fecha de menor por los datos de la cuenta → rechazado
  begin
    update auth.users set raw_user_meta_data = raw_user_meta_data || jsonb_build_object('birth_date',menor) where id = b;
    r := r || E'\nR12 B mete fecha de menor por los datos de la cuenta → ACEPTADO (MAL)';
  exception when others then r := r || E'\nR12 B mete fecha de menor por los datos de la cuenta → RECHAZADO'; end;
  -- R13 A intenta cambiar su fecha por los datos de la cuenta → no cambia
  update auth.users set raw_user_meta_data = raw_user_meta_data || jsonb_build_object('birth_date','1990-01-01') where id = a;
  select birth_date::text into v from gyste_private.birth_dates where user_id = a;
  r := r || E'\nR13 A intenta cambiarla por los datos de la cuenta (sigue igual) → ' || (v = adulto)::text;

  -- Como usuarios
  -- R14 lectura directa de la tabla
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin execute 'select count(*) from gyste_private.birth_dates' into n; r := r || E'\nR14 B lee la tabla privada → LEÍDO ' || n || ' (MAL)';
  exception when others then r := r || E'\nR14 B lee la tabla privada directamente → RECHAZADO'; end;
  begin execute 'update gyste_private.birth_dates set birth_date=''1990-01-01''' ; r := r || E'\nR15 B modifica la tabla → OK (MAL)';
  exception when others then r := r || E'\nR15 B modifica la tabla directamente → RECHAZADO'; end;
  begin execute 'insert into gyste_private.birth_dates(user_id,birth_date,source) values ($1,''1990-01-01'',''app'')' using b; r := r || E'\nR16 B inserta en la tabla → OK (MAL)';
  exception when others then r := r || E'\nR16 B inserta directamente → RECHAZADO'; end;
  execute 'select coalesce(public.gyste_my_birth_date()::text,''null'')' into v; r := r || E'\nR17 B ve su fecha (esperado null) → ' || v;
  begin execute 'select public.gyste_set_birth_date($1::date)' using menor; r := r || E'\nR18 B da fecha de menor → ACEPTADA (MAL)';
  exception when others then r := r || E'\nR18 B da fecha de menor → RECHAZADO: ' || left(sqlerrm,60); end;
  begin execute 'select public.gyste_set_birth_date($1::date)' using to_char(current_date + 1,'YYYY-MM-DD'); r := r || E'\nR19 fecha futura → ACEPTADA (MAL)';
  exception when others then r := r || E'\nR19 B da fecha futura → RECHAZADO'; end;
  execute 'select public.gyste_set_birth_date(''1985-06-15'')::text' into v; r := r || E'\nR20 B da su fecha (adulto) → ' || v;
  execute 'select public.gyste_my_birth_date()::text' into v; r := r || E'\nR21 B ve SU fecha → ' || v;
  begin execute 'select public.gyste_set_birth_date(''1970-01-01'')'; r := r || E'\nR22 B la da otra vez → ACEPTADA (MAL)';
  exception when others then r := r || E'\nR22 B intenta darla otra vez → RECHAZADO: ' || left(sqlerrm,60); end;
  -- R23 corrección sin identificación reciente
  begin execute 'select public.gyste_correct_birth_date(''1986-06-15'')'; r := r || E'\nR23 corregir sin contraseña reciente → ACEPTADO (MAL)';
  exception when others then r := r || E'\nR23 corregir sin contraseña reciente → RECHAZADO'; end;
  execute 'reset role';
  -- con identificación de hace 1 h
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','amr',json_build_array(json_build_object('method','password','timestamp',ahora-3600)))::text, true);
  execute 'set local role authenticated';
  begin execute 'select public.gyste_correct_birth_date(''1986-06-15'')'; r := r || E'\nR24 corregir con contraseña de hace 1 h → ACEPTADO (MAL)';
  exception when others then r := r || E'\nR24 corregir con contraseña de hace 1 h → RECHAZADO'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated','amr',json_build_array(json_build_object('method','password','timestamp',ahora)))::text, true);
  execute 'set local role authenticated';
  begin execute 'select public.gyste_correct_birth_date($1::date)' using menor; r := r || E'\nR25 corregir a menor → ACEPTADO (MAL)';
  exception when others then r := r || E'\nR25 corregir a fecha de menor → RECHAZADO'; end;
  execute 'select public.gyste_correct_birth_date(''1986-06-15'')::text' into v; r := r || E'\nR26 corregir con contraseña reciente → ' || v;
  execute 'select public.gyste_my_birth_date()::text' into v; r := r || E'\nR27 fecha corregida → ' || v;
  begin execute 'select public.gyste_correct_birth_date(''1987-06-15'')'; r := r || E'\nR28 segunda corrección el mismo mes → ACEPTADO (MAL)';
  exception when others then r := r || E'\nR28 segunda corrección en menos de 30 días → RECHAZADO'; end;
  execute 'reset role';
  -- R29 A no ve la fecha de B, anónimo nada
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  execute 'set local role authenticated';
  execute 'select public.gyste_my_birth_date()::text' into v; r := r || E'\nR29 A solo ve la suya (esperado ' || adulto || ') → ' || v;
  execute 'reset role';
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  begin execute 'select public.gyste_my_birth_date()'; r := r || E'\nR30 anónimo usa la función → OK (MAL)';
  exception when others then r := r || E'\nR30 anónimo usa la función → RECHAZADO'; end;
  begin execute 'select count(*) from gyste_private.birth_dates' into n; r := r || E'\nR31 anónimo lee la tabla → LEÍDO (MAL)';
  exception when others then r := r || E'\nR31 anónimo lee la tabla → RECHAZADO'; end;
  execute 'reset role';
  -- R32 perfiles sin edad ni cumpleaños
  select count(*) into n from information_schema.columns where table_schema='public' and (column_name ilike '%birth%' or column_name ilike '%nacim%' or column_name ilike '%cumple%' or column_name = 'age');
  r := r || E'\nR32 columnas de edad/cumpleaños en tablas públicas (esperado 0) → ' || n;
  -- R33 borrado definitivo de la cuenta (como la Fase 2) se lleva la fecha
  insert into auth.users(id, email, aud, role, created_at, updated_at, raw_user_meta_data) values (e, 'r182-e@gyste.invalid', 'authenticated', 'authenticated', now(), now(), jsonb_build_object('birth_date',adulto));
  delete from auth.users where id = e;
  select count(*) into n from gyste_private.birth_dates where user_id = e;
  r := r || E'\nR33 al borrar definitivamente la cuenta, su fecha desaparece (esperado 0) → ' || n;
  raise exception 'PRUEBA R182 (todo se deshace):%', r;
end $do$;
