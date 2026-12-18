-- Comportamiento de llamadas, notificaciones e historias. Se ejecuta antes y después de la migración;
-- la salida debe ser idéntica. Cada caso se ejecuta en un subbloque y registra 'ok' o el mensaje de error.
\set ON_ERROR_STOP 1
\pset format unaligned
\pset tuples_only on
create temp table r(n serial, caso text, resultado text);
create or replace function pg_temp.t(caso text, q text, uid text default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid,''), true);
  begin execute q; insert into r(caso,resultado) values (caso,'ok');
  exception when others then insert into r(caso,resultado) values (caso,sqlerrm); end;
end $$;
-- usuarios ficticios
select set_config('t.a','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',false), set_config('t.b','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',false), set_config('t.c','cccccccc-cccc-4ccc-8ccc-cccccccccccc',false);
insert into public.gyste_call_invites(notification_id,call_id,caller_id,recipient_id,expires_at) values
 ('11111111-1111-4111-8111-111111111111',gen_random_uuid(),current_setting('t.a')::uuid,current_setting('t.b')::uuid,now()+interval '1 minute'),
 ('22222222-2222-4222-8222-222222222222',gen_random_uuid(),current_setting('t.a')::uuid,current_setting('t.b')::uuid,now()+interval '1 minute'),
 ('33333333-3333-4333-8333-333333333333',gen_random_uuid(),current_setting('t.a')::uuid,current_setting('t.b')::uuid,now()-interval '1 minute'),
 ('44444444-4444-4444-8444-444444444444',gen_random_uuid(),current_setting('t.a')::uuid,current_setting('t.b')::uuid,now()+interval '1 minute');
