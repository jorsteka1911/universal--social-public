# GYSTE — Notificaciones push: Edge Function `gyste-push-v2`

Fecha: 2026-12-09 (v2.4.1). Para ChatGPT. Incidencias #14 y #15.
Estado: la función **YA existe y está ACTIVA en Supabase** (v1). El
cliente de GYSTE (index.html + sw.js) ya tiene un contrato con ella.
Este paquete es un **PARCHE MÍNIMO sobre la v2.3, no una reconstrucción**.
La v2.4 incorpora lo que ChatGPT pidió tras revisar la v2.3 (ver
`REVISION_SEGURIDAD.md`, sección v2.4): recuperación persistente de
trabajos fallidos (action "retry"), prevención de envíos duplicados
(idempotencia por notification_id + device_id), confirmación del
resultado por dispositivo, límite atómico de suscripciones, distinción
honesta entre "aceptado por el proveedor" y "recibido en el teléfono"
(action "receipt") y la corrección del rollback (§9). La v2.3 queda
sustituida por la v2.4; la v1.0 (c5f538d) sigue retirada.

**v2.4.1 — tres correcciones de ChatGPT tras revisar la v2.4 contra el
Supabase real** (ver `REVISION_SEGURIDAD.md`, sección v2.4.1):
1. **`device_id` es UUID, no TEXT**, en la tabla real de suscripciones.
   Corregidos todos los SQL del paquete (parámetros de los RPC, la
   columna nueva de `gyste_push_delivery_log` y de
   `gyste_push_receipts`, y la migración v02), con corrección
   idempotente por si alguna tabla ya se hubiera creado con `text`.
2. **Reclamación + registro en la MISMA transacción:** RPC envoltorio
   nuevo `gyste_push_claim_record_v1` (`push-claim-record-v01.sql`).
   La v2.4 reclamaba con `gyste_push_claim_v2` y DESPUÉS insertaba el
   registro: si el proceso moría entre ambas llamadas, el trabajo se
   perdía. Sin el envoltorio, la v2.4.1 responde 500
   `deployment_incomplete` y NO reclama nada (no recurre a reclamar sin
   atomicidad). **El envoltorio debe existir ANTES de desplegar el
   código v2.4.1** (ver §4, paso 5).
3. **Recuperación automática programada + duplicados tras
   interrupción post-envío:** acción nueva `retry_due`, protegida por
   el secreto compartido `PUSH_CRON_SECRET` (cabecera `x-cron-secret`),
   que procesa en lote los trabajos `pending` vencidos reutilizando el
   camino de `retry`; SQL de pg_cron + pg_net con marcadores
   (`push-cron-retry-v01.sql`) — **pg_cron/pg_net NO se dan por
   activados: ChatGPT debe activarlos/confirmarlos** (ver §10). Y antes
   de reenviar a un dispositivo con una reclamación `sending` obsoleta
   (>10 min), la función consulta `gyste_push_receipts`: si el teléfono
   confirmó la recepción, marca `accepted` y NO reenvía. La ventana
   teórica restante está documentada con honestidad en §8.

**ATENCIÓN — rollback corregido (§9):** la v2.1 (d646968) y la v2.2
(c61662a) **NUNCA se desplegaron** en Supabase, así que NO son destino
válido de rollback. El rollback real es redesplegar la v1 VIVA, cuyo
código no está en el repo: **respalda ese código ANTES de desplegar la
v2.4.1** (`supabase functions download gyste-push-v2` o el botón
Download del panel).

**Parche v2.4.2 — reclamación atómica de la recuperación (ERROR 002 de
ChatGPT), incorporado sobre la v2.5:** en la v2.4.1, el camino de
recuperación (`retry` / `retry_due`) leía la fila de
`gyste_push_failed_deliveries` y DESPUÉS escribía el contador de
intentos y el resultado con actualizaciones sin condiciones: dos
procesos simultáneos (dos `retry_due` solapados, o un `retry` manual
durante el lote programado) podían procesar el mismo trabajo y pisarse
el resultado. La v2.4.2 lo corrige SIN tocar el resto: migración nueva
`push-retry-claim-v01.sql` (columnas de reclamación + RPC
`gyste_push_claim_retry_v1` y `gyste_push_claim_due_retries_v1`), y
`retry`/`retry_due` reclaman el trabajo antes de procesarlo y escriben
el resultado solo con el token de reclamación vigente (caducidad
300 s). **La migración va DESPUÉS del paso 4 de §4 y ANTES de desplegar
el código** (§4, paso 10): sin ella, `retry` y `retry_due` responden
500 `deployment_incomplete` y no procesan nada. Protocolo de
concurrencia en vivo: §6, paso 16. El resto de la función (v2.5
incluida) no cambia.

## Archivos de este paquete

