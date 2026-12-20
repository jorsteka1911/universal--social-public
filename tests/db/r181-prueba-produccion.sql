-- r181 · Prueba REAL en producción con 2 cuentas FICTICIAS (U se desactiva, O otra persona).
-- Todo ocurre dentro de un único bloque que termina con RAISE EXCEPTION: Postgres DESHACE todo
-- (cuentas ficticias, sesiones, publicaciones, mensajes, llamadas, avisos). No queda nada guardado.
-- El resultado se lee en el mensaje de error «PRUEBA R181 …». Ejecutado el 2026-12-20 tras aplicar la Fase 1 v4.
-- Nunca usa la cuenta del fundador salvo para comprobar que está protegida (y eso también se deshace).
do $do$
declare
  u uuid := gen_random_uuid(); o uuid := gen_random_uuid(); f uuid := '9eb36c12-ab61-423c-bb78-9296e1eef72c';
  su uuid := gen_random_uuid(); so uuid := gen_random_uuid(); su2 uuid := gen_random_uuid();
  pu uuid := gen_random_uuid(); pr uuid := gen_random_uuid(); po uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid(); c4 uuid := gen_random_uuid();
  ahora bigint := extract(epoch from now())::bigint; r text := ''; cs text[]; i int; w text; q text; k text; n bigint; v text; cl text;
