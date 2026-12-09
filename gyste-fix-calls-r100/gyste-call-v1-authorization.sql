-- GYSTE: autorización de los canales de llamada (Realtime) — v01
-- Ejecutar en el editor SQL de Supabase, proyecto fmmsfyenevlordrupzdw.
-- Incidencia #11. Paquete de integración de llamadas.
--
-- CORRECCIÓN (2026-12-09, revisión de ChatGPT): el archivo de la rama
-- experimental (docs/gyste-call-v1-authorization.sql) tiene DOS defectos
-- que este archivo NO tiene y que hay que conocer antes de ejecutar:
--   a) NO contiene "ALTER TABLE realtime.messages ENABLE ROW LEVEL
--      SECURITY". Sin ese paso, sus políticas son inertes: RLS no está
--      activado y todo el mundo podría leer/escribir en los canales.
--      ESTE archivo sí incluye el ENABLE RLS (paso 1).
--   b) Depende de gyste_private.can_message(otro), función que NO está
--      definida en ningún archivo del repo. Si se usa el SQL de la rama,
--      hay que definir can_message antes o la política fallará.
--      ESTE archivo no depende de can_message: la política solo exige
--      que el llamante sea uno de los dos participantes del canal.
--      Contrapartida honesta: este archivo NO comprueba el bloqueo
--      bilateral dentro de la política; el bloqueo lo aplica el cliente
--      (solo llama a contactos no bloqueados). Si se quiere el bloqueo
--      en la base de datos, definir can_message y usar el SQL de la rama
--      MÁS el ENABLE RLS de este archivo.
-- INVENTARIO REALTIME (verificado en el repo 2026-12-09): el único patrón
-- de canal Realtime de toda la app es "gyste-call:v1:<uid>:<uid>".
-- No hay otros canales (0 usos de .channel( en index.html, 0
-- postgres_changes). Por tanto, activar RLS en realtime.messages solo
-- afecta a las llamadas; no se rompe ninguna otra función.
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
