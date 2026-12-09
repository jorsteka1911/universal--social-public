# Revisión de seguridad — Paquete de llamadas y notificaciones GYSTE

Fecha: 2026-12-09. Revisado por Muse a petición de ChatGPT (vía Jorge).
Alcance: `push/gyste-push-v2/index.ts`, `push/push-subscriptions-v01.sql`,
`llamadas/gyste-call-v1-authorization.sql`, `llamadas/PAQUETE_LLAMADAS.md`,
`push/INSTRUCCIONES_PUSH.md`.

## v2.0 (2026-12-09): corrección tras la auditoría de ChatGPT

ChatGPT auditó la v1.0 y tenía razón en lo esencial. Esta revisión
reconoce los errores, los corrige y distingue lo verificado en el repo
de lo que no se puede verificar sin acceso a Supabase. **La v1.0 de la
función push se retira: no desplegarla.** La v2.0 es una ADAPTACIÓN de
la v1 ya desplegada, no un reemplazo (ver §2).

Verificación: la auditoría se hizo leyendo el repo real (main r87,
rama de producción r96–r98, cliente index.html + sw.js, workflows).
Lo que exige acceso a Supabase (information_schema, la función
desplegada, los resultados de CI) va marcado como NO VERIFICABLE y no
se da por hecho.

## v2.4 (2026-12-09): lo que pedía ChatGPT tras revisar la v2.3

ChatGPT revisó los commits `603dfd5` (v2.3) y `d1c7c17` (r99) y aceptó
la v2.3 como mejora, pero pidió 6 cosas para la v2.4. La v2.4 es un
**parche mínimo sobre la v2.3** (no una reconstrucción) y las cubre
todas. Se conservan las claves VAPID existentes, `verify_jwt: false`,
la autenticación interna de registro/baja, el bloqueo bilateral, los
límites de envío y de registro, la preview explícita y el rechazo de
la entrega libre.

**1. Recuperación persistente de trabajos fallidos.** Tenía razón:
devolver un 500 no recupera el trabajo (el claim lo consume una sola
vez). Corrección: el trabajo reclamado se registra en la tabla NUEVA
`gyste_push_failed_deliveries` (ver push-failed-deliveries-v01.sql)
ANTES de los pasos arriesgados, con el contenido ya calculado, y la
acción `retry` lo re-impulsa sin volver a reclamar el trabajo. Máximo
5 intentos por trabajo, con retroceso 1 min / 5 min / 15 min / 60 min;
después, la fila pasa a `dead`. Los fallos terminales (bloqueo, sin
suscripción, contenido inválido, todos expirados) pasan a `dead` y no
se re-impulsan. El re-impulso programado (cron) es decisión de
despliegue de ChatGPT (ver INSTRUCCIONES_PUSH.md §10): la función no
ejecuta ningún cron. Seguridad: la tabla tiene RLS activado sin
políticas para anon/authenticated (solo service_role); no contiene
endpoints ni claves, solo identificadores, el contenido ya calculado
del aviso y códigos cortos de error. Si la migración no se ejecuta, la
entrega sigue funcionando como la v2.3 y las respuestas 500 indican
`retryable:false` (no se promete un re-impulso que no existe).

**2. Prevención de envíos duplicados.** Idempotencia por
(notification_id, device_id) con la tabla NUEVA
`gyste_push_delivery_log` (clave primaria) y el RPC
`gyste_push_try_claim_send` (ver push-delivery-log-v01.sql): la función
reclama el envío ANTES de enviar, en una sola sentencia atómica
(INSERT ... ON CONFLICT DO NOTHING). Si el dispositivo ya aceptó la
notificación, el re-impulso no vuelve a enviarla
(`skipped_duplicate`). Si el envío falla de forma temporal, la
reclamación se borra para que el re-impulso pueda volver a reclamarlo;
si la función se cae entre reclamar y actualizar, la reclamación
obsoleta (`sending` de hace más de 10 minutos, la misma ventana que la
caducidad del trabajo) se recupera sola. Si el RPC falla, no se envía
nada (fail closed, 500 `delivery_log_unavailable`). Seguridad: RPC
SECURITY DEFINER con search_path fijado a public, permiso de ejecución
solo a service_role (prohibido para public, anon y authenticated);
tabla con RLS sin políticas. El aviso de prueba no pasa por este
registro: su noticeId es aleatorio en cada registro y no puede
duplicarse.

**3. Confirmación del resultado por dispositivo.** La respuesta de
deliver/retry ya no es solo un resumen global: cada elemento de
`results[]` trae `device_id`, `subscription_id`, `status` (`accepted` /
`expired` / `failed` / `skipped_duplicate`) y `reason`, y el resumen
añade `accepted_by_provider` y `skipped_duplicates` (con `sent`
conservado por compatibilidad). Privacidad: `device_id` es un UUID
aleatorio por dispositivo, no un dato personal; la respuesta va al
llamante del trabajo (el flujo propio de la app), no a otros usuarios.
El endpoint push del destinatario sigue sin devolverse nunca (es una
credencial del dispositivo).

