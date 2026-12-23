-- r221 · Páginas seguidas, guardadas en la cuenta. APLICADA en Supabase el 2026-12-23 (versión 20261223111516) con autorización del fundador.
-- Solo añade una tabla privada; no cambia ni borra datos existentes.
do $$ begin
  if to_regclass('public.gyste_page_follows') is not null then
    raise exception 'r221: la tabla ya existe; no se aplica nada';
  end if;
end $$;
create table public.gyste_page_follows (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  page_id text not null check (page_id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  created_at timestamptz not null default now(),
  primary key (user_id, page_id)
);
alter table public.gyste_page_follows enable row level security;
revoke all on public.gyste_page_follows from public, anon, authenticated;
grant select, insert, delete on public.gyste_page_follows to authenticated;
create policy gyste_page_follows_select_own on public.gyste_page_follows for select to authenticated using (user_id = (select auth.uid()));
create policy gyste_page_follows_insert_own on public.gyste_page_follows for insert to authenticated with check (user_id = (select auth.uid()));
create policy gyste_page_follows_delete_own on public.gyste_page_follows for delete to authenticated using (user_id = (select auth.uid()));
comment on table public.gyste_page_follows is 'r221: páginas que sigue cada persona. Privado: solo lo ve su dueño. Se borra con la cuenta.';
