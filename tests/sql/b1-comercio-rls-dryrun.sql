-- ===== Pruebas (todo se deshace: al final se lanza un error a propósito) =====
create temp table r (n serial, prueba text, espera text, obtenido text);

create function pg_temp.probe(p_uid uuid, p_role text, p_sql text) returns text
language plpgsql as $f$
declare k bigint; res text;
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}'
         else json_build_object('sub', p_uid, 'role', p_role)::text end, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    get diagnostics k = row_count;
    res := 'OK ' || k;
  exception when others then
    res := 'ERR ' || sqlerrm;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return res;
end $f$;

create function pg_temp.t(p_name text, p_expect text, p_uid uuid, p_role text, p_sql text) returns void
language plpgsql as $f$
begin
  insert into r(prueba, espera, obtenido) values (p_name, p_expect, pg_temp.probe(p_uid, p_role, p_sql));
end $f$;

do $$
declare
  A  uuid := 'a1b1e570-0000-4000-8000-00000000000a'; -- dueño de negocio aprobado
  B  uuid := 'b2b1e570-0000-4000-8000-00000000000b'; -- otro usuario, negocio pendiente
  C  uuid := 'c3b1e570-0000-4000-8000-00000000000c'; -- bloqueado por A
  F  uuid := 'f4b1e570-0000-4000-8000-00000000000f'; -- amigo mutuo de A
  BZA uuid := '0b1e5700-0000-4000-8000-0000000000aa';
  BZB uuid := '0b1e5700-0000-4000-8000-0000000000bb';
  PPUB uuid := '0b1e5700-0000-4000-8000-000000000101'; -- post público de A
  PME  uuid := '0b1e5700-0000-4000-8000-000000000102'; -- post "solo yo" de A
  PFR  uuid := '0b1e5700-0000-4000-8000-000000000103'; -- post "amigos" de A
  PB   uuid := '0b1e5700-0000-4000-8000-000000000104'; -- post público de B
  P1 uuid := '0b1e5700-0000-4000-8000-000000000201';  -- producto activo de A
  P2 uuid := '0b1e5700-0000-4000-8000-000000000202';  -- producto inactivo de A
  P3 uuid;  -- producto creado por A en la prueba 01