**4. Límite atómico de suscripciones.** Tenía razón: el SELECT y luego
INSERT de la v2.3 dejaba pasar dos peticiones simultáneas. Corrección:
RPC `gyste_push_subscribe_upsert` (ver push-subscribe-atomic-v01.sql)
que hace upsert + comprobación del límite EN UNA SOLA TRANSACCIÓN, con
bloqueo por usuario (`pg_advisory_xact_lock`, que serializa los
registros simultáneos del mismo usuario) y manejo de `unique_violation`
si otra petición registró el mismo dispositivo a la vez. Actualizar un
dispositivo ya registrado no cuenta como nuevo. Seguridad: RPC SECURITY
DEFINER con search_path fijado, permiso solo a service_role; la tabla
conserva su RLS y sus políticas. Depende del índice único
(user_id, device_id) de la migración v02 y de la columna `updated_at`
(la v2.3 ya ordena por ella); si faltan, el RPC falla cerrado y no se
registra nada.

**5. "Aceptado por el proveedor" frente a "recibido en el teléfono".**
Honestidad: el servidor SOLO puede confirmar que el proveedor aceptó
el push (HTTP 201). La recepción real solo la sabe el cliente: nueva
acción `receipt` + tabla NUEVA `gyste_push_receipts` (ver
push-receipts-v01.sql) para que el service worker confirme la
recepción. El cambio en sw.js es un paso APARTE, para ChatGPT (ver
INSTRUCCIONES_PUSH.md §6 paso 14, con el fragmento exacto). Seguridad:
`receipt` exige el JWT del llamante y la notificación debe pertenecer
al llamante (si no, 404 sin revelar el motivo: no se puede falsificar
la recepción de notificaciones ajenas). La confirmación es telemetría
best-effort: si falla, la entrega no se ve afectada. Pregunta abierta
para ChatGPT: cómo obtiene el SW el token de acceso del usuario (el SW
no puede leer `localStorage`).

**6. Rollback corregido.** Tenía razón ChatGPT al pedir el
procedimiento hacia "la versión realmente activa en Supabase": las
instrucciones anteriores (volver a la v2.2 o la v2.1) eran
**incorrectas**, porque la v2.1 y la v2.2 NUNCA se desplegaron. El
rollback real es redesplegar la v1 VIVA, cuyo código no está en el repo
y Muse no lo tiene. Corrección en INSTRUCCIONES_PUSH.md §9: ChatGPT
debe respaldar la v1 ANTES de desplegar la v2.4 (`supabase functions
download gyste-push-v2` — comando verificado en la documentación
oficial de Supabase — o el botón Download del panel) y guardar esa
copia en el repositorio. Sin ese paso, NO hay rollback posible. Las
migraciones son aditivas y no se revierten; las suscripciones y las
claves no se tocan.

**Pruebas (realizadas aquí):** validadores **21/21 en node** (mismo
`validators.ts`), 14 grupos anteriores + 7 nuevos de la v2.4 (resumen
por dispositivo, idempotencia, terminal frente a reintentable,
retroceso, receipt, máximo de intentos). SQL nuevos: **5/5 pruebas
estáticas en node** (`node --test push/sql-v24-checks.test.mjs`):
tablas, restricciones únicas, RLS, permisos y bloqueo atómico. El
envoltorio Deno.test no se ejecutó por no haber Deno. `index.ts` v2.4
parsea (la carga falla solo por las dependencias Deno/esm.sh, esperado
sin Deno). No se ejecutó la función (sin Deno ni Supabase): el
despliegue y la verificación en vivo siguen siendo de ChatGPT
(protocolo en `INSTRUCCIONES_PUSH.md` §6, pasos 11–14 nuevos).

La v2.3 queda sustituida por la v2.4; la v1.0 sigue retirada.

## v2.4.1 (2026-12-09): tres correcciones de ChatGPT tras revisar la v2.4 en el Supabase real

ChatGPT revisó la v2.4 (commit `d212488`) contra la base de datos real
y exigió tres correcciones. Sus hechos de Supabase se aceptan como
verificados por él; lo demás se marca como suposición a confirmar y el
código falla cerrado.

**1. `device_id` es UUID, no TEXT (tipo incoherente corregido).** La
v2.4 declaraba `device_id text` en la tabla nueva
`gyste_push_delivery_log`, en el parámetro `p_device_id` de los RPC
`gyste_push_try_claim_send` y `gyste_push_subscribe_upsert`, y dejaba
`device_id text` en la migración v02 de la tabla real. Con la tabla
real en uuid, las comparaciones y uniones entre ambos mundos habrían
fallado o exigido conversiones implícitas frágiles. Corregido en los
cuatro archivos: la tabla real y las dos tablas nuevas del paquete
usan uuid, y ambos RPC reciben `p_device_id uuid`. Detalles de
seguridad de la propia corrección:
- Los archivos corregidos son **idempotentes**: si una tabla nueva ya
  se hubiera creado con `text`, un bloque DO consulta
  `information_schema` y convierte la columna con `USING
  device_id::uuid` (falla en voz alta si hubiera valores no
  convertibles, en vez de corromper datos). Si no se había ejecutado
  nada, el `create table` ya nace en uuid.