begin
  insert into auth.users(id, email, aud, role, created_at, updated_at) values
    (u, 'r181-prueba-u@gyste.invalid', 'authenticated', 'authenticated', now(), now()),
    (o, 'r181-prueba-o@gyste.invalid', 'authenticated', 'authenticated', now(), now());
  insert into auth.sessions(id, user_id) values (su, u), (so, o);
  insert into auth.refresh_tokens(token, user_id, session_id, revoked) values ('r181u'||su, u::text, su, false), ('r181o'||so, o::text, so, false);
  insert into public.posts(id, user_id, content) values (pu, u, 'R181 publicación de prueba U'), (po, o, 'R181 publicación de prueba O');
  insert into public.posts(id, user_id, content, media_type, media_path) values (pr, u, 'R181 reel de prueba U', 'video/mp4', u::text||'/r181.mp4');
  insert into public.gyste_stories(user_id, content) values (u, 'R181 historia U');
  cs := array[
  'F','fundador ve publicaciones (antes)','n',$q$select count(*) from public.posts$q$,
  'A','anónimo ve publicaciones (antes)','n',$q$select count(*) from public.posts$q$,
  '-','### REGRESIÓN con cuentas activas','-','',
  'O','O publica','x',$q$insert into public.posts(user_id,content) values ('{O}','R181 O publica')$q$,
  'O','O comenta publicación de U','x',$q$insert into public.gyste_comments(post_id,user_id,content) values ('{PU}','{O}','R181 comentario')$q$,
  'O','O reacciona a publicación de U','x',$q$insert into public.reactions(post_id,user_id) values ('{PU}','{O}')$q$,
  'O','O reacciona al reel de U','x',$q$insert into public.reactions(post_id,user_id) values ('{PR}','{O}')$q$,
  'O','O sigue a U','x',$q$insert into public.gyste_follows(follower_id,followed_id) values ('{O}','{U}')$q$,
  'O','O publica historia','x',$q$insert into public.gyste_stories(user_id,content) values ('{O}','R181 historia O')$q$,
  'O','O envía mensaje a U','x',$q$insert into public.gyste_messages(sender_id,recipient_id,content) values ('{O}','{U}','R181 hola')$q$,
  'U','U envía mensaje a O','x',$q$insert into public.gyste_messages(sender_id,recipient_id,content) values ('{U}','{O}','R181 hola')$q$,
  'O','O llama a U (voz)','x',$q$select public.gyste_call_invite_create('{U}',false,'{C1}')$q$,
  'U','U acepta la llamada (llamada establecida)','x',$q$select public.gyste_call_invite_accept('{C1}')$q$,
  'O','O videollama a U','x',$q$select public.gyste_call_invite_create('{U}',true,'{C2}')$q$,
  'P','avisos generados para U','n',$q$select count(*) from public.gyste_notifications where user_id='{U}'$q$,
  'O','O ve publicaciones de U (esperado 2)','n',$q$select count(*) from public.posts where user_id='{U}'$q$,
  '-','### INTENTOS DE SALTARSE las protecciones (antes de desactivar)','-','',
  'U','U escribe «desactivar» en minúsculas','x',$q$select public.gyste_request_account_deletion('deactivate','desactivar')$q$,
  'UV','U con identificación de hace 1 h','x',$q$select public.gyste_request_account_deletion('deactivate','DESACTIVAR')$q$,
  'U','U crea su solicitud directamente','x',$q$insert into public.gyste_account_deletion_requests(user_id) values ('{U}')$q$,
  'A','anónimo pide la baja','x',$q$select public.gyste_request_account_deletion('deactivate','DESACTIVAR')$q$,
  'F','FUNDADOR pide la baja desde la app','x',$q$select public.gyste_request_account_deletion('delete','ELIMINAR')$q$,
  '-','### DESACTIVAR U','-','',
  'U','U desactiva (DESACTIVAR, identificación reciente)','v',$q$select public.gyste_request_account_deletion('deactivate','DESACTIVAR')::text$q$,
  'P','sesiones de U (esperado 0)','n',$q$select count(*) from auth.sessions where user_id='{U}'$q$,
  'P','tokens de renovación de U (esperado 0)','n',$q$select count(*) from auth.refresh_tokens where user_id='{U}'$q$,
  'P','sesiones de O intactas (esperado 1)','n',$q$select count(*) from auth.sessions where user_id='{O}'$q$,
  '-','### U desactivada con su TOKEN ANTIGUO','-','',
  'U','U borra su solicitud directamente (esperado 0 filas)','x',$q$delete from public.gyste_account_deletion_requests where user_id='{U}'$q$,
  'U','U cambia su solicitud directamente','x',$q$update public.gyste_account_deletion_requests set mode='delete' where user_id='{U}'$q$,
  'U','U se reactiva con la sesión cerrada','x',$q$select public.gyste_cancel_account_deletion()$q$,
  'U','U publica','x',$q$insert into public.posts(user_id,content) values ('{U}','R181 no debería')$q$,
  'U','U edita su publicación','x',$q$update public.posts set content='x' where id='{PU}'$q$,
  'U','U borra su publicación','x',$q$delete from public.posts where id='{PU}'$q$,
  'U','U comenta','x',$q$insert into public.gyste_comments(post_id,user_id,content) values ('{PO}','{U}','no')$q$,
  'U','U reacciona','x',$q$insert into public.reactions(post_id,user_id) values ('{PO}','{U}')$q$,
  'U','U envía mensaje','x',$q$insert into public.gyste_messages(sender_id,recipient_id,content) values ('{U}','{O}','no')$q$,
  'U','U publica historia','x',$q$insert into public.gyste_stories(user_id,content) values ('{U}','no')$q$,
  'U','U sigue a O','x',$q$insert into public.gyste_follows(follower_id,followed_id) values ('{U}','{O}')$q$,
  'U','U llama a O','x',$q$select public.gyste_call_invite_create('{O}',false,'{C3}')$q$,
  'U','U contesta la videollamada pendiente','x',$q$select public.gyste_call_invite_accept('{C2}')$q$,
  'U','U puede enviar/recibir señales de llamada (Realtime) (esperado 0)','n',$q$select gyste_private.account_visible_v1(auth.uid())::int$q$,
  'O','O envía mensaje a U','x',$q$insert into public.gyste_messages(sender_id,recipient_id,content) values ('{O}','{U}','no')$q$,
  'O','O comenta publicación de U','x',$q$insert into public.gyste_comments(post_id,user_id,content) values ('{PU}','{O}','no')$q$,
  'O','O reacciona al reel de U','x',$q$insert into public.reactions(post_id,user_id) values ('{PR}','{O}')$q$,
  'O','O llama a U','x',$q$select public.gyste_call_invite_create('{U}',false,'{C4}')$q$,
  'O','O videollama a U','x',$q$select public.gyste_call_invite_create('{U}',true,'{C3}')$q$,
  'O','O borra la solicitud de U','x',$q$delete from public.gyste_account_deletion_requests where user_id='{U}'$q$,
  'O','O cuelga la llamada ya establecida con U','x',$q$select public.gyste_call_invite_cancel('{C1}')$q$,
  'O','O ve publicaciones de U (esperado 0)','n',$q$select count(*) from public.posts where user_id='{U}'$q$,
  'O','O ve el perfil de U (esperado 0)','n',$q$select count(*) from public.gyste_profiles where user_id='{U}'$q$,
  'O','O ve historias de U (esperado 0)','n',$q$select count(*) from public.gyste_stories where user_id='{U}'$q$,
  'O','O ve que U le sigue (esperado 0)','n',$q$select count(*) from public.gyste_follows where follower_id='{U}' or followed_id='{U}'$q$,
  'A','anónimo ve publicaciones de U (esperado 0)','n',$q$select count(*) from public.posts where user_id='{U}'$q$,
  'U','U sigue viendo lo suyo (esperado 2)','n',$q$select count(*) from public.posts where user_id='{U}'$q$,
  'O','O sigue funcionando: publica','x',$q$insert into public.posts(user_id,content) values ('{O}','R181 O sigue')$q$,
  'O','O sigue funcionando: comenta lo suyo','x',$q$insert into public.gyste_comments(post_id,user_id,content) values ('{PO}','{O}','ok')$q$,
  'F','fundador ve publicaciones (después; las de U ocultas)','n',$q$select count(*) from public.posts$q$,
  'F','fundador estado de su cuenta','v',$q$select public.gyste_account_status()::text$q$,
  '-','### RECUPERAR U (nuevo inicio de sesión)','-','',
  'P','nueva sesión de U','x',$q$insert into auth.sessions(id,user_id) values ('{SU2}','{U}')$q$,
  'U2V','U con sesión nueva pero identificación de hace 1 h','x',$q$select public.gyste_cancel_account_deletion()$q$,
  'U2','U recupera (esperado true)','v',$q$select public.gyste_cancel_account_deletion()::text$q$,
  'O','O vuelve a ver publicaciones de U (esperado 2)','n',$q$select count(*) from public.posts where user_id='{U}'$q$,
  'U2','U vuelve a publicar','x',$q$insert into public.posts(user_id,content) values ('{U}','R181 U vuelve')$q$,
  '-','### ELIMINAR U (plazo 28 días, Fase 2 apagada)','-','',
  'U2','U pide eliminar (ELIMINAR)','v',$q$select public.gyste_request_account_deletion('delete','ELIMINAR')::text$q$,
  'P','días hasta el borrado (esperado 28)','n',$q$select round(extract(epoch from purge_after-requested_at)/86400) from public.gyste_account_deletion_requests where user_id='{U}'$q$,
  'P','Fase 2 instalada (esperado 0)','n',$q$select count(*) from pg_proc where proname like 'gyste_purge%'$q$,
  'P','tarea diaria pg_cron (esperado 0)','n',$q$select count(*) from pg_extension where extname='pg_cron'$q$,
  '-','### FUNDADOR protegido por otros caminos (servidor)','-','',
  'P','solicitud de baja del fundador','x',$q$insert into public.gyste_account_deletion_requests(user_id,mode,purge_after) values ('{F}','delete',now())$q$,
  'P','borrar el usuario del fundador','x',$q$delete from auth.users where id='{F}'$q$,
  'P','borrar la fila de fundadores','x',$q$delete from gyste_admin_private.founders where user_id='{F}'$q$,
  'P','fundador intacto (esperado 1 1)','v',$q$select (select count(*) from auth.users where id='{F}')||' '||(select count(*) from gyste_admin_private.founders where user_id='{F}')$q$
  ];
  i := 1;
  while i <= array_length(cs,1) loop
    w := cs[i]; k := cs[i+2];
    q := replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(cs[i+3],'{U}',u::text),'{O}',o::text),'{F}',f::text),'{PU}',pu::text),'{PR}',pr::text),'{PO}',po::text),'{C1}',c1::text),'{C2}',c2::text),'{C3}',c3::text),'{C4}',c4::text),'{SU2}',su2::text);
    if w = '-' then r := r || E'\n' || cs[i+1]; i := i + 4; continue; end if;
    execute 'reset role';
    cl := case w
      when 'P' then ''
      when 'A' then '{"role":"anon"}'
      when 'U' then json_build_object('sub',u,'role','authenticated','session_id',su,'amr',json_build_array(json_build_object('method','password','timestamp',ahora)))::text
      when 'UV' then json_build_object('sub',u,'role','authenticated','session_id',su,'amr',json_build_array(json_build_object('method','password','timestamp',ahora-3600)))::text
      when 'U2' then json_build_object('sub',u,'role','authenticated','session_id',su2,'amr',json_build_array(json_build_object('method','otp','timestamp',ahora)))::text
      when 'U2V' then json_build_object('sub',u,'role','authenticated','session_id',su2,'amr',json_build_array(json_build_object('method','password','timestamp',ahora-3600)))::text
      when 'O' then json_build_object('sub',o,'role','authenticated','session_id',so,'amr',json_build_array(json_build_object('method','password','timestamp',ahora)))::text
      when 'F' then json_build_object('sub',f,'role','authenticated','session_id',gen_random_uuid(),'amr',json_build_array(json_build_object('method','password','timestamp',ahora)))::text
    end;
    perform set_config('request.jwt.claims', cl, true);
    if w = 'A' then execute 'set local role anon'; elsif w <> 'P' then execute 'set local role authenticated'; end if;
    begin
      if k = 'x' then execute q; get diagnostics n = row_count; v := 'OK (' || n || ' filas)';
      elsif k = 'n' then execute q into n; v := coalesce(n::text,'null');
      else execute q into v; end if;
    exception when others then v := 'RECHAZADO: ' || left(sqlerrm, 95);
    end;
    execute 'reset role';
    r := r || E'\n' || w || ' · ' || cs[i+1] || ' → ' || v;
    i := i + 4;
  end loop;
  execute 'reset role';
  raise exception 'PRUEBA R181 (todo se deshace, nada queda guardado):%', r;
