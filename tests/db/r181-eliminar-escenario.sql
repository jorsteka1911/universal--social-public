-- r181 · Escenario completo en base AISLADA con cuentas FICTICIAS (F fundador, U se va, O1/O2 otras personas).
-- Cada línea «→ rechazo» debe terminar en ERROR; cada «(esperado …)» debe coincidir.
\set U '''a0000000-0000-4000-8000-00000000000a'''
\set F '''f0000000-0000-4000-8000-00000000000f'''
\set O1 '''b0000000-0000-4000-8000-00000000000b'''
\set P1 '''10000000-0000-4000-8000-000000000001'''
\set P2 '''10000000-0000-4000-8000-000000000002'''
select extract(epoch from now())::bigint ahora, extract(epoch from now())::bigint - 3600 viejo \gset
select format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":%s}]}', :ahora) as u_ok \gset
select format('{"sub":"b0000000-0000-4000-8000-00000000000b","session_id":"5e550000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":%s}]}', :ahora) as o1_ok \gset
\echo ##### SEGURIDAD
set role authenticated;
\echo === R1 sesión de hace 1 h → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":%s}]}', :viejo), false);
select public.gyste_request_account_deletion('delete','ELIMINAR');
\echo === R1b identidad reciente pero sesión inexistente (cerrada) → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-0000000000ff","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','ELIMINAR');
\echo === R1c token sin identificador de sesión → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','ELIMINAR');
\echo === R1d sesión de OTRA persona (O1) con el usuario U → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-00000000000b","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','ELIMINAR');
\echo === R2 sin escribir ELIMINAR en mayúsculas → rechazo
select set_config('request.jwt.claims', :'u_ok', false);
select public.gyste_request_account_deletion('delete','eliminar');
\echo === R2b método de entrada no admitido (sso) → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-00000000000a","amr":[{"method":"sso/saml","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('deactivate','DESACTIVAR');
\echo === R3 fundador desde la app → rechazo
select set_config('request.jwt.claims', format('{"sub":"f0000000-0000-4000-8000-00000000000f","session_id":"5e550000-0000-4000-8000-00000000000f","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','ELIMINAR');
\echo === R4 U intenta borrar/crear la solicitud de O1 → 0 filas / sin permiso
select set_config('request.jwt.claims', :'u_ok', false);
delete from public.gyste_account_deletion_requests where user_id=:O1;
insert into public.gyste_account_deletion_requests(user_id) values (:O1);
\echo === R5 U llama a funciones del servidor (Fase 2) → sin permiso
select public.gyste_purge_prepare_v1(:U);
select public.gyste_purge_claim_v1(gen_random_uuid());
reset role;
\echo === R3b fundador por otros caminos: solicitud como servidor, borrar usuario, borrar fila de fundadores → rechazo
insert into public.gyste_account_deletion_requests(user_id, mode, purge_after) values (:F, 'delete', now());
delete from auth.users where id=:F;
delete from gyste_admin_private.founders where user_id=:F;
select 'fundador intacto (esperado 1 1)', (select count(*) from auth.users where id=:F), (select count(*) from gyste_admin_private.founders where user_id=:F);
\echo ##### DESACTIVAR (con código por correo, sin contraseña)
set role authenticated;
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-00000000000a","amr":[{"method":"otp","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('deactivate','DESACTIVAR');
reset role;
select 'sesiones U (esperado 0)', count(*) from auth.sessions where user_id=:U;
select 'sesiones O1 (esperado 2)', count(*) from auth.sessions where user_id=:O1;
select 'tokens O1 (esperado 1)', count(*) from auth.refresh_tokens where user_id=:O1;
set role authenticated;
\echo === R10 con el token de la sesión YA CERRADA no se puede reactivar → rechazo
select set_config('request.jwt.claims', :'u_ok', false);
select public.gyste_cancel_account_deletion();
\echo === R12 U con su token antiguo intenta BORRAR, CREAR o CAMBIAR directamente su solicitud (saltándose las funciones) → 0 filas / sin permiso
delete from public.gyste_account_deletion_requests where user_id=:U;
insert into public.gyste_account_deletion_requests(user_id) values (:U);
update public.gyste_account_deletion_requests set mode='deactivate' where user_id=:U;
reset role; select 'solicitud de U sigue (esperado 1)', count(*) from public.gyste_account_deletion_requests where user_id=:U; set role authenticated;
\echo === R8 U desactivada con su token antiguo: crear, cambiar y borrar → todo rechazado
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-00000000000a"}', false);
insert into public.posts(user_id,content) values (:U,'no debería');
update public.posts set content='cambio' where user_id=:U;
delete from public.posts where user_id=:U;
insert into public.gyste_comments(post_id,user_id,content) values (:P2,:U,'no debería');
insert into public.gyste_messages(sender_id,recipient_id,content) values (:U,:O1,'no debería');
insert into public.gyste_follows values (:U, 'c0000000-0000-4000-8000-00000000000c');
delete from public.gyste_follows where follower_id=:U;
insert into public.reactions values (:P2,:U);
update public.gyste_profiles set display_name='cambio' where user_id=:U;
insert into public.gyste_businesses(owner_id,name) values (:U,'no debería');
delete from public.gyste_businesses where owner_id=:U;
insert into public.gyste_saved_posts values (:U,:P2);
insert into public.gyste_reports(reporter_id) values (:U);
insert into public.gyste_presence(user_id) values (:U) on conflict (user_id) do update set seen_at=now();
insert into storage.objects values ('gyste-media','a0000000-0000-4000-8000-00000000000a/nuevo.jpg','a0000000-0000-4000-8000-00000000000a');
delete from storage.objects where owner_id='a0000000-0000-4000-8000-00000000000a';
insert into realtime.messages values ('call:x','broadcast','{}');
select 'U no recibe señales de llamada (esperado 0)', count(*) from realtime.messages;
select 'U sigue viendo sus 2 archivos (esperado 2)', count(*) from storage.objects where owner_id='a0000000-0000-4000-8000-00000000000a';
\echo --- U SÍ puede quitar la suscripción push de su móvil (esperado DELETE sin error)
delete from public.gyste_push_subscriptions where user_id=:U;
\echo === R9 O1 intenta escribir, llamar, seguir, comentar o reaccionar a U oculta → rechazo
select set_config('request.jwt.claims', :'o1_ok', false);
insert into public.gyste_messages(sender_id,recipient_id,content) values (:O1,:U,'no debería');
insert into public.gyste_follows values (:O1, :U);
insert into public.gyste_call_invites(caller_id,recipient_id) values (:O1,:U);
insert into public.gyste_comments(post_id,user_id,content) values (:P1,:O1,'no debería');
insert into public.reactions values (:P1,:O1);
\echo --- O1 sigue funcionando normal con los demás (esperado: INSERT, INSERT, UPDATE, DELETE sin error)
insert into public.posts(user_id,content) values (:O1,'O1 publica normal');
insert into public.gyste_messages(sender_id,recipient_id,content) values (:O1,'c0000000-0000-4000-8000-00000000000c','O1 a O2 otra vez');
update public.gyste_profiles set display_name='O1' where user_id=:O1;
delete from public.gyste_follows where follower_id=:O1 and followed_id='c0000000-0000-4000-8000-00000000000c';
insert into public.gyste_follows values (:O1,'c0000000-0000-4000-8000-00000000000c');
select 'O1 ve perfil/posts/historias/comentarios de U (esperado 0 0 0 0)', (select count(*) from public.gyste_profiles where user_id=:U),(select count(*) from public.posts where user_id=:U),(select count(*) from public.gyste_stories where user_id=:U),(select count(*) from public.gyste_comments where user_id=:U);
select 'O1 ve presencia/negocio/producto/seguimientos de U (esperado 0 0 0 0)', (select count(*) from public.gyste_presence where user_id=:U),(select count(*) from public.gyste_businesses where owner_id=:U),(select count(*) from public.gyste_products where owner_id=:U),(select count(*) from public.gyste_follows where follower_id=:U or followed_id=:U);
select 'O1 ve archivos de U (esperado 0) y los suyos (esperado 1)', (select count(*) from storage.objects where owner_id='a0000000-0000-4000-8000-00000000000a'), (select count(*) from storage.objects where owner_id='b0000000-0000-4000-8000-00000000000b');
select 'O1 recibe señales de llamada (esperado 1)', count(*) from realtime.messages;
reset role; set role anon; select set_config('request.jwt.claims','{}', false);
select 'anónimo ve posts/archivos de U (esperado 0 0)', (select count(*) from public.posts where user_id=:U), (select count(*) from storage.objects where owner_id='a0000000-0000-4000-8000-00000000000a');
reset role; set role authenticated;
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-00000000000a"}', false);
select 'U se ve a sí misma (esperado 1)', count(*) from public.posts where user_id=:U;
\echo ##### RECUPERAR (nuevo inicio de sesión: sesión nueva + identidad reciente)
reset role; insert into auth.sessions(id,user_id) values ('5e550000-0000-4000-8000-0000000000a2',:U); set role authenticated;
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-0000000000a2","amr":[{"method":"password","timestamp":%s}]}', :viejo), false);
\echo === R11 sesión nueva pero identificación de hace 1 h → rechazo
select public.gyste_cancel_account_deletion();
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-0000000000a2","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select 'recuperar (esperado t)', public.gyste_cancel_account_deletion();
insert into public.posts(user_id,content) values (:U,'U vuelve a publicar');
select set_config('request.jwt.claims', :'o1_ok', false);
select 'O1 ve posts de U de nuevo (esperado 2)', count(*) from public.posts where user_id=:U;
\echo ##### ELIMINAR (28 días)
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","session_id":"5e550000-0000-4000-8000-0000000000a2","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','ELIMINAR','web')->>'mode' modo;
select 'días para arrepentirse (esperado 28)', (public.gyste_account_status()->>'purge_after')::timestamptz::date - now()::date;
reset role;
select 'sesiones U tras eliminar (esperado 0)', count(*) from auth.sessions where user_id=:U;
\echo === servidor (sin usuario) sí puede escribir: (esperado INSERT sin error)
select set_config('request.jwt.claims','{}', false);
insert into public.gyste_notifications(user_id,actor_id,kind) values (:O1, null, 'sistema');
\echo === R6 purga antes de 28 días → rechazo (solo si la Fase 2 está aplicada en esta base de pruebas)
set role service_role; select public.gyste_purge_prepare_v1(:U); reset role;
\echo === automatización: sin vencidas no llama a nada
select gyste_private.queue_account_purge_v1();
select 'llaves (esperado 0)', count(*) from gyste_private.purge_jobs_v1;
\echo === Simulamos 28 días (solo base aislada)
update public.gyste_account_deletion_requests set purge_after = now() - interval '1 minute' where user_id=:U;
select gyste_private.queue_account_purge_v1();
select token as llave from gyste_private.purge_jobs_v1 \gset
set role service_role; select set_config('request.jwt.claims','{"role":"service_role"}', false);
select 'llave válida 1ª vez (esperado t)', public.gyste_purge_claim_v1(:'llave');
select 'misma llave 2ª vez (esperado f)', public.gyste_purge_claim_v1(:'llave');
select 'vencidas', user_id from public.gyste_purge_due_v1();
\echo === R7 purga del fundador → rechazo
select public.gyste_purge_prepare_v1(:F);
\echo === OK purga de U
select public.gyste_purge_prepare_v1(:U);
select 'archivos que se borrarían (solo el de U en su carpeta)', string_agg(bucket_id||'/'||name, ', ') from public.gyste_purge_objects_v1(:U);
reset role; select set_config('request.jwt.claims','{}', false);
delete from auth.users where id=:U;
set role service_role; select public.gyste_purge_log_v1(:U, now()-interval '28 days', '{"x":1}'); reset role;
\echo ##### RESULTADO
select 'cuentas', string_agg(email, ',' order by email) from auth.users;
select 'posts', string_agg(content||coalesce(' (repost_of='||repost_of||')',''), ' | ' order by content) from public.posts;
select 'comentarios', string_agg(content, ' | ' order by content) from public.gyste_comments;
select 'mensajes', string_agg(content||' → '||coalesce(recipient_id::text,'Usuario eliminado'), ' | ' order by content) from public.gyste_messages;
select 'negocios', string_agg(name, ' | ') from public.gyste_businesses;
select 'archivos de otros intactos (esperado 2)', count(*) from storage.objects where owner_id<>'a0000000-0000-4000-8000-00000000000a' or name not like 'a0000000%';
select 'registro', count(*), bool_and(length(user_hash)=64 and user_hash not like '%a0000000%') from gyste_private.account_deletion_log;
select 'fundador intacto (esperado 1)', count(*) from auth.users where id=:F;
