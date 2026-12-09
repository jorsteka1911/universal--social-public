# GYSTE — Notificaciones push: Edge Function `gyste-push-v2`

Fecha: 2026-12-09 (v2.3). Para ChatGPT. Incidencias #14 y #15.
Estado: la función **YA existe y está ACTIVA en Supabase** (v1). El
cliente de GYSTE (index.html + sw.js) ya tiene un contrato con ella.
Este paquete es un **PARCHE MÍNIMO sobre la v2.2, no una reconstrucción**.
La v2.3 corrige lo que ChatGPT pidió tras revisar la v2.2 (ver
`REVISION_SEGURIDAD.md`, sección v2.3): los nombres reales del jsonb de
claves (publicKey/privateKey), la posible pérdida de notificaciones
ante fallos temporales tras reclamar el trabajo, y el abuso de
notificaciones de prueba. La v2.2 queda sustituida por la v2.3; la
v1.0 (c5f538d) sigue retirada.

## Archivos de este paquete

| Archivo | Qué es |
|---|---|
| `gyste-push-v2/index.ts` | La función v2.3 (Deno/TypeScript, Web Push VAPID). **Parche mínimo sobre la v2.2.** Entrega solo por trabajo (`action:"deliver"` + `job`, RPC `gyste_push_claim_v2` que devuelve el UUID de la notificación), lectura de `gyste_notifications` y del mensaje asociado, remitente real (`actor_id`), bloqueo bilateral (`gyste_blocks`, ambos sentidos), claves por RPC `gyste_push_keys_v2(proposed_public, proposed_private)` en null (publicKey/privateKey, camelCase), límite atómico fail closed, reintentos tras reclamar (sin pérdida), límite de registros de prueba, máximo 5 dispositivos, sin entrega libre, sin JWT en deliver (verify_jwt: false). |
| `gyste-push-v2/validators.ts` | Validadores puros (URL, UUID, endpoint, claves, payload, `gysteNoticeLabel`, `gysteNoticePreview` — misma lógica que el cliente — y `withRetry` para reintentar lecturas). |
| `gyste-push-v2/validators.test.ts` | Pruebas Deno de los validadores, con pruebas negativas. |
| `gyste-push-v2/deno.json` | Dependencias fijadas (`@supabase/supabase-js@2`, `web-push@3.6.7`). |
| `push-subscriptions-v02-migracion-compatible.sql` | Migración COMPATIBLE: añade device_id/preview si faltan, sin recrear la tabla ni tocar sus políticas. Sustituye a la v01 (no ejecutar la v01). |
| `push/push-rate-limit-v01.sql` | Función `gyste_push_rate_limit_check` (límite atómico en base de datos, fail closed) + tabla de contadores con RLS activado y permiso explícito a service_role. |
| `push/push-subscribe-rate-limit-v01.sql` | Función `gyste_push_subscribe_rate_limit_check` (límite de registros de prueba: 10/hora por usuario, fail closed) + tabla de contadores con RLS activado y permiso explícito a service_role. |
| `push-subscriptions-v01.sql` | Solo referencia histórica. NO ejecutar: crea la tabla desde cero con otro esquema. |

## 1. Qué hace la función (contrato de la función viva)

1. **GET sin cuerpo** → `{ publicKey }` (clave pública persistente, por RPC `gyste_push_keys_v2`).
2. **POST `{ action:"subscribe", deviceId, endpoint, p256dh, auth, preview }`** → upsert de la suscripción y aviso de prueba (kind "test"); responde `{ accepted:true, test:"sent" }` **solo si el aviso llegó**. Si el aviso rebota (404/410), borra la suscripción y responde `{ accepted:false, code:"subscription_expired" }`. Si falla de otra forma, `{ accepted:false, code:"test_failed" }` (la fila se conserva para reintentarlo; no se declara aceptado lo que no se confirmó). **Límites contra el abuso de pruebas:** máximo 10 registros por hora y usuario (RPC `gyste_push_subscribe_rate_limit_check`; si se alcanza, 429 `subscribe_rate_limited` y no se envía el aviso) y máximo 10 suscripciones por usuario (si el dispositivo es nuevo y ya hay 10, 400 `subscription_limit`).
3. **POST `{ action:"unsubscribe", deviceId }`** → borra la suscripción de ese dispositivo.
4. **POST `{ action:"deliver", job }` (SOLO esta forma de entrega)** → reclama el trabajo con RPC `gyste_push_claim_v2({job_token: job})`, que devuelve el **UUID de la notificación** (consume el trabajo una sola vez; caducidad de 10 minutos); lee la notificación (`gyste_notifications`: id, user_id, actor_id, kind, message, message_id, is_read, created_at) y el mensaje asociado (`gyste_messages` por message_id); comprueba el bloqueo bilateral y el límite atómico; entrega a un MÁXIMO de 5 dispositivos con el payload que espera sw.js: `{ uid, deviceId, kind, title, body, noticeId }`. `title` = "{nombre del actor} {message}" (como el cliente); `body` = vista previa del mensaje (como el cliente), **solo si** los participantes coinciden (sender_id === actor_id y recipient_id === user_id) **y** la suscripción tiene preview=true. Si no, title/body NO se envían. El `kind` es el real de la notificación; `noticeId` es el id de la notificación. **Sin pérdida ante fallos temporales:** las claves se leen ANTES de reclamar (si fallan, el trabajo no se consume); tras reclamar, las lecturas (notificación, bloqueo, suscripciones) se reintentan 3 veces (500 ms / 1 s / 2 s, dentro de la ventana de 10 minutos) y cada envío se reintenta si falla de forma temporal. El RPC de límite NO se reintenta (incrementa el contador). Si todo falla, se registra el id de la notificación y el trabajo y se devuelve un 500 claro (no una pérdida silenciosa).
5. **La entrega libre con title/body/to_user_id NO existe** y se rechaza con 400 `invalid_input`.
6. **Autorización:** la entrega NO exige JWT: su autorización es el propio trabajo (el UUID de `job`, reclamado por RPC). Subscribe/unsubscribe SÍ exigen el JWT del llamante (contrato del cliente).

