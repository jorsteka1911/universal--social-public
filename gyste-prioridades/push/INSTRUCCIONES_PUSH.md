# GYSTE — Notificaciones push: Edge Function `gyste-push-v2`

Fecha: 2026-12-09 (v2.4). Para ChatGPT. Incidencias #14 y #15.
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

**ATENCIÓN — rollback corregido (§9):** la v2.1 (d646968) y la v2.2
(c61662a) **NUNCA se desplegaron** en Supabase, así que NO son destino
válido de rollback. El rollback real es redesplegar la v1 VIVA, cuyo
código no está en el repo: **respalda ese código ANTES de desplegar la
v2.4** (`supabase functions download gyste-push-v2` o el botón
Download del panel).

## Archivos de este paquete

| Archivo | Qué es |
|---|---|
| `gyste-push-v2/index.ts` | La función v2.4 (Deno/TypeScript, Web Push VAPID). **Parche mínimo sobre la v2.3.** Entrega solo por trabajo (`action:"deliver"` + `job`, RPC `gyste_push_claim_v2` que devuelve el UUID de la notificación), lectura de `gyste_notifications` y del mensaje asociado, remitente real (`actor_id`), bloqueo bilateral (`gyste_blocks`, ambos sentidos), claves por RPC `gyste_push_keys_v2(proposed_public, proposed_private)` en null (publicKey/privateKey, camelCase), límite atómico fail closed, reintentos tras reclamar (sin pérdida), límite de registros de prueba, máximo 5 dispositivos, sin entrega libre, sin JWT en deliver (verify_jwt: false). **Nuevo en v2.4:** registro duradero del trabajo reclamado (`gyste_push_failed_deliveries`) y acción `retry` para re-impulsarlo; idempotencia por (notification_id, device_id) (`gyste_push_delivery_log` + RPC `gyste_push_try_claim_send`); respuesta por dispositivo (`accepted` / `expired` / `failed` / `skipped_duplicate` + motivo); registro atómico de suscripciones (RPC `gyste_push_subscribe_upsert`); acción `receipt` para confirmar la recepción real en el teléfono (`gyste_push_receipts`). |
| `gyste-push-v2/validators.ts` | Validadores puros (URL, UUID, endpoint, claves, payload, `gysteNoticeLabel`, `gysteNoticePreview` — misma lógica que el cliente — y `withRetry` para reintentar lecturas). **Nuevo en v2.4:** `summarizeDeliveryResults`, `isAlreadySent`, `failureKind`, `retryDelayMs`, `isValidReceipt`, `MAX_DELIVERY_ATTEMPTS`. |
| `gyste-push-v2/validators.test.ts` | Pruebas Deno de los validadores, con pruebas negativas. **Nuevo en v2.4:** 7 grupos (resumen por dispositivo, idempotencia, terminal frente a reintentable, retroceso, receipt, máximo de intentos). |
| `sql-v24-checks.test.mjs` | Pruebas Node (`node --test`) que comprueban estructuralmente los 4 SQL nuevos de la v2.4 (tablas, restricciones únicas, RLS, permisos, bloqueo atómico). No ejecutan Postgres: eso solo se verifica en Supabase. |
| `gyste-push-v2/deno.json` | Dependencias fijadas (`@supabase/supabase-js@2`, `web-push@3.6.7`). |
| `push-subscriptions-v02-migracion-compatible.sql` | Migración COMPATIBLE: añade device_id/preview si faltan, sin recrear la tabla ni tocar sus políticas. Sustituye a la v01 (no ejecutar la v01). |
| `push/push-rate-limit-v01.sql` | Función `gyste_push_rate_limit_check` (límite atómico en base de datos, fail closed) + tabla de contadores con RLS activado y permiso explícito a service_role. |
| `push/push-subscribe-rate-limit-v01.sql` | Función `gyste_push_subscribe_rate_limit_check` (límite de registros de prueba: 10/hora por usuario, fail closed) + tabla de contadores con RLS activado y permiso explícito a service_role. |
| `push/push-failed-deliveries-v01.sql` | **Nuevo en v2.4:** tabla `gyste_push_failed_deliveries` (trabajos reclamados para re-impulsarlos) con RLS y permiso solo a service_role. |
| `push/push-delivery-log-v01.sql` | **Nuevo en v2.4:** tabla `gyste_push_delivery_log` + RPC `gyste_push_try_claim_send` (idempotencia atómica por notification_id + device_id) con RLS y permiso solo a service_role. |
| `push/push-subscribe-atomic-v01.sql` | **Nuevo en v2.4:** RPC `gyste_push_subscribe_upsert` (registro atómico de suscripciones con límite, bloqueo por usuario) con permiso solo a service_role. Depende del índice único (user_id, device_id) de la migración v02. |
| `push/push-receipts-v01.sql` | **Nuevo en v2.4:** tabla `gyste_push_receipts` (confirmación de recepción real en el teléfono) con RLS y permiso solo a service_role. |
| `push-subscriptions-v01.sql` | Solo referencia histórica. NO ejecutar: crea la tabla desde cero con otro esquema. |