| Archivo | Qué es |
|---|---|
| `gyste-push-v2/index.ts` | La función v2.4.1 (Deno/TypeScript, Web Push VAPID). **Parche mínimo sobre la v2.3.** Entrega solo por trabajo (`action:"deliver"` + `job`, RPC envoltorio `gyste_push_claim_record_v1` que reclama y registra en una sola transacción y devuelve el UUID de la notificación), lectura de `gyste_notifications` y del mensaje asociado, remitente real (`actor_id`), bloqueo bilateral (`gyste_blocks`, ambos sentidos), claves por RPC `gyste_push_keys_v2(proposed_public, proposed_private)` en null (publicKey/privateKey, camelCase), límite atómico fail closed, reintentos tras reclamar (sin pérdida), límite de registros de prueba, máximo 5 dispositivos, sin entrega libre, sin JWT en deliver (verify_jwt: false). **De la v2.4:** registro duradero del trabajo reclamado (`gyste_push_failed_deliveries`) y acción `retry` para re-impulsarlo; idempotencia por (notification_id, device_id) (`gyste_push_delivery_log` + RPC `gyste_push_try_claim_send`); respuesta por dispositivo (`accepted` / `expired` / `failed` / `skipped_duplicate` + motivo); registro atómico de suscripciones (RPC `gyste_push_subscribe_upsert`); acción `receipt` para confirmar la recepción real en el teléfono (`gyste_push_receipts`). **Nuevo en v2.4.1:** la reclamación usa el envoltorio atómico (si no existe, 500 `deployment_incomplete` sin consumir el trabajo); acción `retry_due` (re-impulso programado en lote, secreto `x-cron-secret`); antes de reenviar tras una reclamación `sending` obsoleta se consultan los receipts (si el teléfono confirmó, no se reenvía). |
| `gyste-push-v2/validators.ts` | Validadores puros (URL, UUID, endpoint, claves, payload, `gysteNoticeLabel`, `gysteNoticePreview` — misma lógica que el cliente — y `withRetry` para reintentar lecturas). **De la v2.4:** `summarizeDeliveryResults`, `isAlreadySent`, `failureKind`, `retryDelayMs`, `isValidReceipt`, `MAX_DELIVERY_ATTEMPTS`. **Nuevo en v2.4.1:** `isValidCronSecret`, `classifyClaimRecordError`, `isDueRetry`, `selectDueJobs`, `resendDecision`, `STALE_SEND_CLAIM_MS`. |
| `gyste-push-v2/validators.test.ts` | Pruebas Deno de los validadores, con pruebas negativas. **De la v2.4:** 7 grupos (resumen por dispositivo, idempotencia, terminal frente a reintentable, retroceso, receipt, máximo de intentos). **Nuevo en v2.4.1:** 4 grupos (secreto de cron, clasificación del error del envoltorio, trabajos vencidos y lote, decisión de reenvío con receipt). |
| `sql-v24-checks.test.mjs` | Pruebas Node (`node --test`) que comprueban estructuralmente los SQL del paquete (tablas, restricciones únicas, RLS, permisos, bloqueo atómico, tipos uuid de `device_id`, envoltorio transaccional, SQL de cron). No ejecutan Postgres: eso solo se verifica en Supabase. |
| `gyste-push-v2/deno.json` | Dependencias fijadas (`@supabase/supabase-js@2`, `web-push@3.6.7`). |
| `push-subscriptions-v02-migracion-compatible.sql` | Migración COMPATIBLE: añade device_id/preview si faltan, sin recrear la tabla ni tocar sus políticas. Sustituye a la v01 (no ejecutar la v01). **Corregido en v2.4.1:** `device_id` es **uuid** (hecho verificado por ChatGPT en la tabla real), con corrección idempotente si la columna existiera como `text`. |
| `push/push-rate-limit-v01.sql` | Función `gyste_push_rate_limit_check` (límite atómico en base de datos, fail closed) + tabla de contadores con RLS activado y permiso explícito a service_role. |
| `push/push-subscribe-rate-limit-v01.sql` | Función `gyste_push_subscribe_rate_limit_check` (límite de registros de prueba: 10/hora por usuario, fail closed) + tabla de contadores con RLS activado y permiso explícito a service_role. |
| `push/push-failed-deliveries-v01.sql` | **De la v2.4:** tabla `gyste_push_failed_deliveries` (trabajos reclamados para re-impulsarlos) con RLS y permiso solo a service_role. |
| `push/push-claim-record-v01.sql` | **Nuevo en v2.4.1:** RPC `gyste_push_claim_record_v1(job_token uuid) RETURNS uuid` — reclama con `gyste_push_claim_v2` y registra en `gyste_push_failed_deliveries` DENTRO de la misma transacción; si el registro falla, el consumo se revierte. Permiso solo a service_role. **Debe ejecutarse ANTES de desplegar el código v2.4.1.** |
| `push/push-delivery-log-v01.sql` | **De la v2.4:** tabla `gyste_push_delivery_log` + RPC `gyste_push_try_claim_send` (idempotencia atómica por notification_id + device_id) con RLS y permiso solo a service_role. **Corregido en v2.4.1:** `device_id` uuid en la tabla y en el RPC (con corrección idempotente y descarte de la sobrecarga text antigua). |
| `push/push-subscribe-atomic-v01.sql` | **De la v2.4:** RPC `gyste_push_subscribe_upsert` (registro atómico de suscripciones con límite, bloqueo por usuario) con permiso solo a service_role. Depende del índice único (user_id, device_id) de la migración v02. **Corregido en v2.4.1:** `p_device_id` uuid (con descarte de la sobrecarga text antigua). |
| `push/push-receipts-v01.sql` | **De la v2.4:** tabla `gyste_push_receipts` (confirmación de recepción real en el teléfono) con RLS y permiso solo a service_role. **Corregido en v2.4.1:** `device_id` uuid (con corrección idempotente). |
| `push/push-cron-retry-v01.sql` | **Nuevo en v2.4.1 (OPCIONAL):** trabajo de pg_cron + pg_net que llama a la función con `action:"retry_due"` cada 5 minutos. Contiene MARCADORES `<RELLENAR: ...>` para la anon key y el secreto `PUSH_CRON_SECRET`; ningún secreto real. Solo tiene efecto si ChatGPT activa pg_cron/pg_net y lo ejecuta (ver §10). |
| `push/push-retry-claim-v01.sql` | **Nuevo en v2.4.2 (ERROR 002):** columnas de reclamación (`claim_token`, `claim_claimed_at`, `claim_expires_at`) en `gyste_push_failed_deliveries` + RPC `gyste_push_claim_retry_v1` (reclama un trabajo para `retry`) y `gyste_push_claim_due_retries_v1` (reclama el lote vencido para `retry_due`), ambos SECURITY DEFINER y solo service_role. Incluirlo en §4 (paso 10) ANTES de desplegar el código con el parche v2.4.2. Incluye comprobación rápida con UUID de prueba y su limpieza. |
| `retry-claim-model.test.mjs` | **Nuevo en v2.4.2:** pruebas Node (`node --test`) del modelo de concurrencia: reproducen el fallo de la v2.4.1 (dos procesos procesan el mismo trabajo; contador y estado pisados) y demuestran la corrección con la regla de reclamación real de `validators.ts`. No ejecutan Postgres. |
| `push-subscriptions-v01.sql` | Solo referencia histórica. NO ejecutar: crea la tabla desde cero con otro esquema. |

## 1. Qué hace la función (contrato de la función viva)