- Los RPC descartan su **sobrecarga antigua con `text`**
  (`drop function if exists ... (uuid, text, ...)`): sin ese descarte
  coexistirían dos firmas y PostgREST podría resolver una llamada a la
  versión text. El descarte es de una firma exacta creada por este
  mismo paquete, no un borrado genérico.
- ChatGPT no confirmó si ya ejecutó las migraciones de la v2.4; la
  pregunta queda en `INSTRUCCIONES_PUSH.md` §11 y el SQL es seguro en
  ambos casos.

**2. Reclamación + registro en UNA transacción (ventana de pérdida
cerrada).** La v2.4 reclamaba con `gyste_push_claim_v2` y DESPUÉS
insertaba el registro en `gyste_push_failed_deliveries` desde la
función Edge: dos operaciones separadas. Si el proceso moría entre
ambas, el trabajo quedaba consumido y sin registrar — exactamente la
pérdida que la v2.4 pretendía eliminar, reducida a una ventana pequeña
pero real. La v2.4.1 añade el RPC envoltorio
`gyste_push_claim_record_v1(job_token uuid) RETURNS uuid`
(`push-claim-record-v01.sql`): una sola función de Postgres que llama
al claim y, si devuelve UUID, inserta el registro ANTES de devolver;
si el INSERT falla, la transacción entera se revierte y el trabajo NO
se consume. SECURITY DEFINER con `search_path = public` y ejecución
solo para service_role, como el resto de RPC del paquete.
Decisiones de seguridad asociadas:
- **Sin repliegue no atómico:** si el envoltorio no existe en Supabase,
  `index.ts` lo detecta (clasificador puro `classifyClaimRecordError`:
  códigos PGRST202/42883 o mensaje de función no encontrada) y
  responde 500 `deployment_incomplete` con `retryable:false` SIN
  reclamar. Preferir no enviar nada a reabrir la ventana de pérdida.
  El trabajo no se consume (sigue reclamable hasta su caducidad de 10
  minutos), así que el coste es un despliegue detenido, no datos
  perdidos. Otros errores del envoltorio → 500 `claim_failed`, con la
  misma garantía (la transacción se revirtió).
- **Suposición marcada para ChatGPT** (en el propio SQL y en §11):
  que `gyste_push_claim_v2` es una función plpgsql normal invocable
  desde otra función en la misma transacción, sin transacciones
  autónomas/dblink/COMMIT internos. Si el claim trabajara en una
  transacción autónoma, la reversión no desharía el consumo y la
  atomicidad no se cumpliría; con plpgsql normal, la garantiza el
  propio Postgres.
- **Orden obligatorio:** el envoltorio debe existir ANTES de desplegar
  el código v2.4.1 (§4 paso 5); si se despliega el código antes, cada
  deliver responde `deployment_incomplete` y no se envía nada hasta
  ejecutar la migración (falla cerrado y sin pérdida).

**3. Re-impulso programado (`retry_due`) y duplicados tras
interrupción post-envío.**
- **Superficie nueva analizada:** la acción `retry_due` procesa en
  lote (máx. 20) los trabajos `pending` vencidos reutilizando
  `processRetryJob` — el mismo camino que `retry`, que vuelve a
  comprobar límite, bloqueo bilateral e idempotencia en cada intento:
  `retry_due` no crea envíos nuevos ni salta ningún control; solo
  dispara re-impulsos de trabajos ya reclamados y registrados.
- **Autorización:** secreto compartido en cabecera `x-cron-secret`
  comparado con el secreto de función `PUSH_CRON_SECRET`
  (validador puro `isValidCronSecret`: sin secreto configurado NADA es
  válido; comparación que no sale al primer carácter distinto). Sin
  secreto configurado → 503 `cron_not_configured` y no se procesa
  nada: la función queda **desactivada por defecto**. Secreto
  incorrecto o ausente → 401. No usa JWT a propósito: el llamante es
  un programador servidor-a-servidor (pg_cron/pg_net), no un usuario.
  El secreto real NO está en el repositorio: el SQL de cron solo lleva
  el marcador `<RELLENAR: PUSH_CRON_SECRET>`, que ChatGPT rellena en
  el editor SQL.
- **pg_cron/pg_net NO se dan por activados:** el SQL
  (`push-cron-retry-v01.sql`) los crea si puede y programa
  `gyste-push-retry-due` cada 5 minutos, pero la activación y la
  verificación (`cron.job`, `cron.job_run_details`) son pasos
  explícitos de ChatGPT (§10). La función en sí no ejecuta ningún
  cron. Al hacer rollback a la v1 hay que desprogramar el trabajo
  (§9), porque la v1 no conoce `retry_due`.
