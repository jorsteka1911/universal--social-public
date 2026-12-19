-- APLICADA el 19/12/2026 (opción B autorizada por el fundador; sha256 del original 6fdd7eaa…). + revoke de permisos por defecto sobrantes.
-- Tabla NUEVA con RLS: cada persona solo lee y cambia su propia fila. No cambia políticas existentes ni borra filas.
-- Mensajes y llamadas NO se pueden desactivar (las llamadas dependen de su aviso).
begin;

create table public.gyste_notice_prefs(
  user_id uuid primary key references auth.users(id) on delete cascade,
  friend  boolean not null default true,  -- solicitudes y amistades aceptadas (follow/friend)
  mention boolean not null default true,
  post    boolean not null default true,  -- «publicó algo nuevo»
  comment boolean not null default true,
  "like"  boolean not null default true,  -- reacciones
  updated_at timestamptz not null default now()
);
alter table public.gyste_notice_prefs enable row level security;
revoke all on public.gyste_notice_prefs from anon;
grant select, insert, update on public.gyste_notice_prefs to authenticated;
create policy gyste_notice_prefs_select on public.gyste_notice_prefs for select to authenticated using ((select auth.uid()) = user_id);
create policy gyste_notice_prefs_insert on public.gyste_notice_prefs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy gyste_notice_prefs_update on public.gyste_notice_prefs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Filtro: si la persona desactivó ese tipo, el aviso no se crea (ni en la lista ni en el teléfono).
create or replace function gyste_private.notice_prefs_filter_v1()
returns trigger language plpgsql security definer set search_path to '' as $$
declare p public.gyste_notice_prefs;
begin
  if new.kind not in ('follow','friend','mention','post','comment','like') then return new; end if;
  select * into p from public.gyste_notice_prefs where user_id = new.user_id;
  if not found then return new; end if;
  if (new.kind in ('follow','friend') and not p.friend) or (new.kind='mention' and not p.mention)
     or (new.kind='post' and not p.post) or (new.kind='comment' and not p.comment) or (new.kind='like' and not p."like")
  then return null; end if;
  return new;
exception when others then return new;  -- ante cualquier duda, el aviso se crea
end;$$;
revoke all on function gyste_private.notice_prefs_filter_v1() from public, anon, authenticated;
create trigger gyste_notice_prefs_filter_v1 before insert on public.gyste_notifications
  for each row execute function gyste_private.notice_prefs_filter_v1();

revoke delete, truncate, references, trigger on public.gyste_notice_prefs from authenticated;  -- aplicado justo después
commit;