-- LLAMADAS (disparador gyste_call_invites_guard)
select pg_temp.t('llamada: tercero no puede aceptar', $q$update gyste_call_invites set status='accepted' where notification_id='11111111-1111-4111-8111-111111111111'$q$, current_setting('t.c'));
select pg_temp.t('llamada: quien llama no puede aceptar', $q$update gyste_call_invites set status='accepted' where notification_id='11111111-1111-4111-8111-111111111111'$q$, current_setting('t.a'));
select pg_temp.t('llamada: destinatario acepta', $q$update gyste_call_invites set status='accepted' where notification_id='11111111-1111-4111-8111-111111111111'$q$, current_setting('t.b'));
select pg_temp.t('llamada: no se puede cambiar tras aceptar', $q$update gyste_call_invites set status='rejected' where notification_id='11111111-1111-4111-8111-111111111111'$q$, current_setting('t.b'));
select pg_temp.t('llamada: destinatario no puede cancelar', $q$update gyste_call_invites set status='cancelled' where notification_id='22222222-2222-4222-8222-222222222222'$q$, current_setting('t.b'));
select pg_temp.t('llamada: quien llama cancela', $q$update gyste_call_invites set status='cancelled' where notification_id='22222222-2222-4222-8222-222222222222'$q$, current_setting('t.a'));
select pg_temp.t('llamada: no aceptar caducada', $q$update gyste_call_invites set status='accepted' where notification_id='33333333-3333-4333-8333-333333333333'$q$, current_setting('t.b'));
select pg_temp.t('llamada: asentar caducidad', $q$update gyste_call_invites set status='expired' where notification_id='33333333-3333-4333-8333-333333333333'$q$, current_setting('t.a'));
select pg_temp.t('llamada: caducar antes de tiempo', $q$update gyste_call_invites set status='expired' where notification_id='44444444-4444-4444-8444-444444444444'$q$, current_setting('t.a'));
select pg_temp.t('llamada: identidad inmutable', $q$update gyste_call_invites set caller_id=gen_random_uuid() where notification_id='44444444-4444-4444-8444-444444444444'$q$, current_setting('t.a'));
select pg_temp.t('llamada: destinatario rechaza', $q$update gyste_call_invites set status='rejected' where notification_id='44444444-4444-4444-8444-444444444444'$q$, current_setting('t.b'));
insert into r(caso,resultado) select 'llamada: estados finales', string_agg(status,',' order by notification_id) from gyste_call_invites;
-- NOTIFICACIONES (límite de avisos)
select pg_temp.t('aviso 1 de 3', $q$do $d$ begin if not gyste_push_rate_limit_check('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',3) then raise exception 'limitado'; end if; end $d$$q$);
select pg_temp.t('aviso 2 de 3', $q$do $d$ begin if not gyste_push_rate_limit_check('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',3) then raise exception 'limitado'; end if; end $d$$q$);
select pg_temp.t('aviso 3 de 3', $q$do $d$ begin if not gyste_push_rate_limit_check('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',3) then raise exception 'limitado'; end if; end $d$$q$);
select pg_temp.t('aviso 4 bloqueado', $q$do $d$ begin if not gyste_push_rate_limit_check('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',3) then raise exception 'limitado'; end if; end $d$$q$);
update gyste_push_rate_limits set window_start=now()-interval '2 hours';
select pg_temp.t('aviso tras 1 hora vuelve a permitirse', $q$do $d$ begin if not gyste_push_rate_limit_check('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',3) then raise exception 'limitado'; end if; end $d$$q$);
-- HISTORIAS Y ENCUESTAS
select pg_temp.t('historia sin sesión', $q$select gyste_publish_story_with_poll('55555555-5555-4555-8555-555555555555','Hola','members',null,null,'¿Sí?','["Sí","No"]')$q$);
select pg_temp.t('historia con encuesta', $q$select gyste_publish_story_with_poll('55555555-5555-4555-8555-555555555555','Hola','members',null,null,'¿Sí?','["Sí","No"]')$q$, current_setting('t.a'));
select pg_temp.t('reintento idéntico', $q$select gyste_publish_story_with_poll('55555555-5555-4555-8555-555555555555','Hola','members',null,null,'¿Sí?','["Sí","No"]')$q$, current_setting('t.a'));
select pg_temp.t('reintento con otros datos', $q$select gyste_publish_story_with_poll('55555555-5555-4555-8555-555555555555','Adiós','members',null,null,'¿Sí?','["Sí","No"]')$q$, current_setting('t.a'));
select pg_temp.t('id ajeno', $q$select gyste_publish_story_with_poll('55555555-5555-4555-8555-555555555555','Hola','members',null,null,'¿Sí?','["Sí","No"]')$q$, current_setting('t.b'));
select pg_temp.t('encuesta con opciones repetidas', $q$select gyste_publish_story_with_poll('66666666-6666-4666-8666-666666666666','Hola','members',null,null,'¿Sí?','["Sí","sí"]')$q$, current_setting('t.a'));
select pg_temp.t('encuesta con opción no textual', $q$insert into gyste_story_polls(story_id,question,options) values (gen_random_uuid(),'¿?','["a",2]')$q$, current_setting('t.a'));
select pg_temp.t('voto válido', $q$insert into gyste_story_poll_votes(poll_id,user_id,option_index) select id,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',1 from gyste_story_polls where story_id='55555555-5555-4555-8555-555555555555'$q$, current_setting('t.b'));
select pg_temp.t('voto opción inexistente', $q$insert into gyste_story_poll_votes(poll_id,user_id,option_index) select id,'cccccccc-cccc-4ccc-8ccc-cccccccccccc',5 from gyste_story_polls where story_id='55555555-5555-4555-8555-555555555555'$q$, current_setting('t.c'));
select pg_temp.t('voto cambia de votante', $q$update gyste_story_poll_votes set user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc'$q$, current_setting('t.b'));
select pg_temp.t('voto encuesta inexistente', $q$insert into gyste_story_poll_votes(poll_id,user_id,option_index) values (gen_random_uuid(),'cccccccc-cccc-4ccc-8ccc-cccccccccccc',0)$q$, current_setting('t.c'));
select set_config('request.jwt.claim.sub',current_setting('t.b'),false);
insert into r(caso,resultado) select 'historia visible para otro miembro', gyste_story_visible('55555555-5555-4555-8555-555555555555')::text;
select set_config('request.jwt.claim.sub','',false);
insert into r(caso,resultado) select 'historia invisible sin sesión', gyste_story_visible('55555555-5555-4555-8555-555555555555')::text;
select caso||' => '||resultado from r order by n;
