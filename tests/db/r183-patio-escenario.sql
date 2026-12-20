-- r183 · «El Patio»: escenario con cuentas FICTICIAS dentro de un bloque que se deshace (RAISE EXCEPTION final).
do $do$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); x uuid := gen_random_uuid(); bl uuid := gen_random_uuid();
  r text := ''; v text; n bigint; j jsonb; g uuid; code text; code2 text;
begin
  insert into auth.users(id, email, aud, role, created_at, updated_at) values
   (a,'r183-a@gyste.invalid','authenticated','authenticated',now(),now()),(b,'r183-b@gyste.invalid','authenticated','authenticated',now(),now()),
   (c,'r183-c@gyste.invalid','authenticated','authenticated',now(),now()),(x,'r183-x@gyste.invalid','authenticated','authenticated',now(),now()),
   (bl,'r183-bl@gyste.invalid','authenticated','authenticated',now(),now());
  insert into public.gyste_blocks(blocker_id, blocked_id) values (b, bl);
  -- A crea El Patio
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_create(''El Patio de los Pérez'', ''🌴'')' into j; g := (j->>'id')::uuid; code := j->>'code';
  r := r || E'\nP1 A crea El Patio → código de ' || length(code) || ' letras';
  begin execute 'insert into public.gyste_family_members(group_id,user_id) values ($1,$2)' using g, x; r := r || E'\nP2 inserción directa → OK (MAL)';
  exception when others then r := r || E'\nP2 inserción directa en miembros → RECHAZADO'; end;
  begin execute 'update public.gyste_family_groups set name=''hack'' where id=$1' using g; get diagnostics n = row_count; r := r || E'\nP3 cambio directo del grupo → ' || n || ' filas (esperado sin permiso)';
  exception when others then r := r || E'\nP3 cambio directo del grupo → RECHAZADO'; end;
  execute 'reset role';
  -- Anónimo ve la invitación pero no puede unirse ni leer tablas
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  execute 'select public.gyste_family_preview($1)::text' using code into v; r := r || E'\nP4 anónimo ve la invitación → ' || v;
  execute 'select coalesce(public.gyste_family_preview(''zzzzzzzzzz'')::text,''null'')' into v; r := r || E'\nP5 código inventado → ' || v;
  begin execute 'select public.gyste_family_join($1)' using code; r := r || E'\nP6 anónimo se une → OK (MAL)';
  exception when others then r := r || E'\nP6 anónimo intenta unirse → RECHAZADO'; end;
  begin execute 'select count(*) from public.gyste_family_groups' into n; r := r || E'\nP7 anónimo lee grupos → ' || n || ' (MAL)';
  exception when others then r := r || E'\nP7 anónimo lee las tablas → RECHAZADO'; end;
  execute 'reset role';
  -- X (no miembro) no ve nada
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.gyste_family_groups' into n; r := r || E'\nP8 X sin unirse ve grupos (esperado 0) → ' || n;
  execute 'select count(*) from public.gyste_family_members' into n; r := r || E'\nP9 X sin unirse ve miembros (esperado 0) → ' || n;
  begin execute 'select public.gyste_family_new_code($1)' using g; r := r || E'\nP10 X cambia el código → OK (MAL)';
  exception when others then r := r || E'\nP10 X intenta cambiar el código → RECHAZADO'; end;
  execute 'reset role';
  -- B y C se unen
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join(upper($1))::text' using code into v; r := r || E'\nP11 B se une (código en mayúsculas) → ' || v;
  execute 'select public.gyste_family_join($1)::text' using code into v; r := r || E'\nP12 B se une otra vez → ' || v;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',c,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)::text' using code into v; r := r || E'\nP13 C se une (esperado linked 2) → ' || v;
  execute 'select count(*) from public.gyste_family_members' into n; r := r || E'\nP14 C ve a los miembros (esperado 3) → ' || n;
  execute 'select count(*) from public.gyste_family_groups where invite_code is not null' into n; r := r || E'\nP15 C ve el grupo y su código (esperado 1) → ' || n;
  execute 'reset role';
  select count(*) into n from public.gyste_follows where follower_id in (a,b,c) and followed_id in (a,b,c);
  r := r || E'\nP16 seguimientos mutuos entre A, B y C (esperado 6) → ' || n;
  -- Bloqueado se une: no se crea seguimiento con A
  perform set_config('request.jwt.claims', json_build_object('sub',bl,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)::text' using code into v; r := r || E'\nP17 persona bloqueada por B (no por la dueña) se une (esperado linked 2) → ' || v;
  execute 'reset role';
  select count(*) into n from public.gyste_follows where (follower_id = b and followed_id = bl) or (follower_id = bl and followed_id = b);
  r := r || E'\nP18 seguimiento entre B y quien bloqueó (esperado 0) → ' || n;
  insert into public.gyste_blocks(blocker_id, blocked_id) values (a, x);
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_family_join($1)' using code; r := r || E'\nP18b bloqueado por la dueña se une → OK (MAL)';
  exception when others then r := r || E'\nP18b persona bloqueada por la dueña intenta unirse → RECHAZADO'; end;
  execute 'reset role';
  delete from public.gyste_blocks where blocker_id = a and blocked_id = x;
  -- Dueño quita a la persona bloqueada y cambia el código
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_remove($1,$2)::text' using g, bl into v; r := r || E'\nP19 A quita a un miembro → ' || v;
  execute 'select public.gyste_family_new_code($1)->>''code''' using g into code2; r := r || E'\nP20 A cambia el código → nuevo distinto: ' || (code2 <> code)::text;
  begin execute 'select public.gyste_family_leave($1)' using g; r := r || E'\nP21 A sale con miembros dentro → OK (MAL)';
  exception when others then r := r || E'\nP21 A intenta salir con miembros dentro → RECHAZADO'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_family_join($1)' using code; r := r || E'\nP22 X con el código viejo → OK (MAL)';
  exception when others then r := r || E'\nP22 X con el código antiguo → RECHAZADO'; end;
  execute 'reset role';
  -- B sale
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_family_remove($1,$2)' using g, c; r := r || E'\nP23 B quita a C (no es dueño) → OK (MAL)';
  exception when others then r := r || E'\nP23 B intenta quitar a C → RECHAZADO'; end;
  execute 'select public.gyste_family_leave($1)::text' using g into v; r := r || E'\nP24 B sale del grupo → ' || v;
  execute 'select count(*) from public.gyste_family_members' into n; r := r || E'\nP25 B ya no ve miembros (esperado 0) → ' || n;
  execute 'reset role';
  select count(*) into n from public.gyste_family_members where group_id = g; r := r || E'\nP26 filas conservadas en el grupo (nunca se borran, esperado 4) → ' || n;
  select count(*) into n from public.gyste_family_members where group_id = g and left_at is null; r := r || E'\nP26b miembros activos (esperado 2) → ' || n;
  select left_reason into v from public.gyste_family_members where group_id = g and user_id = bl; r := r || E'\nP26c la persona quitada queda marcada (esperado removed) → ' || v;
  perform set_config('request.jwt.claims', json_build_object('sub',bl,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_family_join($1)' using code2; r := r || E'\nP26d quitada vuelve con el código nuevo → OK (MAL)';
  exception when others then r := r || E'\nP26d persona quitada intenta volver con el código nuevo → RECHAZADO'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)::text' using code2 into v; r := r || E'\nP26e B, que salió por sí misma, vuelve → ' || v;
  execute 'select count(*) from public.gyste_family_members' into n; r := r || E'\nP26f B vuelve a ver los miembros activos (esperado 3) → ' || n;
  execute 'select public.gyste_family_leave($1)::text' using g into v;
  execute 'reset role';
  -- Publicación solo para la familia con el sistema existente (solo si existe: producción)
  if to_regprocedure('public.gyste_publish_with_audience_v1(jsonb,uuid[])') is null then
    r := r || E'\nP27–P29 se prueban solo en producción (la copia aislada no tiene esa función)';
  else
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_publish_with_audience_v1(jsonb_build_object(''id'',gen_random_uuid(),''user_id'',$1,''content'',''R183 solo familia'',''audience'',''selected''), array[$2]::uuid[])' using a, c;
  r := r || E'\nP27 A publica solo para la familia → OK';
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',c,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where content=''R183 solo familia''' into n; r := r || E'\nP28 C (familia) la ve (esperado 1) → ' || n;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where content=''R183 solo familia''' into n; r := r || E'\nP29 X (fuera) la ve (esperado 0) → ' || n;
  execute 'reset role';
  end if;
  -- Límite de 3 grupos creados
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_create(''Uno'')'; execute 'select public.gyste_family_create(''Dos'')'; execute 'select public.gyste_family_create(''Tres'')';
  begin execute 'select public.gyste_family_create(''Cuatro'')'; r := r || E'\nP30 cuarto grupo → OK (MAL)';
  exception when others then r := r || E'\nP30 cuarto grupo de la misma persona → RECHAZADO'; end;
  begin execute 'select public.gyste_family_create(''   '')'; r := r || E'\nP31 nombre vacío → OK (MAL)';
  exception when others then r := r || E'\nP31 nombre vacío → RECHAZADO'; end;
  execute 'reset role';
  -- Cerrar un Patio en el que solo queda quien lo creó: se marca cerrado, no se borra
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select (public.gyste_family_create(''Familia que elegimos'', ''⭐'', ''elegida''))->>''code''' into code;
  execute 'select kind from public.gyste_family_groups where invite_code = $1' using code into v; r := r || E'\nP31a tipo de familia guardado (esperado elegida) → ' || v;
  select id into g from public.gyste_family_groups where invite_code = code;
  execute 'select public.gyste_family_leave($1)::text' using g into v; r := r || E'\nP31b la dueña sola cierra su Patio → ' || v;
  execute 'select count(*) from public.gyste_family_groups where id = $1' using g into n; r := r || E'\nP31c ya no lo ve (esperado 0) → ' || n;
  execute 'select coalesce(public.gyste_family_preview($1)::text,''null'')' using code into v; r := r || E'\nP31d su enlace ya no invita (esperado null) → ' || v;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select id::text from public.gyste_family_groups where name = ''Uno''' into v;
  execute 'select public.gyste_family_leave($1::uuid)::text' using v into v;
  execute 'select (public.gyste_family_create(''Cuatro tras cerrar''))->>''code'' is not null' into v; r := r || E'\nP31e X, tras cerrar uno, puede crear otro (los cerrados no cuentan) → ' || v;
  begin execute 'select public.gyste_family_create(''Cinco'', ''🏡'', ''inventado'')'; r := r || E'\nP31g tipo inventado → OK (MAL)';
  exception when others then r := r || E'\nP31g tipo de familia inventado → RECHAZADO'; end;
  execute 'reset role';
  select count(*) into n from public.gyste_family_groups where id = g and closed_at is not null; r := r || E'\nP31f el Patio cerrado se conserva marcado (esperado 1) → ' || n;
  -- Borrado definitivo de la cuenta (Fase 2) se lleva sus filas
  delete from auth.users where id = c;
  select count(*) into n from public.gyste_family_members where user_id = c; r := r || E'\nP32 al borrar la cuenta ficticia C, sale del grupo (esperado 0) → ' || n;
  raise exception 'PRUEBA R183 (todo se deshace):%', r;
end $do$;
