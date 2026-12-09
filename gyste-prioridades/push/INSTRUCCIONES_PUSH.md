# GYSTE — Notificaciones push: Edge Function `gyste-push-v2`

Fecha: 2026-12-09 (v2.0). Para ChatGPT. Incidencias #14 y #15.
Estado: la función **YA existe y está ACTIVA en Supabase** (v1). El
cliente de GYSTE (index.html + sw.js) ya tiene un contrato con ella.
Este paquete NO la sustituye: **la adapta** (v2.0) conservando ese
contrato. La v1.0 de Muse (commit c5f538d) rompía el contrato y se
retira: no desplegarla. Ver `REVISION_SEGURIDAD.md` para el detalle.

## Archivos de este paquete

| Archivo | Qué es |
|---|---|
| `gyste-push-v2/index.ts` | La función v2.0 (Deno/TypeScript, Web Push VAPID). Adapta la v1. |
| `gyste-push-v2/validators.ts` | Validadores puros (URL, UUID, endpoint, claves, payload). |
| `gyste-push-v2/validators.test.ts` | Pruebas Deno de los validadores, con pruebas negativas. |
| `gyste-push-v2/deno.json` | Dependencias fijadas (`@supabase/supabase-js@2`, `web-push@3.6.7`). |
| `push-subscriptions-v02-migracion-compatible.sql` | Migración COMPATIBLE: añade device_id/preview si faltan, sin recrear la tabla ni tocar sus políticas. Sustituye a la v01 (no ejecutar la v01). |
| `push-subscriptions-v01.sql` | Solo referencia histórica. NO ejecutar: crea la tabla desde cero con otro esquema. |

## 1. Qué hace la función (contrato v1 conservado)

1. **GET sin cuerpo** → `{ publicKey }` (la clave pública VAPID).
2. **POST `{ action:"subscribe", deviceId, endpoint, p256dh, auth, preview }`** → guarda/actualiza la suscripción y envía un aviso de prueba (kind "test"); responde `{ accepted:true, test:"sent"|"failed" }`. Si el aviso rebota (404/410), borra la suscripción y responde `{ accepted:false, code:"subscription_expired" }`.
3. **POST `{ action:"unsubscribe", deviceId }`** → borra la suscripción de ese dispositivo.
4. **POST `{ to_user_id, title, body, url?, icon? }` (entrega)** → comprueba el JWT, la conversación previa en `gyste_messages` (SIEMPRE activa, sin bypass), el límite de envíos (30/hora por remitente), lee las suscripciones del destinatario y envía a cada una el payload que espera sw.js: `{ uid, deviceId, kind, title, body, noticeId }`. Si la suscripción tiene preview=false, title/body NO se envían (el SW muestra el texto genérico). Si el servicio push responde 404/410, elimina esa fila.

Errores claros que devuelve:

| Código | Cuándo | HTTP |
|---|---|---|
| `invalid_input` | Faltan campos; UUID inválido; endpoint o claves con formato incorrecto; URL/icono externo | 400 |
| `unauthenticated` | Sin token o token inválido/caducado | 401 |
| `not_allowed` | Remitente sin conversación previa con el destinatario | 403 |
| `no_subscription` | El destinatario no tiene ninguna suscripción registrada | 404 |
| `subscription_expired` | El aviso de prueba rebotó (404/410) | 200 (accepted:false) |
| `rate_limited` | Más de 30 entregas por hora del mismo remitente | 429 |
| `vapid_missing` | Faltan las claves VAPID en los secretos | 500 |
| `schema_mismatch` | La consulta a `gyste_messages` falla (columnas distintas) | 500 |
| `server_error` | Falta una variable de Supabase o falla la lectura de suscripciones | 500 |

## 2. Antes de desplegar: las claves VAPID EXISTENTES

**NO generar claves nuevas.** Las suscripciones ya registradas se
crearon con la clave pública de la v1. Si se ponen claves nuevas, esas
suscripciones dejarán de funcionar y todos los usuarios tendrán que
volver a aceptar las notificaciones. Poner en los secretos de la función
las claves VAPID que ya usa la v1 desplegada (las mismas que usa el
cliente para suscribirse). La privada **nunca** va al código del cliente
ni al repositorio.

## 3. Subir el código al repositorio

Copiar la carpeta a `supabase/functions/gyste-push-v2/` (con `index.ts`,
`validators.ts`, `validators.test.ts` y `deno.json`). Sustituye el
código de la v1; no borrar ni mover nada existente. Ejecutar las pruebas
de los validadores antes de desplegar:

```bash
deno test --allow-none supabase/functions/gyste-push-v2/validators.test.ts
```