## 1. Qué hace la función (contrato de la función viva)

1. **GET sin cuerpo** → `{ publicKey }` (clave pública persistente, por RPC `gyste_push_keys_v2`).
2. **POST `{ action:"subscribe", deviceId, endpoint, p256dh, auth, preview }`** → upsert de la suscripción y aviso de prueba (kind "test"); responde `{ accepted:true, test:"sent" }` **solo si el aviso llegó**. Si el aviso rebota (404/410), borra la suscripción y responde `{ accepted:false, code:"subscription_expired" }`. Si falla de otra forma, `{ accepted:false, code:"test_failed" }` (la fila se conserva para reintentarlo; no se declara aceptado lo que no se confirmó). **Límites contra el abuso de pruebas:** máximo 10 registros por hora y usuario (RPC `gyste_push_subscribe_rate_limit_check`; si se alcanza, 429 `subscribe_rate_limited` y no se envía el aviso) y máximo 10 suscripciones por usuario (si el dispositivo es nuevo y ya hay 10, 400 `subscription_limit`).
3. **POST `{ action:"unsubscribe", deviceId }`** → borra la suscripción de ese dispositivo.
4. **POST `{ action:"deliver", job }` (SOLO esta forma de entrega)** → reclama el trabajo con RPC `gyste_push_claim_v2({job_token: job})`, que devuelve el **UUID de la notificación** (consume el trabajo una sola vez; caducidad de 10 minutos); **registra el trabajo reclamado en `gyste_push_failed_deliveries` antes de los pasos arriesgados** (job + notification_id, y después el contenido calculado); lee la notificación (`gyste_notifications`: id, user_id, actor_id, kind, message, message_id, is_read, created_at) y el mensaje asociado (`gyste_messages` por message_id); comprueba el bloqueo bilateral y el límite atómico; entrega a un MÁXIMO de 5 dispositivos con el payload que espera sw.js: `{ uid, deviceId, kind, title, body, noticeId }`. `title` = "{nombre del actor} {message}" (como el cliente); `body` = vista previa del mensaje (como el cliente), **solo si** los participantes coinciden (sender_id === actor_id y recipient_id === user_id) **y** la suscripción tiene preview=true. Si no, title/body NO se envían. El `kind` es el real de la notificación; `noticeId` es el id de la notificación. **Antes de enviar a cada dispositivo, reclama el envío en `gyste_push_delivery_log`: si ese dispositivo ya aceptó esta notificación, no se vuelve a enviar** (`skipped_duplicate`). **Sin pérdida ante fallos temporales:** las claves se leen ANTES de reclamar (si fallan, el trabajo no se consume); tras reclamar, las lecturas (notificación, bloqueo, suscripciones) se reintentan 3 veces (500 ms / 1 s / 2 s, dentro de la ventana de 10 minutos) y cada envío se reintenta si falla de forma temporal. El RPC de límite NO se reintenta (incrementa el contador). **Si todo falla, el trabajo queda registrado** en `gyste_push_failed_deliveries` (estado `pending`, con el contenido y el próximo reintento) y la respuesta 500 indica `retryable:true` y el `job` para re-impulsarlo: ya no se pierde (en la v2.3 solo quedaba en los registros de la función). **Respuesta por dispositivo:** `{ ok, sent, accepted_by_provider, failed, expired_removed, skipped_duplicates, subscriptions_total, retryable, results[] }`, donde cada elemento de `results[]` es `{ device_id, subscription_id, status, reason, provider_accepted? }` con `status` en `accepted` (el **proveedor** aceptó el push, no "recibido en el teléfono"), `expired`, `failed` o `skipped_duplicate`. `sent` se conserva por compatibilidad con la v2.3 (mismo número que `accepted_by_provider`).
5. **POST `{ action:"retry", job }` (sin JWT: la autorización es el propio trabajo, como en deliver)** → re-impulsa una entrega fallida registrada en `gyste_push_failed_deliveries` con estado `pending`. **NO vuelve a reclamar el trabajo** (ya está consumido): usa el contenido guardado (o relee la notificación si no se guardó) y repite el mismo camino que deliver (límite, bloqueo, suscripciones, envío con idempotencia). Máximo **5 intentos por trabajo** (1 inicial + 4 re-impulsos); después, la fila pasa a `dead` y ya no se re-impulsa. Si no hay ninguna entrega pendiente para ese trabajo, **404 `nothing_to_retry`**. El re-impulso programado (cron) es decisión de despliegue de ChatGPT (ver §10): la función no ejecuta ningún cron por sí misma.
6. **POST `{ action:"receipt", noticeId, deviceId }` (con JWT del llamante)** → registra que el teléfono **RECIBIÓ** el push (confirmación del service worker). La notificación debe pertenecer al llamante; si no, 404 `not_found` sin revelar el motivo. Es telemetría best-effort: si falla (sin token, sin red, migración sin ejecutar), la entrega NO se ve afectada. **HONESTIDAD: el servidor solo puede confirmar que el proveedor aceptó el push (`accepted` en la respuesta de deliver). La recepción real en el teléfono solo la sabe el cliente**: el SW tiene que llamar a esta acción cuando recibe el push (ver §6 paso 14 y el fragmento para sw.js). Ese cambio en sw.js es un paso APARTE, para ChatGPT.
7. **La entrega libre con title/body/to_user_id NO existe** y se rechaza con 400 `invalid_input`.
8. **Autorización:** la entrega y el re-impulso NO exigen JWT: su autorización es el propio trabajo (el UUID de `job`, reclamado por RPC en deliver y ya consumido en retry). Subscribe/unsubscribe/receipt SÍ exigen el JWT del llamante (contrato del cliente).