begin
  -- Datos de prueba (como administrador, solo dentro de esta transacción)
  insert into auth.users(id, aud, role, email) values
    (A,'authenticated','authenticated','b1-test-a@example.invalid'),
    (B,'authenticated','authenticated','b1-test-b@example.invalid'),
    (C,'authenticated','authenticated','b1-test-c@example.invalid'),
    (F,'authenticated','authenticated','b1-test-f@example.invalid');
  insert into public.gyste_businesses(id, owner_id, name, category, status) values
    (BZA, A, 'Prueba A', 'otro', 'approved'),
    (BZB, B, 'Prueba B', 'otro', 'pending');
  insert into public.posts(id, user_id, content, audience) values
    (PPUB, A, 'b1 publico', 'public'),
    (PME,  A, 'b1 solo yo', 'only_me'),
    (PFR,  A, 'b1 amigos',  'friends'),
    (PB,   B, 'b1 de B',    'public');
  insert into public.gyste_follows(follower_id, followed_id) values (A,F),(F,A);
  insert into public.gyste_blocks(blocker_id, blocked_id) values (A, C);
  insert into public.gyste_products(id, business_id, owner_id, title, active) values
    (P1, BZA, A, 'Producto activo', true),
    (P2, BZA, A, 'Producto inactivo', false);

  -- 1-6: creación de productos
  perform pg_temp.t('01 A crea producto en su negocio aprobado','OK 1',A,'authenticated',
    format($q$insert into public.gyste_products(business_id,title) values (%L,'Nuevo')$q$, BZA));
  select id into P3 from public.gyste_products where title = 'Nuevo';
  perform pg_temp.t('02 A no puede fijar owner_id (columna no permitida)','ERR',A,'authenticated',
    format($q$insert into public.gyste_products(business_id,owner_id,title) values (%L,%L,'Falso')$q$, BZA, B));
  perform pg_temp.t('03 B no puede crear productos en el negocio de A','ERR',B,'authenticated',
    format($q$insert into public.gyste_products(business_id,title) values (%L,'Intruso')$q$, BZA));
  perform pg_temp.t('04 B no puede crear productos con negocio pendiente','ERR',B,'authenticated',
    format($q$insert into public.gyste_products(business_id,title) values (%L,'Pendiente')$q$, BZB));
  perform pg_temp.t('05 Titulo de 1 letra rechazado','ERR',A,'authenticated',
    format($q$insert into public.gyste_products(business_id,title) values (%L,'x')$q$, BZA));
  perform pg_temp.t('06 contact_kind desconocido rechazado','ERR',A,'authenticated',
    format($q$insert into public.gyste_products(business_id,title,contact_kind) values (%L,'Raro','email')$q$, BZA));

  -- 7-11: creación de etiquetas
  perform pg_temp.t('07 A etiqueta su post publico con su producto activo','OK 1',A,'authenticated',
    format($q$insert into public.gyste_post_tags(post_id,product_id,x,y) values (%L,%L,0.5,0.5)$q$, PPUB, P1));
  perform pg_temp.t('08 A etiqueta su post "solo yo"','OK 1',A,'authenticated',
    format($q$insert into public.gyste_post_tags(post_id,product_id) values (%L,%L)$q$, PME, P1));
  perform pg_temp.t('09 A etiqueta su post "amigos"','OK 1',A,'authenticated',
    format($q$insert into public.gyste_post_tags(post_id,product_id) values (%L,%L)$q$, PFR, P1));
  perform pg_temp.t('10 A no puede etiquetar con producto inactivo','ERR',A,'authenticated',
    format($q$insert into public.gyste_post_tags(post_id,product_id) values (%L,%L)$q$, PPUB, P2));
  perform pg_temp.t('11 A no puede etiquetar el post de B','ERR',A,'authenticated',
    format($q$insert into public.gyste_post_tags(post_id,product_id) values (%L,%L)$q$, PB, P1));
  perform pg_temp.t('12 B no puede etiquetar su post con producto de A','ERR',B,'authenticated',
    format($q$insert into public.gyste_post_tags(post_id,product_id) values (%L,%L)$q$, PB, P1));
  perform pg_temp.t('13 x fuera de 0..1 rechazado','ERR',A,'authenticated',
    format($q$insert into public.gyste_post_tags(post_id,product_id,x) values (%L,%L,2)$q$, PPUB, P3));

  -- 14-21: lectura, privacidad y bloqueos
  perform pg_temp.t('14 B ve solo productos activos (P1 y el nuevo)','OK 2',B,'authenticated',
    'select * from public.gyste_products');
  perform pg_temp.t('15 A (dueño) ve tambien su inactivo','OK 3',A,'authenticated',
    'select * from public.gyste_products');
  perform pg_temp.t('16 B ve solo la etiqueta del post publico','OK 1',B,'authenticated',
    'select * from public.gyste_post_tags');
  perform pg_temp.t('17 Amigo F ve etiquetas de publico y amigos','OK 2',F,'authenticated',
    'select * from public.gyste_post_tags');
  perform pg_temp.t('18 A ve sus 3 etiquetas','OK 3',A,'authenticated',
    'select * from public.gyste_post_tags');
  perform pg_temp.t('19 C bloqueado no ve productos de A','OK 0',C,'authenticated',
    'select * from public.gyste_products');
  perform pg_temp.t('20 C bloqueado no ve etiquetas de A','OK 0',C,'authenticated',
    'select * from public.gyste_post_tags');
  perform pg_temp.t('21 Visitante (anon) no puede leer productos','ERR',null,'anon',
    'select * from public.gyste_products');
  perform pg_temp.t('22 Visitante (anon) no puede leer etiquetas','ERR',null,'anon',
    'select * from public.gyste_post_tags');
  perform pg_temp.t('23 Visitante (anon) no puede crear productos','ERR',null,'anon',
    format($q$insert into public.gyste_products(business_id,title) values (%L,'anon')$q$, BZA));

  -- 24-33: modificaciones (la política corregida)
  perform pg_temp.t('24 A no puede mover su etiqueta al post de B (post_id)','ERR',A,'authenticated',
    format($q$update public.gyste_post_tags set post_id=%L where post_id=%L$q$, PB, PPUB));
  perform pg_temp.t('25 A no puede cambiar el producto de la etiqueta (product_id)','ERR',A,'authenticated',
    format($q$update public.gyste_post_tags set product_id=%L where post_id=%L$q$, P2, PPUB));
  perform pg_temp.t('26 A no puede cambiar owner_id de la etiqueta','ERR',A,'authenticated',
    format($q$update public.gyste_post_tags set owner_id=%L where post_id=%L$q$, B, PPUB));
  perform pg_temp.t('27 B no puede ocultar la etiqueta de A (0 filas)','OK 0',B,'authenticated',
    'update public.gyste_post_tags set hidden=true');
  perform pg_temp.t('28 B no puede editar productos de A (0 filas)','OK 0',B,'authenticated',
    $q$update public.gyste_products set title='hackeado'$q$);
  perform pg_temp.t('29 A no puede pasar su producto a otro negocio (business_id)','ERR',A,'authenticated',
    format($q$update public.gyste_products set business_id=%L where id=%L$q$, BZB, P1));
  perform pg_temp.t('30 A no puede cambiar owner_id del producto','ERR',A,'authenticated',
    format($q$update public.gyste_products set owner_id=%L where id=%L$q$, B, P1));
  perform pg_temp.t('31 B no puede borrar etiquetas','ERR',B,'authenticated',
    'delete from public.gyste_post_tags');
  perform pg_temp.t('32 A tampoco borra (se ocultan, no se borran)','ERR',A,'authenticated',
    'delete from public.gyste_products');
  perform pg_temp.t('33 TRUNCATE prohibido para usuarios','ERR',A,'authenticated',
    'truncate public.gyste_post_tags');

  -- 34-38: ocultar / desactivar
  perform pg_temp.t('34 A oculta su etiqueta del post publico','OK 1',A,'authenticated',
    format($q$update public.gyste_post_tags set hidden=true where post_id=%L$q$, PPUB));
  perform pg_temp.t('35 B ya no ve etiquetas','OK 0',B,'authenticated',
    'select * from public.gyste_post_tags');
  perform pg_temp.t('36 A sigue viendo sus 3 etiquetas','OK 3',A,'authenticated',
    'select * from public.gyste_post_tags');
  perform pg_temp.t('37 A desactiva P1','OK 1',A,'authenticated',
    format($q$update public.gyste_products set active=false where id=%L$q$, P1));
  perform pg_temp.t('38 F ya no ve etiquetas del producto inactivo','OK 0',F,'authenticated',
    'select * from public.gyste_post_tags');

  -- 39-40: lo existente sigue funcionando
  perform pg_temp.t('39 A puede seguir borrando su propio post (regla existente)','OK 1',A,'authenticated',
    format($q$delete from public.posts where id=%L$q$, PPUB));
  insert into r(prueba, espera, obtenido)
    select '40 La etiqueta del post borrado desaparece con el','OK 0',
           'OK ' || count(*) from public.gyste_post_tags where post_id = PPUB;
  perform pg_temp.t('41 B sigue sin poder borrar el post de A (regla existente)','OK 0',B,'authenticated',
    format($q$delete from public.posts where id=%L$q$, PFR));