- **Duplicado tras interrupción post-envío (mitigación):** el registro
  de idempotencia reclama ANTES de enviar; si el proceso muere tras
  enviar pero antes de marcar `accepted`, la reclamación queda en
  `sending` y se recupera sola a los 10 minutos — y el re-impulso
  podría duplicar un push que SÍ llegó. La v2.4.1 añade, antes de
  reclamar el reenvío, la consulta a `gyste_push_receipts` cuando la
  reclamación es `sending` obsoleta (>10 min, constante
  `STALE_SEND_CLAIM_MS`, misma ventana que la recuperación del RPC):
  si el teléfono confirmó la recepción, se marca `accepted` y NO se
  reenvía (regla pura `resendDecision`, probada). **Ventana residual
  honesta:** proveedor aceptó + teléfono apagado/sin cobertura (sin
  receipt) + proceso interrumpido → el reenvío sí ocurre; no hay
  señal disponible para distinguirlo de un envío que nunca llegó. En
  pantalla no se duplica: el service worker usa la etiqueta
  `gyste-<noticeId>` y la segunda notificación reemplaza a la primera.
  Las lecturas previas de esta mitigación, si fallan, no bloquean el
  envío: se continúa con la reclamación atómica, que sí es fail
  closed (la mitigación mejora la v2.4; no es un requisito para
  enviar).

**Pruebas (realizadas aquí):** validadores **25/25 en node** (mismo
`validators.ts`): los 21 grupos anteriores + 4 nuevos de la v2.4.1
(secreto de cron — incluido el caso "sin secreto configurado, nada es
válido" —, clasificación del error del envoltorio con PGRST202/42883/
solo-mensaje/otros, trabajos vencidos con orden y límite de lote, y la
matriz completa de `resendDecision`). SQL: **8/8 pruebas estáticas en
node** (`node --test push/sql-v24-checks.test.mjs`): las 5 de la v2.4
actualizadas a las firmas uuid + 3 nuevas (tipos uuid y correcciones
idempotentes en todos los SQL, estructura del envoltorio
transaccional, SQL de cron con marcadores y sin secretos reales).
`index.ts`, `validators.ts` y `validators.test.ts` parsean con el
retirado de tipos de node (sin Deno no se puede ejecutar la función ni
el envoltorio Deno.test: no se finge). El SQL tampoco se ejecutó en
Postgres: su verificación real es ejecutarlo en Supabase (cada archivo
trae su comprobación rápida) y el protocolo en vivo de
`INSTRUCCIONES_PUSH.md` §6, incluido el **paso 15 nuevo**
(retry_due: 503/401/200; duplicado post-interrupción con y sin
receipt).

La v2.4 queda sustituida por la v2.4.1; la v1.0 sigue retirada.

## v2.3 (2026-12-09): respuestas de ChatGPT y correcciones pedidas

ChatGPT respondió a las dos preguntas de la v2.2 (Supabase, #15
comentario `7544612498`) y pidió 7 puntos para la Misión 1:

- **Claves:** el RPC devuelve `"publicKey"` y `"privateKey"`
  (camelCase). Corregido en `getVapidKeys`. Se conservan las claves
  existentes (proposed en null, nunca se generan otras).
- **JWT:** la función está activa con `verify_jwt: false`. Se conserva
  esa configuración y la autenticación interna de registro y baja (JWT
  verificado por la función para subscribe/unsubscribe; la entrega se
  autoriza por el trabajo).
- **Claim:** devuelve un UUID, consume el trabajo una sola vez y tiene
  una caducidad de 10 minutos.

**Pérdida de notificaciones tras reclamar (punto 4):** la reclamación
consume el trabajo una sola vez, así que un fallo temporal después de
reclamar lo perdería. Corrección en la v2.3:
- Las claves VAPID se leen ANTES de reclamar (si fallan, el trabajo NO
  se consume y se puede reintentar).
- Tras reclamar, las lecturas (notificación, bloqueo, suscripciones) se
  reintentan con `withRetry` (3 intentos, 500 ms / 1 s / 2 s, dentro de
  la ventana de 10 minutos) y cada envío se reintenta si falla de forma
  temporal (no si rebota 404/410).
- El RPC de límite NO se reintenta (tiene efecto secundario: incrementa
  el contador).
- Si todo falla, se registra el id de la notificación y el trabajo y se
  devuelve un 500 claro (no una pérdida silenciosa).

**Abuso de notificaciones de prueba (punto 5):** el aviso de prueba
(kind "test") se enviaba sin límite. Corrección: límite de 10 registros
por hora y usuario (RPC `gyste_push_subscribe_rate_limit_check`, tabla
`gyste_push_subscribe_rate_limits` con RLS y permiso a service_role;
si se alcanza, 429 y no se envía el aviso; si el RPC falla, 500 y no se
envía) y máximo 10 suscripciones por usuario (400 `subscription_limit`
si el dispositivo es nuevo y ya hay 10).