Controles de seguridad de la entrega (todos fail closed: si fallan, NO se envía):
- **Bloqueo bilateral:** tabla `public.gyste_blocks` (PK blocker_id/blocked_id, índice inverso). Se comprueban ambos sentidos con service role; se deniega (403 `blocked`) si cualquiera devuelve error o fila. La conversación previa NO basta.
- **Remitente real:** `actor_id` de la notificación. Nunca se sustituye por el llamante. El mensaje asociado se verifica (sus participantes deben ser actor y destinatario); si no coinciden, no se envía contenido.
- **Límite atómico:** RPC `gyste_push_rate_limit_check` (30/hora por remitente, ver `push-rate-limit-v01.sql`). Si el RPC falla, 500 `rate_limit_unavailable` y no se envía nada. Solo si hay remitente real.
- **Claves VAPID persistentes** por RPC `gyste_push_keys_v2(proposed_public, proposed_private)` con ambos en null (no se propone nada nuevo: se conservan las existentes).
- **Límite de registros (pruebas):** 10/hora por usuario (RPC `gyste_push_subscribe_rate_limit_check`) y máximo 10 suscripciones por usuario (**RPC `gyste_push_subscribe_upsert`, atómico**: upsert + comprobación del límite en una sola transacción con bloqueo por usuario; dos peticiones simultáneas ya no pueden superar el límite). Protege contra el abuso de notificaciones de prueba.
- **Idempotencia:** RPC `gyste_push_try_claim_send` (tabla `gyste_push_delivery_log`, clave primaria notification_id + device_id). Si un dispositivo ya aceptó la notificación, el re-impulso no vuelve a enviarla (`skipped_duplicate`). Si el RPC falla, no se envía nada (fail closed).
- **Recuperación persistente:** tabla `gyste_push_failed_deliveries`. El trabajo reclamado se registra antes de los pasos arriesgados; si la entrega falla, queda `pending` (máximo 5 intentos, retroceso 1 min / 5 min / 15 min / 60 min) y se re-impulsa con action `retry`. Los fallos terminales (bloqueo, sin suscripción, contenido inválido, todos expirados, intentos agotados) pasan a `dead` y no se re-impulsan.
- **Receipts:** tabla `gyste_push_receipts`. La confirmación de recepción la envía el SW con el JWT del usuario y solo se registra si la notificación pertenece al llamante. Es telemetría best-effort y no afecta a la entrega.
- **Dispositivos:** máximo 5, ordenados por `updated_at` descendente, solo con `device_id` no nulo. Antes de enviar, se re-validan el endpoint y las claves de cada suscripción; las inválidas no se envían.
- **verify_jwt: false** (confirmado). La función verifica el JWT ella misma para subscribe/unsubscribe; la entrega se autoriza por el trabajo.
- La respuesta nunca incluye endpoints ni errores de proveedores.