1. **GET sin cuerpo** → `{ publicKey }` (clave pública persistente, por RPC `gyste_push_keys_v2`).
2. **POST `{ action:"subscribe", deviceId, endpoint, p256dh, auth, preview }`** → upsert de la suscripción y aviso de prueba (kind "test"); responde `{ accepted:true, test:"sent" }` **solo si el aviso llegó**. Si el aviso rebota (404/410), borra la suscripción y responde `{ accepted:false, code:"subscription_expired" }`. Si falla de otra forma, `{ accepted:false, code:"test_failed" }` (la fila se conserva para reintentarlo; no se declara aceptado lo que no se confirmó). **Límites contra el abuso de pruebas:** máximo 10 registros por hora y usuario (RPC `gyste_push_subscribe_rate_limit_check`; si se alcanza, 429 `subscribe_rate_limited` y no se envía el aviso) y máximo 10 suscripciones por usuario (si el dispositivo es nuevo y ya hay 10, 400 `subscription_limit`).
3. **POST `{ action:"unsubscribe", deviceId }`** → borra la suscripción de ese dispositivo.
4. **POST `{ action:"deliver", job }` (SOLO esta forma de entrega)** → reclama el trabajo **y lo registra en `gyste_push_failed_deliveries` EN LA MISMA TRANSACCIÓN** con el RPC envoltorio `gyste_push_claim_record_v1({job_token: job})` (v2.4.1; por dentro llama a `gyste_push_claim_v2`, que devuelve el **UUID de la notificación**; consume el trabajo una sola vez; caducidad de 10 minutos). Si el registro dentro del envoltorio falla, el consumo se revierte y el trabajo sigue reclamable. **Si el envoltorio no existe** (migración `push-claim-record-v01.sql` sin ejecutar), la función responde 500 `deployment_incomplete` con `retryable:false` y **NO reclama el trabajo por otra vía** (no hay reclamación sin atomicidad): ningún trabajo se consume y ninguna notificación se pierde, pero tampoco se envía nada hasta ejecutar la migración. Si el envoltorio falla por otro motivo, 500 `claim_failed` con `retryable:false` (la transacción se revirtió: lo que hay que repetir es esta llamada a deliver, no la acción retry). El contenido (destinatario, título, cuerpo) se calcula tras reclamar y se guarda en la misma fila; lee la notificación (`gyste_notifications`: id, user_id, actor_id, kind, message, message_id, is_read, created_at) y el mensaje asociado (`gyste_messages` por message_id); comprueba el bloqueo bilateral y el límite atómico; entrega a un MÁXIMO de 5 dispositivos con el payload que espera sw.js: `{ uid, deviceId, kind, title, body, noticeId }`. `title` = "{nombre del actor} {message}" (como el cliente); `body` = vista previa del mensaje (como el cliente), **solo si** los participantes coinciden (sender_id === actor_id y recipient_id === user_id) **y** la suscripción tiene preview=true. Si no, title/body NO se envían. El `kind` es el real de la notificación; `noticeId` es el id de la notificación. **Antes de enviar a cada dispositivo, reclama el envío en `gyste_push_delivery_log`: si ese dispositivo ya aceptó esta notificación, no se vuelve a enviar** (`skipped_duplicate`). **Y si la reclamación anterior de ese dispositivo quedó en `sending` obsoleta (>10 min, el proceso se cayó tras enviar), consulta antes `gyste_push_receipts`: si el teléfono confirmó la recepción, marca `accepted` y NO reenvía** (v2.4.1; en la respuesta, ese dispositivo sale como `skipped_duplicate` con motivo `receipt_confirmed`). **Sin pérdida ante fallos temporales:** las claves se leen ANTES de reclamar (si fallan, el trabajo no se consume); tras reclamar, las lecturas (notificación, bloqueo, suscripciones) se reintentan 3 veces (500 ms / 1 s / 2 s, dentro de la ventana de 10 minutos) y cada envío se reintenta si falla de forma temporal. El RPC de límite NO se reintenta (incrementa el contador). **Si todo falla, el trabajo queda registrado** en `gyste_push_failed_deliveries` (estado `pending`, con el contenido y el próximo reintento) y la respuesta 500 indica `retryable:true` y el `job` para re-impulsarlo: ya no se pierde (en la v2.3 solo quedaba en los registros de la función). **Respuesta por dispositivo:** `{ ok, sent, accepted_by_provider, failed, expired_removed, skipped_duplicates, subscriptions_total, retryable, results[] }`, donde cada elemento de `results[]` es `{ device_id, subscription_id, status, reason, provider_accepted? }` con `status` en `accepted` (el **proveedor** aceptó el push, no "recibido en el teléfono"), `expired`, `failed` o `skipped_duplicate`. `sent` se conserva por compatibilidad con la v2.3 (mismo número que `accepted_by_provider`).
5. **POST `{ action:"retry", job }` (sin JWT: la autorización es el propio trabajo, como en deliver)** → re-impulsa una entrega fallida registrada en `gyste_push_failed_deliveries` con estado `pending`. **NO vuelve a reclamar el trabajo** (ya está consumido): usa el contenido guardado (o relee la notificación si no se guardó) y repite el mismo camino que deliver (límite, bloqueo, suscripciones, envío con idempotencia). Máximo **5 intentos por trabajo** (1 inicial + 4 re-impulsos); después, la fila pasa a `dead` y ya no se re-impulsa. Si no hay ninguna entrega pendiente para ese trabajo, **404 `nothing_to_retry`**.
5b. **POST `{ action:"retry_due" }` (v2.4.1; SIN JWT: la autorización es el secreto compartido de la cabecera `x-cron-secret`)** → re-impulso **programado en lote**: procesa como máximo **20 trabajos** `pending` cuya hora de reintento ya llegó (`next_retry_at` nulo o pasado, con intentos restantes), cada uno con **exactamente el mismo camino que `retry`** (mismo límite, mismo bloqueo, misma idempotencia), y responde `{ ok:true, processed, results[] }` con el resultado por trabajo. **Si el secreto `PUSH_CRON_SECRET` no está configurado en la función: 503 `cron_not_configured` y no se procesa nada** (el re-impulso automático queda desactivado). **Si la cabecera falta o no coincide: 401 `unauthenticated` y no se procesa nada.** La función NO ejecuta ningún cron por sí misma: la llamada periódica la hace el trabajo de pg_cron de `push-cron-retry-v01.sql` (opcional, ver §10) o cualquier programador equivalente.
6. **POST `{ action:"receipt", noticeId, deviceId }` (con JWT del llamante)** → registra que el teléfono **RECIBIÓ** el push (confirmación del service worker). La notificación debe pertenecer al llamante; si no, 404 `not_found` sin revelar el motivo. Es telemetría best-effort: si falla (sin token, sin red, migración sin ejecutar), la entrega NO se ve afectada. **HONESTIDAD: el servidor solo puede confirmar que el proveedor aceptó el push (`accepted` en la respuesta de deliver). La recepción real en el teléfono solo la sabe el cliente**: el SW tiene que llamar a esta acción cuando recibe el push (ver §6 paso 14 y el fragmento para sw.js). Ese cambio en sw.js es un paso APARTE, para ChatGPT.
7. **La entrega libre con title/body/to_user_id NO existe** y se rechaza con 400 `invalid_input`.
8. **Autorización:** la entrega y el re-impulso NO exigen JWT: su autorización es el propio trabajo (el UUID de `job`, reclamado por RPC en deliver y ya consumido en retry). `retry_due` tampoco usa JWT: su autorización es el secreto compartido `PUSH_CRON_SECRET` (cabecera `x-cron-secret`). Subscribe/unsubscribe/receipt SÍ exigen el JWT del llamante (contrato del cliente).

Controles de seguridad de la entrega (todos fail closed: si fallan, NO se envía):
- **Bloqueo bilateral:** tabla `public.gyste_blocks` (PK blocker_id/blocked_id, índice inverso). Se comprueban ambos sentidos con service role; se deniega (403 `blocked`) si cualquiera devuelve error o fila. La conversación previa NO basta.
- **Remitente real:** `actor_id` de la notificación. Nunca se sustituye por el llamante. El mensaje asociado se verifica (sus participantes deben ser actor y destinatario); si no coinciden, no se envía contenido.
- **Límite atómico:** RPC `gyste_push_rate_limit_check` (30/hora por remitente, ver `push-rate-limit-v01.sql`). Si el RPC falla, 500 `rate_limit_unavailable` y no se envía nada. Solo si hay remitente real.
- **Claves VAPID persistentes** por RPC `gyste_push_keys_v2(proposed_public, proposed_private)` con ambos en null (no se propone nada nuevo: se conservan las existentes).
- **Límite de registros (pruebas):** 10/hora por usuario (RPC `gyste_push_subscribe_rate_limit_check`) y máximo 10 suscripciones por usuario (**RPC `gyste_push_subscribe_upsert`, atómico**: upsert + comprobación del límite en una sola transacción con bloqueo por usuario; dos peticiones simultáneas ya no pueden superar el límite). Protege contra el abuso de notificaciones de prueba.
- **Idempotencia:** RPC `gyste_push_try_claim_send` (tabla `gyste_push_delivery_log`, clave primaria notification_id + device_id). Si un dispositivo ya aceptó la notificación, el re-impulso no vuelve a enviarla (`skipped_duplicate`). Si el RPC falla, no se envía nada (fail closed).
- **Recuperación persistente:** tabla `gyste_push_failed_deliveries`. El trabajo se registra **en la misma transacción que la reclamación** (RPC envoltorio `gyste_push_claim_record_v1`, v2.4.1); si la entrega falla, queda `pending` (máximo 5 intentos, retroceso 1 min / 5 min / 15 min / 60 min) y se re-impulsa con action `retry` o con el lote programado `retry_due`. Los fallos terminales (bloqueo, sin suscripción, contenido inválido, todos expirados, intentos agotados) pasan a `dead` y no se re-impulsan.
- **Receipts:** tabla `gyste_push_receipts`. La confirmación de recepción la envía el SW con el JWT del usuario y solo se registra si la notificación pertenece al llamante. Es telemetría best-effort y no afecta a la entrega.
- **Dispositivos:** máximo 5, ordenados por `updated_at` descendente, solo con `device_id` no nulo. Antes de enviar, se re-validan el endpoint y las claves de cada suscripción; las inválidas no se envían.
- **verify_jwt: false** (confirmado). La función verifica el JWT ella misma para subscribe/unsubscribe; la entrega se autoriza por el trabajo.
- La respuesta nunca incluye endpoints ni errores de proveedores.

Errores claros que devuelve:

| Código | Cuándo | HTTP |
|---|---|---|
| `invalid_input` | Acción desconocida; entrega libre; `job`, deviceId, noticeId no UUID; endpoint o claves con formato incorrecto | 400 |
| `subscription_limit` | El usuario ya tiene 10 dispositivos registrados y el dispositivo es nuevo | 400 |
| `unauthenticated` | Sin token o token inválido/caducado (subscribe/unsubscribe/receipt); en `retry_due`, cabecera `x-cron-secret` ausente o incorrecta | 401 |
| `blocked` | Bloqueo bilateral entre remitente y destinatario | 403 |
| `no_subscription` | El destinatario no tiene ninguna suscripción registrada | 404 |
| `invalid_job` | El trabajo (`job`) no existe o ya fue reclamado | 404 |
| `nothing_to_retry` | No hay ninguna entrega pendiente para ese trabajo (retry) | 404 |
| `not_found` | La notificación del receipt no existe o no pertenece al llamante | 404 |
| `subscription_expired` | El aviso de prueba rebotó (404/410) | 200 (accepted:false) |
| `test_failed` | El aviso de prueba no llegó (otro fallo) | 200 (accepted:false) |
| `max_attempts_reached` | Se agotaron los 5 intentos de re-impulso para ese trabajo (retry) | 200 (ok:false) |
| `rate_limited` | Más de 30 entregas por hora del mismo remitente | 429 |
| `subscribe_rate_limited` | Más de 10 registros por hora del mismo usuario | 429 |
| `vapid_missing` | El RPC de claves no devuelve claves | 500 |
| `schema_mismatch` | La notificación reclamada no existe o no trae los campos esperados | 500 |
| `rate_limit_unavailable` | El RPC de límite falló (fail closed, no se envió nada) | 500 |
| `subscribe_rate_limit_unavailable` | El RPC de límite de registros falló (fail closed, no se envió el aviso) | 500 |
| `delivery_log_unavailable` | El RPC del registro de entregas falló (fail closed, no se envió nada; ¿migración push-delivery-log-v01.sql sin ejecutar?) | 500 |
| `deployment_incomplete` | El RPC envoltorio `gyste_push_claim_record_v1` no existe (migración push-claim-record-v01.sql sin ejecutar). El trabajo NO se consumió; `retryable:false` (deliver) | 500 |
| `claim_failed` | La reclamación atómica falló y se revirtió. El trabajo NO se consumió; repetir la llamada a deliver (no retry) | 500 |
| `server_error` | Falta una variable de Supabase o falla una lectura (suscripciones, trabajo registrado, receipt) | 500 |
| `cron_not_configured` | `retry_due` sin el secreto `PUSH_CRON_SECRET` configurado en la función: no se procesó nada | 503 |

## 2. Antes de desplegar: las claves VAPID EXISTENTES (por RPC)

**NO generar claves nuevas.** Las suscripciones ya registradas se
crearon con la clave pública persistente (RPC `gyste_push_keys_v2`).
La función v2.3 llama al RPC con `proposed_public` y `proposed_private`
en **null**: no propone nada nuevo, así que se conservan las claves
existentes. El jsonb devuelve **`publicKey` y `privateKey` (camelCase,
confirmado por ChatGPT en Supabase)**. No poner
`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` en los secretos. La privada
**nunca** va al código del cliente ni al repositorio. Si el RPC no
devuelve claves, 500 `vapid_missing` y no se envía nada.

## 3. Subir el código al repositorio

Copiar la carpeta a `supabase/functions/gyste-push-v2/` (con `index.ts`,
`validators.ts`, `validators.test.ts` y `deno.json`). Sustituye el
código de la v1; no borrar ni mover nada existente. Ejecutar las pruebas
de los validadores antes de desplegar:

```bash
deno test --allow-none supabase/functions/gyste-push-v2/validators.test.ts
```

(La lógica de los validadores se verificó en node: **25/25 grupos de
pruebas**, mismo archivo validators.ts — incluidas `gysteNoticeLabel`,
`gysteNoticePreview` (misma lógica que el cliente), `withRetry`
(reintenta los fallos temporales y lanza el último error si todo
falla), las 7 de la v2.4 (resumen por dispositivo, idempotencia,
terminal frente a reintentable, retroceso, receipt, máximo de
intentos) y las 4 nuevas de la v2.4.1 (secreto de cron, clasificación
del error del envoltorio, trabajos vencidos y lote de `retry_due`,
decisión de reenvío con receipt). El envoltorio Deno.test no se
ejecutó en el entorno de Muse por no haber Deno.)

Comprobar también los SQL nuevos (pruebas estáticas, sin Postgres):

```bash
node --test push/sql-v24-checks.test.mjs
```

(**8/8** en el entorno de Muse: las 5 comprobaciones de la v2.4 más
3 nuevas de la v2.4.1 — tipos uuid de `device_id` en todos los SQL,
estructura del envoltorio transaccional y SQL de cron con marcadores.
Son comprobaciones estructurales del texto SQL — tablas,
restricciones únicas, RLS, permisos, bloqueo atómico —, no una
ejecución: el SQL solo se verifica ejecutándolo en Supabase, donde
cada archivo incluye su propia comprobación rápida con UUID de
prueba y limpieza.)

## 4. Ejecutar las migraciones SQL (v02 + límite)

En el editor SQL de Supabase (proyecto `fmmsfyenevlordrupzdw`), ejecutar
en este orden:
1. `push-subscriptions-v02-migracion-compatible.sql` (primero confirmar
   el esquema real con la consulta de su cabecera; solo añade las
   columnas que falten y el índice único; no recrea la tabla ni toca
   sus políticas RLS; incluye pre-comprobación de duplicados).
   **v2.4.1:** `device_id` es **uuid**; si la columna ya existiera como
   `text`, el bloque §1b del propio archivo la corrige de forma segura.
2. `push/push-rate-limit-v01.sql` (función atómica de límite + tabla de
   contadores; incluye su propia comprobación rápida).
3. `push/push-subscribe-rate-limit-v01.sql` (función atómica de límite
   de registros + tabla de contadores; incluye su propia comprobación
   rápida y la limpieza de la fila de prueba).
4. `push/push-failed-deliveries-v01.sql` (**de la v2.4:** tabla de
   trabajos fallidos; incluye su comprobación rápida y la limpieza de
   la fila de prueba).
5. `push/push-claim-record-v01.sql` (**NUEVO en v2.4.1:** RPC envoltorio
   `gyste_push_claim_record_v1`; incluye su comprobación rápida).
   **ORDEN OBLIGATORIO: este paso va DESPUÉS del paso 4 (inserta en esa
   tabla) y ANTES de desplegar el código v2.4.1 (§5).** Sin este RPC,
   la función v2.4.1 responde 500 `deployment_incomplete` a cada
   deliver y NO envía nada (a propósito: no reclama sin atomicidad;
   ningún trabajo se consume ni se pierde).
6. `push/push-delivery-log-v01.sql` (**de la v2.4, corregido en
   v2.4.1:** tabla de entregas + RPC `gyste_push_try_claim_send` con
   `device_id` uuid; incluye su comprobación rápida y la limpieza de la
   fila de prueba). **Sin este RPC, la entrega NO envía nada** (fail
   closed, 500 `delivery_log_unavailable`). Si la tabla ya se creó con
   la v2.4 (`device_id text`), el propio archivo la corrige a uuid de
   forma idempotente.
7. `push/push-subscribe-atomic-v01.sql` (**de la v2.4, corregido en
   v2.4.1:** RPC `gyste_push_subscribe_upsert` con `p_device_id` uuid;
   incluye su comprobación rápida y la limpieza de las filas de
   prueba). **Sin este RPC, el registro de suscripciones NO
   funciona** (500 `server_error`). Depende del índice único
   (user_id, device_id) del paso 1 y de que la tabla tenga la columna
   `updated_at` (la v2.3 ya ordena por ella).
8. `push/push-receipts-v01.sql` (**de la v2.4, corregido en v2.4.1:**
   tabla de confirmaciones de recepción con `device_id` uuid; incluye
   su comprobación rápida y la limpieza de la fila de prueba). **Sin
   esta tabla, el receipt devuelve 500** (la entrega no se ve afectada:
   es solo telemetría) y la mitigación de duplicados de la v2.4.1 no
   puede consultar receipts (degrada a reenviar, como la v2.4).
9. `push/push-cron-retry-v01.sql` (**NUEVO en v2.4.1, OPCIONAL:** solo
   si ChatGPT decide activar el re-impulso programado; ver §10 para
   los pasos completos: rellenar los dos marcadores `<RELLENAR: ...>`,
   confirmar que pg_cron y pg_net están activos y configurar antes el
   secreto `PUSH_CRON_SECRET` de la función con el MISMO valor).
