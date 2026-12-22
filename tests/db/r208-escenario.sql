-- r208 · Escenario en la base aislada. Cada comprobación imprime OK o lanza error.
\set ON_ERROR_STOP 1
-- 1) Un usuario denuncia (como authenticated)
set role authenticated; select set_config('request.uid','00000000-0000-0000-0000-0000000000c1',false);
insert into public.gyste_reports(reporter_id, post_id, reason, details) values ('00000000-0000-0000-0000-0000000000c1','11111111-1111-1111-1111-111111111111','sexual','prueba');
-- 2) Un usuario normal NO ve el registro
do $$ begin if (select count(*) from public.gyste_moderation_log) <> 0 then raise exception 'FALLO: usuario normal ve el registro'; end if; raise notice 'OK usuario normal no ve el registro'; end $$;
do $$ begin begin perform public.gyste_moderation_log_verify_v1(); raise exception 'FALLO: usuario normal verifica'; exception when insufficient_privilege then raise notice 'OK usuario normal no puede verificar'; end; end $$;
do $$ begin begin insert into public.gyste_moderation_log(action,target_type,prev_hash,hash) values ('falso','post','x','y'); raise exception 'FALLO: insert directo'; exception when insufficient_privilege then raise notice 'OK nadie puede escribir directamente'; end; end $$;
-- 3) El moderador revisa, resuelve, oculta y restaura
select set_config('request.uid','00000000-0000-0000-0000-0000000000aa',false);
update public.gyste_reports set status='reviewed';
update public.gyste_reports set status='resolved';
update public.gyste_reports set reason='spam';  -- sin cambio de estado: no anota
insert into public.gyste_hidden_posts(post_id, hidden_by) values ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000aa');
delete from public.gyste_hidden_posts where post_id='11111111-1111-1111-1111-111111111111';
do $$ declare a text; begin
  select string_agg(action, ',' order by seq) into a from public.gyste_moderation_log;
  if a <> 'denuncia_recibida,denuncia_reviewed,denuncia_resolved,publicacion_ocultada,publicacion_restaurada' then raise exception 'FALLO acciones: %', a; end if;
  raise notice 'OK 5 anotaciones en orden: %', a; end $$;
do $$ begin if (select evidence->>'content' from public.gyste_moderation_log where seq=1) <> 'Contenido denunciado' then raise exception 'FALLO prueba'; end if; raise notice 'OK la prueba guarda el contenido de la publicación'; end $$;
do $$ begin if (select actor_id from public.gyste_moderation_log where action='denuncia_resolved') <> '00000000-0000-0000-0000-0000000000aa' then raise exception 'FALLO actor'; end if; raise notice 'OK queda quién hizo cada acción'; end $$;
do $$ declare v jsonb := public.gyste_moderation_log_verify_v1(); begin if not (v->>'ok')::boolean or (v->>'lineas')::int <> 5 then raise exception 'FALLO verificar %', v; end if; raise notice 'OK cadena verificada: %', v->>'lineas'; end $$;
-- 4) Nadie puede modificar ni borrar (moderador incluido)
do $$ begin begin update public.gyste_moderation_log set action='x'; raise exception 'FALLO update'; exception when insufficient_privilege then raise notice 'OK moderador no puede modificar'; end; end $$;
do $$ begin begin delete from public.gyste_moderation_log; raise exception 'FALLO delete'; exception when insufficient_privilege then raise notice 'OK moderador no puede borrar'; end; end $$;
reset role;
do $$ begin begin update public.gyste_moderation_log set action='x' where seq=2; raise exception 'FALLO update dueño'; exception when raise_exception then if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK ni el dueño de la base puede modificar (disparador)'; end; end $$;
do $$ begin begin delete from public.gyste_moderation_log where seq=2; raise exception 'FALLO delete dueño'; exception when raise_exception then if sqlerrm like 'FALLO%' then raise; end if; raise notice 'OK ni el dueño de la base puede borrar (disparador)'; end; end $$;
-- 5) La publicación borrada después sigue teniendo su prueba
delete from public.posts where id='11111111-1111-1111-1111-111111111111';
do $$ begin if (select count(*) from public.gyste_moderation_log where evidence->>'content'='Contenido denunciado') <> 5 then raise exception 'FALLO prueba perdida'; end if; raise notice 'OK la prueba sobrevive al borrado de la publicación'; end $$;
-- 6) Manipulación forzada (quitando el disparador a mano) → la verificación la detecta
alter table public.gyste_moderation_log disable trigger gyste_modlog_no_update;
update public.gyste_moderation_log set detail = '{"motivo":"manipulado"}' where seq=2;
alter table public.gyste_moderation_log enable trigger gyste_modlog_no_update;
set role authenticated; select set_config('request.uid','00000000-0000-0000-0000-0000000000aa',false);
do $$ declare v jsonb := public.gyste_moderation_log_verify_v1(); begin if (v->>'ok')::boolean or (v->>'rota_en')::int <> 2 then raise exception 'FALLO no detecta manipulación %', v; end if; raise notice 'OK manipulación detectada en la línea %', v->>'rota_en'; end $$;
reset role;
-- 7) Ocultación retirada por el sistema (sin sesión, p. ej. borrado de cuenta Fase 2)
select set_config('request.uid','',false);
insert into public.gyste_hidden_posts(post_id, hidden_by) values ('22222222-2222-2222-2222-222222222222', null);
delete from public.gyste_hidden_posts;
do $$ begin if (select action from public.gyste_moderation_log order by seq desc limit 1) <> 'ocultacion_retirada_por_sistema' then raise exception 'FALLO sistema'; end if; raise notice 'OK retirada por el sistema se anota aparte'; end $$;
-- 8) Reversión: deja de anotar y conserva el registro
\i :down
insert into public.gyste_reports(reporter_id, post_id, reason) values (null, null, 'x');
do $$ begin if (select count(*) from public.gyste_moderation_log) <> 7 then raise exception 'FALLO reversión'; end if; raise notice 'OK la reversión deja de anotar y conserva las 7 líneas'; end $$;
