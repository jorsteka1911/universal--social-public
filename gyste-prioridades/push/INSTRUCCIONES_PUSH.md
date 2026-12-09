# GYSTE — Notificaciones push: Edge Function `gyste-push-v2`

Fecha: 2026-12-09. Para ChatGPT. Incidencias #14 y #15.
Estado: la función **no existe en el repositorio** (`main` r87 no tiene
`supabase/functions/`) y su despliegue nunca se verificó. Este paquete
la crea desde cero. No se toca `main` directamente sin revisión; se
trabaja en rama y se despliega con el comando de abajo.

## Archivos de este paquete

| Archivo | Qué es |
|---|---|
| `gyste-push-v2/index.ts` | La función completa (Deno/TypeScript, Web Push VAPID). |
| `gyste-push-v2/deno.json` | Dependencias fijadas (`@supabase/supabase-js@2`, `web-push@3.6.7`). |
| `push-subscriptions-v01.sql` | Tabla `gyste_push_subscriptions` + RLS. |

## 1. Qué hace la función

1. Recibe `POST` con `{ to_user_id, title, body, url?, tag?, icon? }` y el
   `Authorization: Bearer <token>` del remitente.
2. Comprueba el JWT (remitente autenticado) y que el remitente tiene una
   conversación previa con el destinatario en `gyste_messages` (o es él
   mismo, para pruebas). Si no la hay: **403 `not_allowed`**.
3. Lee las suscripciones del destinatario en `gyste_push_subscriptions`
   (clave de servicio).
4. Envía la notificación Web Push a cada suscripción. Si el servicio push
   responde **404 o 410** (suscripción expirada/revocada), **elimina esa
   fila** y lo informa.
5. Devuelve siempre JSON con el resultado por suscripción.

Errores claros que devuelve:

| Código | Cuándo | HTTP |
|---|---|---|
| `invalid_input` | Faltan `to_user_id`, `title` o `body`; título > 100 o cuerpo > 200; URL externa | 400 |
| `unauthenticated` | Sin token o token inválido/caducado | 401 |
| `not_allowed` | Remitente sin conversación previa con el destinatario | 403 |
| `no_subscription` | El destinatario no tiene ninguna suscripción registrada | 404 |
| `vapid_missing` | Faltan las claves VAPID en los secretos | 500 |
| `schema_mismatch` | La consulta a `gyste_messages` falla (columnas distintas) | 500 |
| `server_error` | Falta una variable de Supabase o falla la lectura de suscripciones | 500 |

## 2. Antes de desplegar: las claves VAPID

Las notificaciones Web Push necesitan un par de claves VAPID (pública y
privada). Generarlas una sola vez en el ordenador de trabajo:

```bash
npx web-push generate-vapid-keys
```

Anotar la salida. La **pública** va al cliente de GYSTE (la suscripción
Web Push ya la usa; confirmar que es la misma) y **ambas** van a los
secretos de la función. La privada **nunca** va al código del cliente
ni al repositorio.

## 3. Subir el código al repositorio

Copiar la carpeta a `supabase/functions/gyste-push-v2/` (con `index.ts` y
`deno.json`). Es la primera Edge Function versionada del proyecto; no
borrar ni mover nada existente.

## 4. Ejecutar la migración SQL

En el editor SQL de Supabase (proyecto `fmmsfyenevlordrupzdw`), ejecutar
`push-subscriptions-v01.sql`. Comprueba que la tabla existe y está vacía:

```sql
select count(*) from public.gyste_push_subscriptions;
```

**Importante — el cliente debe guardar la suscripción.** Cuando un
usuario acepta las notificaciones, el cliente de GYSTE debe insertar su
suscripción (endpoint, p256dh, auth) en esta tabla con su propio
`user_id`. Si el cliente ya guarda las suscripciones en otra tabla,
adaptar el nombre de la tabla y las columnas en `index.ts` en vez de
crear esta tabla, y anotarlo en la incidencia #15.

## 5. Desplegar

Desde la raíz del repositorio, con Supabase CLI y sesión iniciada:

```bash
supabase link --project-ref fmmsfyenevlordrupzdw
supabase secrets set VAPID_PUBLIC_KEY="..." VAPID_PRIVATE_KEY="..." VAPID_SUBJECT="mailto:soporte@gyste.app"
supabase functions deploy gyste-push-v2
```

**No usar `--no-verify-jwt`**: la función necesita el JWT para saber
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
- No incluye limitación de envíos por usuario (mejora posterior; anotar
  si se detecta abuso).