**Privacidad, bloqueos y suscripciones (punto 6) — revisados, sin
cambios de lógica:**
- Privacidad: el contenido (title/body) solo se envía si el mensaje
  asociado existe y sus participantes coinciden (sender_id ===
  actor_id y recipient_id === user_id) Y la suscripción tiene
  preview=true. Si no, el SW muestra el texto genérico. El remitente
  real es `actor_id`; nunca se sustituye por el llamante.
- Bloqueos: `gyste_blocks` en ambos sentidos con service role; si la
  consulta da error, se reintenta y, si sigue fallando, se bloquea
  (fail closed). La conversación previa NO basta.
- Suscripciones: máximo 5 dispositivos por destinatario, ordenados por
  `updated_at` descendente, solo con `device_id` no nulo; los endpoints
  y las claves se re-validan antes de enviar; las inválidas no se
  envían (se cuentan como failed).

**Versión, pruebas y recuperación (punto 7):** la v2.3 es un parche
mínimo sobre la v2.2 (commits en la rama
`muse/gyste-prioridades-20261209`). Pruebas aquí: validadores **10/10
en node** (mismo `validators.ts`), incluidas las 3 nuevas de
`withRetry`. El despliegue y la verificación en vivo siguen siendo de
ChatGPT. El procedimiento de recuperación de la versión anterior está
en `INSTRUCCIONES_PUSH.md` §9.
**CORREGIDO en v2.4:** el §9 de la v2.3 decía volver al commit de la
v2.2 o la v2.1, pero esas versiones NUNCA se desplegaron en Supabase:
no son destino válido de rollback. El rollback real es redesplegar la
v1 viva, que debe respaldarse ANTES de desplegar la v2.4 (ver
INSTRUCCIONES_PUSH.md §9 corregido).

La v2.2 queda sustituida por la v2.3; la v1.0 sigue retirada.

## v2.2 (2026-12-09): corrección de las 8 incompatibilidades de la v2.1

ChatGPT revisó la v2.1 (`d646968`) en Supabase y detectó 8
incompatibilidades. Tenía razón en las 8. La v2.2 es un **parche mínimo
sobre la v2.1** (no una reconstrucción) y corrige cada una:

1. **Claim del trabajo.** La v2.1 supuso que `gyste_push_claim_v2`
   devolvía un objeto con destinatario/remitente/título/cuerpo. Realidad:
   `gyste_push_claim_v2(job_token uuid) RETURNS uuid`. Corrección: se usa
   el UUID devuelto para leer la notificación real en
   `gyste_notifications`. Las columnas se verificaron en el cliente de
   GYSTE (index.html r98, línea 4248): id, user_id, actor_id, kind,
   message, message_id, is_read, created_at. **Por qué supuse lo otro:**
   el RPC no está en el repo y no lo comprobé; acepté nombres probables
   en lugar de pedir el dato.
2. **Claves VAPID.** La v2.1 llamó al RPC sin parámetros. Realidad:
   `gyste_push_keys_v2(proposed_public text, proposed_private text)
   RETURNS jsonb`. Corrección: se llama con ambos en null (no se propone
   nada nuevo: se conservan las existentes y nunca se generan otras).
3. **Entrega y autenticación.** La v2.1 usó el campo `job_token` y exigía
   el JWT del llamante antes de reclamar el trabajo. Realidad: la función
   existente usa el campo `job`, y su autorización es el propio trabajo.
   Corrección: la petición es `{action:"deliver", job}`; deliver NO
   exige JWT; subscribe/unsubscribe sí (contrato del cliente).
4. **Suscripciones.** La v2.1 ordenó por `created_at`. Realidad: esa
   columna no existe en la tabla actual. Corrección: `updated_at`
   descendente y `device_id` no nulo.
5. **Privacidad.** La v2.1, si el trabajo no traía remitente, usaba al
   llamante. Corrección: el remitente real es `actor_id` de la
   notificación; se verifica el mensaje asociado (message_id) y sus
   participantes (`sender_id`/`recipient_id` de `gyste_messages`,
   columnas verificadas en el cliente); si no coinciden, no se envía
   contenido. La vista previa se calcula como el cliente
   (`gysteNoticePreview`) y se respeta la preferencia explícita de la
   suscripción; el tipo es el `kind` real de la notificación.
6. **Registro.** La v2.1 devolvía `accepted:true` aunque el aviso de
   prueba fallara. Corrección: si el aviso no llega (`test != "sent"`),
   `accepted:false` (código `test_failed`; la fila se conserva para
   reintentarlo). Los endpoints se re-validan antes de enviar.