Errores claros que devuelve:

| Código | Cuándo | HTTP |
|---|---|---|
| `invalid_input` | Acción desconocida; entrega libre; `job`, deviceId, noticeId no UUID; endpoint o claves con formato incorrecto | 400 |
| `subscription_limit` | El usuario ya tiene 10 dispositivos registrados y el dispositivo es nuevo | 400 |
| `unauthenticated` | Sin token o token inválido/caducado (solo subscribe/unsubscribe/receipt) | 401 |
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
| `server_error` | Falta una variable de Supabase o falla una lectura (suscripciones, trabajo registrado, receipt) | 500 |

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

(La lógica de los validadores se verificó en node: **21/21 grupos de
pruebas**, mismo archivo validators.ts — incluidas `gysteNoticeLabel`,
`gysteNoticePreview` (misma lógica que el cliente), `withRetry`
(reintenta los fallos temporales y lanza el último error si todo
falla) y las 7 nuevas de la v2.4: resumen por dispositivo,
idempotencia, terminal frente a reintentable, retroceso, receipt y
máximo de intentos. El envoltorio Deno.test no se ejecutó en el entorno
de Muse por no haber Deno.)

Comprobar también los SQL nuevos (pruebas estáticas, sin Postgres):

```bash
node --test push/sql-v24-checks.test.mjs
```

(**5/5** en el entorno de Muse. Son comprobaciones estructurales del
texto SQL — tablas, restricciones únicas, RLS, permisos, bloqueo
atómico —, no una ejecución: el SQL solo se verifica ejecutándolo en
Supabase, donde cada archivo incluye su propia comprobación rápida con
UUID de prueba y limpieza.)

## 4. Ejecutar las migraciones SQL (v02 + límite)

En el editor SQL de Supabase (proyecto `fmmsfyenevlordrupzdw`), ejecutar
en este orden:
1. `push-subscriptions-v02-migracion-compatible.sql` (primero confirmar
   el esquema real con la consulta de su cabecera; solo añade las
   columnas que falten y el índice único; no recrea la tabla ni toca
   sus políticas RLS; incluye pre-comprobación de duplicados).
2. `push/push-rate-limit-v01.sql` (función atómica de límite + tabla de
   contadores; incluye su propia comprobación rápida).
3. `push/push-subscribe-rate-limit-v01.sql` (función atómica de límite
   de registros + tabla de contadores; incluye su propia comprobación
   rápida y la limpieza de la fila de prueba).
4. `push/push-failed-deliveries-v01.sql` (**nuevo en v2.4:** tabla de
   trabajos fallidos; incluye su comprobación rápida y la limpieza de
   la fila de prueba). **Sin esta tabla, la entrega funciona como la
   v2.3 (sin recuperación persistente) y las respuestas 500 indicarán
   `retryable:false`.**
5. `push/push-delivery-log-v01.sql` (**nuevo en v2.4:** tabla de
   entregas + RPC `gyste_push_try_claim_send`; incluye su comprobación
   rápida y la limpieza de la fila de prueba). **Sin este RPC, la
   entrega NO envía nada** (fail closed, 500
   `delivery_log_unavailable`).
6. `push/push-subscribe-atomic-v01.sql` (**nuevo en v2.4:** RPC
   `gyste_push_subscribe_upsert`; incluye su comprobación rápida y la
   limpieza de las filas de prueba). **Sin este RPC, el registro de
   suscripciones NO funciona** (500 `server_error`). Depende del índice
   único (user_id, device_id) del paso 1 y de que la tabla tenga la
   columna `updated_at` (la v2.3 ya ordena por ella).
7. `push/push-receipts-v01.sql` (**nuevo en v2.4:** tabla de
   confirmaciones de recepción; incluye su comprobación rápida y la
   limpieza de la fila de prueba). **Sin esta tabla, el receipt devuelve
   500** (la entrega no se ve afectada: es solo telemetría).

