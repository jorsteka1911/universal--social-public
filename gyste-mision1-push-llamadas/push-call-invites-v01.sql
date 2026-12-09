-- ════════════════════════════════════════════════════════════════════
-- GYSTE — push-call-invites-v01.sql (Misión 1, ERRORES 003 y 004)
--
-- Invitaciones de llamada PERSISTIDAS en el servidor. La notificación
-- push es solo el mensajero que lleva el identificador de la llamada:
-- la autorización para aceptarla es la SESIÓN del usuario más una
-- invitación VIGENTE en esta tabla. El vale de confirmación de
-- notificaciones NO se reutiliza como autorización de llamadas.
--
-- Contenido:
--   · Tabla gyste_call_invites: una fila por invitación, ligada 1:1 a
--     su notificación (gyste_notifications), con estado propio
--     (pending/accepted/rejected/expired/cancelled) y UNA SOLA fecha
--     de caducidad absoluta (expires_at), fijada por quien llama
--     (inicio + 45 s, el temporizador de la llamada). Nadie reinicia
--     ese reloj: la función push no entrega invitaciones caducadas o
--     no vigentes, el service worker no hace sonar las caducadas y la
--     app no conecta las caducadas (ERROR 003, lado push).
--   · RLS:
--       INSERT  → solo quien llama, y solo como sí mismo
--                 (caller_id = auth.uid()).
--       SELECT  → solo el destinatario (recipient_id = auth.uid()).
--       UPDATE  → destinatario y quien llama, con las transiciones
--                 limitadas por el trigger de guarda (abajo).
--       DELETE  → nadie desde el cliente (la fila desaparece por la
--                 cascada si se borra la notificación).
--     La función push lee la tabla con service_role (ignora RLS) y
--     además comprueba que caller_id/recipient_id coinciden con el
--     actor_id/user_id reales de la notificación.
--   · Trigger de guarda de transiciones: el estado solo avanza
--     (pending → accepted/rejected/expired/cancelled), los campos de
--     identidad no se pueden cambiar, "accepted" exige invitación no
--     caducada, "cancelled" solo lo pone quien llama y
--     accepted/rejected/expired solo el destinatario.
--
-- ⚠️ PENDIENTE DE CONFIRMACIÓN DE CHATGPT (pregunta P1 de
-- INSTRUCCIONES_CHATGPT.md): la política de INSERT de esta tabla no
-- basta por sí sola — el cliente también inserta la fila de
-- gyste_notifications (kind='call') a la que esta invitación se
-- liga, y en el cliente actual de GYSTE no existe NINGUNA inserción
-- en gyste_notifications (las filas las crea el servidor). Si la RLS
-- viva no permite esa inserción al cliente autenticado con
-- actor_id = auth.uid(), hay que añadir allí una política INSERT
-- limitada a kind='call' (o un RPC equivalente).
--
-- ⚠️ PREDICADO can_contact (ERROR 004): ChatGPT confirmó que la
-- función can_contact EXISTE en el servidor, pero su firma exacta no
-- consta en el repo. La política de INSERT activa exige solo
-- caller_id = auth.uid(); el endurecimiento con can_contact queda
-- escrito como bloque MARCADO al final de este archivo, listo para
-- activarlo en cuanto ChatGPT confirme la firma. Mientras tanto, la
-- protección efectiva contra invitaciones a quien no se puede
-- contactar la da la función push: su comprobación de bloqueo
-- bilateral (paso 6e) impide entregar la invitación si hay bloqueo
-- en cualquier sentido.
--
-- Idempotente: se puede ejecutar más de una vez sin error.
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.gyste_call_invites (
  notification_id uuid primary key
    references public.gyste_notifications(id) on delete cascade,
  call_id uuid not null,
  caller_id uuid not null,
  recipient_id uuid not null,
  video boolean not null default false,
  -- Estado de la invitación (máquina de estados, ver el trigger).
  status text not null default 'pending'
    check (status in ('pending','accepted','rejected','expired','cancelled')),
  -- La ÚNICA caducidad de la invitación (absoluta, la fija el emisor).
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Por si la tabla existiera de una versión anterior sin estado:
alter table public.gyste_call_invites
  add column if not exists status text not null default 'pending';
alter table public.gyste_call_invites
  add column if not exists updated_at timestamptz not null default now();
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'gyste_call_invites_status_check'
      and conrelid = 'public.gyste_call_invites'::regclass
  ) then
    alter table public.gyste_call_invites
      add constraint gyste_call_invites_status_check
      check (status in ('pending','accepted','rejected','expired','cancelled'));
  end if;
end $$;

-- Una llamada (call_id) tiene como máximo una invitación push.
create unique index if not exists gyste_call_invites_call_id_key
  on public.gyste_call_invites (call_id);
-- El destinatario consulta sus invitaciones al abrir la app.
create index if not exists gyste_call_invites_recipient_idx
  on public.gyste_call_invites (recipient_id, created_at desc);

alter table public.gyste_call_invites enable row level security;

-- INSERT: solo quien llama, y solo como sí mismo.
drop policy if exists gyste_call_invites_insert on public.gyste_call_invites;
create policy gyste_call_invites_insert on public.gyste_call_invites
  for insert to authenticated
  with check (caller_id = auth.uid() and recipient_id <> auth.uid());

