-- Fase 2 · escenario con cuentas FICTICIAS en la base aislada. Todo se deshace al final (RAISE).
do $do$
declare
  f uuid; v uuid := gen_random_uuid(); o uuid := gen_random_uuid(); dz uuid := gen_random_uuid(); ez uuid := gen_random_uuid();
  pv uuid := gen_random_uuid(); po uuid := gen_random_uuid(); bz uuid := gen_random_uuid(); g uuid;
  r text := ''; n bigint; j jsonb; run uuid := gen_random_uuid(); fp text; fp2 text;
begin
  insert into auth.users(id, email, aud, role, created_at, updated_at)
  select u, 'f2-' || i || '@gyste.invalid', 'authenticated', 'authenticated', now(), now() from unnest(array[v,o,dz,ez]) with ordinality t(u,i);
  select user_id into f from gyste_admin_private.founders limit 1;
  if f is null then f := gen_random_uuid(); insert into auth.users(id,email,aud,role,created_at,updated_at) values (f,'f2-f@gyste.invalid','authenticated','authenticated',now(),now()); insert into gyste_admin_private.founders(user_id) values (f); end if;
  -- Datos de V (se borran) y de O (se conservan)
  insert into public.gyste_profiles(user_id, username, display_name) values (v,'f2v','Víctima Prueba'),(o,'f2o','Otra Persona');
  insert into public.posts(id,user_id,content,audience) values (pv,v,'F2 de V','public'),(po,o,'F2 de O','selected');
  insert into public.gyste_post_audience(post_id, owner_id, member_ids) values (po, o, array[v, f]);
  insert into public.gyste_comments(id,post_id,user_id,content) values (gen_random_uuid(),po,v,'V comenta en O'),(gen_random_uuid(),pv,o,'O comenta en V');
  insert into public.gyste_messages(id,sender_id,recipient_id,content) values (gen_random_uuid(),v,o,'V escribe a O'),(gen_random_uuid(),o,v,'O escribe a V');
  insert into public.gyste_follows values (v,o),(o,v);
  insert into public.gyste_blocks values (v,ez);
  insert into public.gyste_businesses(id,owner_id,name) values (bz,v,'Negocio V');
  insert into public.gyste_products(id,owner_id,name) values (gen_random_uuid(),v,'Producto V');
  insert into public.gyste_stories(id,user_id) values (gen_random_uuid(),v);
  insert into public.gyste_push_subscriptions(user_id,endpoint) values (v,'https://push.invalid/v');
  insert into public.gyste_call_invites(call_id,caller_id,recipient_id) values (gen_random_uuid(),o,v);
  insert into gyste_private.birth_dates(user_id,birth_date) values (v,'1990-01-01');
  insert into public.perfiles(id,nombre,correo) values (v,'V','v@correo.invalid');
  insert into public.gyste_hidden_posts(post_id,hidden_by) values (po,v);
  -- El Patio de V con O dentro
  perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select public.gyste_family_create(''Patio de V'')' into j; g := (j->>'id')::uuid;
  execute 'reset role';
  update public.gyste_family_groups set invite_expires_at = now() + interval '1 day' where id = g;
  select invite_code into fp from public.gyste_family_groups where id = g;
  perform set_config('request.jwt.claims', json_build_object('sub',o,'role','authenticated')::text, true); execute 'set local role authenticated';
  execute 'select (public.gyste_family_join($1))->>''ok''' using fp into fp; r := r || E'\nP0 O entra en el Patio de V → ' || fp;
  execute 'reset role';
  -- Solicitudes: V vencida, DZ desactivación, EZ eliminación no vencida
  insert into public.gyste_account_deletion_requests(user_id,status,mode,purge_after,source,requested_at,updated_at) values
    (v,'pending','delete',now()-interval '1 day','app',now()-interval '29 days',now()),
    (dz,'pending','deactivate',null,'app',now(),now()),
    (ez,'pending','delete',now()+interval '20 days','app',now(),now());
  select md5(string_agg(t::text,'|' order by t::text)) into fp from (select * from public.posts where user_id<>v) t;
  select md5(string_agg(t::text,'|' order by t::text)) into fp2 from (select * from public.gyste_profiles where user_id<>v) t;

  -- [romper 1] una persona con sesión intenta borrar a otra
  perform set_config('request.jwt.claims', json_build_object('sub',o,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select gyste_private.purge_account_v1($1,$2)' using v, run; r := r || E'\nA1 usuario normal borra a otro → OK (MAL)';
  exception when others then r := r || E'\nA1 [romper] usuario normal intenta borrar a otro → RECHAZADO'; end;
  begin execute 'select count(*) from gyste_private.purge_due_v1()' into n; r := r || E'\nA2 usuario lista vencidas → OK (MAL)';
  exception when others then r := r || E'\nA2 usuario intenta ver la lista de vencidas → RECHAZADO'; end;
  execute 'reset role';
  -- [romper 2] fundador, desactivación y plazo no vencido
  begin perform gyste_private.purge_account_v1(f, run); r := r || E'\nB1 borrar al fundador → OK (MAL)';
  exception when others then r := r || E'\nB1 [romper] borrar la cuenta del FUNDADOR → RECHAZADO (' || sqlerrm || ')'; end;
  begin perform gyste_private.purge_account_v1(dz, run); r := r || E'\nB2 desactivación borrada → OK (MAL)';
  exception when others then r := r || E'\nB2 cuenta solo DESACTIVADA → RECHAZADO'; end;
  begin perform gyste_private.purge_account_v1(ez, run); r := r || E'\nB3 antes de 28 días → OK (MAL)';
  exception when others then r := r || E'\nB3 eliminación pedida hace menos de 28 días → RECHAZADO'; end;
  begin perform gyste_private.purge_account_v1(o, run); r := r || E'\nB4 sin solicitud → OK (MAL)';
  exception when others then r := r || E'\nB4 cuenta SIN solicitud → RECHAZADO'; end;
  select count(*) into n from gyste_private.purge_due_v1() u where u = v; r := r || E'\nC1 V aparece como vencida (esperado 1) → ' || n;
  select count(*) into n from gyste_private.purge_due_v1() u where u in (dz, ez, f, o); r := r || E'\nC2 ninguna otra aparece (esperado 0) → ' || n;

  -- Borrado de V
  j := gyste_private.purge_account_v1(v, run); r := r || E'\nD0 borrado de V → ' || (j->>'ok') || ', filas ' || (j->>'rows') || ', carpeta ' || (j->>'storage_prefix');
  select (select count(*) from public.posts where user_id=v)+(select count(*) from public.gyste_comments where user_id=v)
        +(select count(*) from public.gyste_messages where sender_id=v)+(select count(*) from public.gyste_follows where v in (follower_id,followed_id))
        +(select count(*) from public.gyste_blocks where v in (blocker_id,blocked_id))+(select count(*) from public.gyste_businesses where owner_id=v)
        +(select count(*) from public.gyste_products where owner_id=v)+(select count(*) from public.gyste_stories where user_id=v)
        +(select count(*) from public.gyste_push_subscriptions where user_id=v)+(select count(*) from public.gyste_call_invites where recipient_id=v)
        +(select count(*) from gyste_private.birth_dates where user_id=v)+(select count(*) from public.perfiles where id=v)
        +(select count(*) from public.gyste_profiles where user_id=v)+(select count(*) from public.gyste_hidden_posts where hidden_by=v)
        +(select count(*) from public.gyste_family_members where user_id=v)
    into n; r := r || E'\nD1 filas de V que quedan en 15 tablas (esperado 0) → ' || n;
  select count(*) into n from public.gyste_messages where sender_id=o and recipient_id=v; r := r || E'\nD2 mensaje que O escribió a V se CONSERVA (esperado 1) → ' || n;
  select count(*) into n from public.posts where id=po; r := r || E'\nD3 publicación de O intacta (esperado 1) → ' || n;
  select count(*) into n from public.gyste_comments where post_id=pv; r := r || E'\nD4 comentarios en la publicación borrada de V (esperado 0) → ' || n;
  select coalesce(array_length(member_ids,1),0)::bigint into n from public.gyste_post_audience where post_id=po; r := r || E'\nD5 V sale de la audiencia de O, el fundador sigue (esperado 1) → ' || n;
  select (owner_id=o)::int into n from public.gyste_family_groups where id=g; r := r || E'\nD6 el Patio de V pasa a O (esperado 1) → ' || n;
  select count(*) into n from auth.users where id=v; r := r || E'\nD7 la cuenta queda (la anonimiza después la API) (esperado 1) → ' || n;
  select (status='processing')::int into n from public.gyste_account_deletion_requests where user_id=v; r := r || E'\nD8 solicitud en «processing», ya no se puede cancelar (esperado 1) → ' || n;
  select ((select md5(string_agg(t::text,'|' order by t::text)) from (select * from public.posts where user_id<>v) t) = fp)::int into n;
  r := r || E'\nD9 publicaciones de los demás idénticas (huella) (esperado 1) → ' || n;
  select ((select md5(string_agg(t::text,'|' order by t::text)) from (select * from public.gyste_profiles where user_id<>v) t) = fp2)::int into n;
  r := r || E'\nD10 perfiles de los demás idénticos (huella) (esperado 1) → ' || n;
  select count(*) into n from gyste_private.account_purge_log where uid_hash like '%' || v::text || '%' or stage like '%' || v::text || '%';
  r := r || E'\nE1 el registro no contiene el identificador (esperado 0) → ' || n;
  select count(*) into n from gyste_private.account_purge_log where run_id=run; r := r || E'\nE2 etapas registradas → ' || n;
  -- Repetir (si falló el borrado de archivos) no rompe nada
  j := gyste_private.purge_account_v1(v, run); r := r || E'\nF1 repetir el borrado (esperado filas 0) → ' || (j->>'rows');
  -- V con su sesión antigua no puede cancelar ya
  perform set_config('request.jwt.claims', json_build_object('sub',v,'role','authenticated')::text, true); execute 'set local role authenticated';
  begin execute 'select public.gyste_cancel_account_deletion()'; exception when others then null; end;
  execute 'reset role';
  select count(*) into n from public.gyste_account_deletion_requests where user_id=v; r := r || E'\nF2 cancelar tras empezar el borrado no lo deshace (esperado 1) → ' || n;
  select count(*) into n from public.gyste_account_deletion_requests where user_id in (dz,ez) and status='pending'; r := r || E'\nF3 las otras solicitudes siguen igual (esperado 2) → ' || n;
  raise exception 'PRUEBA FASE 2 (todo se deshace):%', r;
end $do$;
