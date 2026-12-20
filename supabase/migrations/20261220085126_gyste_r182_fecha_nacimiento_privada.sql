-- r182 · Fecha de nacimiento PRIVADA y comprobación de mayoría de edad en el servidor.
-- APLICADA en Supabase el 2026-12-20 (versión 20261220085126) con autorización del fundador. Copia exacta salvo comentarios.
-- Solo añade cosas nuevas: 1 tabla, 5 funciones y 2 disparadores. No borra ni cambia datos existentes.
-- No crea copia de seguridad porque no modifica ningún objeto que ya exista (lo comprueba la sección 0).
--
-- Qué hace:
--  * La fecha se guarda en gyste_private.birth_dates: fuera de la API pública, sin permisos para usuarios.
--    Ni el perfil, ni otras personas, ni la persona anónima pueden leerla. Solo la propia persona, por la función
--    public.gyste_my_birth_date(), ve SU fecha.
--  * Al registrarse, la app envía la fecha. El servidor la comprueba: si la persona tiene menos de 18 años, el
--    registro se rechaza, aunque alguien se salte la pantalla. La fecha se quita de los datos de la cuenta
--    (no viaja en el token) y se guarda solo en la tabla privada.
--  * Las cuentas que ya existen pueden darla UNA vez con public.gyste_set_birth_date(fecha). No se inventa ninguna
--    fecha: quien no la da, se queda sin fecha (null).
--  * Corregir un error: public.gyste_correct_birth_date(fecha). Exige haber escrito la contraseña (o el código del
--    correo) hace menos de 10 minutos, la nueva fecha también debe ser de 18 años o más, y como máximo 1 corrección
--    cada 30 días. No se guarda la fecha antigua (minimización de datos): solo cuántas correcciones y cuándo.
--  * Si la cuenta se borra definitivamente (Fase 2 de r181, que borra el usuario de auth.users), su fecha se borra con
--    ella automáticamente (ON DELETE CASCADE). No hay que añadir nada a la Fase 2.
--  * Nunca se publica la edad ni el cumpleaños: no hay columna en el perfil ni función que la dé a otras personas.
--  * Límite conocido: un registro hecho SIN fecha (versiones antiguas de la app guardadas en el teléfono) sigue
--    permitido para no romper el registro; la app pedirá la fecha al entrar.


-- 0. No pisar nada que ya exista.
do $$
begin
  if to_regclass('gyste_private.birth_dates') is not null
     or to_regprocedure('gyste_private.birth_date_adult_v1(date)') is not null
     or to_regprocedure('gyste_private.birth_date_signup_check_v1()') is not null
     or to_regprocedure('gyste_private.birth_date_signup_store_v1()') is not null
     or to_regprocedure('public.gyste_set_birth_date(date)') is not null
     or to_regprocedure('public.gyste_my_birth_date()') is not null
     or to_regprocedure('public.gyste_correct_birth_date(date)') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass
                and tgname in ('gyste_birth_date_signup_check', 'gyste_birth_date_signup_store')) then
    raise exception 'r182: ya existe algún objeto con estos nombres; no se aplica nada';
  end if;
end $$;

-- 1. Tabla privada.
create table gyste_private.birth_dates (
  user_id uuid primary key references auth.users(id) on delete cascade,
  birth_date date not null check (birth_date >= date '1900-01-01'),
  source text not null check (source in ('signup', 'app')),
  created_at timestamptz not null default now(),
  correction_count integer not null default 0 check (correction_count >= 0),
  corrected_at timestamptz
);
alter table gyste_private.birth_dates enable row level security;
revoke all on gyste_private.birth_dates from public, anon, authenticated;
comment on table gyste_private.birth_dates is 'r182: fecha de nacimiento privada; solo se lee con gyste_my_birth_date() (la propia persona).';

-- 2. ¿Tiene 18 años o más? Se da un día de margen por las zonas horarias (Cuba, España…).
create function gyste_private.birth_date_adult_v1(p_birth date)
returns boolean language sql stable set search_path = '' as $$
  select p_birth is not null
     and p_birth >= date '1900-01-01'
     and p_birth <= ((current_date + 1) - interval '18 years')::date;
$$;
revoke all on function gyste_private.birth_date_adult_v1(date) from public, anon, authenticated;

-- 3. Registro: comprobar la fecha ANTES de crear la cuenta y quitarla de los datos de la cuenta.
create function gyste_private.birth_date_signup_check_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_text text := new.raw_user_meta_data ->> 'birth_date';
  v_birth date;