-- SELECT: solo el destinatario lee su invitación (la app la consulta
-- con su sesión normal al abrir la notificación; la función push usa
-- service_role y no depende de esta política).
drop policy if exists gyste_call_invites_select on public.gyste_call_invites;
create policy gyste_call_invites_select on public.gyste_call_invites
  for select to authenticated
  using (recipient_id = auth.uid());

-- UPDATE: destinatario (aceptar/rechazar/marcar caducada) y quien
-- llama (cancelar). Las transiciones concretas las impone el trigger.
drop policy if exists gyste_call_invites_update on public.gyste_call_invites;
create policy gyste_call_invites_update on public.gyste_call_invites
  for update to authenticated
  using (recipient_id = auth.uid() or caller_id = auth.uid())
  with check (recipient_id = auth.uid() or caller_id = auth.uid());

-- Guarda de transiciones (ERROR 004): la RLS no puede referenciar el
-- valor ANTERIOR de la fila, así que las reglas de avance viven aquí.
create or replace function public.gyste_call_invites_guard()
returns trigger
language plpgsql
as $$
begin
  -- Los campos de identidad y la caducidad son inmutables.
  if new.call_id is distinct from old.call_id
     or new.caller_id is distinct from old.caller_id
     or new.recipient_id is distinct from old.recipient_id
     or new.notification_id is distinct from old.notification_id
     or new.expires_at is distinct from old.expires_at then
    raise exception 'gyste_call_invites: campos de identidad inmutables';
  end if;
  if new.status is distinct from old.status then
    -- El estado solo avanza desde 'pending'.
    if old.status <> 'pending' then
      raise exception 'gyste_call_invites: la invitación ya no está pendiente';
    end if;
    if new.status = 'cancelled' then
      -- Cancelar: solo quien llama.
      if auth.uid() is distinct from old.caller_id then
        raise exception 'gyste_call_invites: solo quien llama puede cancelar';
      end if;
    elsif new.status in ('accepted','rejected','expired') then
      -- Resolver: solo el destinatario.
      if auth.uid() is distinct from old.recipient_id then
        raise exception 'gyste_call_invites: solo el destinatario puede resolver la invitación';
      end if;
      -- Aceptar exige invitación aún vigente (caducidad absoluta).
      if new.status = 'accepted' and old.expires_at <= now() then
        raise exception 'gyste_call_invites: invitación caducada, no se puede aceptar';
      end if;
      -- Marcar caducada exige que de verdad haya caducado.
      if new.status = 'expired' and old.expires_at > now() then
        raise exception 'gyste_call_invites: la invitación aún no ha caducado';
      end if;
    else
      raise exception 'gyste_call_invites: transición no permitida';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists gyste_call_invites_guard_trg on public.gyste_call_invites;
create trigger gyste_call_invites_guard_trg
  before update on public.gyste_call_invites
  for each row execute function public.gyste_call_invites_guard();

comment on table public.gyste_call_invites is
  'Misión 1 (ERROR 004): invitaciones de llamada persistidas. Una fila por notificación de tipo call; estado pending/accepted/rejected/expired/cancelled con transiciones guardadas por trigger; expires_at es la única caducidad (absoluta). Solo el destinatario la lee con su sesión; la función push la lee con service_role y verifica caller/recipient contra la notificación. El vale push NO autoriza aceptar: manda la sesión + invitación vigente.';

-- ════════════════════════════════════════════════════════════════════
-- BLOQUE MARCADO — endurecimiento con can_contact (NO ejecutar hasta
-- que ChatGPT confirme la firma exacta de can_contact; ERROR 004 pide
-- apoyarse en lo que ya existe en el servidor):
--
--   drop policy if exists gyste_call_invites_insert on public.gyste_call_invites;
--   create policy gyste_call_invites_insert on public.gyste_call_invites
--     for insert to authenticated
--     with check (
--       caller_id = auth.uid()
--       and recipient_id <> auth.uid()
--       and public.can_contact(auth.uid(), recipient_id)  -- ← firma por confirmar
--     );
--
-- Si la firma real es otra (p. ej. can_contact(recipient) con el
-- llamante implícito), se adapta SOLO esa línea. Sin este bloque, la
-- política activa ya impide suplantar a otro remitente, y la función
-- push bloquea la entrega con bloqueo bilateral.
-- ════════════════════════════════════════════════════════════════════

-- Comprobación (con un UUID de notificación de prueba; no toca datos
-- reales y se limpia solo):
do $$
declare
  v_notice uuid := '00000000-0000-4000-8000-0000000000c1';
  v_caller uuid := '00000000-0000-4000-8000-0000000000c2';
  v_recipient uuid := '00000000-0000-4000-8000-0000000000c3';
  v_status text;
begin
  if not exists (select 1 from public.gyste_notifications where id = v_notice) then
    raise notice 'push-call-invites-v01: sin notificación de prueba; se omite la comprobación de inserción (la tabla y sus políticas quedan creadas).';
    return;
  end if;
  insert into public.gyste_call_invites
    (notification_id, call_id, caller_id, recipient_id, video, expires_at)
  values
    (v_notice, '00000000-0000-4000-8000-0000000000c4', v_caller, v_recipient,
     false, now() + interval '45 seconds')
  on conflict (notification_id) do nothing;
  select status into v_status from public.gyste_call_invites
    where notification_id = v_notice;
  if v_status is distinct from 'pending' then
    raise exception 'push-call-invites-v01: estado inicial inesperado: %', v_status;
  end if;
  delete from public.gyste_call_invites where notification_id = v_notice;
  raise notice 'push-call-invites-v01: comprobación OK (estado inicial pending).';
end $$;
