\set U '''a0000000-0000-4000-8000-00000000000a'''
\set F '''f0000000-0000-4000-8000-00000000000f'''
\set O1 '''b0000000-0000-4000-8000-00000000000b'''
\set P1 '''10000000-0000-4000-8000-000000000001'''
\set P2 '''10000000-0000-4000-8000-000000000002'''
select extract(epoch from now())::bigint ahora, extract(epoch from now())::bigint - 3600 viejo \gset
\echo ##### SEGURIDAD
set role authenticated;
\echo === R1 sesión de hace 1 h (sin identificarse de nuevo) → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":%s}]}', :viejo), false);
select public.gyste_request_account_deletion('delete','ELIMINAR');
\echo === R2 sin escribir ELIMINAR en mayúsculas → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','eliminar');
\echo === R2b método de entrada no admitido (sso) → rechazo
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","amr":[{"method":"sso/saml","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('deactivate','DESACTIVAR');
\echo === R3 fundador desde la app → rechazo
select set_config('request.jwt.claims', format('{"sub":"f0000000-0000-4000-8000-00000000000f","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','ELIMINAR');
\echo === R4 U intenta borrar/crear la solicitud de O1 → 0 filas / sin permiso
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
delete from public.gyste_account_deletion_requests where user_id=:O1;
insert into public.gyste_account_deletion_requests(user_id) values (:O1);
\echo === R5 U llama a funciones del servidor → sin permiso
select public.gyste_purge_prepare_v1(:U);
select public.gyste_purge_claim_v1(gen_random_uuid());
reset role;
\echo === R3b fundador por otros caminos (servidor/administrador): solicitud, borrar usuario, borrar fila de fundadores → rechazo
insert into public.gyste_account_deletion_requests(user_id, mode, purge_after) values (:F, 'delete', now());
delete from auth.users where id=:F;
delete from gyste_admin_private.founders where user_id=:F;
select 'fundador intacto', (select count(*) from auth.users where id=:F), (select count(*) from gyste_admin_private.founders where user_id=:F);
\echo ##### DESACTIVAR (con código por correo, sin contraseña)
set role authenticated;
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","amr":[{"method":"otp","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('deactivate','DESACTIVAR');
reset role;
select 'sesiones U (esperado 0)', count(*) from auth.sessions where user_id=:U;
select 'sesiones O1 (esperado 1)', count(*) from auth.sessions where user_id=:O1;
select 'tokens O1 (esperado 1)', count(*) from auth.refresh_tokens where user_id=:O1;
set role authenticated;
\echo === R8 U desactivada con su token antiguo intenta actuar → todo rechazado
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-00000000000a"}', false);
insert into public.posts(user_id,content) values (:U,'no debería');
insert into public.gyste_comments(post_id,user_id,content) values (:P2,:U,'no debería');
insert into public.gyste_messages(sender_id,recipient_id,content) values (:U,:O1,'no debería');
insert into public.gyste_follows values (:U, 'c0000000-0000-4000-8000-00000000000c');
insert into public.reactions values (:P2,:U);
\echo === R9 O1 intenta escribir o seguir a U mientras está oculta → rechazo
select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-00000000000b"}', false);
insert into public.gyste_messages(sender_id,recipient_id,content) values (:O1,:U,'no debería');
insert into public.gyste_follows values (:O1, :U);
insert into public.gyste_call_invites(caller_id,recipient_id) values (:O1,:U);
\echo --- O1 sigue pudiendo hacer lo normal con otras personas (esperado: 1 post, 1 mensaje)
insert into public.posts(user_id,content) values (:O1,'O1 publica normal');
insert into public.gyste_messages(sender_id,recipient_id,content) values (:O1,'c0000000-0000-4000-8000-00000000000c','O1 a O2 otra vez');
select 'O1 ve perfil/posts/historias/comentarios de U (esperado 0 0 0 0)', (select count(*) from public.gyste_profiles where user_id=:U),(select count(*) from public.posts where user_id=:U),(select count(*) from public.gyste_stories where user_id=:U),(select count(*) from public.gyste_comments where user_id=:U);
reset role; set role anon; select set_config('request.jwt.claims','{}', false);
select 'anónimo ve posts U (esperado 0)', count(*) from public.posts where user_id=:U;
reset role; set role authenticated;
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-00000000000a"}', false);
select 'U se ve a sí misma (esperado 1)', count(*) from public.posts where user_id=:U;
\echo ##### RECUPERAR
select 'recuperar', public.gyste_cancel_account_deletion();
insert into public.posts(user_id,content) values (:U,'U vuelve a publicar');
select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-00000000000b"}', false);
select 'O1 ve posts de U de nuevo (esperado 2)', count(*) from public.posts where user_id=:U;
\echo ##### ELIMINAR (30 días)
select set_config('request.jwt.claims', format('{"sub":"a0000000-0000-4000-8000-00000000000a","amr":[{"method":"password","timestamp":%s}]}', :ahora), false);
select public.gyste_request_account_deletion('delete','ELIMINAR','web')->>'mode' modo;
select 'días para arrepentirse (esperado 30)', (public.gyste_account_status()->>'purge_after')::timestamptz::date - now()::date;
reset role;
\echo === R6 purga antes de 30 días → rechazo
set role service_role; select public.gyste_purge_prepare_v1(:U); reset role;
\echo === automatización: sin vencidas no llama a nada
select gyste_private.queue_account_purge_v1();
select 'llaves (esperado 0)', count(*) from gyste_private.purge_jobs_v1;
\echo === Simulamos 30 días (solo base aislada)
update public.gyste_account_deletion_requests set purge_after = now() - interval '1 minute' where user_id=:U;
select gyste_private.queue_account_purge_v1();
select token as llave from gyste_private.purge_jobs_v1 \gset
set role service_role; select set_config('request.jwt.claims','{"role":"service_role"}', false);
select 'llave válida 1ª vez (esperado t)', public.gyste_purge_claim_v1(:'llave');
select 'misma llave 2ª vez (esperado f)', public.gyste_purge_claim_v1(:'llave');
select 'llave inventada (esperado f)', public.gyste_purge_claim_v1(gen_random_uuid());
select 'vencidas', user_id from public.gyste_purge_due_v1();
\echo === R7 purga del fundador → rechazo
select public.gyste_purge_prepare_v1(:F);
\echo === OK purga de U
select public.gyste_purge_prepare_v1(:U);
select 'archivos que se borrarían (solo el de U en su carpeta)', string_agg(bucket_id||'/'||name, ', ') from public.gyste_purge_objects_v1(:U);
reset role;
delete from auth.users where id=:U;
set role service_role; select public.gyste_purge_log_v1(:U, now()-interval '30 days', '{"x":1}'); reset role;
\echo ##### RESULTADO
select 'cuentas', string_agg(email, ',' order by email) from auth.users;
select 'posts', string_agg(content||coalesce(' (repost_of='||repost_of||')',''), ' | ' order by content) from public.posts;
select 'comentarios', string_agg(content, ' | ' order by content) from public.gyste_comments;
select 'mensajes', string_agg(content||' → '||coalesce(recipient_id::text,'Usuario eliminado'), ' | ' order by content) from public.gyste_messages;
select 'avisos', string_agg(kind||' actor='||coalesce(actor_id::text,'(Usuario eliminado)'), ' | ' order by kind) from public.gyste_notifications;
select 'seguimientos', count(*) from public.gyste_follows;
select 'llamadas', count(*) from public.gyste_call_invites;
select 'audiencia O1', member_ids from public.gyste_post_audience;
select 'grupos', name||' owner='||coalesce(owner_id::text,'(sin dueño)') from public.gyste_spaces;
select 'archivos de otros intactos', count(*) from storage.objects where owner_id<>'a0000000-0000-4000-8000-00000000000a' or name not like 'a0000000%';
select 'registro', count(*), bool_and(length(user_hash)=64 and user_hash not like '%a0000000%') from gyste_private.account_deletion_log;
select 'fundador intacto', count(*) from auth.users where id=:F;
select 'tarea diaria', jobname, schedule from cron.job;
\echo ##### O1 lee sus mensajes a la cuenta eliminada (lo que hace la app)
set role authenticated; select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-00000000000b"}', false);
