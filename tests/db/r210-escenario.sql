-- r210 · Escenario en base aislada (r208-preparar-base-aislada.sql + posts.user_id + audience públicas/privadas simplificadas).
\set ON_ERROR_STOP 1
alter table public.posts enable row level security;
grant select on public.posts to anon, authenticated;
create policy posts_read on public.posts for select using (audience='public' or user_id=auth.uid());
insert into public.posts(id,user_id,content,audience) values ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-0000000000b1','privada','only_me');
\i :up
\i :up
set role authenticated;
-- autor b1 marca su publicación pública como IA; c1 intenta marcarla como suya → no cuenta
select set_config('request.uid','00000000-0000-0000-0000-0000000000b1',false);
insert into public.gyste_post_labels(post_id) values ('11111111-1111-1111-1111-111111111111');
do $$ begin begin insert into public.gyste_post_labels(post_id,owner_id) values ('11111111-1111-1111-1111-111111111111','00000000-0000-0000-0000-0000000000c1'); raise exception 'FALLO suplantar'; exception when insufficient_privilege then raise notice 'OK no se puede etiquetar en nombre de otro'; end; end $$;
select set_config('request.uid','00000000-0000-0000-0000-0000000000c1',false);
insert into public.gyste_post_labels(post_id) values ('11111111-1111-1111-1111-111111111111');
do $$ begin if (select count(*) from public.gyste_post_labels where owner_id='00000000-0000-0000-0000-0000000000b1')<>1 then raise exception 'FALLO c1 no ve la etiqueta del autor'; end if; raise notice 'OK se ve la etiqueta puesta por el autor'; end $$;
-- vistas: c1 ve la pública (cuenta), la privada no; el autor no se cuenta a sí mismo; repetir no suma
do $$ begin
 if not public.gyste_register_view_v1('11111111-1111-1111-1111-111111111111') then raise exception 'FALLO vista'; end if;
 perform public.gyste_register_view_v1('11111111-1111-1111-1111-111111111111');
 if public.gyste_register_view_v1('22222222-2222-2222-2222-222222222222') then raise exception 'FALLO vista privada'; end if;
 raise notice 'OK c1 cuenta en la pública y no en la privada'; end $$;
do $$ begin begin perform count(*) from public.gyste_post_views; raise exception 'FALLO lee quién vio'; exception when insufficient_privilege then raise notice 'OK nadie puede leer quién vio qué'; end; end $$;
select set_config('request.uid','00000000-0000-0000-0000-0000000000b1',false);
do $$ begin if public.gyste_register_view_v1('11111111-1111-1111-1111-111111111111') then raise exception 'FALLO autor cuenta'; end if; raise notice 'OK el autor no suma vistas propias'; end $$;
do $$ declare n bigint; begin select views into n from public.gyste_post_view_counts_v1(array['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222']::uuid[]) where post_id='11111111-1111-1111-1111-111111111111'; if n<>1 then raise exception 'FALLO total %',n; end if; raise notice 'OK total = 1 visualización'; end $$;
-- forzar una vista en la privada (como sistema) y comprobar que c1 no ve su total
reset role; insert into public.gyste_post_views values ('22222222-2222-2222-2222-222222222222','00000000-0000-0000-0000-0000000000d1'); set role authenticated;
select set_config('request.uid','00000000-0000-0000-0000-0000000000c1',false);
do $$ begin if exists(select 1 from public.gyste_post_view_counts_v1(array['22222222-2222-2222-2222-222222222222']::uuid[])) then raise exception 'FALLO total privado'; end if; raise notice 'OK no se ven totales de publicaciones privadas ajenas'; end $$;
set role anon; select set_config('request.uid','',false);
do $$ begin if public.gyste_register_view_v1('11111111-1111-1111-1111-111111111111') then raise exception 'x'; end if; exception when insufficient_privilege then raise notice 'OK anónimo no registra vistas'; end $$;
reset role;
