-- r185 · Resumen del domingo: comprobación en la base de datos REAL con cuentas ficticias (@gyste.invalid).
-- Ejecuta exactamente las consultas de la app como la persona A y TERMINA CON UN ERROR A PROPÓSITO:
-- todo lo creado aquí se deshace. No toca cuentas ni datos reales.
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  d uuid := gen_random_uuid(); e uuid := gen_random_uuid(); f uuid := gen_random_uuid();
  u uuid; pe uuid; pf uuid; r text := ''; n int; ids text;
begin
  foreach u in array array[a,b,c,d,e,f] loop
    insert into auth.users(id,email,aud,role,created_at,updated_at,raw_user_meta_data)
    values (u, 'r185-'||left(u::text,8)||'@gyste.invalid','authenticated','authenticated',now(),now(),'{}');
    insert into public.gyste_profiles(user_id,display_name) values (u,'R185 '||left(u::text,4)) on conflict (user_id) do nothing;
  end loop;
  -- A sigue a todos y todos siguen a A (círculo mutuo)
  foreach u in array array[b,c,d,e,f] loop
    insert into public.gyste_follows(follower_id,followed_id) values (a,u),(u,a) on conflict do nothing;
    insert into public.posts(user_id,content,audience,created_at) values (u,'r185 público de '||left(u::text,4),'public',now()-interval '1 day');
  end loop;
  insert into public.posts(user_id,content,audience,created_at) values (a,'r185 de A','public',now()-interval '1 day');
  -- B bloquea a A (A no puede saberlo); A bloquea a C
  insert into public.gyste_blocks(blocker_id,blocked_id) values (b,a),(a,c);
  -- D desactiva su cuenta
  insert into public.gyste_account_deletion_requests(user_id,mode,status,source) values (d,'deactivate','pending','app');
  -- E publica algo privado solo para F
  insert into public.posts(user_id,content,audience,created_at) values (e,'r185 privado de E para F','selected',now()-interval '2 hours') returning id into pe;
  insert into public.gyste_post_audience(post_id,owner_id,member_ids) values (pe,e,array[f]);
  -- F recibe reacciones de A y E: el contador «likes» debe subir a 2
  select id into pf from public.posts where user_id=f limit 1;
  insert into public.reactions(post_id,user_id,reaction_type) values (pf,a,'like'),(pf,e,'like');

  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  set local role authenticated;
  -- 1) bloqueos propios (lo que la app filtra además de la base de datos)
  select string_agg(case blocked_id when c then 'C' else '?' end, ',') into ids from public.gyste_blocks where blocker_id=a;
  r := r || E'\nD1 bloqueos que A ve (esperado C) → ' || coalesce(ids,'ninguno');
  -- 2) la consulta de publicaciones de la app
  select string_agg(case user_id when a then 'A' when b then 'B' when c then 'C' when d then 'D' when e then 'E' when f then 'F' end || ':' || likes, ',' order by user_id::text)
    into ids from (select user_id, likes from public.posts where user_id in (a,b,c,d,e,f) and created_at > now()-interval '7 days' order by created_at desc limit 1000) x;
  r := r || E'\nD2 publicaciones que A recibe (esperado A, E público y F:2; sin B, C, D ni el privado de E) → ' || coalesce(ids,'ninguna');
  select count(*) into n from public.posts where id=pe;
  r := r || E'\nD3 privado de E visible para A (esperado 0) → ' || n;
  -- 3) perfiles para nombres y «pregúntale cómo está»
  select string_agg(case user_id when b then 'B' when c then 'C' when d then 'D' when e then 'E' when f then 'F' end, ',' order by user_id::text) into ids
    from public.gyste_profiles where user_id in (b,c,d,e,f);
  r := r || E'\nD4 perfiles que A puede ver (esperado E y F; sin B que le bloqueó, C bloqueado, D desactivado) → ' || coalesce(ids,'ninguno');
  -- 4) el texto del momento más querido solo se pide de uno
  select count(*) into n from public.posts where id=pf;
  r := r || E'\nD5 texto del momento más querido de F (esperado 1) → ' || n;
  reset role;
  raise exception 'PRUEBA R185 (todo se deshace):%', r;
end $$;