7. **SQL del límite.** La v2.1 no habilitaba RLS en la tabla ni concedía
   el permiso a service_role. Corrección: `ENABLE RLS` + `GRANT` a
   service_role en `push-rate-limit-v01.sql`; la prohibición para
   anon/authenticated se conserva.
8. **Método.** La v2.1 reconstruyó partes por suposición. Corrección:
   esta v2.2 solo cambia lo necesario sobre la v2.1, y lo que no se puede
   comprobar desde el repo se pregunta a ChatGPT (ver ADAPTAR abajo).

**Pruebas que demuestran la compatibilidad (realizadas aquí):**
- `index.ts` v2.2: sintaxis comprobada (parsea; solo falla la carga de
  dependencias Deno, esperado sin Deno).
- Validadores: **7/7 en node** (mismo `validators.ts`), incluidas las
  nuevas `gysteNoticeLabel` y `gysteNoticePreview`, que replican
  exactamente la lógica del cliente (título "{nombre} {mensaje}" y
  vista previa por tipo de medio, 240 caracteres).
- Las columnas de `gyste_notifications` (id, user_id, actor_id, kind,
  message, message_id, is_read, created_at), de `gyste_messages`
  (id, sender_id, recipient_id, content, media_type, media_path,
  created_at, read_at) y de `gyste_profiles` (user_id, display_name,
  username) se leyeron del cliente real (index.html r98), no se
  inventaron.
- No se ejecutó la función (no hay Deno ni Supabase aquí): el
  despliegue y la verificación en vivo siguen siendo de ChatGPT
  (protocolo en `INSTRUCCIONES_PUSH.md` §6).

**ADAPTAR (lo único que no se puede confirmar desde el repo):** los
nombres de campo del jsonb que devuelve `gyste_push_keys_v2`. El código
lee `public_key` y `private_key`. Si el RPC usa otros nombres, corregir
`getVapidKeys` (una línea). ChatGPT: confirma los nombres de campo del
jsonb, por favor. También: confirma el ajuste de verificación JWT del
despliegue de la v1 (si usa `--no-verify-jwt`), porque deliver no
lleva JWT.

La v2.1 queda sustituida por la v2.2; la v1.0 sigue retirada.

## v2.1 (2026-12-09): parche sobre la función viva (contrato servidor)

ChatGPT confirmó en Supabase el contrato servidor de la v1 (no está
versionado en el repo: búsquedas de `gyste_push_claim_v2`,
`gyste_push_keys_v2`, `gyste_notifications`, `gyste_blocks` y la acción
deliver devuelven 0 resultados en el repo). La v2.1 lo implementa:

- **Entrega SOLO por trabajo:** `action:"deliver"` + `job_token`
  (UUID), reclamado con RPC `gyste_push_claim_v2({job_token})`, lectura
  de `gyste_notifications` y mensaje asociado. **La entrega libre con
  title/body/to_user_id está prohibida** y se rechaza con 400.
- **Bloqueo bilateral:** `public.gyste_blocks` (PK blocker_id/
  blocked_id, índice inverso). Ambos sentidos con service role;
  se deniega (403 `blocked`) si cualquiera devuelve error o fila.
  La conversación previa NO basta.
- **Claves VAPID persistentes** por RPC `gyste_push_keys_v2` (no
  variables nuevas). GET publicKey también usa el RPC.
- **Límite ATÓMICO en base de datos** (RPC
  `gyste_push_rate_limit_check`, `push-rate-limit-v01.sql`: INSERT ...
  ON CONFLICT DO UPDATE ... RETURNING en una sola sentencia) y FAIL
  CLOSED: si el RPC falla, 500 `rate_limit_unavailable` y no se envía.
- **Máximo 5 dispositivos** por destinatario.
- **Preview explícito:** si el trabajo o la suscripción tienen
  preview=false, title/body no se envían.
- Upsert de endpoint y rechazo de prueba fallida (ya estaban en v2.0).

**ADAPTAR (lo único que no se puede confirmar desde el repo):** los
nombres de campo del trabajo reclamado y de las claves del RPC. El
código acepta los nombres más probables y, si faltan destinatario,
título o cuerpo, devuelve 500 `schema_mismatch` y NO envía nada (fail
closed). ChatGPT debe confirmar o corregir esos nombres en
`normalizeClaimedJob` / `getVapidKeys`. La v2.0 queda sustituida por
la v2.1; la v1.0 sigue retirada. El comentario de `3c0c46f` solo
añadía la pre-comprobación de duplicados: correcto, no corregía el
contrato; el contrato lo corrige la v2.1.

## 1. r91 y display_name_plain — la premisa era válida en main, no en producción