end $do$;

-- Segunda prueba: llamadas con la línea libre y llamada ya establecida.
do $do$
declare
  u uuid := gen_random_uuid(); o uuid := gen_random_uuid(); su uuid := gen_random_uuid(); so uuid := gen_random_uuid();
  c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid(); c3 uuid := gen_random_uuid();
  ahora bigint := extract(epoch from now())::bigint; r text := ''; v text; cu text; co text;
begin
  insert into auth.users(id, email, aud, role, created_at, updated_at) values
    (u, 'r181-prueba-u@gyste.invalid', 'authenticated', 'authenticated', now(), now()),
    (o, 'r181-prueba-o@gyste.invalid', 'authenticated', 'authenticated', now(), now());
  insert into auth.sessions(id, user_id) values (su, u), (so, o);
  cu := json_build_object('sub',u,'role','authenticated','session_id',su,'amr',json_build_array(json_build_object('method','password','timestamp',ahora)))::text;
  co := json_build_object('sub',o,'role','authenticated','session_id',so,'amr',json_build_array(json_build_object('method','password','timestamp',ahora)))::text;
  perform set_config('request.jwt.claims', co, true); execute 'set local role authenticated';
  perform public.gyste_call_invite_create(u, true, c1); execute 'reset role';
  perform set_config('request.jwt.claims', cu, true); execute 'set local role authenticated';
  perform public.gyste_call_invite_accept(c1); execute 'reset role';
  select status into v from public.gyste_call_invites where call_id=c1; r := r || E'\nvideollamada establecida antes de desactivar → estado ' || v;
  perform set_config('request.jwt.claims', cu, true); execute 'set local role authenticated';
  perform public.gyste_request_account_deletion('deactivate','DESACTIVAR'); execute 'reset role';
  select status into v from public.gyste_call_invites where call_id=c1; r := r || E'\nesa llamada tras desactivar (registro) → estado ' || v;
  perform set_config('request.jwt.claims', cu, true); execute 'set local role authenticated';
  r := r || E'\nU: permiso Realtime enviar/recibir señales (0 = bloqueado) → ' || gyste_private.account_visible_v1(auth.uid())::int; execute 'reset role';
  perform set_config('request.jwt.claims', co, true); execute 'set local role authenticated';
  r := r || E'\nO: permiso Realtime (1 = normal) → ' || gyste_private.account_visible_v1(auth.uid())::int; execute 'reset role';
  begin perform set_config('request.jwt.claims', co, true); execute 'set local role authenticated';
    perform public.gyste_call_invite_create(u, false, c2); r := r || E'\nO llama (voz) a U desactivada → OK (MAL)';
  exception when others then r := r || E'\nO llama (voz) a U desactivada → RECHAZADO: ' || left(sqlerrm,80); end; execute 'reset role';
  begin perform set_config('request.jwt.claims', co, true); execute 'set local role authenticated';
    perform public.gyste_call_invite_create(u, true, c3); r := r || E'\nO videollama a U desactivada → OK (MAL)';
  exception when others then r := r || E'\nO videollama a U desactivada → RECHAZADO: ' || left(sqlerrm,80); end; execute 'reset role';
  declare t uuid := gen_random_uuid(); c4 uuid := gen_random_uuid(); begin
    insert into auth.users(id, email, aud, role, created_at, updated_at) values (t, 'r181-prueba-t@gyste.invalid', 'authenticated', 'authenticated', now(), now());
    begin perform set_config('request.jwt.claims', co, true); execute 'set local role authenticated';
      perform public.gyste_call_invite_create(t, true, c4); r := r || E'\nO videollama a otra cuenta activa → OK';
    exception when others then r := r || E'\nO videollama a otra cuenta activa → RECHAZADO: ' || left(sqlerrm,80); end; execute 'reset role';
  end;
  raise exception 'PRUEBA LLAMADAS R181 (todo se deshace):%', r;
end $do$;
