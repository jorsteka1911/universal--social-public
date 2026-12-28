-- r259 · Prueba con cuentas FICTICIAS en base aislada. Todo se deshace (RAISE final). «MAL» = fallo.
do $do$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); x uuid := gen_random_uuid(); y uuid := gen_random_uuid(); z uuid := gen_random_uuid();
  g uuid; code text; j jsonb; pid uuid := gen_random_uuid(); ruta text; r text := ''; n int; m int; k int; q int;
begin
  insert into auth.users(id, email, aud, role, created_at, updated_at)
    select u, 'r259-' || i || '@gyste.invalid', 'authenticated', 'authenticated', now(), now() from unnest(array[a,b,x,y,z]) with ordinality t(u, i);
  ruta := a || '/' || pid || '-foto.jpg';
  -- A crea; B entra aprobado; A publica
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  j := public.gyste_family_create('Prueba'); g := (j->>'id')::uuid; code := j->>'code'; execute 'reset role';
  select extract(day from invite_expires_at - now())::int into n from public.gyste_family_groups where id = g;
  r := r || E'\n01 un enlace nuevo no pasa de 7 días → ' || case when n <= 7 then 'bien' else 'MAL' end;
  -- enlace ANTIGUO: se simula uno de r183 con 30 días
  update public.gyste_family_groups set invite_expires_at = now() + interval '30 days' where id = g;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  j := public.gyste_family_join(code, true); execute 'reset role';
  r := r || E'\n02 B abre el enlace: ' || j::text || ' → ' || case when (j->>'pending')::boolean and j->>'id' is null then 'bien' else 'MAL' end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  select count(*) into n from public.gyste_family_requests; j := public.gyste_family_decide(g, b, true);
  r := r || E'\n03 A ve 1 solicitud y aprueba a B → ' || case when n = 1 and (j->>'accepted')::boolean then 'bien' else 'MAL' end;
  perform public.gyste_family_publish(g, jsonb_build_object('id', pid, 'user_id', a, 'content', 'foto', 'audience', 'selected', 'media_type', 'image/jpeg', 'media_path', ruta)); execute 'reset role';
  insert into storage.objects(bucket_id, name) values ('gyste-private-media', ruta);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  select count(*) into n from public.posts where id = pid; select count(*) into m from storage.objects where name = ruta; execute 'reset role';
  r := r || E'\n04 B aprobado ve publicación y foto → ' || case when n = 1 and m = 1 then 'bien' else 'MAL' end;
  -- X: enlace reenviado, PENDIENTE
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  j := public.gyste_family_join(code); perform public.gyste_family_join(code);
  select count(*) into n from public.posts where id = pid; select count(*) into m from storage.objects where name = ruta;
  select count(*) into k from public.gyste_family_members; select count(*) into q from public.gyste_family_requests;
  r := r || E'\n05 X PENDIENTE: publicación ' || n || ', foto ' || m || ', miembros ' || k || ', solicitudes ajenas o propias ' || q || ' → ' || case when n + m + k + q = 0 then 'bien' else 'MAL' end;
  r := r || E'\n06 X ve «solicitud enviada» → ' || case when (public.gyste_family_preview(code)->>'requested')::boolean then 'bien' else 'MAL' end;
  begin perform public.gyste_family_decide(g, x, true); r := r || E'\n07 X se aprueba a sí misma → MAL'; exception when others then r := r || E'\n07 X se aprueba a sí misma: ' || sqlerrm || ' → bien'; end;
  begin insert into public.gyste_family_requests(group_id, user_id, status) values (g, y, 'approved'); r := r || E'\n08 escribe en la tabla → MAL'; exception when others then r := r || E'\n08 X escribe en la tabla: rechazado → bien'; end;
  begin perform public.gyste_family_publish(g, jsonb_build_object('id', gen_random_uuid(), 'user_id', x, 'content', 'hola', 'audience', 'selected')); r := r || E'\n09 X publica → MAL'; exception when others then r := r || E'\n09 X PENDIENTE intenta publicar: ' || sqlerrm || ' → bien'; end;
  execute 'reset role';
  -- B (miembro, no responsable) no decide ni ve solicitudes
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  select count(*) into n from public.gyste_family_requests;
  begin perform public.gyste_family_decide(g, x, true); r := r || E'\n10 B aprueba → MAL'; exception when others then r := r || E'\n10 B, no responsable, ve ' || n || ' solicitudes y no puede aprobar → ' || case when n = 0 then 'bien' else 'MAL' end; end; execute 'reset role';
  -- Rechazo
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; perform public.gyste_family_decide(g, x, false); execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  j := public.gyste_family_join(code); select count(*) into n from public.posts where id = pid; select count(*) into m from storage.objects where name = ruta; execute 'reset role';
  r := r || E'\n11 X RECHAZADA vuelve a pedir: ' || (j->>'error') || ', publicación ' || n || ', foto ' || m || ' → ' || case when (j->>'ok')::boolean is false and n + m = 0 then 'bien' else 'MAL' end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; j := public.gyste_family_decide(g, x, true); execute 'reset role';
  r := r || E'\n12 A rectifica y admite a X → ' || case when (j->>'accepted')::boolean then 'bien' else 'MAL' end;
  -- Salir obliga a pedir otra vez
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  perform public.gyste_family_leave(g); j := public.gyste_family_join(code); select count(*) into n from public.posts where id = pid; execute 'reset role';
  r := r || E'\n13 B sale y vuelve a abrir el enlace: pendiente, publicación ' || n || ' → ' || case when (j->>'pending')::boolean and n = 0 then 'bien' else 'MAL' end;
  -- Expulsada
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; perform public.gyste_family_remove(g, x); execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', x, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; j := public.gyste_family_join(code); execute 'reset role';
  r := r || E'\n14 X expulsada pide entrar: ' || coalesce(j->>'error', 'aceptada') || ' → ' || case when j->>'error' = 'GYSTE_FAMILIA_NO_DISPONIBLE' then 'bien' else 'MAL' end;
  -- Bloqueo posterior a la solicitud
  perform set_config('request.jwt.claims', json_build_object('sub', y, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; perform public.gyste_family_join(code); execute 'reset role';
  insert into public.gyste_blocks(blocker_id, blocked_id) values (y, a);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true); execute 'set local role authenticated';
  begin perform public.gyste_family_decide(g, y, true); r := r || E'\n15 aprueba con bloqueo → MAL'; exception when others then r := r || E'\n15 bloqueo posterior a pedir: ' || sqlerrm || ' → bien'; end;
  perform public.gyste_family_invites_off(g); execute 'reset role';
  -- Invitaciones cerradas y sin cuenta
  perform set_config('request.jwt.claims', json_build_object('sub', z, 'role', 'authenticated')::text, true); execute 'set local role authenticated'; j := public.gyste_family_join(code); execute 'reset role';
  r := r || E'\n16 invitaciones cerradas: ' || (j->>'error') || ' → ' || case when j->>'error' = 'GYSTE_FAMILIA_NO_EXISTE' then 'bien' else 'MAL' end;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); execute 'set local role anon';
  begin perform public.gyste_family_decide(g, z, true); r := r || E'\n17 anónimo decide → MAL'; exception when others then r := r || E'\n17 sin cuenta intenta aprobar: rechazado → bien'; end;
  begin select count(*) into n from public.gyste_family_requests; r := r || E'\n18 anónimo lee → MAL'; exception when others then r := r || E'\n18 sin cuenta lee solicitudes: rechazado → bien'; end; execute 'reset role';
  raise exception 'RESULTADO r259 (todo se deshace): %', r;
end $do$;