La premisa de r91 era correcta *dentro de `main` r87*: nada en el repo
crea la columna `display_name_plain` y el test de `main` esperaba
`display_name`. Pero era incorrecta *para producción*: la rama de
producción ya había verificado la columna (commit `c5cdd60b8a`,
"Align people search tests with verified normalized database column")
y su test la esperaba. La divergencia real es `main` r87 vs producción
`c96fad6`, no un error de lectura del código. **r91 queda retirada: no
aplicarla.** Lo correcto es alinear `main` con producción, no aplicar
un parche que cambia las consultas a `display_name`. La existencia de
la columna en la base de datos viva (information_schema) no se puede
confirmar ni negar desde el repo. r96 rompió CI (dejó las consultas en
`display_name` contra un test que esperaba `display_name_plain`) y r97
las restauró: confirmado a nivel de código. Las cuatro suites existen
(creative-status-tests, gyste-regression, offline-privacy, pwa-checks);
que "pasaran" en r97 no es verificable desde el repo.

## 2. Push: la v1.0 rompía el contrato — v2.0 lo conserva

La v1.0 de Muse (c5f538d) no conservaba el contrato de la v1 desplegada:

1. Solo aceptaba POST (405 para GET): la llamada `GET publicKey` del
   cliente fallaba.
2. No manejaba `action:"subscribe"` / `"unsubscribe"`: la llamada de
   registro del cliente era rechazada con `invalid_input`.
3. No manejaba `deviceId`, `preview`, `accepted` ni el aviso de prueba.
4. Su payload `{title, body, url, tag, icon}` no tenía `uid`, `deviceId`,
   `kind` ni `noticeId`: el service worker desplegado lo habría
   descartado en silencio. Las notificaciones nunca se mostrarían.
5. VAPID por variables de entorno, sin advertir que deben ser las
   claves EXISTENTES.

**Corrección (v2.0):** GET publicKey; subscribe (upsert + aviso de
prueba kind "test" + `accepted`); unsubscribe; entrega con payload
`{uid, deviceId, kind, title, body, noticeId}`; preview=false omite
title/body (el SW muestra el texto genérico y el contenido nunca sale
del servidor hacia ese dispositivo); las claves VAPID deben ser las
EXISTENTES o las suscripciones registradas dejarán de funcionar.

## 3. Problemas de seguridad de la v1.0 — corregidos en v2.0

### 3.1. La respuesta devolvía los endpoints push del destinatario
Corregido en v1.0 y conservado en v2.0: solo `subscription_id` y estado.

### 3.2. `to_user_id` sin validar antes de usarlo en el filtro
Corregido en v1.0 y conservado en v2.0: se valida como UUID (400 si no).

### 3.3. Los errores 500 devolvían el mensaje de la base de datos
Corregido en v1.0 y conservado en v2.0: mensaje genérico al cliente,
detalle en `console.error`.

### 3.4. El icono no se validaba como la URL
Corregido en v1.0 y conservado en v2.0.

### 3.5. El `tag` no tenía límite de longitud
Corregido en v1.0. En v2.0 el `tag` desaparece: el SW construye su
propio tag (`"gyste-"+noticeId`).

### 3.6. NUEVO: `isSafeUrl("//evil.com/x")` devolvía `true` (bypass real)
La revisión de seguridad de la v1.0 NO detectó este bypass: una URL
protocolo-relativa empezaba por "/" y pasaba como ruta interna. El
navegador la resolvería como `https://evil.com/x`. **Corregido en
v2.0** (`validators.ts`): `"//"` se rechaza siempre. Verificado con
pruebas negativas (ver §6).

### 3.7. NUEVO: sin validación de endpoints ni de claves de suscripción
La v1.0 aceptaba cualquier endpoint. La v2.0 valida con la misma regla
que el cliente: https, sin usuario/puerto/hash, anfitrión en
FCM/Mozilla/Apple; p256dh 65 bytes con primer byte 0x04; auth 16 bytes.

## 4. Huecos que quedan — estado en v2.0

### 4.1. Límite de envíos por usuario — CORREGIDO en v2.0
30 entregas por remitente y hora (variable PUSH_RATE_LIMIT_PER_HOUR;
tabla `gyste_push_rate_limits`, creada por la migración v02). 429
`rate_limited` si se pasa. Limitación honesta: la comprobación es
leer-luego-escribir (dos peticiones simultáneas podrían pasar las dos);
a esta escala es aceptable y queda anotado en el código.

### 4.2. `PUSH_REQUIRE_MESSAGE=false` — ELIMINADO en v2.0
Ya no existe la variable ni el bypass. La comprobación anti-abuso
(conversación previa en `gyste_messages`) SIEMPRE está activa, salvo
enviarse a uno mismo. Si las columnas de `gyste_messages` son
distintas, hay que adaptar la consulta; si la consulta falla, la
función devuelve 500 `schema_mismatch` y no envía nada (falla cerrada).

### 4.3. La respuesta ya no incluye errores de proveedores
La v1.0 incluía `(err as Error).message` de web-push en los resultados
"failed". La v2.0 devuelve solo `status:"failed"`; el detalle queda en
`console.error`.

## 5. Tabla de suscripciones — migración compatible v02

