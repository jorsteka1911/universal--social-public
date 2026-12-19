-- GYSTE B1: productos de negocios y etiquetas de productos en publicaciones.
-- Solo crea objetos nuevos. No modifica ni borra nada existente.

create table if not exists public.gyste_products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.gyste_businesses(id) on delete cascade,
  owner_id uuid not null default auth.uid(),
  title text not null check (char_length(btrim(title)) between 2 and 80),
  price_text text check (char_length(price_text) <= 40),
  contact_kind text not null default 'mensaje_gyste'
    check (contact_kind in ('whatsapp','telefono','enlace','mensaje_gyste')),
  contact_value text check (char_length(contact_value) <= 200),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists gyste_products_business_idx on public.gyste_products (business_id);
create index if not exists gyste_products_owner_idx on public.gyste_products (owner_id);

create table if not exists public.gyste_post_tags (
  post_id uuid not null references public.posts(id) on delete cascade,
  product_id uuid not null references public.gyste_products(id) on delete cascade,
  owner_id uuid not null default auth.uid(),
  media_index smallint not null default 0 check (media_index between 0 and 9),
  x real check (x between 0 and 1),
  y real check (y between 0 and 1),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (post_id, product_id)
);
create index if not exists gyste_post_tags_product_idx on public.gyste_post_tags (product_id);
create index if not exists gyste_post_tags_owner_idx on public.gyste_post_tags (owner_id);

alter table public.gyste_products  enable row level security;
alter table public.gyste_post_tags enable row level security;

-- Permisos efectivos: visitantes (anon) nada; usuarios (authenticated) solo
-- leer, crear con columnas permitidas y cambiar columnas inofensivas.
-- Sin DELETE ni TRUNCATE: los productos se desactivan y las etiquetas se ocultan.
revoke all on public.gyste_products, public.gyste_post_tags from public, anon, authenticated;
grant select on public.gyste_products, public.gyste_post_tags to authenticated;
grant insert (business_id, title, price_text, contact_kind, contact_value, active)
  on public.gyste_products to authenticated;
grant update (title, price_text, contact_kind, contact_value, active)
  on public.gyste_products to authenticated;
grant insert (post_id, product_id, media_index, x, y)
  on public.gyste_post_tags to authenticated;
grant update (media_index, x, y, hidden)
  on public.gyste_post_tags to authenticated;

-- Productos: el dueño ve los suyos; los demás solo los activos de negocios
-- aprobados que puedan ver (la regla de negocios ya aplica los bloqueos).
create policy gyste_products_read on public.gyste_products for select to authenticated
  using (gyste_products.owner_id = (select auth.uid())
     or (gyste_products.active and exists (
           select 1 from public.gyste_businesses b
           where b.id = gyste_products.business_id and b.status = 'approved')));

create policy gyste_products_insert on public.gyste_products for insert to authenticated
  with check (gyste_products.owner_id = (select auth.uid())
     and exists (select 1 from public.gyste_businesses b
                 where b.id = gyste_products.business_id
                   and b.owner_id = (select auth.uid()) and b.status = 'approved'));

create policy gyste_products_update on public.gyste_products for update to authenticated
  using (gyste_products.owner_id = (select auth.uid()))
  with check (gyste_products.owner_id = (select auth.uid())
     and exists (select 1 from public.gyste_businesses b
                 where b.id = gyste_products.business_id
                   and b.owner_id = (select auth.uid())));

-- Etiquetas: el dueño ve las suyas; los demás solo si no están ocultas y
-- pueden ver la publicación (privacidad y bloqueos de posts) y el producto
-- (activo, negocio aprobado, sin bloqueo).
create policy gyste_post_tags_read on public.gyste_post_tags for select to authenticated
  using (gyste_post_tags.owner_id = (select auth.uid())
     or (not gyste_post_tags.hidden
         and exists (select 1 from public.posts p where p.id = gyste_post_tags.post_id)
         and exists (select 1 from public.gyste_products pr where pr.id = gyste_post_tags.product_id)));

create policy gyste_post_tags_insert on public.gyste_post_tags for insert to authenticated
  with check (gyste_post_tags.owner_id = (select auth.uid())
     and exists (select 1 from public.posts p
                 where p.id = gyste_post_tags.post_id and p.user_id = (select auth.uid()))
     and exists (select 1 from public.gyste_products pr
                 where pr.id = gyste_post_tags.product_id
                   and pr.owner_id = (select auth.uid()) and pr.active));

-- Corregida: además de ser el dueño de la etiqueta, la publicación y el
-- producto deben seguir siendo suyos. Y como solo se puede cambiar
-- media_index, x, y, hidden (permiso por columnas), nadie puede apuntar la
-- etiqueta a publicaciones o productos ajenos.
create policy gyste_post_tags_update on public.gyste_post_tags for update to authenticated
  using (gyste_post_tags.owner_id = (select auth.uid()))
  with check (gyste_post_tags.owner_id = (select auth.uid())
     and exists (select 1 from public.posts p
                 where p.id = gyste_post_tags.post_id and p.user_id = (select auth.uid()))
     and exists (select 1 from public.gyste_products pr
                 where pr.id = gyste_post_tags.product_id and pr.owner_id = (select auth.uid())));