10. `push/push-retry-claim-v01.sql` (**NUEVO en v2.4.2, ERROR 002:**
    columnas de reclamación en `gyste_push_failed_deliveries` + RPC
    `gyste_push_claim_retry_v1` y `gyste_push_claim_due_retries_v1`).
    **ORDEN: DESPUÉS del paso 4** (altera esa tabla) **y ANTES de
    desplegar el código con el parche v2.4.2** (§5). Sin estos RPC,
    `retry` y `retry_due` responden 500 `deployment_incomplete` y NO
    procesan ningún trabajo (a propósito: no se vuelve al camino sin
    reclamación de la v2.4.1). La migración es aditiva e idempotente:
    las filas existentes quedan con la reclamación a null y pueden
    reclamarse con normalidad; la función anterior (v2.4.1/v2.5 sin el
    parche) ignora las columnas nuevas, así que ejecutarla antes de
    desplegar no rompe nada.

**Pregunta abierta (responder en la #15): ¿ya ejecutaste alguna de las
migraciones de la v2.4?** ChatGPT no lo ha confirmado. Los archivos
corregidos de la v2.4.1 son **idempotentes**: si ya ejecutaste los de
la v2.4, vuelve a ejecutar los corregidos (pasos 1, 6, 7 y 8) y
corrigen los tipos sin perder datos; si no ejecutaste ninguno, ejecuta
la lista completa en orden. En ningún caso hay que borrar tablas.

**El cliente ya guarda la suscripción** llamando a la función con
action "subscribe" (deviceId, endpoint, p256dh, auth, preview). No hay
que cambiar el cliente para la v2.4.1: subscribe acepta exactamente esa
llamada. El cambio en sw.js para el receipt (paso 14) es aparte.

## 5. Desplegar

Desde la raíz del repositorio, con Supabase CLI y sesión iniciada:

```bash
supabase link --project-ref fmmsfyenevlordrupzdw
supabase secrets set VAPID_SUBJECT="mailto:soporte@gyste.app" PUSH_RATE_LIMIT_PER_HOUR="30" PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR="10" PUSH_MAX_SUBSCRIPTIONS_PER_USER="10"
supabase functions deploy gyste-push-v2 --no-verify-jwt
```

**Secreto del re-impulso programado (v2.4.1, OPCIONAL):** solo si
ChatGPT activa el cron de §10, generar un secreto largo y aleatorio y
configurarlo en la función con el MISMO valor que se rellene en el
marcador de `push-cron-retry-v01.sql`:

```bash
supabase secrets set PUSH_CRON_SECRET="<el mismo secreto del SQL de cron>"
```

Sin este secreto, la función funciona igual y `retry_due` responde 503
`cron_not_configured` sin procesar nada (comportamiento seguro por
defecto). El secreto NO va en el repositorio: en el SQL de cron solo
hay un marcador `<RELLENAR: ...>`; el valor real se rellena en el
editor SQL de Supabase y no se sube a GitHub.

**Las claves VAPID son las EXISTENTES por RPC (ver §2): no van en los
secretos.** **Verificación JWT en el despliegue:** la función está
activa con **`verify_jwt: false` (confirmado por ChatGPT)**. Desplegar
con `--no-verify-jwt` (la función verifica el JWT ella misma para
subscribe/unsubscribe, y autoriza la entrega por el trabajo, sin JWT).
Si la puerta de enlace rechazara las llamadas sin JWT, la entrega por
trabajo quedaría rota.

Confirmar en el panel de Supabase → Edge Functions que `gyste-push-v2`
aparece como desplegada y anotar su versión.

## 6. Protocolo de prueba con dos cuentas (A y B)

Pre-requisitos: la función desplegada (v2.4.1), las migraciones
ejecutadas (incluido el envoltorio del paso 5 de §4, ANTES del
despliegue), y las dos cuentas con sesión iniciada en dos teléfonos
Android (o un teléfono y Chrome en ordenador). Anotar fecha, versión
desplegada y cuentas. La entrega se prueba con trabajos reales (el
flujo normal de la app: A envía un mensaje a B y la app crea el trabajo
de notificación); la entrega libre NO existe y debe rechazarse.

### Paso 0 — Registrar las suscripciones
1. Con B, abrir GYSTE, aceptar el permiso de notificaciones y comprobar
   que la suscripción se guarda (en Supabase, `gyste_push_subscriptions`
   debe tener una fila con el `user_id` de B, su `device_id` y su
   `preview`).
2. Repetir con A (A también necesita su suscripción para la prueba inversa).
3. **Criterio:** hay una fila por dispositivo. Si no hay filas, el fallo
   está en el cliente (permiso/service worker), no en la función.

### Paso 1 — Mensaje con la app de B cerrada (la prueba clave)
1. Cerrar por completo la app de GYSTE en el teléfono de B (no en segundo
   plano: cerrada).
2. Con A, enviar un mensaje a B dentro de GYSTE (esto crea el trabajo y
   llama a deliver con su `job`).
3. **Criterio:** B recibe la notificación push en el teléfono (título y
   cuerpo del mensaje) en menos de 30 segundos. Al tocarla, se abre GYSTE
   en el chat con A. Si no llega, mirar los registros de la función en el
   panel de Supabase (invocaciones y errores) antes de tocar el teléfono.

### Paso 2 — Mensaje con la app de B abierta
1. Con B dentro del chat con A, A envía otro mensaje.
2. **Criterio:** B ve el mensaje dentro del chat. La notificación push
   puede no aparecer (es normal si la app ya está en primer plano); lo
   importante es que no se duplique ni se bloquee el mensaje.

### Paso 3 — Prueba inversa (B → A)
1. Repetir el paso 1 al revés: app de A cerrada, B envía un mensaje.
2. **Criterio:** A recibe la notificación push.

### Paso 4 — Destinatario sin suscripción (error claro)
1. Borrar temporalmente la fila de B y repetir el paso 1.
2. **Criterio:** la función responde **404 `no_subscription`** con el
   mensaje claro, y la app no se rompe ni muestra un error genérico.

### Paso 5 — Suscripción expirada (error claro y limpieza)
1. Si alguna suscripción devuelve 404/410, la función la elimina.
2. **Criterio:** la fila desaparece de `gyste_push_subscriptions` y la
   respuesta incluye `"status": "expired"` y `"expired_removed": 1`. La
   siguiente vez, B debe volver a aceptar las notificaciones para
   registrarse de nuevo.

### Paso 6 — Bloqueo bilateral (ambos sentidos)
1. Con A, bloquear a B. Con B, enviar un mensaje a A.
2. **Criterio:** A NO recibe la notificación (403 `blocked` en los
   registros de la función). Repetir al revés: B bloquea a A, A envía a
   B, B no recibe nada. Desbloquear después de la prueba.
3. **Criterio negativo:** con el bloqueo activo, ni siquiera un mensaje
   con conversación previa llega. La conversación previa NO basta.

### Paso 7 — Vista previa apagada (privacidad)
1. Con B, apagar la vista previa de notificaciones y repetir el paso 1.
2. **Criterio:** B recibe la notificación con el texto genérico
   ("Tienes actividad nueva. Abre GYSTE para consultarla.") y SIN el
   contenido del mensaje. Al tocarla, se abre GYSTE.

### Paso 8 — Entrega libre rechazada (prueba negativa)
1. Llamar a la función con `{ to_user_id, title, body }` sin action
   "deliver" ni `job`.
2. **Criterio:** responde **400 `invalid_input`** y no se envía nada.

### Paso 9 — Límite de envíos (prueba negativa)
1. Enviar más de 30 notificaciones en una hora desde la misma cuenta
   (o bajar temporalmente PUSH_RATE_LIMIT_PER_HOUR a 1 y enviar 2).
2. **Criterio:** la segunda (o la 31ª) responde **429 `rate_limited`**
   y no se envía nada. Restaurar el límite a 30 después.

### Paso 9b — Límite de registros de prueba (prueba negativa)
1. Registrar el mismo dispositivo más de 10 veces en una hora (o bajar
   temporalmente PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR a 1 y registrar 2).
2. **Criterio:** el segundo registro responde **429
   `subscribe_rate_limited`** y no se envía el aviso de prueba (la
   suscripción queda guardada). Restaurar el límite a 10 después.

### Paso 9c — Máximo de suscripciones por usuario (prueba negativa)
1. Registrar 10 dispositivos distintos con la misma cuenta y registrar
   un undécimo.
2. **Criterio:** el undécimo responde **400 `subscription_limit`** y no
   se guarda. Al actualizar uno de los 10 ya registrados (mismo
   deviceId), sí se acepta.

### Paso 10 — Separar fallos: prueba local y aviso del servidor
1. Hacer la prueba local de notificaciones de la app (la que ya existe en
   el cliente) y el aviso de prueba del servidor, por separado.
2. **Criterio:** si la prueba local funciona y la del servidor no, el
   fallo es de la función o de las claves; si la local tampoco funciona,
   el fallo es del permiso o del service worker del teléfono.

### Paso 11 — Re-impulso de una entrega fallida (nuevo en v2.4)
1. Provocar un fallo temporal tras reclamar el trabajo (por ejemplo,
   detener brevemente el servicio push o usar un endpoint que falle de
   forma temporal) y enviar un mensaje de A a B con la app de B cerrada.
2. **Criterio:** la respuesta indica `retryable:true` y el `job`, y en
   Supabase hay una fila en `gyste_push_failed_deliveries` con ese `job`
   en estado `pending` (con destinatario, título y cuerpo guardados).
3. Llamar a la función con `{ action:"retry", job }` (sin JWT).
4. **Criterio:** B recibe la notificación push; la fila pasa a estado
   `sent`; una segunda llamada con el mismo `job` responde 404
   `nothing_to_retry`.
5. **Criterio negativo:** llamar a `retry` con un `job` que no existe
   responde 404 `nothing_to_retry` y no envía nada.

### Paso 12 — Sin duplicados al re-impulsar (nuevo en v2.4)
1. Con B registrado en DOS dispositivos (o un dispositivo y Chrome),
   enviar un mensaje de A a B con la app cerrada: los dos reciben el
   push.
2. Llamar a `retry` con el mismo `job` (si la fila sigue en `pending`
   por un fallo en uno de los dos, o forzar el re-impulso).
3. **Criterio:** los dispositivos que ya aceptaron la notificación NO
   la vuelven a recibir (en la respuesta, su `status` es
   `skipped_duplicate` y `skipped_duplicates` cuenta los que ya la
   tenían); solo se reintenta el dispositivo que falló. En
   `gyste_push_delivery_log` hay una fila `accepted` por cada
   (notification_id, device_id) entregado, sin duplicados.

### Paso 13 — Límite de suscripciones ante peticiones simultáneas (nuevo en v2.4)
1. Registrar 10 dispositivos distintos con la misma cuenta (o bajar
   temporalmente el límite) y lanzar DOS registros simultáneos de dos
   dispositivos nuevos distintos.
2. **Criterio:** solo uno de los dos (o ninguno, si ya hay 10) se
   registra; el otro responde 400 `subscription_limit`. En
   `gyste_push_subscriptions` nunca hay más de 10 filas para ese usuario.
3. Registrar dos veces el MISMO dispositivo a la vez.
4. **Criterio:** las dos responden `ok` (actualizar no cuenta como
   nuevo) y sigue habiendo una sola fila para ese dispositivo.

### Paso 14 — Recepción real en el teléfono: "accepted" no es "recibido" (nuevo en v2.4)
1. **Antes:** aplicar en `sw.js` el cambio aparte (fragmento abajo).
   Sin este cambio, el teléfono NO confirma la recepción y la tabla
   `gyste_push_receipts` queda vacía: eso no es un fallo de la función,
   es que el cliente no confirma.
2. Enviar un mensaje de A a B con la app de B cerrada.
3. **Criterio:** la respuesta de deliver dice `accepted` por dispositivo
   (el **proveedor** aceptó el push) y, al cabo de unos segundos, hay
   una fila en `gyste_push_receipts` con ese `notice_id` y el `device_id`
   de B: eso es la confirmación de recepción real en el teléfono.
4. **Criterio negativo:** si el teléfono está sin cobertura o apagado,
   la respuesta de deliver puede decir `accepted` (el proveedor lo
   aceptó y lo guarda) pero NO hay fila en `gyste_push_receipts` hasta
   que el teléfono lo recibe. **"Accepted" no es "recibido":** no
   afirmar que B recibió la notificación solo porque deliver dijo
   `accepted`.

**Fragmento para sw.js (paso aparte, para ChatGPT — no va en la
función):** dentro del listener `push`, DESPUÉS de mostrar la
notificación, confirmar la recepción (best-effort; si falla, la
entrega no se ve afectada):

```js
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  // ... mostrar la notificación como ahora (título, cuerpo, tag) ...
  if (data.noticeId && data.deviceId) {
    event.waitUntil(
      fetch("https://fmmsfyenevlordrupzdw.supabase.co/functions/v1/gyste-push-v2", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token, // token de acceso del usuario
          apikey: SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ action: "receipt", noticeId: data.noticeId, deviceId: data.deviceId }),
      }).catch(() => {}), // si falla, no pasa nada: es solo telemetría
    );
  }
});
```

**Pregunta abierta (confirmar con ChatGPT):** el SW necesita el token
de acceso del usuario para llamar a `receipt`. Cómo lo obtiene (mensaje
desde la página, IndexedDB, etc.) es una decisión de integración del
cliente: el SW no puede leer `localStorage`. Si no hay token válido, la
confirmación no se registra y la entrega no se ve afectada.

### Paso 15 — Re-impulso programado (retry_due) y duplicado tras interrupción post-envío (nuevo en v2.4.1)
1. **Sin secreto configurado:** llamar a la función con
   `{ action:"retry_due" }` sin haber configurado `PUSH_CRON_SECRET`.
   **Criterio:** responde **503 `cron_not_configured`** y no procesa
   ningún trabajo (las filas `pending` no cambian).
2. **Secreto incorrecto:** configurar `PUSH_CRON_SECRET` en la función
   (§5) y llamar a `retry_due` SIN la cabecera `x-cron-secret`, y luego
   con un valor distinto. **Criterio:** ambas responden **401
   `unauthenticated`** y no se procesa ningún trabajo.
3. **Lote correcto:** dejar un trabajo `pending` con su hora de
   reintento ya pasada (por ejemplo, el del paso 11 sin re-impulsar, o
   ajustar su `next_retry_at` a una hora pasada en el editor SQL) y
   llamar a `retry_due` con la cabecera correcta.
   **Criterio:** responde 200 `{ ok:true, processed:1, results:[...] }`,
   B recibe la notificación y la fila pasa a `sent`. Un trabajo
   `pending` con la hora de reintento en el futuro NO se procesa en
   esta llamada.
4. **Duplicado tras interrupción post-envío (el escenario de la
   mitigación):** simular en el editor SQL el estado que deja un
   proceso que se cayó después de enviar: una fila en
   `gyste_push_delivery_log` con `status='sending'` y `sent_at` de hace
   más de 10 minutos para el (notification_id, device_id) de B, y una
   fila en `gyste_push_receipts` para el mismo par (el teléfono SÍ
   confirmó). Re-impulsar el trabajo con `retry` o `retry_due`.
   **Criterio:** B NO recibe un segundo push; en la respuesta, ese
   dispositivo sale como `skipped_duplicate` con motivo
   `receipt_confirmed`, y la fila del registro pasa a `accepted`.
5. **El mismo escenario SIN receipt:** borrar la fila de
   `gyste_push_receipts` y repetir. **Criterio honesto:** la función
   SÍ reenvía (no puede saber que el original llegó: el proveedor lo
   aceptó pero el teléfono no confirmó). En pantalla, la notificación
   visible se REEMPLAZA, no se duplica, porque el service worker usa la
   etiqueta `gyste-<noticeId>` (ver §8).

### Paso 16 — Concurrencia de la recuperación: dos procesos, un solo propietario (nuevo en v2.4.2, ERROR 002)
Exige la migración del paso 10 de §4 ejecutada y el código con el
parche v2.4.2 desplegado.
1. **Dos `retry_due` simultáneos:** dejar 3 trabajos `pending` con la
   hora de reintento ya pasada y lanzar DOS llamadas a `retry_due`
   (con el secreto correcto) a la vez. **Criterio:** cada trabajo
   aparece en los `results` de UNA SOLA de las dos respuestas (la otra
   procesa 0 de esos trabajos o solo los que sobren del límite); cada
   fila termina con `attempt_count` incrementado EXACTAMENTE una vez
   por este paso y en su estado final correcto (`sent`/`pending`/
   `dead` según el resultado), sin estados pisados.
2. **`retry` manual durante el lote:** con un trabajo `pending`
   vencido, lanzar `retry_due` y, mientras procesa, llamar a `retry`
   con el `job` de un trabajo del lote. **Criterio:** `retry` responde
   200 `retry_in_progress` (o procesa el trabajo solo si el lote aún
   no lo había reclamado); el trabajo se procesa UNA sola vez en
   total y su contador sube exactamente 1.
3. **Entrega normal coincidiendo con el programado:** ejecutar un
   `deliver` nuevo (paso 1) a la vez que un `retry_due`. **Criterio:**
   la entrega nueva funciona como siempre (su fila nace con la
   reclamación a null) y el lote no la toca (no está vencida); sin
   errores nuevos en los registros de la función.
4. **Sin migración (prueba negativa, en un entorno de pruebas o antes
   de ejecutar el paso 10):** llamar a `retry` y a `retry_due` con el
   código v2.4.2 desplegado pero SIN haber ejecutado
   `push-retry-claim-v01.sql`. **Criterio:** ambas responden 500
   `deployment_incomplete` y NINGÚN trabajo cambia de estado ni de
   contador.

## 7. Qué publicar en la incidencia #15

- Commit con `supabase/functions/gyste-push-v2/` y las migraciones.
- Versión desplegada de la función (panel de Supabase).
- Resultado de cada paso del protocolo (fecha, cuentas, qué llegó y qué no).
- Si algún paso falla: los registros de la función y el código de error
  devuelto, no una descripción vaga.

## 8. Lo que NO hace esta función

- No envía notificaciones a usuarios sin suscripción registrada.
- No guarda la clave privada VAPID en el cliente ni en el repositorio.
- No sustituye el aviso de prueba local del cliente.
- No genera claves VAPID nuevas (usa las persistentes por RPC).
- No acepta entrega libre con title/body/to_user_id.
- No envía a más de 5 dispositivos por destinatario.
- El límite de envíos es 30/hora por remitente (tabla
  gyste_push_rate_limits); si se necesita otro valor, cambiar
  PUSH_RATE_LIMIT_PER_HOUR, no quitar el límite.
- El límite de registros es 10/hora por usuario (tabla
  gyste_push_subscribe_rate_limits); el máximo de suscripciones es 10
  por usuario.
- **No confirma la recepción en el teléfono:** `accepted` en la
  respuesta de deliver significa que el PROVEEDOR aceptó el push, no
  que llegó al teléfono. La recepción real solo la confirma el service
  worker con action `receipt` (paso 14, cambio aparte en sw.js).
- **No re-impulsa sola por sí misma:** la función registra los trabajos
  fallidos y ofrece `retry` (manual) y `retry_due` (lote programado),
  pero no ejecuta ningún cron: una Edge Function solo corre cuando se
  la invoca. El re-impulso automático solo existe si ChatGPT activa el
  trabajo de pg_cron de §10 (y configura `PUSH_CRON_SECRET`); sin eso,
  `retry_due` responde 503 y nada se re-impulsa solo.
- **Ventana teórica de duplicado tras interrupción post-envío
  (v2.4.1):** si el proveedor aceptó el push y el proceso murió antes
  de marcar `accepted`, un re-impulso podría reenviar. La v2.4.1 lo
  mitiga: con una reclamación `sending` obsoleta (>10 min), si existe
  receipt del teléfono, NO se reenvía. Queda una ventana que no se
  puede cerrar desde el servidor: proveedor aceptó, teléfono apagado o
  sin cobertura (sin receipt) y proceso interrumpido — ahí el reenvío
  sí ocurre. En pantalla no se ven dos notificaciones: el service
  worker usa la etiqueta `gyste-<noticeId>`, así que la segunda
  reemplaza a la primera.
- **No reintenta más de 5 veces por trabajo:** a partir del 5.º intento
  fallido, la fila pasa a `dead` y ya no se re-impulsa.
- **No reenvía a un dispositivo que ya aceptó la notificación:** la
  idempotencia por (notification_id, device_id) lo impide; un re-impulso
  solo reintenta los dispositivos que fallaron.

## 9. Recuperación de la versión anterior (rollback) — CORREGIDO en v2.4

**La v2.1 (commit `d646968`) y la v2.2 (commit `c61662a`) NUNCA se
desplegaron en Supabase.** Solo existen en la rama
`muse/gyste-prioridades-20261209` como código. **NO son destino válido
de rollback:** redesplegarlas sería desplegar una versión que nunca
estuvo en producción, no "volver" a nada. Las instrucciones anteriores
(volver a la v2.2 o la v2.1) eran incorrectas y quedan sustituidas por
esta sección.

**La versión realmente activa en Supabase es la v1**, cuyo código NO
está en el repositorio y Muse no lo tiene. El rollback real es
**redesplegar esa v1 viva**. Para que eso sea posible, ChatGPT debe
**respaldar el código de la v1 ANTES de desplegar la v2.4**:

1. **Antes de desplegar la v2.4, descargar la v1 viva** (una de las
   dos vías; la v1 la escribió/desplegó ChatGPT, así que el código
   también puede estar en su entorno):
   ```bash
   supabase link --project-ref fmmsfyenevlordrupzdw
   supabase functions download gyste-push-v2
   ```
   o en el panel de Supabase → Edge Functions → `gyste-push-v2` →
   botón **Download**. Guardar esa copia en el repositorio (rama
   independiente) y anotar en la #15 que el respaldo existe, con fecha.
   Sin este paso, NO hay rollback posible: la v1 se perdería al
   desplegar la v2.4.
2. **Si la v2.4 falla en producción, redesplegar la v1 respaldada:**
   ```bash
   supabase functions deploy gyste-push-v2 --no-verify-jwt
   ```
   (desde la carpeta con el código de la v1 respaldado; con
   `--no-verify-jwt`, porque la función está activa con `verify_jwt:
   false`).
3. **SQL:** las migraciones de la v2.4/v2.4.1 son **aditivas** (tablas y
   funciones nuevas, sin borrar ni modificar datos existentes). No hace
   falta revertirlas: la v1 simplemente no las usa (no llama a los RPC
   nuevos ni lee las tablas nuevas). No borrar las tablas
   `gyste_push_rate_limits`, `gyste_push_subscribe_rate_limits`,
   `gyste_push_failed_deliveries`, `gyste_push_delivery_log` ni
   `gyste_push_receipts`: las filas `pending` de trabajos fallidos
   quedan ahí sin usarse (la v1 no tiene acción `retry`) y no afectan
   a la entrega. **Excepción (v2.4.1): si se activó el trabajo de
   pg_cron de §10, desactivarlo al volver a la v1**
   (`select cron.unschedule('gyste-push-retry-due');`): la v1 no
   conoce la acción `retry_due` y el cron solo generaría llamadas
   rechazadas cada 5 minutos.
4. **Suscripciones y claves:** no se tocan. Las suscripciones
   registradas y las claves VAPID persistentes son las mismas en todas
   las versiones; el rollback no las cambia ni las borra.
5. **Verificación tras el rollback:** repetir el paso 0 y el paso 1 del
   protocolo (§6) y publicar en la #15 la versión a la que se volvió y
   el resultado. Si la v1 no se respaldó antes de desplegar la v2.4,
   decirlo así en la #15: no hay rollback y la corrección debe hacerse
   hacia adelante (nueva versión), no hacia atrás.

## 10. Re-impulso programado (retry_due + cron) — la v2.4.1 SÍ lo incluye; activarlo es decisión de ChatGPT

La v2.4 dejaba el re-impulso programado fuera del paquete. **La
v2.4.1 lo incluye completo**: la acción `retry_due` en la función y el
SQL de pg_cron + pg_net en `push-cron-retry-v01.sql`. Lo que sigue
siendo decisión y tarea de ChatGPT es **activarlo**, porque exige
cosas que solo se pueden hacer en el Supabase real: configurar el
secreto de la función, confirmar que pg_cron/pg_net están activos y
rellenar los marcadores del SQL. **Nada de esto se da por hecho: sin
estos pasos, no hay re-impulso automático** (y `retry_due` responde
503, sin procesar nada).

**Pasos de activación (en orden):**

1. **Decidir** si se quiere re-impulso automático. Sin él, los
   trabajos `pending` solo se re-impulsan llamando a `retry` a mano
   (alternativa manual al final de esta sección).
2. **Generar un secreto largo y aleatorio** (32+ caracteres) para
   `PUSH_CRON_SECRET`. Es la única credencial de `retry_due`: quien lo
   tenga puede disparar re-impulsos (no envíos nuevos: `retry_due`
   solo procesa trabajos ya reclamados y registrados, con los mismos
   límites y bloqueos que `retry`).
3. **Configurar el secreto en la función** (ver §5):
   `supabase secrets set PUSH_CRON_SECRET="<secreto>"`.
4. **Confirmar en el panel de Supabase** (Database → Extensions) que
   **pg_cron** y **pg_net** están activados; si no lo están,
   activarlos. El SQL también intenta `create extension if not
   exists`, pero la activación desde el panel es la vía segura.
5. **Rellenar los dos marcadores** de `push-cron-retry-v01.sql` EN EL
   EDITOR SQL (no en el archivo del repo): `<RELLENAR:
   SUPABASE_ANON_KEY>` con la anon key del proyecto y `<RELLENAR:
   PUSH_CRON_SECRET>` con el MISMO secreto del paso 3.
6. **Ejecutar el SQL** en el editor. Crea el trabajo
   `gyste-push-retry-due`, cada 5 minutos, que llama a la función con
   `{ action:"retry_due" }` y la cabecera `x-cron-secret`.
7. **Verificar:** `select * from cron.job;` (el trabajo existe y está
   activo), esperar una ejecución y mirar `cron.job_run_details` y los
   registros de la función: debe aparecer la llamada `retry_due` con
   respuesta 200. Frecuencia: cada 5 minutos basta (el retroceso entre
   intentos es de 1 min / 5 min / 15 min / 60 min; más frecuencia no
   acelera nada, y a partir de 5 intentos la fila pasa a `dead`).
8. **Desactivación (rollback):** `select
   cron.unschedule('gyste-push-retry-due');` (ver §9).

**Alternativa manual (sin cron):** listar los trabajos vencidos y
llamar a `retry` por cada uno, como en la v2.4:

```sql
select job, notification_id, recipient_id, attempt_count, next_retry_at
  from public.gyste_push_failed_deliveries
 where status = 'pending'
   and (next_retry_at is null or next_retry_at <= now())
 order by next_retry_at nulls first, created_at
 limit 100;
```

```bash
curl -X POST https://fmmsfyenevlordrupzdw.supabase.co/functions/v1/gyste-push-v2 \
  -H "Content-Type: application/json" \
  -H "apikey: $SUPABASE_ANON_KEY" \
  -d '{"action":"retry","job":"<uuid del trabajo>"}'
```

## 11. Preguntas de confirmación para ChatGPT (responder en la #15)

1. **¿Qué migraciones de la v2.4 ya ejecutaste, si ejecutaste
   alguna?** (Ver §4: los archivos corregidos de la v2.4.1 son
   idempotentes; si ya corriste los de la v2.4, basta re-ejecutar los
   corregidos para fijar los tipos uuid.)
2. **¿`gyste_push_claim_v2` es invocable desde otra función de
   Postgres dentro de la misma transacción?** La atomicidad del
   envoltorio `gyste_push_claim_record_v1` depende de ello: se asume
   que es una función plpgsql normal, sin transacciones autónomas,
   dblink ni COMMIT/ROLLBACK internos, y que el consumo del trabajo es
   un cambio en base de datos que participa en la transacción del
   llamante. Si hiciera su trabajo en una transacción autónoma, la
   reversión del registro no desharía el consumo y habría que buscar
   otra vía.
3. **¿Están activos pg_cron y pg_net en el proyecto?** Solo importa si
   se activa el re-impulso programado (§10); no se dan por activados.
4. **(Sigue abierta desde la v2.4) ¿Cómo obtiene el service worker el
   token de acceso del usuario para llamar a `receipt`?** Sin token
   válido no hay confirmación de recepción, y la mitigación de
   duplicados de la v2.4.1 pierde su mejor señal (degrada al
   comportamiento de la v2.4).
5. **(v2.4.2) ¿Ejecutaste `push-retry-claim-v01.sql` (§4, paso 10) y
   pasaste el protocolo de concurrencia (§6, paso 16)?** Sin esa
   migración, `retry`/`retry_due` del código con el parche v2.4.2
   responden `deployment_incomplete` a propósito.

---

## v2.5 (2026-12-09, Misión 1) — receipt conectado al SW + invitaciones de llamada

La función de esta carpeta es ahora la **v2.5** (sobre la v2.4.1, sin
tocar nada de ella). La entrega completa, con el formato obligatorio
y el protocolo de verificación, vive en
`gyste-mision1-push-llamadas/INSTRUCCIONES_CHATGPT.md`. Resumen:

- La pregunta abierta 4 de arriba queda **resuelta por diseño**: el
  service worker NO obtiene el JWT de nadie. Al entregar, la función
  genera vales HMAC de alcance limitado **por (notificación,
  dispositivo, estado)** con el secreto nuevo `PUSH_RECEIPT_SECRET`,
  que viajan en el payload; el SW los presenta en `receipt`. Antes de
  registrar se exige: vale válido y no caducado, fila del delivery-log
  en `accepted`, suscripción activa del destinatario y — si la
  suscripción registró la clave pública del dispositivo
  (`push-subscriptions-device-key-v01.sql`, en la carpeta de la
  misión) — la **firma ECDSA del dispositivo** (prueba de posesión).
- `gyste_push_receipts` gana `opened_at` y `via`
  (`push-receipts-v02.sql`, en la carpeta de la misión): cuatro
  estados distinguibles (enviado / aceptado por el proveedor /
  recibido / abierto).
- Invitaciones de llamada (kind `call`) con GYSTE cerrado: tabla
  persistida `gyste_call_invites` con estado y caducidad única
  (`push-call-invites-v01.sql`, en la carpeta de la misión), `sw.js`
  nuevo y parche de cliente en la carpeta de la misión.
- ⚠️ Fusión con la v2.4.2 (ERROR 002): si esa corrección llega
  después, su diff (solo secciones `retry`/`retry_due`) se aplica
  sobre este `index.ts` v2.5; la v2.5 no toca esas secciones.