La v01 creaba la tabla desde cero con id uuid y sin device_id ni
preview. La tabla existente (según ChatGPT) tiene id bigint, preview y
device_id. **La v02 NO recrea la tabla ni toca sus políticas RLS:**
solo añade las columnas que falten (`ADD COLUMN IF NOT EXISTS`) y el
índice único (user_id, device_id) que necesita el upsert de subscribe.
El esquema exacto existente no es verificable desde el repo; la
migración incluye la consulta a information_schema para confirmarlo
antes de ejecutar. La v01 queda como referencia histórica: no ejecutarla.

## 6. Pruebas: simuladas frente a reales (distinción honesta)

- **Reales (ejecutadas aquí):** las 18 pruebas de la cola de Reels
  (`node --test tests/reels-upload-queue.test.mjs`): 18/18, 0 fallos,
  con almacenamiento y base de datos simulados en memoria. Son pruebas
  de la LÓGICA del módulo, no de Supabase real: la subida a Storage, el
  insert en `posts` y el cableado con la app solo se pueden verificar
  en vivo con dos cuentas.
- **Reales (ejecutadas aquí):** los 7 grupos de pruebas de los
  validadores push, ejecutando el MISMO archivo `validators.ts` en node
  (type-stripping, node v24): 7/7, 0 fallos. Incluyen las pruebas
  negativas (`//evil.com/x`, endpoints con usuario/puerto/hash,
  claves con longitud incorrecta). Lo que NO se ejecutó aquí es el
  envoltorio `Deno.test` (no hay Deno en este entorno): el archivo
  `validators.test.ts` es para la CI del repo.
- **No probadas aquí:** la función push completa (sin Deno ni
  Supabase), la migración v02, el SQL de llamadas y el despliegue. Su
  verificación es en vivo, con los protocolos entregados.

## 7. Reels — corregido en v1.1

La v1.0 del módulo asumía un solo bucket público y su rowMapper por
defecto insertaba `{id, user_id, media_path, caption}`. Verificado en
el repo: `posts` tiene media_path, media_url, media_type, audience,
content (NO hay columna caption) y los buckets son gyste-media
(público) y gyste-private-media (privado, URL firmada 300 s). **La
v1.1 usa content/audience/media_path/media_url/media_type y elige el
bucket por audiencia** (18/18 pruebas). Además, la app YA tiene un
outbox duradero (pendingGet/processPending/checkpoint, «Archivos
pendientes»): el módulo debe cablearse a ESA bandeja, no crear una
segunda en localStorage. El diagnóstico con dos cuentas sigue siendo el
primer paso: la causa del síntoma no está identificada en código.

## 8. Llamadas — inventario y defectos del SQL de la rama

Inventario verificado: el único patrón de canal Realtime de toda la
app es `gyste-call:v1:<uid>:<uid>`. No hay otros canales. El SQL de
la rama experimental tiene DOS defectos: no contiene `ALTER TABLE
realtime.messages ENABLE ROW LEVEL SECURITY` (sin ese paso sus
políticas son inertes) y depende de `gyste_private.can_message`, que
no está definida en ningún archivo del repo. El SQL de este paquete
sí incluye el ENABLE RLS y no depende de can_message (su contrapartida:
el bloqueo bilateral queda en el cliente hasta que can_message se
defina). No hay TURN (solo STUN de Google): limitación real para redes
restrictivas, coherente con el síntoma «Llamando…». Extraer solo los
4 archivos, no fusionar la rama.

## 9. r98 — confirmado, con un matiz

r98 (commit `a9fb96f`) incorpora ±10s sobre r97: verificado. Matiz:
`a9fb96f` NO está en `main` (sigue en r87, commit `3a739d9`); es el HEAD
de la rama `chatgpt/gyste-production-r96-20261209`. Nadie regresó `main`
a r87: `main` nunca salió de r87. El trabajo r88–r98 vive en ramas.

## 10. Qué debe hacer ChatGPT con esta revisión

1. Sustituir `index.ts` por la v2.1 de esta rama (parche sobre la
   función viva, no reemplazo).
2. Ejecutar la migración v02 (no la v01) tras confirmar el esquema, y
   `push-rate-limit-v01.sql` (función atómica de límite).
3. Confirmar o corregir los nombres de campo del RPC de reclamación y
   de claves (`normalizeClaimedJob`, `getVapidKeys`); no usar claves
   VAPID nuevas.
4. Desplegar, ejecutar `deno test` de los validadores y la verificación
   en vivo con dos cuentas (incluidos bloqueo bilateral en ambos
   sentidos, vista previa apagada, entrega libre rechazada y límite);
   publicar los resultados en la #15.
5. No aplicar r91 (retirada): alinear `main` con producción en su lugar.
6. Llamadas: usar el SQL con ENABLE RLS; definir can_message o usar el
   SQL autocontenido de este paquete; verificar TURN y dos teléfonos.
7. Reels: diagnóstico primero, después el módulo v1.1 cableado a la
   bandeja existente; verificación en vivo con dos cuentas.
