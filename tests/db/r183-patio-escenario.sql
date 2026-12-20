-- r183 v5 · «El Patio»: escenario con cuentas FICTICIAS dentro de un bloque que se DESHACE (RAISE EXCEPTION final).
-- Cada corrección de ChatGPT tiene su prueba negativa (marcada [C1]…[C10]). «RECHAZADO» = lo esperado.
-- Se puede ejecutar en la base aislada (tras r183-preparar-base-aislada.sql) o en producción (todo se deshace).
do $do$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid(); x uuid := gen_random_uuid();
  bl uuid := gen_random_uuid(); d uuid := gen_random_uuid(); e uuid := gen_random_uuid(); kk uuid := gen_random_uuid();
  r text := ''; v text; n bigint; j jsonb; g uuid; g2 uuid; code text; code2 text; pid uuid; pid2 uuid;
begin
  insert into auth.users(id, email, aud, role, created_at, updated_at)
  select u, 'r183-' || i || '@gyste.invalid', 'authenticated', 'authenticated', now(), now()
  from unnest(array[a,b,c,x,bl,d,e]) with ordinality t(u, i);

  -- [C1-r181] Una cuenta desactivada no puede crear, unirse, ni ver la invitación.
  insert into public.gyste_account_deletion_requests(user_id, mode) values (d, 'deactivate');
  perform set_config('request.jwt.claims', json_build_object('sub',d,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_family_create(''Prueba'')'; r := r || E'\nC1a desactivada crea Patio → OK (MAL)';
  exception when others then r := r || E'\nC1a [C1] cuenta desactivada intenta crear → RECHAZADO (' || sqlerrm || ')'; end;
  execute 'reset role';

  -- A crea El Patio aceptando seguimientos
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_create(''El Patio de los Pérez'', ''🌴'', ''sangre'', true)' into j; g := (j->>'id')::uuid; code := j->>'code';
  r := r || E'\nP1 A crea El Patio → código de ' || length(code) || ' letras';
  begin execute 'insert into public.gyste_family_members(group_id,user_id) values ($1,$2)' using g, x; r := r || E'\nP2 inserción directa → OK (MAL)';
  exception when others then r := r || E'\nP2 inserción directa en miembros → RECHAZADO'; end;
  begin execute 'update public.gyste_family_groups set name=''hack'' where id=$1' using g; r := r || E'\nP3 cambio directo → OK (MAL)';
  exception when others then r := r || E'\nP3 cambio directo del grupo → RECHAZADO'; end;
  begin execute 'select gyste_private.family_handover_v1($1)' using a; r := r || E'\nP3b usuario llama al traspaso interno → OK (MAL)';
  exception when others then r := r || E'\nP3b usuario intenta usar el traspaso interno de la Fase 2 → RECHAZADO'; end;
  begin execute 'select gyste_private.family_audience_v1($1,$2,true)' using g, x; r := r || E'\nP3c usuario cambia audiencias → OK (MAL)';
  exception when others then r := r || E'\nP3c usuario intenta cambiar audiencias internas → RECHAZADO'; end;
  execute 'reset role';

  -- [C9] Invitación: anónimo ve solo lo mínimo (primer nombre), no puede unirse ni leer tablas
  update public.gyste_profiles set display_name = 'Ana María Pérez' where user_id = a;
  if not found then insert into public.gyste_profiles(user_id, display_name) values (a, 'Ana María Pérez'); end if;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  execute 'select public.gyste_family_preview($1)' using code into j;
  r := r || E'\nP4 [C9] anónimo ve la invitación: quien invita = ' || (j->>'owner') || ', claves = ' || (select string_agg(k, ',' order by k) from jsonb_object_keys(j) k);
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

  -- [C3] B se une SIN aceptar seguimientos; C se une aceptándolos
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join(upper($1))::text' using code into v; r := r || E'\nP11 [C3] B se une SIN seguimientos → ' || v;
  execute 'select public.gyste_family_join($1)::text' using code into v; r := r || E'\nP12 B se une otra vez → ' || v;
  execute 'reset role';
  select count(*) into n from public.gyste_follows where (follower_id = b and followed_id = a) or (follower_id = a and followed_id = b);
  r := r || E'\nC3a [C3] seguimientos A↔B creados sin aceptar (esperado 0) → ' || n;
  perform set_config('request.jwt.claims', json_build_object('sub',c,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1, true)::text' using code into v; r := r || E'\nP13 [C3] C se une aceptando (esperado linked 1: solo con A, B no aceptó) → ' || v;
  execute 'select count(*) from public.gyste_family_members' into n; r := r || E'\nP14 C ve a los miembros (esperado 3) → ' || n;
  execute 'reset role';
  select count(*) into n from public.gyste_follows where follower_id in (a,b,c) and followed_id in (a,b,c);
  r := r || E'\nP16 [C3] seguimientos entre A, B y C (esperado 2: solo A↔C) → ' || n;
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_set_follow($1, true)::text' using g into v; r := r || E'\nC3b [C3] B acepta después (esperado linked 2) → ' || v;
  execute 'select public.gyste_family_set_follow($1, false)::text' using g into v;
  execute 'reset role';
  select count(*) into n from public.gyste_follows where follower_id in (a,b,c) and followed_id in (a,b,c);
  r := r || E'\nC3c [C3] al dejar de aceptar no se borra ningún seguimiento (esperado 6) → ' || n;

  -- [C2] Bloqueos entre TODOS los miembros
  insert into public.gyste_blocks(blocker_id, blocked_id) values (c, bl);   -- C (miembro, no dueña) bloquea a BL
  perform set_config('request.jwt.claims', json_build_object('sub',bl,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1, true)::text' using code into v; r := r || E'\nC2a [C2] persona bloqueada por un MIEMBRO (no la dueña) intenta unirse (esperado ok false NO_DISPONIBLE) → ' || v;
  execute 'reset role';
  -- E se une y DESPUÉS C la bloquea: ninguno de los dos ve al otro
  perform set_config('request.jwt.claims', json_build_object('sub',e,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)' using code;
  execute 'reset role';
  insert into public.gyste_blocks(blocker_id, blocked_id) values (c, e);
  perform set_config('request.jwt.claims', json_build_object('sub',e,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.gyste_family_members where user_id = $1' using c into n; r := r || E'\nC2b [C2] E (bloqueada después) ve a C en la lista (esperado 0) → ' || n;
  execute 'select count(*) from public.gyste_family_members' into n; r := r || E'\nC2c E ve al resto (esperado 3: A, B y ella) → ' || n;
  execute 'reset role';

  -- [C5] Publicación solo para la familia
  perform set_config('request.jwt.claims', json_build_object('sub',c,'role','authenticated')::text, true); execute 'set local role authenticated';
  pid := gen_random_uuid();
  execute 'select public.gyste_family_publish($1, jsonb_build_object(''id'',$2,''user_id'',$3,''content'',''R183 solo familia'',''audience'',''selected''))' using g, pid, c;
  r := r || E'\nP27 C publica solo para la familia → OK';
  begin execute 'select public.gyste_family_publish($1, jsonb_build_object(''id'',gen_random_uuid(),''user_id'',$2,''content'',''x'',''audience'',''public''))' using g, c;
    r := r || E'\nC5a publicación familiar pública → OK (MAL)';
  exception when others then r := r || E'\nC5a [C5] intentar publicar en el Patio como «pública» → RECHAZADO'; end;
  execute 'reset role';
  for v in select unnest(array['A:' || a, 'B:' || b, 'E:' || e, 'X:' || x]) loop
    perform set_config('request.jwt.claims', json_build_object('sub', split_part(v, ':', 2), 'role','authenticated')::text, true); execute 'set local role authenticated';
    execute 'select count(*) from public.posts where id = $1' using pid into n;
    r := r || E'\nC5b [C5] ' || split_part(v, ':', 1) || ' ve la publicación familiar (esperado A=1 B=1 E=0 bloqueada X=0) → ' || n;
    execute 'reset role';
  end loop;
  -- B sale → deja de verla; A expulsa a E (ya no estaba en la audiencia por el bloqueo)
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_leave($1)::text' using g into v; r := r || E'\nP24 B sale del grupo → ' || v;
  execute 'select count(*) from public.posts where id = $1' using pid into n; r := r || E'\nC5c [C5] B, tras salir, ve la publicación familiar (esperado 0) → ' || n;
  execute 'select count(*) from public.gyste_family_members' into n; r := r || E'\nP25 B ya no ve miembros (esperado 0) → ' || n;
  execute 'reset role';
  -- B vuelve: ve la historia familiar
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)' using code;
  execute 'select count(*) from public.posts where id = $1' using pid into n; r := r || E'\nC5d [C5] B vuelve y ve la historia familiar (esperado 1) → ' || n;
  execute 'reset role';
  -- A expulsa a B → deja de verla y no puede volver
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_remove($1,$2)::text' using g, b into v; r := r || E'\nP19 A expulsa a B → ' || v;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where id = $1' using pid into n; r := r || E'\nC5e [C5] B expulsada ve la publicación familiar (esperado 0) → ' || n;
  execute 'select public.gyste_family_join($1)::text' using code into v; r := r || E'\nC5f expulsada intenta volver (esperado ok false NO_DISPONIBLE) → ' || v;
  execute 'reset role';
  -- [C1] A desactiva su cuenta: no puede administrar ni leer con su token antiguo; su publicación deja de verse
  insert into public.gyste_account_deletion_requests(user_id, mode) values (c, 'deactivate');
  perform set_config('request.jwt.claims', json_build_object('sub',c,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.gyste_family_groups' into n; r := r || E'\nC1b [C1] C desactivada lee El Patio con su token antiguo (esperado 0) → ' || n;
  begin execute 'select public.gyste_family_publish($1, jsonb_build_object(''id'',gen_random_uuid(),''user_id'',$2,''content'',''x'',''audience'',''selected''))' using g, c;
    r := r || E'\nC1c desactivada publica → OK (MAL)';
  exception when others then r := r || E'\nC1c [C1] C desactivada intenta publicar → RECHAZADO'; end;
  begin execute 'select public.gyste_family_leave($1)' using g; r := r || E'\nC1d desactivada sale → OK (MAL)';
  exception when others then r := r || E'\nC1d [C1] C desactivada intenta usar El Patio → RECHAZADO'; end;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where id = $1' using pid into n; r := r || E'\nC1e [C1] A ve la publicación de C desactivada (esperado 0) → ' || n;
  execute 'select count(*) from public.gyste_family_members where user_id = $1' using c into n; r := r || E'\nC1f A ve a C desactivada en la lista (esperado 0) → ' || n;
  execute 'reset role';
  delete from public.gyste_account_deletion_requests where user_id = c;   -- (solo en esta prueba que se deshace) C recupera la cuenta

  -- [C4] Traspaso de propiedad
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_family_leave($1)' using g; r := r || E'\nC4a dueña sale con familia dentro → OK (MAL)';
  exception when others then r := r || E'\nC4a [C4] dueña intenta salir sin traspasar → RECHAZADO'; end;
  begin execute 'select public.gyste_family_transfer($1,$2)' using g, x; r := r || E'\nC4b traspaso a no miembro → OK (MAL)';
  exception when others then r := r || E'\nC4b [C4] traspasar a quien no es miembro → RECHAZADO'; end;
  execute 'select public.gyste_family_transfer($1,$2)::text' using g, c into v; r := r || E'\nC4c [C4] A traspasa el Patio a C → ' || v;
  begin execute 'select public.gyste_family_new_code($1)' using g; r := r || E'\nC4d antigua dueña cambia el código → OK (MAL)';
  exception when others then r := r || E'\nC4d [C4] la antigua dueña ya no puede administrar → RECHAZADO'; end;
  execute 'select public.gyste_family_leave($1)::text' using g into v; r := r || E'\nC4e A (ya miembro) sale → ' || v;
  execute 'reset role';
  -- Eliminar a la nueva dueña sin traspaso previo está impedido por la clave foránea (no se pierde el Patio de nadie)
  begin delete from auth.users where id = c; r := r || E'\nC4f borrar dueña sin traspaso → OK (MAL)';
  exception when check_violation or foreign_key_violation then r := r || E'\nC4f [C4/v4-C] borrar la cuenta de la dueña de un Patio ABIERTO sin traspaso → RECHAZADO (' || sqlerrm || ')'; end;
  execute 'select gyste_private.family_handover_v1($1)::text' using c into v; r := r || E'\nC4g [C4] traspaso automático de la Fase 2 (esperado transferred 1, a E) → ' || v;
  select owner_id::text into v from public.gyste_family_groups where id = g; r := r || E'\nC4h nueva dueña es E → ' || (v = e::text)::text;

  -- [C9] Caducidad y apagado de invitaciones
  perform set_config('request.jwt.claims', json_build_object('sub',e,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_new_code($1, 1)->>''code''' using g into code2;
  execute 'select public.gyste_family_invites_off($1)::text' using g into v; r := r || E'\nC9a [C9] E apaga las invitaciones → ' || v;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select coalesce(public.gyste_family_preview($1)::text,''null'')' using code2 into v; r := r || E'\nC9b [C9] invitación apagada no se ve (esperado null) → ' || v;
  execute 'select public.gyste_family_join($1)::text' using code2 into v; r := r || E'\nC9c [C9] unirse con invitaciones apagadas (esperado ok false NO_EXISTE) → ' || v;
  execute 'reset role';
  update public.gyste_family_groups set invites_open = true, invite_expires_at = now() - interval '1 minute' where id = g;  -- simula caducidad
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)::text' using code2 into v; r := r || E'\nC9d [C9] unirse con invitación caducada (esperado ok false NO_EXISTE) → ' || v;
  execute 'select public.gyste_family_join($1)::text' using code into v; r := r || E'\nP22 X con el código antiguo (esperado ok false NO_EXISTE) → ' || v;
  -- límite de consultas: 30 cada 10 minutos
  n := 0;
  begin
    for i in 1..40 loop perform public.gyste_family_preview('zzzzzzzzzz'); n := i; end loop;
    r := r || E'\nC9e 40 consultas seguidas → todas aceptadas (MAL)';
  exception when others then r := r || E'\nC9e [C9] consultas masivas cortadas tras ' || n || ' (esperado ~26-30) → RECHAZADO'; end;
  execute 'reset role';

  -- [C6] límites: 3 Patios propios, nombre vacío, tipo inventado
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_create(''Uno'')'; execute 'select public.gyste_family_create(''Dos'')'; execute 'select public.gyste_family_create(''Tres'')';
  begin execute 'select public.gyste_family_create(''Cuatro'')'; r := r || E'\nP30 cuarto grupo → OK (MAL)';
  exception when others then r := r || E'\nP30 [C6] cuarto grupo de la misma persona → RECHAZADO'; end;
  begin execute 'select public.gyste_family_create(''   '')'; r := r || E'\nP31 nombre vacío → OK (MAL)';
  exception when others then r := r || E'\nP31 nombre vacío → RECHAZADO'; end;
  execute 'select id from public.gyste_family_groups where name = ''Uno''' into g2;
  execute 'select public.gyste_family_leave($1)::text' using g2 into v; r := r || E'\nP31b X, sola, cierra su Patio → ' || v;
  execute 'select coalesce(public.gyste_family_preview((select invite_code from public.gyste_family_groups where id = $1))::text,''null'')' using g2 into v;
  execute 'select (public.gyste_family_create(''Cuatro tras cerrar''))->>''code'' is not null' into v; r := r || E'\nP31e tras cerrar uno puede crear otro → ' || v;
  begin execute 'select public.gyste_family_create(''Cinco'', ''🏡'', ''inventado'')'; r := r || E'\nP31g tipo inventado → OK (MAL)';
  exception when others then r := r || E'\nP31g tipo de familia inventado → RECHAZADO'; end;
  execute 'reset role';
  select count(*) into n from public.gyste_family_groups where id = g2 and closed_at is not null; r := r || E'\nP31f el Patio cerrado se conserva marcado (esperado 1) → ' || n;

  -- [C8] el código siempre tiene 10 caracteres válidos
  select count(*) into n from (select gyste_private.family_code_v1() k from generate_series(1, 5000)) s where k !~ '^[a-z2-9]{10}$';
  r := r || E'\nC8 [C8] 5000 códigos generados con longitud o caracteres incorrectos (esperado 0) → ' || n;

  -- Filas nunca borradas
  select count(*) into n from public.gyste_family_members where group_id = g; r := r || E'\nP26 filas conservadas en el Patio (nunca se borran) → ' || n;
  -- Borrado definitivo (Fase 2, apagada) de un miembro que NO es dueño: su fila se va con él
  delete from auth.users where id = b;
  select count(*) into n from public.gyste_family_members where user_id = b; r := r || E'\nP32 al borrar la cuenta ficticia B (no dueña), sale del grupo (esperado 0) → ' || n;

  -- ===== v4 (revisión de ChatGPT sobre v3) =====
  -- [v4-A] Intentos fallidos contados: X hace intentos con códigos falsos; el contador sube y no se deshace.
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join(''zzzzzzzzzz'')::text' into v; r := r || E'\nV4A1 [v4-A] código falso → ' || v;
  execute 'reset role';
  select hits into n from gyste_private.family_rate where key = 'j:' || x; r := r || E'\nV4A2 [v4-A] intentos anotados de X tras fallar (antes 3 fallos + este; esperado 4) → ' || n;
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  for i in 1..17 loop execute 'select public.gyste_family_join(''zzzzzzzzzz'')::text' into v; end loop;
  r := r || E'\nV4A3 [v4-A] intento 21 de la hora → ' || v;
  execute 'reset role';

  -- [v4-D] Crear sin decir nada: seguimientos DESACTIVADOS
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_create(''Patio de A dos'')' into j; g := (j->>'id')::uuid; code := j->>'code';
  execute 'reset role';
  select follow_family::text into v from public.gyste_family_members where group_id = g and user_id = a; r := r || E'\nV4D [v4-D] al crear sin indicarlo, ¿acepta seguimientos? (esperado false) → ' || v;

  -- [v4-E] Traspasar a quien ya tiene 3 Patios propios: rechazado. (X tiene 3 abiertos: Dos, Tres, Cuatro tras cerrar)
  update public.gyste_family_groups set invite_expires_at = now() + interval '1 day' where id = g;
  delete from gyste_private.family_rate where key = 'j:' || x;   -- (solo en esta prueba que se deshace) X ya agotó sus intentos arriba
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)::text' using code into v; r := r || E'\nV4E1 X se une al Patio de A → ' || v;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_family_transfer($1,$2)' using g, x; r := r || E'\nV4E2 traspaso a quien tiene 3 → OK (MAL)';
  exception when others then r := r || E'\nV4E2 [v4-E] traspasar a quien ya tiene 3 Patios → RECHAZADO (' || sqlerrm || ')'; end;
  execute 'reset role';
  select (owner_id = a)::text into v from public.gyste_family_groups where id = g; r := r || E'\nV4E3 A sigue siendo la dueña → ' || v;

  -- [v4-C] Un Patio CERRADO no bloquea la eliminación de la cuenta de quien lo creó (Fase 2, apagada; aquí se deshace).
  delete from public.gyste_account_deletion_requests where user_id = d;   -- (prueba que se deshace) D activa
  perform set_config('request.jwt.claims', json_build_object('sub',d,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select (public.gyste_family_create(''Patio de D''))->>''id''' into v; g2 := v::uuid;
  execute 'select public.gyste_family_leave($1)::text' using g2 into v; r := r || E'\nV4C1 D, sola, cierra su Patio → ' || v;
  execute 'reset role';
  begin delete from auth.users where id = d; r := r || E'\nV4C2 [v4-C] eliminar la cuenta de quien solo tiene un Patio CERRADO → PERMITIDO';
  exception when others then r := r || E'\nV4C2 eliminar cuenta con Patio cerrado → BLOQUEADO (MAL: ' || sqlerrm || ')'; end;
  select coalesce(owner_id::text, 'null') || ' cerrado=' || (closed_at is not null)::text into v from public.gyste_family_groups where id = g2;
  r := r || E'\nV4C3 el Patio cerrado se conserva, sin referencia (esperado null cerrado=true) → ' || v;
  begin update public.gyste_family_groups set owner_id = null where id = g; r := r || E'\nV4C4 Patio abierto sin dueña → OK (MAL)';
  exception when check_violation then r := r || E'\nV4C4 [v4-C] dejar un Patio ABIERTO sin dueña → RECHAZADO (comprobación)'; end;
  -- handover cierra el Patio sin sucesor (A tiene «Patio de A dos» con X; X se va; el traspaso automático lo cierra)
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_leave($1)' using g;
  execute 'reset role';
  execute 'select gyste_private.family_handover_v1($1)::text' using a into v; r := r || E'\nV4C5 [v4-C] traspaso automático sin sucesor (esperado closed 1) → ' || v;
  begin delete from auth.users where id = a; r := r || E'\nV4C6 [v4-C] tras el traspaso automático, la cuenta de A ya no queda bloqueada por sus Patios → PERMITIDO';
  exception when others then r := r || E'\nV4C6 cuenta de A → BLOQUEADA (' || sqlerrm || ')'; end;

  -- ===== v5 =====
  insert into auth.users(id, email, aud, role, created_at, updated_at) values (kk, 'r183-k@gyste.invalid', 'authenticated', 'authenticated', now(), now());
  -- [v5-F] Invitación de una dueña con la cuenta desactivada: no se puede entrar.
  perform set_config('request.jwt.claims', json_build_object('sub',e,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_create(''Patio de E'')' into j; g2 := (j->>'id')::uuid; code2 := j->>'code';
  execute 'reset role';
  insert into public.gyste_account_deletion_requests(user_id, mode) values (e, 'deactivate');
  delete from gyste_private.family_rate where key = 'j:' || kk;
  perform set_config('request.jwt.claims', json_build_object('sub',kk,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_join($1)::text' using code2 into v; r := r || E'\nV5F1 [v5-F] unirse con la invitación de una dueña DESACTIVADA (esperado ok false NO_EXISTE) → ' || v;
  execute 'select coalesce(public.gyste_family_preview($1)::text,''null'')' using code2 into v; r := r || E'\nV5F2 la vista previa tampoco la muestra (esperado null) → ' || v;
  execute 'reset role';
  select count(*) into n from public.gyste_family_members where group_id = g2 and user_id = kk; r := r || E'\nV5F3 K no quedó dentro (esperado 0) → ' || n;
  delete from public.gyste_account_deletion_requests where user_id = e;   -- (prueba que se deshace) E reactiva
  perform set_config('request.jwt.claims', json_build_object('sub',kk,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select (public.gyste_family_join($1))->>''ok''' using code2 into v; r := r || E'\nV5F4 con la dueña reactivada sí se puede (esperado true) → ' || v;
  execute 'reset role';
  -- [v5-G] Publicación del Patio: una cuenta desactivada con sesión antigua no la lee por NINGÚN camino.
  perform set_config('request.jwt.claims', json_build_object('sub',e,'role','authenticated')::text, true); execute 'set local role authenticated';
  pid2 := gen_random_uuid();
  execute 'select public.gyste_family_publish($1, jsonb_build_object(''id'',$2,''user_id'',$3,''content'',''R183 v5'',''audience'',''selected''))' using g2, pid2, e;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub',kk,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where id = $1' using pid2 into n; r := r || E'\nV5G1 K activa lee la publicación del Patio (esperado 1) → ' || n;
  execute 'reset role';
  insert into public.gyste_account_deletion_requests(user_id, mode) values (kk, 'deactivate');
  perform set_config('request.jwt.claims', json_build_object('sub',kk,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where id = $1' using pid2 into n; r := r || E'\nV5G2 [v5-G] K DESACTIVADA, por id directo (esperado 0) → ' || n;
  execute 'select count(*) from public.posts where user_id = $1' using e into n; r := r || E'\nV5G3 [v5-G] K DESACTIVADA, en el perfil de E (esperado 0 del Patio) → ' || n;
  execute 'select count(*) from public.posts where content like ''R183 v5%''' into n; r := r || E'\nV5G4 [v5-G] K DESACTIVADA, buscando por texto (esperado 0) → ' || n;
  execute 'reset role';
  delete from public.gyste_account_deletion_requests where user_id = kk;
  insert into public.gyste_account_deletion_requests(user_id, mode) values (e, 'deactivate');
  perform set_config('request.jwt.claims', json_build_object('sub',e,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where id = $1' using pid2 into n; r := r || E'\nV5G5 [v5-G] la AUTORA desactivada con sesión antigua (esperado 0) → ' || n;
  execute 'reset role';
  delete from public.gyste_account_deletion_requests where user_id = e;
  perform set_config('request.jwt.claims', json_build_object('sub',x,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where id = $1' using pid2 into n; r := r || E'\nV5G6 X, que no es del Patio (esperado 0) → ' || n;
  execute 'reset role';
  -- Las publicaciones normales NO cambian: una pública de X la sigue viendo K activa.
  insert into public.posts(id, user_id, content, audience) values (gen_random_uuid(), x, 'R183 v5 pública', 'public') returning id into pid;
  perform set_config('request.jwt.claims', json_build_object('sub',kk,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select count(*) from public.posts where id = $1' using pid into n; r := r || E'\nV5G7 publicación pública normal, sin cambios (esperado 1) → ' || n;
  execute 'reset role';
  raise exception 'PRUEBA R183 v5 (todo se deshace):%', r;
end $do$;