end $$;

-- Permisos efectivos sobre las tablas nuevas
insert into r(prueba, espera, obtenido)
select '42 permisos ' || rol || ' en ' || tabla, esperado,
  concat_ws(',',
    case when has_table_privilege(rol, tabla, 'SELECT') then 'S' end,
    case when has_table_privilege(rol, tabla, 'INSERT') or has_any_column_privilege(rol, tabla, 'INSERT') then 'I' end,
    case when has_table_privilege(rol, tabla, 'UPDATE') or has_any_column_privilege(rol, tabla, 'UPDATE') then 'U' end,
    case when has_table_privilege(rol, tabla, 'DELETE') then 'D' end,
    case when has_table_privilege(rol, tabla, 'TRUNCATE') then 'T' end,
    case when has_table_privilege(rol, tabla, 'REFERENCES') then 'R' end,
    case when has_table_privilege(rol, tabla, 'TRIGGER') then 'G' end)
from (values
  ('anon','public.gyste_products',''), ('anon','public.gyste_post_tags',''),
  ('authenticated','public.gyste_products','S,I,U'), ('authenticated','public.gyste_post_tags','S,I,U')
) v(rol, tabla, esperado);

do $$
declare res text;
begin
  select string_agg(
    case when (espera like 'ERR%' and obtenido like 'ERR%')
           or (espera not like 'ERR%' and obtenido = espera)
           or (prueba like '42%' and coalesce(obtenido,'') = espera)
         then 'PASA' else 'FALLA' end
    || ' | ' || prueba || ' | espera=' || espera || ' | obtenido=' || coalesce(obtenido,''),
    E'\n' order by n) into res from r;
  raise exception E'ENSAYO_B1 (todo deshecho)\n%', res;
end $$;