**El cliente ya guarda la suscripción** llamando a la función con
action "subscribe" (deviceId, endpoint, p256dh, auth, preview). No hay
que cambiar el cliente para la v2.4: subscribe acepta exactamente esa
llamada. El cambio en sw.js para el receipt (paso 14) es aparte.

## 5. Desplegar

Desde la raíz del repositorio, con Supabase CLI y sesión iniciada:

```bash
supabase link --project-ref fmmsfyenevlordrupzdw
supabase secrets set VAPID_SUBJECT="mailto:soporte@gyste.app" PUSH_RATE_LIMIT_PER_HOUR="30" PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR="10" PUSH_MAX_SUBSCRIPTIONS_PER_USER="10"
supabase functions deploy gyste-push-v2 --no-verify-jwt
```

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

Pre-requisitos: la función desplegada (v2.3), las migraciones
ejecutadas, y las dos cuentas con sesión iniciada en dos teléfonos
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
- **No re-impulsa sola:** la función registra los trabajos fallidos y
  ofrece action `retry`, pero no ejecuta ningún cron. El re-impulso
  programado es decisión de despliegue de ChatGPT (ver §10).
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
3. **SQL:** las migraciones de la v2.4 son **aditivas** (tablas y
   funciones nuevas, sin borrar ni modificar datos existentes). No hace
   falta revertirlas: la v1 simplemente no las usa (no llama a los RPC
   nuevos ni lee las tablas nuevas). No borrar las tablas
   `gyste_push_rate_limits`, `gyste_push_subscribe_rate_limits`,
   `gyste_push_failed_deliveries`, `gyste_push_delivery_log` ni
   `gyste_push_receipts`: las filas `pending` de trabajos fallidos
   quedan ahí sin usarse (la v1 no tiene acción `retry`) y no afectan
   a la entrega.
4. **Suscripciones y claves:** no se tocan. Las suscripciones
   registradas y las claves VAPID persistentes son las mismas en todas
   las versiones; el rollback no las cambia ni las borra.
5. **Verificación tras el rollback:** repetir el paso 0 y el paso 1 del
   protocolo (§6) y publicar en la #15 la versión a la que se volvió y
   el resultado. Si la v1 no se respaldó antes de desplegar la v2.4,
   decirlo así en la #15: no hay rollback y la corrección debe hacerse
   hacia adelante (nueva versión), no hacia atrás.

## 10. Re-impulso programado (cron) — decisión de despliegue de ChatGPT

La función registra los trabajos fallidos y ofrece action `retry`,
pero **no ejecuta ningún cron por sí misma**: una Edge Function solo
corre cuando se la invoca. El re-impulso programado (que los trabajos
`pending` se re-impulse solos, sin que nadie llame a mano) es una
**decisión de despliegue de ChatGPT**, no parte de este paquete. No se
inventa aquí que exista ningún cron.

Lo que ChatGPT necesita para montarlo (si decide hacerlo):

1. **Listar los trabajos pendientes cuya hora de reintento ya llegó:**
   ```sql
   select job, notification_id, recipient_id, attempt_count, next_retry_at
     from public.gyste_push_failed_deliveries
    where status = 'pending'
      and (next_retry_at is null or next_retry_at <= now())
    order by next_retry_at nulls first, created_at
    limit 100;
   ```
2. **Por cada trabajo, llamar a la función sin JWT** (la autorización
   es el propio trabajo, como en deliver):
   ```bash
   curl -X POST https://fmmsfyenevlordrupzdw.supabase.co/functions/v1/gyste-push-v2 \
     -H "Content-Type: application/json" \
     -H "apikey: $SUPABASE_ANON_KEY" \
     -d '{"action":"retry","job":"<uuid del trabajo>"}'
   ```
3. **Frecuencia razonable:** cada 5–10 minutos basta (el retroceso
   entre intentos es de 1 min / 5 min / 15 min / 60 min; más frecuencia
   no acelera nada). A partir de 5 intentos la fila pasa a `dead` y ya
   no se re-impulsa, así que el cron no puede reintentarlo para siempre.
4. **Opciones de ejecución (a decidir por ChatGPT):** pg_cron + pg_net
   en Supabase, o un programador externo que llame a la función. Ni
   pg_cron ni pg_net se dan por activados aquí: confirmarlo antes de
   contar con ellos.