Controles de seguridad de la entrega (todos fail closed: si fallan, NO se envía):
- **Bloqueo bilateral:** tabla `public.gyste_blocks` (PK blocker_id/blocked_id, índice inverso). Se comprueban ambos sentidos con service role; se deniega (403 `blocked`) si cualquiera devuelve error o fila. La conversación previa NO basta.
- **Remitente real:** `actor_id` de la notificación. Nunca se sustituye por el llamante. El mensaje asociado se verifica (sus participantes deben ser actor y destinatario); si no coinciden, no se envía contenido.
- **Límite atómico:** RPC `gyste_push_rate_limit_check` (30/hora por remitente, ver `push-rate-limit-v01.sql`). Si el RPC falla, 500 `rate_limit_unavailable` y no se envía nada. Solo si hay remitente real.
- **Claves VAPID persistentes** por RPC `gyste_push_keys_v2(proposed_public, proposed_private)` con ambos en null (no se propone nada nuevo: se conservan las existentes).
- **Límite de registros (pruebas):** 10/hora por usuario (RPC `gyste_push_subscribe_rate_limit_check`) y máximo 10 suscripciones por usuario. Protege contra el abuso de notificaciones de prueba.
- **Dispositivos:** máximo 5, ordenados por `updated_at` descendente, solo con `device_id` no nulo. Antes de enviar, se re-validan el endpoint y las claves de cada suscripción; las inválidas no se envían.
- **verify_jwt: false** (confirmado). La función verifica el JWT ella misma para subscribe/unsubscribe; la entrega se autoriza por el trabajo.
- La respuesta nunca incluye endpoints ni errores de proveedores.

Errores claros que devuelve:

| Código | Cuándo | HTTP |
|---|---|---|
| `invalid_input` | Acción desconocida; entrega libre; `job` o deviceId no UUID; endpoint o claves con formato incorrecto | 400 |
| `subscription_limit` | El usuario ya tiene 10 dispositivos registrados y el dispositivo es nuevo | 400 |
| `unauthenticated` | Sin token o token inválido/caducado (solo subscribe/unsubscribe) | 401 |
| `blocked` | Bloqueo bilateral entre remitente y destinatario | 403 |
| `no_subscription` | El destinatario no tiene ninguna suscripción registrada | 404 |
| `invalid_job` | El trabajo (`job`) no existe o ya fue reclamado | 404 |
| `subscription_expired` | El aviso de prueba rebotó (404/410) | 200 (accepted:false) |
| `test_failed` | El aviso de prueba no llegó (otro fallo) | 200 (accepted:false) |
| `rate_limited` | Más de 30 entregas por hora del mismo remitente | 429 |
| `subscribe_rate_limited` | Más de 10 registros por hora del mismo usuario | 429 |
| `vapid_missing` | El RPC de claves no devuelve claves | 500 |
| `schema_mismatch` | La notificación reclamada no existe o no trae los campos esperados | 500 |
| `rate_limit_unavailable` | El RPC de límite falló (fail closed, no se envió nada) | 500 |
| `subscribe_rate_limit_unavailable` | El RPC de límite de registros falló (fail closed, no se envió el aviso) | 500 |
| `server_error` | Falta una variable de Supabase o falla la lectura de suscripciones | 500 |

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

(La lógica de los validadores se verificó en node: **10/10 grupos de
pruebas**, mismo archivo validators.ts — incluidas `gysteNoticeLabel`,
`gysteNoticePreview` (misma lógica que el cliente) y `withRetry`
(reintenta los fallos temporales y lanza el último error si todo
falla). El envoltorio Deno.test no se ejecutó en el entorno de Muse
por no haber Deno.)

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

**El cliente ya guarda la suscripción** llamando a la función con
action "subscribe" (deviceId, endpoint, p256dh, auth, preview). No hay
que cambiar el cliente: la v2.3 acepta exactamente esa llamada.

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

## 9. Recuperación de la versión anterior (rollback)

Si la v2.3 falla en producción, se vuelve a la versión anterior sin
perder datos ni suscripciones:

1. **Código:** la v2.2 está en la rama `muse/gyste-prioridades-20261209`
   (commit `c61662a`) y la v2.1 en la misma rama (commit `d646968`).
   Para volver a la v2.2: `git checkout c61662a -- gyste-prioridades/push/gyste-push-v2/`
   y desplegar de nuevo (`supabase functions deploy gyste-push-v2 --no-verify-jwt`).
   Para volver a la v2.1: lo mismo con `d646968`.
2. **SQL:** las migraciones de la v2.3 son **aditivas** (tablas y
   funciones nuevas, sin borrar ni modificar datos existentes). No hace
   falta revertirlas: la v2.2 y la v2.1 simplemente no las usan (la
   v2.1 no llama al RPC de límite de registros). No borrar las tablas
   `gyste_push_rate_limits` ni `gyste_push_subscribe_rate_limits`.
3. **Suscripciones y claves:** no se tocan. Las suscripciones
   registradas y las claves VAPID persistentes son las mismas en todas
   las versiones; el rollback no las cambia ni las borra.
4. **Verificación tras el rollback:** repetir el paso 0 y el paso 1 del
   protocolo (§6) y publicar en la #15 la versión a la que se volvió y
   el resultado.