begin
  if new.raw_user_meta_data is null or not (new.raw_user_meta_data ? 'birth_date') then
    return new;
  end if;
  if v_text is null or v_text !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'GYSTE_FECHA_NO_VALIDA: fecha de nacimiento no válida' using errcode = '22007';
  end if;
  begin
    v_birth := v_text::date;
  exception when others then
    raise exception 'GYSTE_FECHA_NO_VALIDA: fecha de nacimiento no válida' using errcode = '22007';
  end;
  if v_birth < date '1900-01-01' or v_birth > current_date then
    raise exception 'GYSTE_FECHA_NO_VALIDA: fecha de nacimiento no válida' using errcode = '22007';
  end if;
  if not gyste_private.birth_date_adult_v1(v_birth) then
    raise exception 'GYSTE_MENOR: este piloto solo admite personas de 18 años o más' using errcode = '23514';
  end if;
  new.raw_user_meta_data := new.raw_user_meta_data - 'birth_date';
  if tg_op = 'INSERT' then
    perform set_config('gyste.signup_birth', new.id::text || '|' || v_birth::text, true);
  else
    -- Cambio de los datos de la cuenta con una fecha dentro: solo se guarda si todavía no había ninguna
    -- (para corregir se usa gyste_correct_birth_date).
    insert into gyste_private.birth_dates(user_id, birth_date, source)
    values (new.id, v_birth, 'app') on conflict (user_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function gyste_private.birth_date_signup_check_v1() from public, anon, authenticated;

-- 4. Registro: guardar la fecha una vez creada la cuenta.
create function gyste_private.birth_date_signup_store_v1()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v text := nullif(current_setting('gyste.signup_birth', true), '');
begin
  if v is not null and split_part(v, '|', 1) = new.id::text then
    insert into gyste_private.birth_dates(user_id, birth_date, source)
    values (new.id, split_part(v, '|', 2)::date, 'signup') on conflict (user_id) do nothing;
    perform set_config('gyste.signup_birth', '', true);
  end if;
  return null;
end $$;
revoke all on function gyste_private.birth_date_signup_store_v1() from public, anon, authenticated;

create trigger gyste_birth_date_signup_check
  before insert or update of raw_user_meta_data on auth.users
  for each row execute function gyste_private.birth_date_signup_check_v1();
create trigger gyste_birth_date_signup_store
  after insert on auth.users
  for each row execute function gyste_private.birth_date_signup_store_v1();

-- 5. Cuentas que ya existen: dar la fecha una sola vez.
create function public.gyste_set_birth_date(p_birth date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'GYSTE_SIN_SESION: inicia sesión' using errcode = '42501';
  end if;
  if exists (select 1 from gyste_private.birth_dates where user_id = v_uid) then
    raise exception 'GYSTE_FECHA_YA_GUARDADA: tu fecha ya está guardada' using errcode = '23505';
  end if;
  if p_birth is null or p_birth < date '1900-01-01' or p_birth > current_date then
    raise exception 'GYSTE_FECHA_NO_VALIDA: fecha de nacimiento no válida' using errcode = '22007';
  end if;
  if not gyste_private.birth_date_adult_v1(p_birth) then
    raise exception 'GYSTE_MENOR: este piloto solo admite personas de 18 años o más' using errcode = '23514';
  end if;
  insert into gyste_private.birth_dates(user_id, birth_date, source) values (v_uid, p_birth, 'app');
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.gyste_set_birth_date(date) from public, anon;
grant execute on function public.gyste_set_birth_date(date) to authenticated;

-- 6. Ver SOLO la fecha propia (null si todavía no se ha dado).
create function public.gyste_my_birth_date()
returns date language sql stable security definer set search_path = '' as $$
  select birth_date from gyste_private.birth_dates where user_id = auth.uid();
$$;
revoke all on function public.gyste_my_birth_date() from public, anon;
grant execute on function public.gyste_my_birth_date() to authenticated;

-- 7. Corregir una fecha equivocada de forma segura.
create function public.gyste_correct_birth_date(p_birth date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_recent boolean;
  v_row gyste_private.birth_dates%rowtype;
begin
  if v_uid is null then
    raise exception 'GYSTE_SIN_SESION: inicia sesión' using errcode = '42501';
  end if;
  select coalesce(bool_or((a ->> 'method') in ('password', 'otp', 'magiclink', 'recovery')
                          and (a ->> 'timestamp')::bigint >= extract(epoch from now())::bigint - 600), false)
    into v_recent
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a;
  if not v_recent then
    raise exception 'GYSTE_IDENTIFICACION_ANTIGUA: vuelve a escribir tu contraseña para corregir la fecha' using errcode = '42501';
  end if;
  select * into v_row from gyste_private.birth_dates where user_id = v_uid for update;
  if not found then
    raise exception 'GYSTE_SIN_FECHA: todavía no hay fecha guardada' using errcode = 'P0002';
  end if;
  if v_row.corrected_at is not null and v_row.corrected_at > now() - interval '30 days' then
    raise exception 'GYSTE_CORRECCION_RECIENTE: solo se puede corregir una vez cada 30 días' using errcode = '54000';
  end if;
  if p_birth is null or p_birth < date '1900-01-01' or p_birth > current_date then
    raise exception 'GYSTE_FECHA_NO_VALIDA: fecha de nacimiento no válida' using errcode = '22007';
  end if;
  if not gyste_private.birth_date_adult_v1(p_birth) then
    raise exception 'GYSTE_MENOR: este piloto solo admite personas de 18 años o más' using errcode = '23514';
  end if;
  update gyste_private.birth_dates
     set birth_date = p_birth, correction_count = correction_count + 1, corrected_at = now()
   where user_id = v_uid;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.gyste_correct_birth_date(date) from public, anon;
grant execute on function public.gyste_correct_birth_date(date) to authenticated;

-- 8. Comprobaciones finales: si algo no cuadra, se deshace todo.
do $$
begin
  if (select count(*) from pg_trigger where tgrelid = 'auth.users'::regclass
      and tgname in ('gyste_birth_date_signup_check', 'gyste_birth_date_signup_store')) <> 2 then
    raise exception 'r182: faltan disparadores';
  end if;
  if has_table_privilege('authenticated', 'gyste_private.birth_dates', 'select')
     or has_table_privilege('anon', 'gyste_private.birth_dates', 'select') then
    raise exception 'r182: la tabla privada es legible por usuarios';
  end if;
  if has_function_privilege('anon', 'public.gyste_my_birth_date()', 'execute')
     or has_function_privilege('anon', 'public.gyste_set_birth_date(date)', 'execute')
     or has_function_privilege('anon', 'public.gyste_correct_birth_date(date)', 'execute') then
    raise exception 'r182: anónimo puede usar las funciones';
  end if;
end $$;

