# GYSTE — Instrucciones exactas de instalación (Misión Definitiva de Llamadas, r107)

Para ChatGPT. Base: acumulativa r105 (`a94d20e`). Este paquete se
integra con el orden de despliegue de la Misión 3
(`gyste-despliegue-push-v25/ORDEN_DESPLIEGUE_V25.md`) con DOS
sustituciones expresas:

- **Sustituye al paso 2.11** de su Etapa 2: NO ejecutar
  `gyste-mision1-push-llamadas/push-call-invites-v01.sql`; ejecutar
  en su lugar `gyste-call-invites-definitivo-v02.sql` de este
  paquete (crea la misma tabla si no existe y la redefine en su
  forma definitiva).
- **Sustituye al parche de cliente de la Misión 1** en su Etapa 4:
  NO aplicar `gyste-mision1-cliente.patch`; aplicar en su lugar
  `gyste-llamadas-definitivo.patch` de este paquete (lo contiene
  entero, adaptado a r106 y con el ciclo de invitaciones por RPC).
  El `sw.js` de la Misión 1 se aplica tal cual, sin cambios.

## Dependencias ya instaladas por ChatGPT (NO repetir)

- Las 9 migraciones base de notificaciones.
- Los permisos de las 7 funciones internas.
- Las columnas de confirmación de recepción (`push-receipts-v02`)
  y de prueba de posesión del dispositivo
  (`push-subscriptions-device-key-v01`).
- La función push viva y sus secretos (incluido
  `PUSH_RECEIPT_SECRET` cuando se despliegue la v2.5: ver el orden
  de la Misión 3, que no cambia).

La migración de este paquete declara sus propias dependencias y se
detiene sin cambios si falta la principal
(`gyste_private.can_contact(other_id uuid)`, bloque 0).

## Orden exacto

### Paso 1 — SQL (antes que cualquier cliente nuevo)

En el editor SQL de Supabase (proyecto `fmmsfyenevlordrupzdw`),
dentro de la Etapa 2 del orden de la Misión 3, en la posición del
antiguo 2.11 (después de 2.10, antes de 2.12):

1. Ejecutar `gyste-call-invites-definitivo-v02.sql` entero.
2. Resultado esperado: termina con el aviso
   `gyste-call-invites-definitivo-v02: verificación OK (kind
   admite call, 4 RPC, SELECT de ambas partes, sin escritura
   directa, índice anti-duplicados).`
   Si cualquier comprobación falla, el propio archivo levanta una
   excepción y lo dice: no seguir hasta resolverlo (el archivo es
   idempotente; corregida la causa, se vuelve a ejecutar entero).

### Paso 2 — Función push

Sin cambios respecto a la Misión 3: la v2.5+2.4.2 se despliega
desde la carpeta canónica `gyste-prioridades/push/gyste-push-v2/`
con `--no-verify-jwt`, en su Etapa 3. La función no necesita
ninguna modificación para las llamadas definitivas: su
`readCallInvite` consume exactamente lo que el RPC crea.

### Paso 3 — Cliente (sobre la rama acumulativa, en este orden)

1. Parche r106 (`gyste-audit-chatgpt-r105/gyste-calls-audit-r106.patch`
   + `gyste-call-blockwatch-v01.mjs`), si aún no está aplicado.
2. **Este parche**: `gyste-llamadas-definitivo.patch`.
   `git apply --check` debe pasar sobre el árbol r105+r106 (así se
   verificó al construirlo; el resultado es byte a byte el de los
   archivos corregidos de este paquete y la meta queda en
   `2026-12-09-r107-calls-definitive`).
3. `sw.js` de la Misión 1 (sustitución completa, como dice su
   orden).

### Paso 4 — Comprobaciones posteriores (antes del protocolo físico)

1. **Catálogo** (editor SQL):
   ```sql
   select proname from pg_proc
   where proname like 'gyste_call_invite_%';  -- 4 filas
   select policyname, cmd from pg_policies
   where tablename = 'gyste_call_invites';    -- solo SELECT
   ```
2. **Nacimiento de la invitación y del trabajo (la P2)**: con dos
   cuentas de prueba y la app nueva, A llama a B con GYSTE de B
   cerrado. Comprobar en la base: existe la fila en
   `gyste_notifications` (kind `call`), su fila en
   `gyste_call_invites` (`pending`, `expires_at` ≈ 45 s tras
   `created_at`, ambos con hora del servidor) **y** que el
   mecanismo habitual crea su trabajo de entrega y la función lo
   entrega (resultado por dispositivo en el delivery log). Si el
   trabajo NO nace para kind `call`, esa es la respuesta a la P2:
   hay que extender ese mecanismo al nuevo kind (es del lado del
   servidor, no de este paquete) y decirlo en la #15.
3. **Roles**: desde el SQL o la app — el emisor puede leer su
   invitación (`select` por `call_id` con su sesión devuelve la
   fila); un tercer usuario no la ve; un `insert` directo en
   `gyste_call_invites` con sesión de cliente es denegado.
4. Consola/red: sigue sin intentarse ninguna suscripción a
   `gyste-call:v1:<uid>` (error 005 de r106).

### Paso 5 — Protocolo físico

`PROTOCOLO_FISICO.md` entero, con dos teléfonos. Nada se declara
operativo sin publicarlo en la #15 paso a paso.

## Restauración completa

En este orden (cliente primero, para que ningún cliente nuevo
quede llamando a RPC que ya no existen):

1. **Cliente**: `git revert` del commit que aplique
   `gyste-llamadas-definitivo.patch` (y del de r106 si también se
   revierte; su propia reversión está en el informe de la
   auditoría). Restaurar el `sw.js` anterior desde la rama
   acumulativa si se había sustituido.
2. **SQL**: ejecutar
   `gyste-call-invites-definitivo-v02-rollback.sql`. Devuelve las
   invitaciones a su estado de la Misión 1 (políticas v01 y
   trigger v01), retira los 4 RPC y el índice anti-duplicados, e
   intenta retirar `'call'` de la restricción de kinds **solo si
   no quedan notificaciones de llamada** (si quedan, lo deja
   admitido y avisa: es inocuo sin el cliente nuevo).
3. **Función push y resto del SQL de push**: no se tocan (la
   restauración general del push es la de la Etapa 0 de la Misión
   3; la v2.5 es compatible con invitaciones en estado v01: su
   `readCallInvite` lee la misma tabla).
4. Tras restaurar: repetir los pasos 0 y 1 del protocolo de prueba
   del push y publicar en la #15 a qué estado se volvió.