(La lógica de los validadores se verificó en node: 7/7 grupos de
pruebas, mismo archivo validators.ts. El envoltorio Deno.test no se
ejecutó en el entorno de Muse por no haber Deno.)

## 4. Ejecutar la migración SQL COMPATIBLE (v02, no la v01)

En el editor SQL de Supabase (proyecto `fmmsfyenevlordrupzdw`), ejecutar
`push-subscriptions-v02-migracion-compatible.sql`. Primero confirmar el
esquema real (la consulta está en la cabecera del archivo). La v02 solo
añade las columnas que falten (device_id, preview, etc.) y crea el
índice único (user_id, device_id) y la tabla de límite de envíos. **No
recrea la tabla ni toca sus políticas RLS.** No ejecutar la v01.

**El cliente ya guarda la suscripción** llamando a la función con
action "subscribe" (deviceId, endpoint, p256dh, auth, preview). No hay
que cambiar el cliente: la v2.0 acepta exactamente esa llamada.

## 5. Desplegar

Desde la raíz del repositorio, con Supabase CLI y sesión iniciada:

```bash
supabase link --project-ref fmmsfyenevlordrupzdw
supabase secrets set VAPID_PUBLIC_KEY="..." VAPID_PRIVATE_KEY="..." VAPID_SUBJECT="mailto:soporte@gyste.app" PUSH_RATE_LIMIT_PER_HOUR="30"
supabase functions deploy gyste-push-v2
```

**Las claves VAPID son las EXISTENTES de la v1, no unas nuevas** (ver
§2). **No usar `--no-verify-jwt`**: la función necesita el JWT para saber
quién es el remitente. El despliegue normal verifica el token antes de
ejecutar la función.

Confirmar en el panel de Supabase → Edge Functions que `gyste-push-v2`
aparece como desplegada y anotar su versión.

## 6. Protocolo de prueba con dos cuentas (A y B)

Pre-requisitos: la función desplegada, la tabla creada, y las dos
cuentas con sesión iniciada en dos teléfonos Android (o un teléfono y
Chrome en ordenador). Anotar fecha, versión desplegada y cuentas.

### Paso 0 — Registrar las suscripciones
1. Con B, abrir GYSTE, aceptar el permiso de notificaciones y comprobar
   que la suscripción se guarda (en Supabase, `gyste_push_subscriptions`
   debe tener una fila con el `user_id` de B).
2. Repetir con A (A también necesita su suscripción para la prueba inversa).
3. **Criterio:** hay una fila por dispositivo. Si no hay filas, el fallo
   está en el cliente (permiso/service worker), no en la función.

### Paso 1 — Mensaje con la app de B cerrada (la prueba clave)
1. Cerrar por completo la app de GYSTE en el teléfono de B (no en segundo
   plano: cerrada).
2. Con A, enviar un mensaje a B dentro de GYSTE.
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
1. Con A, llamar a la función para un usuario sin suscripciones (o borrar
   temporalmente la fila de B y repetir el paso 1).
2. **Criterio:** la función responde **404 `no_subscription`** con el
   mensaje claro, y la app no se rompe ni muestra un error genérico.

### Paso 5 — Suscripción expirada (error claro y limpieza)
1. Si alguna suscripción devuelve 404/410, la función la elimina.
2. **Criterio:** la fila desaparece de `gyste_push_subscriptions` y la
   respuesta incluye `"status": "expired"` y `"expired_removed": 1`. La
   siguiente vez, B debe volver a aceptar las notificaciones para
   registrarse de nuevo.

### Paso 6 — Separar fallos: prueba local y aviso del servidor
1. Hacer la prueba local de notificaciones de la app (la que ya existe en
   el cliente) y el aviso de prueba del servidor, por separado.
2. **Criterio:** si la prueba local funciona y la del servidor no, el
   fallo es de la función o de las claves VAPID; si la local tampoco
   funciona, el fallo es del permiso o del service worker del teléfono.

## 7. Qué publicar en la incidencia #15

- Commit con `supabase/functions/gyste-push-v2/` y la migración.
- Versión desplegada de la función (panel de Supabase).
- Resultado de cada paso del protocolo (fecha, cuentas, qué llegó y qué no).
- Si algún paso falla: los registros de la función y el código de error
  devuelto, no una descripción vaga.

## 8. Lo que NO hace esta función

- No envía notificaciones a usuarios sin suscripción registrada.
- No guarda la clave privada VAPID en el cliente ni en el repositorio.
- No sustituye el aviso de prueba local del cliente.
- No genera claves VAPID nuevas (usa las existentes de la v1).
- El límite de envíos es 30/hora por remitente (tabla
  gyste_push_rate_limits); si se necesita otro valor, cambiar
  PUSH_RATE_LIMIT_PER_HOUR, no quitar el límite.
