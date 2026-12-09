-- GYSTE: autorización de los canales de llamada (Realtime) — v01
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #11. Paquete de integración de llamadas.
--
-- IMPORTANTE — LEER ANTES DE EJECUTAR:
-- La rama experimental fix/gyste-auth-recovery-20261208 ya contiene su
-- propio archivo docs/gyste-call-v1-authorization.sql. ESE archivo es la
-- referencia autorizada: ChatGPT debe extraerlo de la rama y compararlo
-- con este. Si difieren, usar el de la rama (es el que se probó con el
-- módulo gyste-calls-v02.mjs) y anotar la diferencia en la incidencia #15.
-- Este archivo es la propuesta de Muse, escrita a partir de la descripción
-- de la auditoría (canales privados gyste-call:v1:<uid-a>:<uid-b>, solo los
-- dos participantes), porque Muse no puede leer la rama.
--
-- Qué hace: activa RLS en realtime.messages y permite suscribirse (select)
-- y publicar (insert) en un canal de llamada SOLO a los dos usuarios cuyos
-- identificadores forman el nombre del canal. Un tercer usuario no puede
-- ni escuchar ni enviar en ese canal.
--
-- Formato del canal (lo construye gyste-calls-v02.mjs con los dos uid
-- ordenados para que ambas partes calculen el mismo nombre):
--   gyste-call:v1:<uid-a>:<uid-b>
--   split_part(topic, ':', 3) = uid-a
--   split_part(topic, ':', 4) = uid-b

-- 1. Activar RLS en la tabla de mensajes de Realtime.
alter table realtime.messages enable row level security;

-- 2. Suscribirse (recibir) a un canal de llamada: solo sus dos participantes.
drop policy if exists "gyste_call_select" on realtime.messages;
create policy "gyste_call_select" on realtime.messages
  for select to authenticated
  using (
    topic like 'gyste-call:v1:%'
    and (
      split_part(topic, ':', 3) = auth.uid()::text
      or split_part(topic, ':', 4) = auth.uid()::text
    )
  );

-- 3. Publicar (enviar señalización) en un canal de llamada: solo sus dos participantes.
drop policy if exists "gyste_call_insert" on realtime.messages;
create policy "gyste_call_insert" on realtime.messages
  for insert to authenticated
  with check (
    topic like 'gyste-call:v1:%'
    and (
      split_part(topic, ':', 3) = auth.uid()::text
      or split_part(topic, ':', 4) = auth.uid()::text
    )
  );

-- 4. AVISO: activar RLS en realtime.messages afecta a TODO Realtime del
-- proyecto, no solo a las llamadas. Si GYSTE usa Realtime para otras
-- funciones (presencia, otros canales), esas funciones necesitan sus
-- propias políticas o dejarán de funcionar. Antes de ejecutar, listar
-- qué canales Realtime usa hoy la app. Si solo se usan las llamadas,
-- nada más que hacer. Si hay otros canales, añadir una política para
-- ellos (por ejemplo, permitir los demás temas a usuarios autenticados)
-- o, mejor, copiar la política que ya tenga el archivo de la rama.
-- NO ejecutar a ciegas si hay otros canales Realtime en uso sin su política.

-- 5. Comprobación rápida (después de ejecutar):
--    select policyname, cmd from pg_policies
--      where schemaname = 'realtime' and tablename = 'messages'
--      and policyname like 'gyste_call%';
-- Debe devolver las dos políticas (gyste_call_select, gyste_call_insert).
-- La prueba de que un tercer usuario no puede entrar se hace en vivo
-- (ver PAQUETE_LLAMADAS.md, paso 7 del protocolo).
