// supabase/functions/gyste-push-v2/index.ts — v2.5 (2026-12-09)
//
// GYSTE — Notificaciones push (Web Push / VAPID). Edge Function (Deno).
// Incidencias #14 y #15.
//
// v2.5 — MISIÓN 1 de ChatGPT: confirmación de recepción REAL conectada
// al service worker e invitaciones de llamada por push.
//   A. Receipt sin JWT en el SW: la v2.4 dejó la acción "receipt"
//      exigiendo el JWT del usuario, y el service worker NO puede
//      guardar un JWT de larga duración (sería una credencial sensible
//      en un contexto sin control del usuario). Ahora, al entregar, la
//      función genera por (notificación, dispositivo, ESTADO) un
//      TOKEN DE ALCANCE LIMITADO (HMAC-SHA256 con el secreto nuevo
//      PUSH_RECEIPT_SECRET; ver createReceiptToken en validators.ts)
//      que viaja dentro del payload push y caduca a las 24 h: hay un
//      token para "received" y otro para "opened", y el de un estado
//      no puede registrar el otro. El SW guarda SOLO esos tokens
//      (alcance: confirmar ese estado de esa notificación en ese
//      dispositivo) y presenta el que corresponde en action "receipt"
//      junto con receiptKind. Antes de registrar nada, el servidor
//      exige (ERROR 003): firma y caducidad del vale; fila en
//      gyste_push_delivery_log en estado "accepted" para ese par; la
//      suscripción del dispositivo ACTIVA y del destinatario; y
//      PRUEBA DE POSESIÓN: si la suscripción guardó la clave pública
//      del dispositivo (ECDSA P-256, registrada en "subscribe" desde
//      devicePublicKey), la confirmación debe traer la firma del
//      dispositivo sobre (notificación, estado, instante) — un vale
//      copiado a otro teléfono no puede firmarla. Sin clave
//      registrada, nivel menor documentado: basta el vale. El user_id
//      se lee de la notificación en el servidor (nunca del llamante).
//      Un token de otra notificación, de otro dispositivo, de otro
//      estado, alterado o caducado se rechaza (401/403) sin registrar
//      nada. La vía JWT de la v2.4 se conserva para el cliente app.
//      El vale NUNCA autoriza aceptar llamadas ni iniciar sesión: la
//      llamada se autoriza con la sesión del usuario y la invitación
//      vigente (ERROR 004); el push es solo el mensajero.
//   B. Cuatro estados distinguidos: "sent" (intento registrado en
//      gyste_push_delivery_log), "accepted_by_provider" (el proveedor
//      aceptó, delivery_log 'accepted'), "received" (el dispositivo
//      confirmó: gyste_push_receipts.received_at) y "opened" (el
//      usuario tocó el aviso: gyste_push_receipts.opened_at, columna
//      nueva de push-receipts-v02.sql). La regla de fusión sin
//      duplicados es mergeReceipt (validators.ts) y el estado global
//      demostrable es deliveryState (validators.ts).
//   C. Invitaciones de llamada (kind "call"): si la notificación es de
//      tipo "call", la función lee su fila de gyste_call_invites
//      (tabla nueva, ver push-call-invites-v01.sql) y añade al payload
//      los metadatos de la llamada (callId, from, video, expiresAt)
//      para que el SW muestre el aviso de llamada entrante y abra la
//      llamada al tocarlo. Son datos de enrutado: viajan aunque la
//      vista previa esté desactivada; el nombre de quien llama solo
//      viaja en title y sigue gobernado por preview. Si la invitación
//      ya caducó cuando se va a entregar, NO se envía (finish
//      "call_expired", terminal): avisar de una llamada muerta sería
//      mentir. El TTL del push de una llamada es el tiempo que queda
//      hasta su caducidad (no las 24 h del resto). El bloqueo bilateral
//      se aplica igual que a cualquier notificación (paso 6e): con un
//      bloqueo en cualquier sentido, la invitación no se envía.
//      El aviso con GYSTE cerrado va por push porque el tema de un
//      solo usuario (gyste-call:v1:<uid>) NO está autorizado por la
//      función de autorización viva de Realtime (confirmado por
//      ChatGPT): la negociación sigue en el tema de pareja autorizado.
//   D. Sin PUSH_RECEIPT_SECRET configurado, la entrega funciona igual
//      pero SIN token (el SW no podrá confirmar por token; queda la
//      vía JWT para la app). La acción receipt por token responde 503
//      receipt_token_not_configured en ese caso.
//
// PARCHE v2.4.2 (ERROR 002 de ChatGPT), incorporado SOBRE la v2.5 y
// confinado al camino de recuperación (acciones "retry" y
// "retry_due"): en la v2.4.1, processRetryJob LEÍA la fila de
// gyste_push_failed_deliveries y DESPUÉS escribía el contador de
// intentos incrementado y el resultado con UPDATE sin condiciones.
// Dos procesos simultáneos (dos retry_due solapados — el cron llama
// cada 5 minutos y un lote puede durar más —, o un retry manual
// durante el lote programado) podían leer la misma fila 'pending',
// procesarla los dos y pisarse el resultado: contadores incorrectos
// (dos procesamientos contados como uno), estados inconsistentes (el
// último en escribir ganaba con una foto vieja de la fila) y
// operaciones repetidas. Ahora el trabajo de recuperación se RECLAMA
// antes de procesarlo (RPC gyste_push_claim_retry_v1 para "retry" y
// gyste_push_claim_due_retries_v1 para "retry_due", ver
// push-retry-claim-v01.sql): la reclamación es UNA operación atómica
// que pone un token propietario con caducidad de 300 s
// (RETRY_CLAIM_TTL_SECONDS) e incrementa el contador dentro de la
// misma operación; si los intentos están agotados, el propio RPC
// pasa la fila a 'dead'. Toda escritura de resultado de un re-impulso
// exige ese token vigente (actualización condicionada: job +
// claim_token + claim_expires_at en el futuro): si el token no
// coincide o la reclamación caducó, la escritura afecta a 0 filas, no
// se aplica, y el proceso responde retry_claim_lost en vez de pisar
// el resultado del propietario actual. Un segundo proceso que pide el
// mismo trabajo recibe retry_in_progress y NO lo procesa. Si los RPC
// de reclamación no existen (migración sin ejecutar), retry y
// retry_due responden 500 deployment_incomplete y no procesan nada:
// no se vuelve al camino sin reclamación de la v2.4.1. El camino de
// "deliver" NO cambia: su trabajo es de un solo uso y un solo
// propietario por construcción (la reclamación atómica de la
// v2.4.1), así que sus escrituras sobre la fila recién registrada
// siguen siendo directas. Lo que el registro de entregas ya protegía
// sigue protegido igual: el envío a cada dispositivo (reclamación
// atómica por notification_id + device_id).
//
// v2.4.1 ES UN PARCHE MÍNIMO SOBRE LA v2.4. Incorpora las 3 correcciones
// que ChatGPT pidió tras revisar la v2.4 contra el Supabase real:
//   A. device_id es UUID, no TEXT (hecho confirmado por ChatGPT en la
//      tabla real de suscripciones). La corrección está en los SQL
//      (push-delivery-log-v01.sql, push-receipts-v01.sql,
//      push-subscribe-atomic-v01.sql y la migración v02): tipos uuid
//      coherentes, corrección de tipo idempotente y DROP de las firmas
//      antiguas de los RPC (cambiar un parámetro crea una sobrecarga).
//      Aquí solo se documenta: la función ya validaba deviceId como
//      UUID y PostgREST convierte la cadena al tipo uuid del RPC.
//   B. Reclamación + registro en UNA SOLA TRANSACCIÓN: la v2.4 llamaba
//      a gyste_push_claim_v2 y DESPUÉS insertaba en
//      gyste_push_failed_deliveries; si el proceso moría entre ambas
//      llamadas, el trabajo quedaba consumido y sin registrar. Ahora la
//      entrega usa el RPC envoltorio gyste_push_claim_record_v1 (ver
//      push-claim-record-v01.sql), que reclama y registra dentro de la
//      misma transacción: si el registro falla, el consumo se revierte
//      y el trabajo sigue reclamable. Si el envoltorio NO existe, la
//      función responde 500 deployment_incomplete SIN reclamar nada
//      (no se recurre a reclamar sin atomicidad).
//   C. Recuperación automática programada + duplicados tras
//      interrupción post-envío: nueva acción "retry_due", protegida por
//      un secreto compartido (cabecera x-cron-secret contra el secreto
//      PUSH_CRON_SECRET), que procesa los trabajos pendientes cuya hora
//      de reintento ya llegó, reutilizando el mismo camino que "retry".
//      El SQL de pg_cron + pg_net que la llama está en
//      push-cron-retry-v01.sql y NO se da por activado: activarlo es
//      decisión de ChatGPT (ver INSTRUCCIONES_PUSH.md §10). La función
//      en sí no ejecuta ningún cron. Y antes de reenviar a un
//      dispositivo con una reclamación de envío OBSOLETA ('sending' de
//      hace más de 10 minutos: el proceso anterior se cayó tras enviar
//      pero antes de marcar 'accepted'), se consulta gyste_push_receipts:
//      si el teléfono confirmó la recepción, el envío original SÍ llegó
//      y NO se reenvía. La ventana teórica restante (proveedor aceptó,
//      teléfono sin confirmar) está documentada en
//      INSTRUCCIONES_PUSH.md §8: puede duplicar, y la etiqueta
//      gyste-<noticeId> del SW hace que la notificación visible se
//      reemplace en pantalla en vez de duplicarse.
//
// v2.4 (base de esta versión):
//   1. Recuperación persistente de trabajos fallidos: la v2.3 devolvía
//      un 500 si tras reclamar el trabajo fallaban todos los reintentos,
//      y ese trabajo se perdía (el claim lo consume una sola vez).
//      Ahora el trabajo reclamado se registra en la tabla NUEVA
//      gyste_push_failed_deliveries (ver push-failed-deliveries-v01.sql)
//      ANTES de los pasos arriesgados, y la acción "retry" re-impulsa
//      la entrega desde ese registro. El re-impulso programado (cron)
//      es decisión de despliegue de ChatGPT (ver INSTRUCCIONES_PUSH.md
//      §10): la función no ejecuta ningún cron por sí misma.
//   2. Prevención de envíos duplicados: idempotencia por
//      (notification_id, device_id) con la tabla NUEVA
//      gyste_push_delivery_log y el RPC gyste_push_try_claim_send (ver
//      push-delivery-log-v01.sql). Si un dispositivo ya aceptó la
//      notificación, el re-impulso no vuelve a enviarla.
//   3. Confirmación del resultado por dispositivo: la respuesta de
//      deliver/retry informa por dispositivo (accepted / expired /
//      failed / skipped_duplicate + motivo), no solo un resumen global.
//      "accepted" significa que el PROVEEDOR aceptó el push (HTTP 201),
//      no que llegó al teléfono (ver punto 5).
//   4. Límite atómico de suscripciones: el límite de 10 suscripciones
//      por usuario se comprobaba con SELECT y luego INSERT (dos
//      peticiones simultáneas podían pasar las dos). Ahora lo hace el
//      RPC gyste_push_subscribe_upsert en una sola transacción con
//      bloqueo por usuario (ver push-subscribe-atomic-v01.sql).
//   5. "Aceptado por el proveedor" frente a "recibido en el teléfono":
//      el servidor SOLO puede confirmar lo primero. La recepción real
//      solo la sabe el cliente: nueva acción "receipt" + tabla NUEVA
//      gyste_push_receipts (ver push-receipts-v01.sql) para que el
//      service worker confirme la recepción. El cambio en sw.js es un
//      paso APARTE, para ChatGPT (ver INSTRUCCIONES_PUSH.md §6 paso 14).
//   6. Rollback corregido: la v2.1 (d646968) y la v2.2 (c61662a) NUNCA
//      se desplegaron en Supabase, así que NO son destino válido de
//      rollback. El rollback real es redesplegar la v1 VIVA, cuyo código
//      no está en el repo: ChatGPT debe respaldarlo ANTES de desplegar
//      la v2.4 (ver INSTRUCCIONES_PUSH.md §9).
//
// SE CONSERVA DE LA v2.3: claves VAPID existentes por RPC (publicKey /
// privateKey en camelCase, proposed en null, nunca generar nuevas);
// verify_jwt: false y autenticación interna de subscribe/unsubscribe
// (JWT verificado por la función); la entrega se autoriza por el trabajo
// (job, sin JWT); remitente real actor_id; bloqueo bilateral
// (gyste_blocks, ambos sentidos, fail closed); límite atómico de envíos
// (30/hora por remitente); límite de registros de prueba (10/hora por
// usuario); máximo 5 dispositivos por destinatario (updated_at
// descendente, device_id no nulo); preview explícita por suscripción;
// entrega libre con to_user_id/title/body prohibida (400); reintentos
// con withRetry tras reclamar; el RPC de límite NO se reintenta.
//
// CONTRATO DE LA FUNCIÓN VIVA (confirmado por ChatGPT en Supabase):
//   GET  (sin cuerpo)  -> { publicKey }   (clave pública persistente,
//          obtenida por RPC gyste_push_keys_v2, no por variables).
//   POST { action:"subscribe", deviceId, endpoint, p256dh, auth, preview }
//       -> upsert ATÓMICO de la suscripción (RPC
//          gyste_push_subscribe_upsert: 'ok' o 'limit') y aviso de
//          prueba (kind "test"); responde { ok:true, accepted:true,
//          test:"sent" } SOLO si el aviso llegó. Si rebota (404/410),
//          borra la suscripción y responde { accepted:false,
//          code:"subscription_expired" }. Si falla de otra forma,
//          { accepted:false, code:"test_failed" }. Límite: 10 registros
//          por hora y usuario (RPC gyste_push_subscribe_rate_limit_check)
//          y máximo 10 suscripciones por usuario (400
//          subscription_limit si el dispositivo es nuevo y ya hay 10).
//   POST { action:"unsubscribe", deviceId } -> borra la suscripción.
//   POST { action:"receipt", noticeId, deviceId } (con JWT del llamante)
//       -> registra que el teléfono RECIBIÓ el push (confirmación del
//          service worker). La notificación debe pertenecer al llamante;
//          si no, 404. Es telemetría best-effort: si falla, la entrega
//          no se ve afectada. Requiere la tabla gyste_push_receipts.
//   POST { action:"receipt", noticeId, deviceId, receiptToken,
//          receiptKind } (v2.5, SIN JWT: la autorización es el token de
//          alcance limitado que viajó en el payload del push)
//       -> registra "received" (el SW mostró el aviso) u "opened" (el
//          usuario lo tocó) para ese (noticeId, deviceId). Hay UN
//          token por estado: el de "received" no puede registrar
//          "opened" (la firma cubre el estado). El servidor verifica
//          la firma HMAC, la caducidad (24 h) y que el par exista en
//          gyste_push_delivery_log; el user_id se lee de la
//          notificación en el servidor. Token inválido/caducado: 401
//          sin registrar nada. Par no entregado: 403. Responde
//          { ok:true, recorded:true, state, duplicate }.
//   POST { action:"deliver", job }  (SOLO esta forma de entrega)
//       -> reclama el trabajo Y lo registra en
//          gyste_push_failed_deliveries EN LA MISMA TRANSACCIÓN, con el
//          RPC envoltorio gyste_push_claim_record_v1({job_token: job})
//          (v2.4.1; por dentro llama a gyste_push_claim_v2, que devuelve
//          el UUID de la notificación, consume el trabajo una sola vez
//          y tiene caducidad de 10 minutos). Si el envoltorio no existe
//          en Supabase, 500 deployment_incomplete y el trabajo NO se
//          consume. Lee la notificación (gyste_notifications) y el
//          mensaje asociado (gyste_messages por message_id); comprueba
//          el bloqueo bilateral y el límite de envíos; entrega a un
//          máximo de CINCO dispositivos con el payload que espera sw.js:
//          { uid, deviceId, kind, title, body, noticeId }.
//          title = "{nombre del actor} {message}" (como el cliente);
//          body = vista previa del mensaje (como el cliente), SOLO si
//          los participantes coinciden y la suscripción tiene
//          preview=true. Si no, title/body NO se envían. Antes de
//          enviar a cada dispositivo, reclama el envío en
//          gyste_push_delivery_log: si ya se aceptó antes, no se vuelve
//          a enviar (skipped_duplicate); si la reclamación es obsoleta
//          y hay receipt del teléfono, tampoco (v2.4.1).
//          v2.5: el payload incluye además receiptToken (si
//          PUSH_RECEIPT_SECRET está configurado) y, para kind "call",
//          los metadatos de la llamada de gyste_call_invites (con TTL
//          limitado a la caducidad de la invitación; si ya caducó, la
//          entrega termina con code "call_expired" sin enviar nada).
//   POST { action:"retry", job }  (sin JWT: la autorización es el
//       propio trabajo, como en deliver) -> re-impulsa una entrega
//       fallida registrada en gyste_push_failed_deliveries con
//       status 'pending'. NO vuelve a reclamar el trabajo de entrega
//       (ya está consumido), pero SÍ reclama el trabajo de
//       recuperación (v2.4.2: RPC gyste_push_claim_retry_v1): sin la
//       reclamación vigente, no procesa nada. Usa el contenido
//       guardado (o relee la notificación si no se guardó) y repite el
//       mismo camino que deliver (límite, bloqueo, suscripciones,
//       envío con idempotencia). Máximo 5 intentos por trabajo
//       (MAX_DELIVERY_ATTEMPTS), contados dentro de la reclamación;
//       después, la fila pasa a 'dead' y ya no se re-impulsa. Si no
//       hay ninguna entrega pendiente para ese trabajo, 404
//       nothing_to_retry; si otro proceso lo está procesando, 200
//       retry_in_progress.
//   POST { action:"retry_due" }  (v2.4.1; SIN JWT: la autorización es
//       el secreto compartido de la cabecera x-cron-secret, comparado
//       con el secreto PUSH_CRON_SECRET de la función) -> procesa en
//       lote (máximo 20) los trabajos 'pending' cuya hora de reintento
//       ya llegó, con el mismo camino que "retry". Pensada para el
//       trabajo de pg_cron de push-cron-retry-v01.sql. Sin secreto
//       válido, 401; sin PUSH_CRON_SECRET configurado, 503
//       cron_not_configured y no se procesa nada. Responde
//       { ok:true, processed, results[] } con el resultado por trabajo.
//       v2.4.2: el lote se reclama de una sola vez con el RPC
//       gyste_push_claim_due_retries_v1 (los trabajos vencidos se
//       marcan reclamados atómicamente, con SKIP LOCKED): dos
//       llamadas solapadas NUNCA reciben el mismo trabajo.
//   NO existe entrega libre con title/body/to_user_id: esa forma está
//   prohibida y la función la rechaza con 400.
//
// SEGURIDAD:
//   - Bloqueo bilateral: tabla public.gyste_blocks, PK
//     (blocker_id, blocked_id), índice inverso (blocked_id, blocker_id).
//     Se comprueban AMBOS sentidos con service role y se deniega si
//     cualquiera devuelve error o fila. La conversación previa NO basta.
//   - Claves VAPID persistentes por RPC gyste_push_keys_v2 (no variables
//     nuevas). Deben ser las claves que ya registraron las suscripciones.
//     El RPC devuelve publicKey/privateKey (camelCase, confirmado).
//   - Límite de envíos ATÓMICO en base de datos (RPC
//     gyste_push_rate_limit_check, ver push-rate-limit-v01.sql) y FAIL
//     CLOSED: si el límite falla o se alcanza, NO se envía nada.
//   - Límite de registros (pruebas): 10/hora por usuario (RPC
//     gyste_push_subscribe_rate_limit_check) y máximo 10 suscripciones
//     por usuario (RPC gyste_push_subscribe_upsert, atómico).
//   - Idempotencia: RPC gyste_push_try_claim_send (ver
//     push-delivery-log-v01.sql), SECURITY DEFINER, solo service_role.
//     Su parámetro de dispositivo es uuid desde la v2.4.1 (como la
//     tabla real de suscripciones).
//   - Reclamación atómica (v2.4.1): RPC gyste_push_claim_record_v1
//     (ver push-claim-record-v01.sql), SECURITY DEFINER, solo
//     service_role: reclama el trabajo y lo registra en la misma
//     transacción. Sin él, la entrega no reclama nada (fail closed).
//   - Reclamación atómica de la RECUPERACIÓN (v2.4.2): RPC
//     gyste_push_claim_retry_v1 y gyste_push_claim_due_retries_v1
//     (ver push-retry-claim-v01.sql), SECURITY DEFINER, solo
//     service_role: propietario temporal con token y caducidad de
//     300 s; las escrituras de resultado exigen el token vigente
//     (0 filas si caducó o cambió de manos: el proceso no pisa nada).
//     Sin ellos, retry y retry_due no procesan nada (fail closed).
//   - retry_due (v2.4.1): secreto compartido en cabecera x-cron-secret
//     (comparación de longitud constante); sin secreto configurado la
//     acción está desactivada (503). El trabajo de pg_cron que la llama
//     vive en la base de datos (push-cron-retry-v01.sql), no aquí.
//   - Receipts: solo service_role; la notificación debe pertenecer al
//     llamante; la confirmación es telemetría y no afecta a la entrega.
//     Desde la v2.4.1, los receipts también evitan reenvíos duplicados
//     cuando una reclamación de envío quedó obsoleta tras una caída.
//   - Máximo 5 dispositivos por destinatario; máximo 5 intentos de
//     entrega por trabajo; máximo 20 trabajos por llamada a retry_due.
//   - La respuesta nunca devuelve endpoints push ni errores de proveedores.
//   - job se valida como UUID antes de usarlo.
//   - verify_jwt: false (confirmado). La función verifica el JWT ella
//     misma para subscribe/unsubscribe/receipt; la entrega y el
//     re-impulso se autorizan por el trabajo, y retry_due por el
//     secreto de cron.
//
// Variables de entorno (secretos de la función, nunca en el cliente):
//   SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
//   VAPID_SUBJECT (opcional, mailto:soporte@gyste.app por defecto)
//   PUSH_RATE_LIMIT_PER_HOUR (opcional, 30 por defecto)
//   PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR (opcional, 10 por defecto)
//   PUSH_MAX_SUBSCRIPTIONS_PER_USER (opcional, 10 por defecto)
//   PUSH_CRON_SECRET (opcional; v2.4.1: secreto compartido de la acción
//     retry_due. Si no está configurado, retry_due responde 503 y no
//     procesa nada. Debe coincidir con el del trabajo de pg_cron.)
//   PUSH_RECEIPT_SECRET (v2.5: secreto HMAC de los tokens de
//     confirmación de alcance limitado. Generar uno largo y aleatorio
//     (p. ej. 32+ bytes) y guardarlo SOLO como secreto de la función:
//     nunca en el repo, nunca en el cliente. Si no está configurado,
//     la entrega no incluye token y el SW no puede confirmar por token;
//     rotarlo invalida los tokens vivos (caducan solos a las 24 h).)
//
// Respuestas (entrega y re-impulso):
//   200 { ok, sent, accepted_by_provider, failed, expired_removed,
//         skipped_duplicates, subscriptions_total, retryable, results[] }
//       results[] por dispositivo: { device_id, subscription_id,
//       status: "accepted" | "expired" | "failed" | "skipped_duplicate",
//       reason, provider_accepted? }.
//       "accepted" = el proveedor aceptó el push (NO es "recibido en el
//       teléfono": eso solo lo confirma action "receipt").
//       "sent" se conserva por compatibilidad con la v2.3 (mismo número
//       que accepted_by_provider). "retryable" es true si algún
//       dispositivo falló y la entrega se puede re-impulsar.
//   200 { ok:false, code:"max_attempts_reached" } (retry: intentos agotados)
//   200 { ok:false, code:"retry_in_progress" } (v2.4.2, retry: otro
//         proceso está procesando ese trabajo ahora; no se procesa)
//   200 { ok:false, code:"retry_claim_lost" } (v2.4.2, retry/retry_due:
//         la reclamación del proceso caducó o pasó a otro proceso y su
//         escritura de resultado fue rechazada; no pisó nada)
//   200 { ok:true, processed, results[] } (retry_due: lote procesado;
//         results[] por trabajo: { job, http_status, ok, code })
//   400 { ok:false, code:"invalid_input" | "subscription_limit", ... }
//   401 { ok:false, code:"unauthenticated", ... } (subscribe/unsubscribe/
//         receipt sin JWT válido; retry_due sin el secreto de cron)
//   403 { ok:false, code:"blocked", ... } (bloqueo bilateral)
//   404 { ok:false, code:"no_subscription" | "invalid_job" |
//         "nothing_to_retry" | "not_found", ... }
//   429 { ok:false, code:"rate_limited" | "subscribe_rate_limited", ... }
//   500 { ok:false, code:"vapid_missing" | "schema_mismatch" |
//         "rate_limit_unavailable" | "subscribe_rate_limit_unavailable" |
//         "delivery_log_unavailable" | "deployment_incomplete" |
//         "claim_failed" | "server_error", ... }
//       "deployment_incomplete" y "claim_failed" (v2.4.1) son de la
//       reclamación atómica de deliver: en ambos casos el trabajo NO se
//       consumió (sigue reclamable) y llevan "retryable":false y "job"
//       (aquí "retryable" no aplica: lo que hay que repetir es la
//       llamada a deliver, no la acción retry).
//       v2.4.2: "deployment_incomplete" también sale de retry/retry_due
//       si faltan los RPC de reclamación de la recuperación (en ese
//       caso NO se procesó ningún trabajo).
//       Las demás 500 tras reclamar el trabajo incluyen "retryable"
//       (true si el trabajo quedó registrado para re-impulsarlo, false
//       si no) y "job", para que el llamante pueda re-impulsarlo con
//       action "retry".
//   503 { ok:false, code:"cron_not_configured", ... } (retry_due sin
//         PUSH_CRON_SECRET configurado: no se procesa nada)
//   v2.5 (receipt por token): 200 { ok:true, recorded:true,
//         state:"received"|"opened", duplicate:boolean };
//         401 { code:"invalid_receipt_token" } (firma inválida o token
//         caducado: no se registra nada);
//         403 { code:"receipt_not_delivered" } (el par
//         (noticeId, deviceId) no consta como enviado en
//         gyste_push_delivery_log: no se registra nada);
//         503 { code:"receipt_token_not_configured" } (falta
//         PUSH_RECEIPT_SECRET en la función).
//   v2.5 (entrega de llamadas): 200 { ok:false,
//         code:"call_expired", retryable:false } (la invitación ya
//         había caducado al ir a entregarla: no se envió nada y el
//         trabajo pasa a 'dead').
//
// NO PROBADO AQUÍ: no hay Deno ni Supabase en este entorno. El despliegue
// y la verificación en vivo (dos cuentas, registro, aviso de prueba,
// entrega por trabajo, re-impulso manual y programado, duplicados —
// también tras una interrupción post-envío —, bloqueo bilateral en
// ambos sentidos, límite, 5 dispositivos, preview on/off, receipt) son
// de ChatGPT. Los SQL nuevos (las 4 tablas/RPC de la v2.4 corregidos en
// la v2.4.1, el envoltorio transaccional y el trabajo de cron) solo se
// pueden verificar ejecutándolos en Supabase. Tampoco la concurrencia
// en vivo del parche v2.4.2: dos retry_due simultáneos y un retry
// manual durante el lote programado (protocolo en
// INSTRUCCIONES_PUSH.md §6, paso 16).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "https://esm.sh/web-push@3.6.7";
import {
  ALLOWED_ORIGINS,
  isValidUuid,
  isValidPushEndpoint,
  isValidPushKeys,
  buildPushPayload,
  gysteNoticeLabel,
  gysteNoticePreview,
  withRetry,
  // v2.4
  MAX_DELIVERY_ATTEMPTS,
  summarizeDeliveryResults,
  failureKind,
  retryDelayMs,
  isValidReceipt,
  type DeliveryResultStatus,
  // v2.4.1
  isValidCronSecret,
  classifyClaimRecordError,
  selectDueJobs,
  resendDecision,
  STALE_SEND_CLAIM_MS,
  // v2.4.2 (ERROR 002): reclamación atómica de la recuperación.
  // selectDueJobs se conserva importado por compatibilidad, pero el
  // camino de retry_due ya no lo usa: la selección la hace el RPC.
  RETRY_CLAIM_TTL_SECONDS,
  classifyClaimRetryError,
  // v2.5 (Misión 1)
  createReceiptToken,
  verifyReceiptToken,
  isValidReceiptKind,
  mergeReceipt,
  isValidDevicePublicKey,
  verifyDeviceSignature,
  type ReceiptKind,
} from "./validators.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SUPABASE_SERVICE_ROLE_KEY =
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const VAPID_SUBJECT =
  Deno.env.get("VAPID_SUBJECT") ?? "mailto:soporte@gyste.app";
const RATE_LIMIT_PER_HOUR =
  Number(Deno.env.get("PUSH_RATE_LIMIT_PER_HOUR") ?? "30") || 30;
const SUBSCRIBE_RATE_LIMIT_PER_HOUR =
  Number(Deno.env.get("PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR") ?? "10") || 10;
const MAX_SUBSCRIPTIONS_PER_USER =
  Number(Deno.env.get("PUSH_MAX_SUBSCRIPTIONS_PER_USER") ?? "10") || 10;
const MAX_DEVICES = 5;
// v2.4.1: secreto compartido de la acción retry_due (re-impulso
// programado). Si no está configurado, retry_due responde 503 y no
// procesa nada: el re-impulso automático queda desactivado.
const PUSH_CRON_SECRET = Deno.env.get("PUSH_CRON_SECRET") ?? "";
// v2.4.1: máximo de trabajos procesados por llamada a retry_due (el
// cron llama cada 5 minutos; el resto espera a la siguiente llamada).
// v2.4.2: también es el límite que se pasa al RPC de reclamación en
// lote gyste_push_claim_due_retries_v1.
const RETRY_DUE_BATCH = 20;
// v2.5 (Misión 1): secreto HMAC de los tokens de confirmación de
// alcance limitado que el service worker presenta en action "receipt".
// Sin él, la entrega no incluye token (la confirmación por token queda
// desactivada) y la vía por token de receipt responde 503.
const PUSH_RECEIPT_SECRET = Deno.env.get("PUSH_RECEIPT_SECRET") ?? "";

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
}

function jsonResponse(
  req: Request,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function badInput(req: Request, message: string): Response {
  return jsonResponse(req, 400, {
    ok: false,
    code: "invalid_input",
    message,
  });
}

type ServiceClient = ReturnType<typeof createClient>;
type VapidKeys = { publicKey: string; privateKey: string; subject: string };

/**
 * Claves VAPID persistentes por RPC (no por variables de entorno).
 * Firma real: gyste_push_keys_v2(proposed_public text,
 * proposed_private text) RETURNS jsonb. Se llama con ambos propuestos
 * en null: no se propone nada nuevo, así se conservan las claves
 * existentes y nunca se generan otras. El jsonb devuelve "publicKey" y
 * "privateKey" (camelCase, confirmado por ChatGPT en Supabase). Si el
 * RPC no devuelve claves, 500 vapid_missing y no se envía nada.
 */
async function getVapidKeys(
  client: ServiceClient,
): Promise<{ ok: true; keys: VapidKeys } | { ok: false }> {
  const { data, error } = await client.rpc("gyste_push_keys_v2", {
    proposed_public: null,
    proposed_private: null,
  });
  if (error || !data) {
    console.error(
      "gyste-push-v2 keys RPC error:",
      error ? error.message : "sin datos",
    );
    return { ok: false };
  }
  const row = data as Record<string, unknown>;
  const publicKey = String(row.publicKey ?? "");
  const privateKey = String(row.privateKey ?? "");
  const subject = String(row.subject ?? VAPID_SUBJECT);
  if (!publicKey || !privateKey) return { ok: false };
  return { ok: true, keys: { publicKey, privateKey, subject } };
}

type DeliveryContent = {
  recipientId: string;
  senderId: string | null;
  title: string;
  body: string;
  kind: string;
  noticeId: string;
};

/**
 * Reclama el trabajo Y lo registra en gyste_push_failed_deliveries EN
 * LA MISMA TRANSACCIÓN (v2.4.1), con el RPC envoltorio
 * gyste_push_claim_record_v1(job_token uuid) RETURNS uuid (ver
 * push-claim-record-v01.sql). Por dentro, el envoltorio llama a
 * gyste_push_claim_v2 (que devuelve el UUID de la notificación, no un
 * objeto con los datos) e inserta el registro antes de devolver: si el
 * registro falla, la transacción entera se revierte y el trabajo NO se
 * consume.
 *
 * La v2.4 llamaba a gyste_push_claim_v2 y DESPUÉS insertaba el registro
 * desde aquí: si el proceso moría entre ambas llamadas, el trabajo
 * quedaba consumido y sin registrar (la notificación se perdía).
 *
 * Resultados:
 * - { ok:true, notificationId }: reclamado y registrado atómicamente.
 * - reason "invalid_job": el trabajo no existe o ya se reclamó (el
 *   envoltorio devolvió null). No se envió ni se registró nada.
 * - reason "deployment_incomplete": el RPC envoltorio NO existe en
 *   Supabase (migración push-claim-record-v01.sql sin ejecutar). NO se
 *   recurre a reclamar sin atomicidad: el trabajo no se consumió.
 * - reason "claim_failed": el envoltorio devolvió otro error. Su
 *   transacción se revirtió, así que el trabajo tampoco se consumió.
 */
type ClaimAndRecordResult =
  | { ok: true; notificationId: string }
  | {
    ok: false;
    reason: "invalid_job" | "deployment_incomplete" | "claim_failed";
  };

async function claimAndRecord(
  client: ServiceClient,
  jobToken: string,
): Promise<ClaimAndRecordResult> {
  const { data, error } = await client.rpc("gyste_push_claim_record_v1", {
    job_token: jobToken,
  });
  if (error) {
    const kind = classifyClaimRecordError(error);
    console.error(
      "gyste-push-v2 claim+record error:",
      error.message,
      kind === "missing_function"
        ? "(el RPC envoltorio no existe: falta ejecutar push-claim-record-v01.sql)"
        : "(la transacción se revirtió: el trabajo no se consumió)",
    );
    return {
      ok: false,
      reason: kind === "missing_function"
        ? "deployment_incomplete"
        : "claim_failed",
    };
  }
  if (!data) {
    return { ok: false, reason: "invalid_job" };
  }
  const notificationId = String(data);
  if (!isValidUuid(notificationId)) {
    console.error("gyste-push-v2 claim+record: el RPC no devolvió un UUID");
    return { ok: false, reason: "claim_failed" };
  }
  return { ok: true, notificationId };
}

/**
 * Lee la notificación real y calcula su contenido, con las mismas reglas
 * que el cliente de GYSTE (index.html r98, gysteReadNotices):
 * - Columnas de gyste_notifications: id, user_id, actor_id, kind,
 *   message, message_id, is_read, created_at.
 * - El remitente real es actor_id (nunca el llamante).
 * - El mensaje asociado se lee por message_id y SOLO entre los mensajes
 *   cuyo recipient_id es el destinatario de la notificación.
 * - La vista previa solo se calcula si el mensaje existe y sus
 *   participantes coinciden (sender_id === actor_id y
 *   recipient_id === user_id); si no, es "" (sin contenido en el push).
 * - El nombre del actor se lee de gyste_profiles (display_name ||
 *   username); si no hay, "Una persona" (como el cliente).
 * - El título es gysteNoticeLabel: "{nombre} {message}".
 * Si la notificación no existe o sus campos esenciales no son válidos,
 * devuelve null y la entrega NO se hace (fail closed).
 */
async function readDeliveryContent(
  client: ServiceClient,
  notificationId: string,
): Promise<DeliveryContent | null> {
  const { data: n, error: nError } = await client
    .from("gyste_notifications")
    .select("id,user_id,actor_id,kind,message,message_id,is_read,created_at")
    .eq("id", notificationId)
    .maybeSingle();
  if (nError) {
    // Error de lectura (temporal): lanzar para que withRetry lo reintente.
    throw new Error("gyste-push-v2 notification read error: " + nError.message);
  }
  if (!n) {
    console.error("gyste-push-v2: la notificación reclamada no existe");
    return null;
  }
  const row = n as Record<string, unknown>;
  const recipientId = String(row.user_id ?? "");
  if (!isValidUuid(recipientId)) return null;
  const senderId =
    typeof row.actor_id === "string" && row.actor_id
      ? String(row.actor_id)
      : null;
  if (senderId && !isValidUuid(senderId)) return null;
  const kind = typeof row.kind === "string" && row.kind ? row.kind : "message";
  const noticeMessage = typeof row.message === "string" ? row.message : "";
  const messageId =
    typeof row.message_id === "string" && row.message_id
      ? String(row.message_id)
      : null;

  // Nombre del actor (para el título), como el cliente.
  let actorName = "";
  if (senderId) {
    const { data: p, error: pError } = await client
      .from("gyste_profiles")
      .select("user_id,display_name,username")
      .eq("user_id", senderId)
      .maybeSingle();
    if (pError) {
      throw new Error("gyste-push-v2 profile read error: " + pError.message);
    }
    const prof = p as Record<string, unknown> | null;
    actorName = String(prof?.display_name || prof?.username || "");
  }
  const title = gysteNoticeLabel(actorName, noticeMessage);

  // Vista previa del mensaje asociado, solo si los participantes coinciden.
  let body = "";
  if (messageId) {
    const { data: m, error: mError } = await client
      .from("gyste_messages")
      .select("id,sender_id,recipient_id,content,media_type")
      .eq("id", messageId)
      .eq("recipient_id", recipientId)
      .maybeSingle();
    if (mError) {
      throw new Error("gyste-push-v2 message read error: " + mError.message);
    }
    const msg = m as Record<string, unknown> | null;
    if (
      msg &&
      msg.sender_id === senderId &&
      msg.recipient_id === recipientId
    ) {
      body = gysteNoticePreview({
        content: msg.content,
        media_type: msg.media_type,
      });
    }
  }
  return {
    recipientId,
    senderId,
    title,
    body,
    kind,
    noticeId: notificationId,
  };
}

/**
 * Bloqueo bilateral (public.gyste_blocks, PK blocker_id/blocked_id).
 * Se comprueban ambos sentidos con service role. Lanza una excepción si
 * la consulta da error (para que el llamante la reintente y, si sigue
 * fallando, bloquee por fail closed). La conversación previa NO basta.
 */
async function isBlocked(
  client: ServiceClient,
  a: string,
  b: string,
): Promise<boolean> {
  const { data, error } = await client
    .from("gyste_blocks")
    .select("blocker_id")
    .or(
      `and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`,
    )
    .limit(1);
  if (error) {
    throw new Error("gyste-push-v2 blocks check error: " + error.message);
  }
  return !!data && data.length > 0;
}

/**
 * Suscripciones del destinatario: MÁXIMO 5 dispositivos, ordenadas por
 * updated_at descendente (created_at NO existe en la tabla), solo con
 * device_id no nulo. Lanza una excepción si la lectura falla (para que
 * el llamante la reintente).
 */
async function readSubscriptions(
  client: ServiceClient,
  recipientId: string,
): Promise<Array<Record<string, unknown>>> {
  const { data: subs, error: subsError } = await client
    .from("gyste_push_subscriptions")
    .select("id, device_id, endpoint, p256dh, auth, preview")
    .eq("user_id", recipientId)
    .not("device_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(MAX_DEVICES);
  if (subsError) {
    throw new Error("gyste-push-v2 subsError: " + subsError.message);
  }
  return (subs ?? []) as Array<Record<string, unknown>>;
}

/**
 * Límite de envíos ATÓMICO en base de datos (RPC
 * gyste_push_rate_limit_check, ver push-rate-limit-v01.sql) y FAIL
 * CLOSED: si el RPC falla, NO se envía nada.
 */
async function checkRateLimitAtomic(
  client: ServiceClient,
  senderId: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const { data, error } = await client.rpc("gyste_push_rate_limit_check", {
    p_sender_id: senderId,
    p_limit: RATE_LIMIT_PER_HOUR,
  });
  if (error) {
    console.error("gyste-push-v2 rateLimit RPC error:", error.message);
    return { allowed: false }; // fail closed
  }
  if (data === true) return { allowed: true };
  return { allowed: false, retryAfterSeconds: 3600 };
}

/**
 * Límite de registros (avisos de prueba) ATÓMICO en base de datos (RPC
 * gyste_push_subscribe_rate_limit_check, ver
 * push-subscribe-rate-limit-v01.sql) y FAIL CLOSED: si el RPC falla, NO
 * se envía el aviso de prueba. Protege contra el abuso de
 * notificaciones de prueba (registros repetidos para inundar el
 * servicio push). El límite es por usuario (el llamante), no por
 * remitente de mensaje.
 */
async function checkSubscribeRateLimitAtomic(
  client: ServiceClient,
  userId: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const { data, error } = await client.rpc(
    "gyste_push_subscribe_rate_limit_check",
    {
      p_user_id: userId,
      p_limit: SUBSCRIBE_RATE_LIMIT_PER_HOUR,
    },
  );
  if (error) {
    console.error(
      "gyste-push-v2 subscribeRateLimit RPC error:",
      error.message,
    );
    return { allowed: false }; // fail closed
  }
  if (data === true) return { allowed: true };
  return { allowed: false, retryAfterSeconds: 3600 };
}

/**
 * Envía un push a una suscripción. Devuelve "sent", "expired" o "failed".
 * Si el envío falla de forma temporal (no 404/410), se reintenta hasta
 * 3 veces (500 ms / 1 s / 2 s): la reclamación del trabajo consume el
 * trabajo una sola vez, así que un fallo temporal no debe perder la
 * notificación. Si rebota (404/410), la suscripción está muerta y se
 * borra sin reintentar.
 */
async function sendToSubscription(
  client: ServiceClient,
  sub: { id: unknown; endpoint: string; p256dh: string; auth: string },
  payload: Record<string, unknown>,
  // v2.5: TTL del push en segundos. Por defecto, 24 h (el de siempre).
  // Las invitaciones de llamada pasan el tiempo que queda hasta la
  // caducidad de la invitación: un aviso de llamada entregado horas
  // después no debe sonar como si la llamada siguiera viva.
  ttlSeconds = 86400,
): Promise<"sent" | "expired" | "failed"> {
  const subscription = {
    endpoint: sub.endpoint,
    keys: { p256dh: sub.p256dh, auth: sub.auth },
  };
  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await webpush.sendNotification(subscription, JSON.stringify(payload), {
        TTL: Math.max(0, Math.floor(ttlSeconds)),
      });
      return "sent";
    } catch (err) {
      const statusCode =
        (err as { statusCode?: number }).statusCode ??
        (err as { status?: number }).status ?? 0;
      if (statusCode === 404 || statusCode === 410) {
        if (sub.id !== null && sub.id !== undefined) {
          await client.from("gyste_push_subscriptions").delete().eq("id", sub.id);
        }
        return "expired";
      }
      lastError = err as Error;
      if (attempt < 2) {
        await new Promise((resolve) =>
          setTimeout(resolve, [500, 1000][attempt]),
        );
      }
    }
  }
  console.error(
    "gyste-push-v2 send failed (tras 3 intentos):",
    lastError ? lastError.message : "sin detalle",
  );
  return "failed";
}

// ---- v2.4: recuperación persistente, idempotencia y re-impulso ----

type FailedDeliveryRow = {
  job: string;
  notification_id: string;
  recipient_id: string | null;
  sender_id: string | null;
  kind: string;
  title: string;
  body: string;
  status: string;
  attempt_count: number;
  last_error: string | null;
  next_retry_at: string | null;
  // v2.4.2: reclamación de la recuperación (columnas de
  // push-retry-claim-v01.sql). claim_token es el token propietario
  // vigente; claim_expires_at, su caducidad. En las filas que devuelve
  // el camino de deliver no se usan.
  claim_token?: string | null;
  claim_expires_at?: string | null;
};

type DeliveryResultItem = {
  device_id: string;
  subscription_id: string;
  status: DeliveryResultStatus;
  reason?: string;
  provider_accepted?: boolean;
  action?: string;
};

/**
 * NOTA v2.4.1: el registro inicial del trabajo reclamado en
 * gyste_push_failed_deliveries YA NO se hace desde aquí. En la v2.4 lo
 * insertaba una función recordFailedDelivery DESPUÉS de reclamar, y si
 * el proceso moría entre la reclamación y el INSERT, el trabajo se
 * perdía. Desde la v2.4.1 el registro lo hace el RPC envoltorio
 * gyste_push_claim_record_v1 dentro de la misma transacción que la
 * reclamación (ver claimAndRecord y push-claim-record-v01.sql): si la
 * entrega llega hasta aquí, el trabajo YA está registrado
 * (attempt_count 1, estado 'pending'). Aquí solo quedan la lectura y la
 * actualización de esa fila.
 */

/**
 * Actualiza la fila del trabajo registrado (contenido, estado, error,
 * próximo reintento). Best-effort: si falla, solo queda en los
 * registros; la entrega no se bloquea por no poder actualizar su fila.
 *
 * v2.4.2: esta escritura SIN condiciones SOLO es segura en el camino
 * de deliver, donde el trabajo es de un solo uso y un solo propietario
 * por construcción (la reclamación atómica de la v2.4.1). El camino de
 * recuperación NO la usa: usa updateFailedDeliveryClaimed, que exige
 * el token de reclamación vigente.
 */
async function updateFailedDelivery(
  client: ServiceClient,
  job: string,
  patch: Record<string, unknown>,
): Promise<void> {
  const { error } = await client
    .from("gyste_push_failed_deliveries")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("job", job);
  if (error) {
    console.error(
      "gyste-push-v2: no se pudo actualizar el trabajo registrado:",
      error.message,
    );
  }
}

// ---- v2.4.2 (ERROR 002): reclamación atómica de la recuperación ----
//
// En la v2.4.1, processRetryJob leía la fila y DESPUÉS escribía el
// contador incrementado y el resultado con la actualización sin
// condiciones de arriba: dos procesos simultáneos podían procesar el
// mismo trabajo y pisarse. Desde la v2.4.2 el trabajo de recuperación
// se reclama con los RPC de push-retry-claim-v01.sql ANTES de
// procesarlo, y toda escritura de resultado exige el token vigente.

/** Un trabajo de recuperación ya reclamado por este proceso. */
type ClaimedRetry = {
  row: FailedDeliveryRow;
  claimToken: string;
};

type ClaimRetryResult =
  | { kind: "claimed"; claimed: ClaimedRetry }
  | { kind: "not_pending" }
  | { kind: "in_progress" }
  | { kind: "exhausted" }
  | { kind: "missing_function" }
  | { kind: "error"; message: string };

/**
 * Interpreta la respuesta jsonb de los RPC de reclamación
 * (gyste_push_claim_retry_v1 y cada elemento de
 * gyste_push_claim_due_retries_v1): { outcome, job, claim_token,
 * notification_id, recipient_id, sender_id, kind, title, body,
 * status, attempt_count, last_error, next_retry_at, claim_expires_at }.
 * Devuelve null si la forma no es la esperada.
 */
function parseClaimedRetry(raw: unknown): ClaimedRetry | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.job !== "string" || typeof r.claim_token !== "string") {
    return null;
  }
  return {
    claimToken: r.claim_token,
    row: {
      job: r.job,
      notification_id: String(r.notification_id ?? ""),
      recipient_id: (r.recipient_id as string | null) ?? null,
      sender_id: (r.sender_id as string | null) ?? null,
      kind: String(r.kind ?? ""),
      title: String(r.title ?? ""),
      body: String(r.body ?? ""),
      status: String(r.status ?? "pending"),
      attempt_count: Number(r.attempt_count ?? 0),
      last_error: (r.last_error as string | null) ?? null,
      next_retry_at: (r.next_retry_at as string | null) ?? null,
      claim_token: r.claim_token,
      claim_expires_at: (r.claim_expires_at as string | null) ?? null,
    },
  };
}

/**
 * Reclama UN trabajo de recuperación (acción "retry") con el RPC
 * gyste_push_claim_retry_v1: UNA operación atómica que comprueba el
 * estado, pone el token propietario con caducidad e incrementa el
 * contador (o pasa la fila a 'dead' si los intentos están agotados).
 * Si el RPC no existe, devuelve missing_function y el llamante
 * responde deployment_incomplete SIN procesar nada (no se vuelve al
 * camino con carrera de la v2.4.1).
 */
async function claimRetryJob(
  client: ServiceClient,
  job: string,
): Promise<ClaimRetryResult> {
  const { data, error } = await client.rpc("gyste_push_claim_retry_v1", {
    p_job: job,
    p_max_attempts: MAX_DELIVERY_ATTEMPTS,
    p_ttl_seconds: RETRY_CLAIM_TTL_SECONDS,
  });
  if (error) {
    if (
      classifyClaimRetryError(error, "gyste_push_claim_retry_v1") ===
        "missing_function"
    ) {
      return { kind: "missing_function" };
    }
    return { kind: "error", message: error.message };
  }
  const outcome =
    data && typeof data === "object"
      ? String((data as Record<string, unknown>).outcome ?? "")
      : "";
  if (outcome === "claimed") {
    const claimed = parseClaimedRetry(data);
    if (!claimed) {
      return {
        kind: "error",
        message: "respuesta inesperada de gyste_push_claim_retry_v1",
      };
    }
    return { kind: "claimed", claimed };
  }
  if (outcome === "not_pending") return { kind: "not_pending" };
  if (outcome === "in_progress") return { kind: "in_progress" };
  if (outcome === "exhausted") return { kind: "exhausted" };
  return {
    kind: "error",
    message: "respuesta inesperada de gyste_push_claim_retry_v1",
  };
}

/**
 * Reclama EN LOTE los trabajos vencidos (acción "retry_due") con el
 * RPC gyste_push_claim_due_retries_v1: una sola operación atómica que
 * devuelve hasta `limit` trabajos ya reclamados, cada uno con su
 * token. Dos llamadas solapadas nunca reciben el mismo trabajo
 * (SKIP LOCKED + condición de reclamación vigente en la propia
 * actualización). Si el RPC no existe, missing_function y el llamante
 * responde deployment_incomplete sin procesar nada.
 */
async function claimDueRetryJobs(
  client: ServiceClient,
  limit: number,
): Promise<
  | { kind: "claimed"; jobs: ClaimedRetry[] }
  | { kind: "missing_function" }
  | { kind: "error"; message: string }
> {
  const { data, error } = await client.rpc(
    "gyste_push_claim_due_retries_v1",
    {
      p_limit: limit,
      p_max_attempts: MAX_DELIVERY_ATTEMPTS,
      p_ttl_seconds: RETRY_CLAIM_TTL_SECONDS,
    },
  );
  if (error) {
    if (
      classifyClaimRetryError(error, "gyste_push_claim_due_retries_v1") ===
        "missing_function"
    ) {
      return { kind: "missing_function" };
    }
    return { kind: "error", message: error.message };
  }
  const list =
    data && typeof data === "object"
      ? (data as Record<string, unknown>).claimed
      : null;
  if (!Array.isArray(list)) {
    return {
      kind: "error",
      message: "respuesta inesperada de gyste_push_claim_due_retries_v1",
    };
  }
  const jobs: ClaimedRetry[] = [];
  for (const item of list) {
    const parsed = parseClaimedRetry(item);
    if (parsed) jobs.push(parsed);
  }
  return { kind: "claimed", jobs };
}

/**
 * Escribe el resultado de un re-impulso EXIGIENDO la reclamación
 * vigente: la actualización solo se aplica si la fila sigue teniendo
 * nuestro token y la reclamación no ha caducado (condiciones en la
 * propia actualización vía PostgREST; la regla equivalente probada es
 * canWriteRetryResult en validators.ts). Devuelve true si se escribió
 * (1 fila) y false si la escritura fue rechazada (0 filas: la
 * reclamación caducó o el trabajo pasó a otro proceso) o falló: en
 * ese caso el llamante NO debe dar el trabajo por actualizado ni
 * pisar el resultado del propietario actual. Con release=true (la
 * escritura final de un procesamiento), la reclamación se libera
 * (token a null) en la misma escritura.
 */
async function updateFailedDeliveryClaimed(
  client: ServiceClient,
  job: string,
  claimToken: string,
  patch: Record<string, unknown>,
  release: boolean,
): Promise<boolean> {
  const fullPatch: Record<string, unknown> = {
    ...patch,
    updated_at: new Date().toISOString(),
  };
  if (release) {
    fullPatch.claim_token = null;
    fullPatch.claim_claimed_at = null;
    fullPatch.claim_expires_at = null;
  }
  const { data, error } = await client
    .from("gyste_push_failed_deliveries")
    .update(fullPatch)
    .eq("job", job)
    .eq("claim_token", claimToken)
    .gt("claim_expires_at", new Date().toISOString())
    .select("job");
  if (error) {
    console.error(
      "gyste-push-v2: no se pudo escribir el resultado del re-impulso:",
      error.message,
    );
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

/**
 * Reclama el envío a un dispositivo (idempotencia por notification_id +
 * device_id, RPC gyste_push_try_claim_send, ver
 * push-delivery-log-v01.sql). Devuelve { claimed:true } si se puede
 * enviar, o { claimed:false, alreadySent:true } si este dispositivo ya
 * aceptó esta notificación (no volver a enviar). Lanza una excepción si
 * el RPC falla: fail closed, no se envía nada (la migración debe estar
 * ejecutada antes de desplegar).
 */
async function claimSend(
  client: ServiceClient,
  notificationId: string,
  deviceId: string,
  subscriptionId: unknown,
): Promise<{ claimed: boolean; alreadySent: boolean }> {
  const { data, error } = await client.rpc("gyste_push_try_claim_send", {
    p_notification_id: notificationId,
    p_device_id: deviceId,
    p_subscription_id: subscriptionId ?? null,
  });
  if (error) {
    throw new Error("gyste-push-v2 delivery-log RPC error: " + error.message);
  }
  if (data === true) return { claimed: true, alreadySent: false };
  return { claimed: false, alreadySent: true };
}

/**
 * Marca el resultado de un envío reclamado en el registro de entregas:
 * "accepted" (el proveedor aceptó: NO reenviar) o "expired" (el
 * proveedor devolvió 404/410: la suscripción se borró). Best-effort:
 * si falla, solo queda en los registros.
 */
async function markSendResult(
  client: ServiceClient,
  notificationId: string,
  deviceId: string,
  status: "accepted" | "expired",
): Promise<void> {
  const { error } = await client
    .from("gyste_push_delivery_log")
    .update({ status })
    .eq("notification_id", notificationId)
    .eq("device_id", deviceId);
  if (error) {
    console.error(
      "gyste-push-v2: no se pudo marcar el envío en el registro:",
      error.message,
    );
  }
}

/**
 * Libera la reclamación de un envío que falló de forma temporal: borra
 * la fila en estado "sending" para que el re-impulso pueda volver a
 * reclamarlo. Si no se borrara, el re-impulso lo vería como ya enviado.
 * Best-effort: si falla, solo queda en los registros (la reclamación
 * obsoleta se recupera sola a los 10 minutos por el RPC).
 */
async function releaseSendClaim(
  client: ServiceClient,
  notificationId: string,
  deviceId: string,
): Promise<void> {
  const { error } = await client
    .from("gyste_push_delivery_log")
    .delete()
    .eq("notification_id", notificationId)
    .eq("device_id", deviceId)
    .eq("status", "sending");
  if (error) {
    console.error(
      "gyste-push-v2: no se pudo liberar la reclamación de envío:",
      error.message,
    );
  }
}

type CallInvite = {
  callId: string;
  callerId: string;
  recipientId: string;
  video: boolean;
  expiresAtMs: number;
  // v2.5 (ERROR 004): estado persistido de la invitación
  // (pending/accepted/rejected/expired/cancelled). Si la columna aún
  // no existe en una base sin migrar, la lectura la pide igual y el
  // llamante degrada a "pending" (ver readCallInvite).
  status: string;
};

/**
 * v2.5 (Misión 1): lee los metadatos de una invitación de llamada
 * (tabla gyste_call_invites, ver push-call-invites-v01.sql) por el id
 * de su notificación. Devuelve null si no hay fila (la notificación de
 * tipo "call" se entrega entonces como un aviso normal, sin metadatos:
 * degradación segura, nunca un error inventado). Lanza si la LECTURA
 * falla (el llamante decide; en runDelivery un fallo de lectura aquí NO
 * bloquea la entrega: se trata como "sin metadatos" y se continúa, para
 * no perder el aviso por una tabla auxiliar).
 * La fila es un dato NO confiable (la inserta el cliente de quien
 * llama): runDelivery comprueba que caller_id y recipient_id coinciden
 * con el actor_id y el user_id reales de la notificación antes de
 * usarla; si no coinciden, se ignora.
 */
async function readCallInvite(
  client: ServiceClient,
  notificationId: string,
): Promise<CallInvite | null> {
  const { data, error } = await client
    .from("gyste_call_invites")
    .select("call_id,caller_id,recipient_id,video,expires_at,status")
    .eq("notification_id", notificationId)
    .maybeSingle();
  if (error) {
    throw new Error("gyste-push-v2 call-invite read error: " + error.message);
  }
  if (!data) return null;
  const row = data as Record<string, unknown>;
  const callId = String(row.call_id ?? "");
  const callerId = String(row.caller_id ?? "");
  const recipientId = String(row.recipient_id ?? "");
  const expiresAtMs = Date.parse(String(row.expires_at ?? ""));
  if (
    !isValidUuid(callId) || !isValidUuid(callerId) ||
    !isValidUuid(recipientId) || Number.isNaN(expiresAtMs)
  ) {
    return null;
  }
  const status = typeof row.status === "string" ? row.status : "pending";
  return {
    callId,
    callerId,
    recipientId,
    video: row.video === true,
    expiresAtMs,
    status,
  };
}

/**
 * Ejecuta la entrega de una notificación ya reclamada (o re-impulsada):
 * límite de envíos, bloqueo bilateral, suscripciones y envío por
 * dispositivo, con idempotencia y confirmación por dispositivo. La usan
 * tanto "deliver" como "retry", para no duplicar el camino. Asume que
 * webpush ya tiene las claves VAPID configuradas (setVapidDetails lo
 * hace el handler antes de llamar aquí).
 * Actualiza la fila del trabajo registrado (si existe) con el resultado:
 * 'sent' (al menos un dispositivo aceptó, o ya se había aceptado antes),
 * 'dead' (terminal: bloqueo, contenido inválido, todos expirados,
 * intentos agotados) o 'pending' (reintentable: próximo reintento con
 * retroceso creciente; si se agotan los intentos, pasa a 'dead').
 *
 * v2.4.2: si retryClaimToken viene dado (el llamante es un re-impulso
 * que reclamó el trabajo), la escritura final se hace con
 * updateFailedDeliveryClaimed y libera la reclamación; el resultado
 * incluye claimLost:true si esa escritura fue rechazada (la
 * reclamación caducó o el trabajo pasó a otro proceso), para que el
 * llamante responda retry_claim_lost en vez del resultado de la
 * entrega. En el camino de deliver no hay token: la escritura es la
 * directa de siempre (trabajo de un solo propietario).
 */
async function runDelivery(
  client: ServiceClient,
  content: DeliveryContent,
  job: string,
  recorded: boolean,
  attemptCount: number,
  retryClaimToken?: string,
): Promise<
  { httpStatus: number; body: Record<string, unknown>; claimLost?: boolean }
> {
  async function finish(
    code: string | null,
    outcome: "sent" | "dead" | "pending",
    httpStatus: number,
    body: Record<string, unknown>,
  ): Promise<
    { httpStatus: number; body: Record<string, unknown>; claimLost?: boolean }
  > {
    let claimLost = false;
    if (recorded) {
      let status = outcome;
      let lastError = code;
      let nextRetryAt: string | null = null;
      if (outcome === "pending") {
        // Red de seguridad: un fallo terminal nunca debe quedar
        // pendiente, aunque el llamante lo pida (ver failureKind).
        if (code !== null && failureKind(code) === "terminal") {
          status = "dead";
          lastError = code;
        } else if (attemptCount >= MAX_DELIVERY_ATTEMPTS) {
          status = "dead";
          lastError = "max_attempts_reached";
        } else {
          nextRetryAt = new Date(
            Date.now() + retryDelayMs(attemptCount),
          ).toISOString();
        }
      }
      if (retryClaimToken) {
        const written = await updateFailedDeliveryClaimed(
          client,
          job,
          retryClaimToken,
          {
            status,
            last_error: lastError,
            next_retry_at: nextRetryAt,
          },
          true,
        );
        if (!written) {
          claimLost = true;
          console.error(
            "gyste-push-v2: la escritura final del re-impulso fue rechazada (reclamación perdida); job:",
            job,
          );
        }
      } else {
        await updateFailedDelivery(client, job, {
          status,
          last_error: lastError,
          next_retry_at: nextRetryAt,
        });
      }
    }
    return { httpStatus, body, ...(claimLost ? { claimLost: true } : {}) };
  }

  // 6d. Límite de envíos ATÓMICO y FAIL CLOSED: si falla, NO se envía.
  // NO se reintenta: el RPC tiene efecto secundario (incrementa el
  // contador) y reintentarlo contaría dos veces. Solo si hay remitente
  // real (actor_id). Una notificación del sistema (sin actor) no la
  // envía un usuario, así que no hay remitente que limitar.
  if (content.senderId) {
    const limit = await checkRateLimitAtomic(client, content.senderId);
    if (!limit.allowed) {
      const isLimit = limit.retryAfterSeconds !== undefined;
      const code = isLimit ? "rate_limited" : "rate_limit_unavailable";
      return await finish(code, "pending", isLimit ? 429 : 500, {
        ok: false,
        code,
        retryable: recorded,
        job,
        message: isLimit
          ? `Has alcanzado el límite de ${RATE_LIMIT_PER_HOUR} notificaciones por hora.`
          : "No se pudo comprobar el límite de envíos. No se envió nada; el trabajo queda registrado para re-impulsarlo.",
        ...(isLimit ? { retry_after_seconds: limit.retryAfterSeconds } : {}),
      });
    }
  }

  // 6e. Bloqueo bilateral (gyste_blocks, ambos sentidos). La conversación
  // previa NO basta. Se reintenta la consulta; si sigue fallando, se
  // bloquea (fail closed) y no se envía. Solo si hay remitente real.
  // Un bloqueo es terminal: reintentarlo no sirve (el bloqueo seguiría
  // ahí); la fila pasa a 'dead' y no se vuelve a impulsar.
  if (content.senderId && content.senderId !== content.recipientId) {
    let blocked = true;
    try {
      blocked = await withRetry(() =>
        isBlocked(client, content.senderId as string, content.recipientId),
      );
    } catch (err) {
      console.error(
        "gyste-push-v2 blocks check failed tras reintentos:",
        (err as Error).message,
      );
      blocked = true; // fail closed
    }
    if (blocked) {
      return await finish("blocked", "dead", 403, {
        ok: false,
        code: "blocked",
        retryable: false,
        job,
        message:
          "No se puede enviar la notificación: existe un bloqueo entre el remitente y el destinatario.",
      });
    }
  }

  // 6f. Suscripciones del destinatario: MÁXIMO 5 dispositivos.
  // Orden: updated_at descendente (created_at NO existe en la tabla).
  // Solo dispositivos con device_id no nulo. La lectura se reintenta.
  // Sin suscripción es TERMINAL (no reintentable): no hay ningún
  // dispositivo al que enviar, y reintentarlo no serviría; si el usuario
  // registra un dispositivo después, la siguiente notificación (su
  // propio trabajo) ya lo encontrará. La fila pasa a 'dead'.
  let subs: Array<Record<string, unknown>>;
  try {
    subs = await withRetry(() =>
      readSubscriptions(client, content.recipientId),
    );
  } catch (err) {
    console.error(
      "gyste-push-v2 subsError tras reintentos:",
      (err as Error).message,
      "job:", job,
      "notification:", content.noticeId,
    );
    return await finish("read_failed", "pending", 500, {
      ok: false,
      code: "server_error",
      retryable: recorded,
      job,
      message:
        "No se pudieron leer las suscripciones push tras varios intentos. El trabajo queda registrado para re-impulsarlo.",
    });
  }
  if (!subs || subs.length === 0) {
    return await finish("no_subscription", "dead", 404, {
      ok: false,
      code: "no_subscription",
      retryable: false,
      job,
      message:
        "El destinatario no tiene ninguna suscripción push registrada.",
    });
  }

  // 6g0. v2.5 (Misión 1): invitaciones de llamada. Si la notificación
  // es de tipo "call", se leen sus metadatos de gyste_call_invites.
  // - Si la invitación YA CADUCÓ, no se envía nada y el trabajo pasa a
  //   'dead' (code "call_expired", terminal): avisar ahora de una
  //   llamada que ya no existe sería un aviso falso. Esto también
  //   cubre los re-impulsos tardíos de trabajos de llamadas.
  // - Si no hay fila de invitación (o la lectura falla), se entrega
  //   como un aviso normal sin metadatos: degradación segura.
  // - El bloqueo bilateral ya se comprobó en 6e para TODAS las
  //   notificaciones con remitente: con bloqueo en cualquier sentido,
  //   la invitación de llamada tampoco se envía.
  let callInvite: CallInvite | null = null;
  if (content.kind === "call") {
    try {
      callInvite = await readCallInvite(client, content.noticeId);
    } catch (err) {
      console.error(
        "gyste-push-v2 call-invite read error (se entrega sin metadatos):",
        (err as Error).message,
        "job:", job,
        "notification:", content.noticeId,
      );
      callInvite = null;
    }
    // La fila de invitación la escribió el cliente de quien llama: si
    // no coincide con el remitente y el destinatario REALES de la
    // notificación, se ignora (no se deja que un cliente escriba
    // invitaciones en nombre de otro).
    if (
      callInvite &&
      (callInvite.callerId !== content.senderId ||
        callInvite.recipientId !== content.recipientId)
    ) {
      console.error(
        "gyste-push-v2 call-invite: caller/recipient no coinciden con la notificación; se ignora la invitación",
        "job:", job,
        "notification:", content.noticeId,
      );
      callInvite = null;
    }
    // ERROR 004: si la invitación persistida ya no está vigente
    // (aceptada por otra vía, rechazada, cancelada por quien llama o
    // marcada caducada), tampoco se envía: el aviso llegaría tarde a
    // una llamada que ya se resolvió.
    if (
      callInvite && callInvite.status !== "pending"
    ) {
      return await finish("call_not_live", "dead", 200, {
        ok: false,
        code: "call_not_live",
        retryable: false,
        job,
        message:
          "La invitación de llamada ya no estaba vigente al ir a entregarla (estado: " +
          callInvite.status + "): no se envió ningún aviso.",
      });
    }
    if (callInvite && callInvite.expiresAtMs <= Date.now()) {
      return await finish("call_expired", "dead", 200, {
        ok: false,
        code: "call_expired",
        retryable: false,
        job,
        message:
          "La invitación de llamada ya había caducado al ir a entregarla: no se envió ningún aviso.",
      });
    }
  }

  // 6g. Enviar a cada suscripción con el payload que espera sw.js.
  // Antes de enviar, se re-validan el endpoint y las claves de cada
  // suscripción; las inválidas no se envían (se cuentan como failed).
  // Y se reclama el envío en el registro de entregas: si este
  // dispositivo ya aceptó esta notificación, no se vuelve a enviar
  // (skipped_duplicate). Si el RPC del registro falla, se aborta toda
  // la entrega (fail closed): no se sabe qué se envió ya.
  // v2.4.1: antes de reclamar, se mira la fila actual del registro. Si
  // es una reclamación 'sending' OBSOLETA (el proceso anterior se cayó
  // después de enviar pero antes de marcar 'accepted'), se consulta
  // gyste_push_receipts: si el teléfono confirmó la recepción, el envío
  // original SÍ llegó — se marca 'accepted' y NO se reenvía. Sin
  // receipt, se sigue el camino normal (el RPC recupera la reclamación
  // obsoleta y se reenvía; la ventana teórica restante está documentada
  // en INSTRUCCIONES_PUSH.md §8). Si estas lecturas fallan, se continúa
  // con la reclamación atómica (que sí es fail closed): la mitigación
  // es una mejora sobre el comportamiento v2.4, no un requisito para
  // enviar.
  // El contenido (title/body) solo se envía si la vista previa calculada
  // no está vacía Y la suscripción tiene preview=true (preferencia
  // explícita). Si no, el SW muestra el texto genérico.
  const results: DeliveryResultItem[] = [];
  for (const sub of subs) {
    const endpoint = String(sub.endpoint ?? "");
    const p256dh = String(sub.p256dh ?? "");
    const auth = String(sub.auth ?? "");
    const deviceId = String(sub.device_id ?? "");
    if (!isValidPushEndpoint(endpoint) || !isValidPushKeys(p256dh, auth)) {
      console.error(
        "gyste-push-v2: suscripción con endpoint o claves inválidos, no se envía:",
        String(sub.id),
      );
      results.push({
        device_id: deviceId,
        subscription_id: String(sub.id),
        status: "failed",
        reason: "endpoint_or_keys_invalid",
      });
      continue;
    }
    // v2.4.1: reclamación obsoleta + receipt = el envío original llegó.
    {
      const { data: logData, error: logError } = await client
        .from("gyste_push_delivery_log")
        .select("status,sent_at")
        .eq("notification_id", content.noticeId)
        .eq("device_id", deviceId)
        .maybeSingle();
      if (logError) {
        console.error(
          "gyste-push-v2 delivery-log read error (se continúa con la reclamación):",
          logError.message,
        );
      } else if (logData) {
        const logRow = logData as { status: string; sent_at: string };
        const sentAtMs = Date.parse(logRow.sent_at);
        const isStaleSending = logRow.status === "sending" &&
          !Number.isNaN(sentAtMs) &&
          Date.now() - sentAtMs > STALE_SEND_CLAIM_MS;
        if (isStaleSending) {
          let receiptExists = false;
          const { data: receiptData, error: receiptError } = await client
            .from("gyste_push_receipts")
            .select("notice_id")
            .eq("notice_id", content.noticeId)
            .eq("device_id", deviceId)
            .maybeSingle();
          if (receiptError) {
            console.error(
              "gyste-push-v2 receipts read error (se continúa con la reclamación):",
              receiptError.message,
            );
          } else {
            receiptExists = !!receiptData;
          }
          if (
            resendDecision({
              logStatus: logRow.status,
              logSentAt: logRow.sent_at,
              receiptExists,
              nowMs: Date.now(),
            }) === "skip_receipt_confirmed"
          ) {
            // El teléfono confirmó la recepción: el envío original
            // llegó aunque su proceso muriera antes de marcarlo. Se
            // marca 'accepted' y NO se reenvía (sin duplicado).
            await markSendResult(client, content.noticeId, deviceId, "accepted");
            results.push({
              device_id: deviceId,
              subscription_id: String(sub.id),
              status: "skipped_duplicate",
              reason: "receipt_confirmed",
            });
            continue;
          }
        }
      }
    }
    let claim: { claimed: boolean; alreadySent: boolean };
    try {
      claim = await claimSend(
        client,
        content.noticeId,
        deviceId,
        sub.id,
      );
    } catch (err) {
      console.error(
        "gyste-push-v2 delivery-log RPC error:",
        (err as Error).message,
        "job:", job,
        "notification:", content.noticeId,
      );
      return await finish("delivery_log_unavailable", "pending", 500, {
        ok: false,
        code: "delivery_log_unavailable",
        retryable: recorded,
        job,
        message:
          "No se pudo comprobar el registro de entregas (¿migración push-delivery-log-v01.sql sin ejecutar?). No se envió nada; el trabajo queda registrado para re-impulsarlo.",
      });
    }
    if (!claim.claimed) {
      // El registro dice que este dispositivo ya aceptó la notificación
      // (o hay un envío en curso): no duplicar.
      results.push({
        device_id: deviceId,
        subscription_id: String(sub.id),
        status: "skipped_duplicate",
        reason: "already_sent",
      });
      continue;
    }
    // v2.5 (Misión 1): contenido y metadatos del payload.
    // - Notificaciones normales: la regla de siempre (title/body solo
    //   si hay vista previa calculada Y la suscripción acepta preview).
    // - Llamadas con metadatos: el cuerpo es la etiqueta de la llamada
    //   ("Videollamada entrante" / "Llamada de voz entrante") y el
    //   título es "{nombre} te está llamando…" (content.title, de la
    //   fila de la notificación): ambos viajan solo si la suscripción
    //   acepta preview. Los METADATOS de la llamada (call) viajan
    //   siempre: son el enrutado del aviso, no contenido. Y el TTL del
    //   push es el tiempo que queda hasta la caducidad de la
    //   invitación (el resto conserva las 24 h de siempre).
    // - receiptTokens: tokens de alcance limitado por (notificación,
    //   dispositivo, estado) para que el SW confirme la recepción sin
    //   JWT. Se generan DESPUÉS de reclamar el envío (solo los recibe
    //   quien de verdad va a recibir el push) y solo si
    //   PUSH_RECEIPT_SECRET está configurado.
    // - from (solo kind "message"): uid del actor como dato de
    //   enrutado para la tabla blanca de destinos del SW (abrir esa
    //   conversación). En las llamadas el actor viaja en call.from.
    let preview = content.body !== "" && sub.preview !== false;
    let body = content.body;
    let ttlSeconds = 86400;
    let callFields:
      | { callId: string; from: string; video: boolean; expiresAt: number }
      | undefined;
    if (callInvite) {
      preview = sub.preview !== false;
      body = callInvite.video
        ? "Videollamada entrante"
        : "Llamada de voz entrante";
      callFields = {
        callId: callInvite.callId,
        from: content.senderId ?? "",
        video: callInvite.video,
        expiresAt: callInvite.expiresAtMs,
      };
      ttlSeconds = Math.max(0, (callInvite.expiresAtMs - Date.now()) / 1000);
    }
    const nowSec = Date.now() / 1000;
    const [tokenReceived, tokenOpened] = await Promise.all([
      createReceiptToken(
        PUSH_RECEIPT_SECRET,
        content.noticeId,
        deviceId,
        "received",
        nowSec,
      ),
      createReceiptToken(
        PUSH_RECEIPT_SECRET,
        content.noticeId,
        deviceId,
        "opened",
        nowSec,
      ),
    ]);
    const payloadToSend = buildPushPayload({
      uid: content.recipientId,
      deviceId,
      kind: content.kind,
      noticeId: content.noticeId,
      title: content.title,
      body,
      preview,
      ...(tokenReceived && tokenOpened
        ? { receiptTokens: { received: tokenReceived, opened: tokenOpened } }
        : {}),
      ...(content.kind === "message" && content.senderId
        ? { from: content.senderId }
        : {}),
      ...(callFields ? { call: callFields } : {}),
    });
    const outcome = await sendToSubscription(
      client,
      { id: sub.id, endpoint, p256dh, auth },
      payloadToSend,
      ttlSeconds,
    );
    // Nunca devolver el endpoint push del destinatario: es una credencial
    // del dispositivo. Solo el identificador de dispositivo y de fila,
    // y el estado. "accepted" = el proveedor aceptó el push (HTTP 201);
    // NO es "recibido en el teléfono" (eso solo lo confirma "receipt").
    if (outcome === "sent") {
      await markSendResult(client, content.noticeId, deviceId, "accepted");
      results.push({
        device_id: deviceId,
        subscription_id: String(sub.id),
        status: "accepted",
        reason: "provider_accepted",
        provider_accepted: true,
      });
    } else if (outcome === "expired") {
      await markSendResult(client, content.noticeId, deviceId, "expired");
      results.push({
        device_id: deviceId,
        subscription_id: String(sub.id),
        status: "expired",
        reason: "subscription_expired",
        action: "suscripción eliminada de la tabla",
      });
    } else {
      // Fallo temporal: liberar la reclamación para que el re-impulso
      // pueda volver a reclamar este dispositivo.
      await releaseSendClaim(client, content.noticeId, deviceId);
      results.push({
        device_id: deviceId,
        subscription_id: String(sub.id),
        status: "failed",
        reason: "send_failed",
      });
    }
  }

  const summary = summarizeDeliveryResults(results);
  const body: Record<string, unknown> = {
    ok: true,
    sent: summary.sent,
    accepted_by_provider: summary.accepted_by_provider,
    failed: summary.failed,
    expired_removed: summary.expired_removed,
    skipped_duplicates: summary.skipped_duplicates,
    subscriptions_total: subs.length,
    retryable: summary.failed > 0,
    results,
  };
  if (
    summary.accepted_by_provider > 0 ||
    summary.skipped_duplicates === subs.length
  ) {
    // Al menos un dispositivo aceptó, o todos ya lo habían aceptado
    // antes: la entrega está hecha.
    return await finish(null, "sent", 200, body);
  }
  if (summary.expired_removed === subs.length && subs.length > 0) {
    // Todos los dispositivos expiraron: no hay nada que reintentar.
    return await finish("all_expired", "dead", 200, body);
  }
  // Nada aceptado y algún fallo: queda pendiente para re-impulsarlo.
  return await finish("send_failed", "pending", 200, body);
}

/**
 * Respuesta cuando el procesamiento de un re-impulso terminó pero su
 * escritura final fue rechazada porque la reclamación ya no era suya
 * (caducó o el trabajo pasó a otro proceso): este proceso NO pisó el
 * resultado del propietario actual (v2.4.2).
 */
function retryClaimLostResponse(
  job: string,
): { httpStatus: number; body: Record<string, unknown> } {
  return {
    httpStatus: 200,
    body: {
      ok: false,
      code: "retry_claim_lost",
      retryable: true,
      job,
      message:
        "La reclamación de este trabajo caducó durante el procesamiento y el resultado no se escribió: el trabajo lo tiene otro proceso o sigue pendiente para el siguiente re-impulso.",
    },
  };
}

/**
 * Procesa UN trabajo de recuperación YA RECLAMADO por este proceso
 * (v2.4.2): el contador de intentos ya viene incrementado por el RPC
 * de reclamación, y TODAS las escrituras sobre la fila exigen el
 * token vigente (updateFailedDeliveryClaimed). Si una escritura es
 * rechazada (0 filas), este proceso perdió la reclamación: no escribe
 * nada más y responde retry_claim_lost. El resto del camino es el de
 * siempre: contenido guardado o relectura, y runDelivery (límite,
 * bloqueo, suscripciones, envío con idempotencia). Lo usan la acción
 * "retry" (tras reclamar con claimRetryJob) y la acción "retry_due"
 * (tras reclamar el lote con claimDueRetryJobs). Asume que webpush ya
 * tiene las claves VAPID configuradas (setVapidDetails lo hace el
 * handler antes de llamar aquí).
 */
async function processClaimedRetryJob(
  client: ServiceClient,
  claimed: ClaimedRetry,
): Promise<{ httpStatus: number; body: Record<string, unknown> }> {
  const { row, claimToken } = claimed;
  const job = row.job;
  // El RPC ya contó este re-impulso como un intento más.
  const attemptCount = row.attempt_count;
  // Contenido: el guardado al reclamar la entrega. Si no se guardó
  // (la lectura de la notificación falló en deliver), releer la
  // notificación ahora. La relectura es lo único que puede fallar aquí
  // de forma temporal; el resto del camino (límite, bloqueo,
  // suscripciones, envío) lo hace runDelivery con sus propios
  // reintentos.
  let content: DeliveryContent | null = null;
  if (row.recipient_id) {
    content = {
      recipientId: row.recipient_id,
      senderId: row.sender_id,
      title: row.title,
      body: row.body,
      kind: row.kind,
      noticeId: row.notification_id,
    };
    if (content.title.length > 100 || content.body.length > 240) {
      await updateFailedDeliveryClaimed(client, job, claimToken, {
        status: "dead",
        last_error: "schema_mismatch",
        next_retry_at: null,
      }, true);
      return {
        httpStatus: 500,
        body: {
          ok: false,
          code: "schema_mismatch",
          retryable: false,
          job,
          message:
            "El contenido guardado del trabajo supera la longitud permitida.",
        },
      };
    }
  } else {
    // Capturar el id en una constante: dentro del cierre de withRetry
    // TypeScript no conserva el estrechamiento de `row`.
    const notificationId = row.notification_id;
    try {
      content = await withRetry(() =>
        readDeliveryContent(client, notificationId),
      );
    } catch (err) {
      console.error(
        "gyste-push-v2 retry: no se pudo releer la notificación tras reintentos:",
        (err as Error).message,
        "job:", job,
        "notification:", row.notification_id,
      );
      const written = await updateFailedDeliveryClaimed(
        client,
        job,
        claimToken,
        {
          status: "pending",
          last_error: "read_failed",
          next_retry_at: new Date(
            Date.now() + retryDelayMs(attemptCount),
          ).toISOString(),
        },
        true,
      );
      if (!written) return retryClaimLostResponse(job);
      return {
        httpStatus: 500,
        body: {
          ok: false,
          code: "schema_mismatch",
          retryable: true,
          job,
          message:
            "No se pudo leer la notificación del trabajo tras varios intentos. El trabajo sigue pendiente; inténtalo de nuevo.",
        },
      };
    }
    if (!content) {
      await updateFailedDeliveryClaimed(client, job, claimToken, {
        status: "dead",
        last_error: "schema_mismatch",
        next_retry_at: null,
      }, true);
      return {
        httpStatus: 500,
        body: {
          ok: false,
          code: "schema_mismatch",
          retryable: false,
          job,
          message:
            "La notificación del trabajo no existe o no trae los campos esperados. Revisar gyste_notifications.",
        },
      };
    }
    if (content.title.length > 100 || content.body.length > 240) {
      await updateFailedDeliveryClaimed(client, job, claimToken, {
        status: "dead",
        last_error: "schema_mismatch",
        next_retry_at: null,
      }, true);
      return {
        httpStatus: 500,
        body: {
          ok: false,
          code: "schema_mismatch",
          retryable: false,
          job,
          message:
            "El título o la vista previa superan la longitud permitida.",
        },
      };
    }
    // Guardar el contenido leído para el siguiente reintento. Esta
    // escritura NO libera la reclamación (el procesamiento sigue);
    // si es rechazada, la reclamación ya no es nuestra: se para aquí,
    // sin ejecutar la entrega, para no trabajar sobre un trabajo
    // ajeno.
    const saved = await updateFailedDeliveryClaimed(
      client,
      job,
      claimToken,
      {
        recipient_id: content.recipientId,
        sender_id: content.senderId,
        kind: content.kind,
        title: content.title,
        body: content.body,
      },
      false,
    );
    if (!saved) return retryClaimLostResponse(job);
  }
  const outcome = await runDelivery(
    client,
    content,
    job,
    true,
    attemptCount,
    claimToken,
  );
  if (outcome.claimLost) return retryClaimLostResponse(job);
  return { httpStatus: outcome.httpStatus, body: outcome.body };
}

/**
 * Procesa UN re-impulso pedido por la acción "retry" (v2.4.2): PRIMERO
 * reclama el trabajo con claimRetryJob (una sola operación atómica) y
 * solo si la reclamación es suya lo procesa con
 * processClaimedRetryJob. Si otro proceso lo tiene, responde
 * retry_in_progress sin tocar nada; si los intentos están agotados,
 * el propio RPC ya pasó la fila a 'dead'. Asume que webpush ya tiene
 * las claves VAPID configuradas (setVapidDetails lo hace el handler
 * antes de llamar aquí).
 */
async function processRetryJob(
  client: ServiceClient,
  job: string,
): Promise<{ httpStatus: number; body: Record<string, unknown> }> {
  const claim = await claimRetryJob(client, job);
  if (claim.kind === "missing_function") {
    console.error(
      "gyste-push-v2: falta el RPC gyste_push_claim_retry_v1; ejecuta push-retry-claim-v01.sql antes de usar retry/retry_due de la v2.4.2.",
    );
    return {
      httpStatus: 500,
      body: {
        ok: false,
        code: "deployment_incomplete",
        retryable: false,
        job,
        message:
          "Falta la migración de reclamación de la recuperación (push-retry-claim-v01.sql). No se procesó nada.",
      },
    };
  }
  if (claim.kind === "error") {
    console.error(
      "gyste-push-v2 retry claim error:",
      claim.message,
    );
    return {
      httpStatus: 500,
      body: {
        ok: false,
        code: "server_error",
        retryable: true,
        job,
        message:
          "No se pudo reclamar el trabajo de recuperación. El trabajo sigue pendiente; inténtalo de nuevo.",
      },
    };
  }
  if (claim.kind === "not_pending") {
    return {
      httpStatus: 404,
      body: {
        ok: false,
        code: "nothing_to_retry",
        message:
          "No hay ninguna entrega pendiente para ese trabajo (ya se entregó, se marcó como terminada o no existe).",
      },
    };
  }
  if (claim.kind === "in_progress") {
    return {
      httpStatus: 200,
      body: {
        ok: false,
        code: "retry_in_progress",
        retryable: true,
        job,
        message:
          "Otro proceso está procesando este trabajo ahora mismo; no se ha duplicado el re-impulso.",
      },
    };
  }
  if (claim.kind === "exhausted") {
    return {
      httpStatus: 200,
      body: {
        ok: false,
        code: "max_attempts_reached",
        message:
          "Se agotaron los intentos de re-impulso para este trabajo.",
      },
    };
  }
  return await processClaimedRetryJob(client, claim.claimed);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  // 0. Variables imprescindibles.
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "server_error",
      message:
        "Faltan las variables SUPABASE_URL, SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE_KEY en los secretos de la función.",
    });
  }

  const serviceClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  // 1. GET sin cuerpo: el cliente pide la clave pública VAPID (persistente).
  if (req.method === "GET") {
    const keys = await getVapidKeys(serviceClient);
    if (!keys.ok) {
      return jsonResponse(req, 500, {
        ok: false,
        code: "vapid_missing",
        message:
          "No se pudieron leer las claves VAPID persistentes (RPC gyste_push_keys_v2).",
      });
    }
    return jsonResponse(req, 200, { publicKey: keys.keys.publicKey });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, 405, {
      ok: false,
      code: "method_not_allowed",
      message: "Esta función solo acepta GET y POST.",
    });
  }

  // 2. Cuerpo JSON.
  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return badInput(req, "El cuerpo debe ser JSON válido.");
  }

  const action = typeof payload.action === "string" ? payload.action : "";

  // 3. Autenticación del llamante (JWT de Supabase Auth).
  // SOLO para subscribe/unsubscribe/receipt (contrato del cliente, que
  // envía su token). La entrega (deliver) y el re-impulso (retry) NO
  // exigen JWT: su autorización es el propio trabajo (el UUID de job,
  // reclamado por RPC en deliver y ya consumido en retry). retry_due
  // (v2.4.1) tampoco usa JWT: su autorización es el secreto compartido
  // x-cron-secret, comprobado en su propio handler.
  // v2.5: receipt admite DOS vías. La del service worker trae
  // receiptToken (token de alcance limitado que viajó en el payload
  // del push) y NO usa JWT: un SW no debe guardar el JWT del usuario.
  // La vía sin token sigue exigiendo el JWT, como en la v2.4.
  const receiptByToken = action === "receipt" &&
    typeof payload.receiptToken === "string" &&
    payload.receiptToken.trim() !== "";
  let callerId = "";
  if (
    action === "subscribe" ||
    action === "unsubscribe" ||
    (action === "receipt" && !receiptByToken)
  ) {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return jsonResponse(req, 401, {
        ok: false,
        code: "unauthenticated",
        message:
          "Falta el token de acceso (Authorization: Bearer <token>). El llamante debe haber iniciado sesión.",
      });
    }
    const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });
    const { data: userData, error: userError } =
      await anonClient.auth.getUser();
    if (userError || !userData?.user) {
      return jsonResponse(req, 401, {
        ok: false,
        code: "unauthenticated",
        message:
          "El token de acceso no es válido o ha caducado. Vuelve a iniciar sesión.",
      });
    }
    callerId = userData.user.id;
  }

  // 4. SUBSCRIBE: registrar (o actualizar) la suscripción de este dispositivo.
  if (action === "subscribe") {
    const deviceId = typeof payload.deviceId === "string" ? payload.deviceId.trim() : "";
    const endpoint = typeof payload.endpoint === "string" ? payload.endpoint.trim() : "";
    const p256dh = typeof payload.p256dh === "string" ? payload.p256dh.trim() : "";
    const auth = typeof payload.auth === "string" ? payload.auth.trim() : "";
    const preview = payload.preview !== false; // por defecto true
    if (!isValidUuid(deviceId)) {
      return badInput(req, "deviceId debe ser un UUID válido.");
    }
    if (!isValidPushEndpoint(endpoint)) {
      return badInput(
        req,
        "El endpoint push no es válido: debe ser https y de FCM, Mozilla o Apple.",
      );
    }
    if (!isValidPushKeys(p256dh, auth)) {
      return badInput(
        req,
        "Las claves p256dh/auth no tienen el formato esperado.",
      );
    }
    // Registro ATÓMICO (v2.4, RPC gyste_push_subscribe_upsert, ver
    // push-subscribe-atomic-v01.sql): el upsert y la comprobación del
    // límite de 10 suscripciones por usuario se hacen EN UNA SOLA
    // TRANSACCIÓN con bloqueo por usuario. La v2.3 hacía SELECT y luego
    // INSERT: dos peticiones simultáneas podían pasar las dos y superar
    // el límite. Si el dispositivo ya está registrado, actualizarlo no
    // cuenta como nuevo (el RPC devuelve 'ok').
    const { data: subResult, error: subRpcError } = await serviceClient.rpc(
      "gyste_push_subscribe_upsert",
      {
        p_user_id: callerId,
        p_device_id: deviceId,
        p_endpoint: endpoint,
        p_p256dh: p256dh,
        p_auth: auth,
        p_preview: preview,
        p_limit: MAX_SUBSCRIPTIONS_PER_USER,
      },
    );
    if (subRpcError) {
      console.error("gyste-push-v2 subscribe RPC error:", subRpcError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message:
          "No se pudo guardar la suscripción push. Comprueba que existe la función gyste_push_subscribe_upsert (ver push-subscribe-atomic-v01.sql) y el índice único (user_id, device_id).",
      });
    }
    if (subResult === "limit") {
      return jsonResponse(req, 400, {
        ok: false,
        code: "subscription_limit",
        message: `Has alcanzado el máximo de ${MAX_SUBSCRIPTIONS_PER_USER} dispositivos registrados. Elimina uno antes de registrar otro.`,
      });
    }
    // v2.5 (Misión 1, ERROR 003): clave pública del dispositivo para la
    // prueba de posesión de las confirmaciones. El cliente la genera
    // con WebCrypto (ECDSA P-256, privada NO extraíble en su IndexedDB)
    // y la envía como devicePublicKey (SPKI en base64url). Se guarda
    // con una actualización directa sobre la fila recién registrada —
    // el RPC de registro no cambia —. Es BEST-EFFORT a propósito: si
    // la columna aún no existe (migración pendiente) o el valor no es
    // válido, la suscripción funciona igual y las confirmaciones de
    // ese dispositivo quedan en el nivel "solo vale" (ver la acción
    // receipt); cuando el cliente vuelva a suscribirse con la clave,
    // quedará registrada.
    let deviceKeyStored = false;
    if (isValidDevicePublicKey(payload.devicePublicKey)) {
      const { error: keyError } = await serviceClient
        .from("gyste_push_subscriptions")
        .update({ device_public_key: payload.devicePublicKey })
        .eq("user_id", callerId)
        .eq("device_id", deviceId);
      if (keyError) {
        console.error(
          "gyste-push-v2 subscribe: no se pudo guardar la clave pública del dispositivo (¿falta push-subscriptions-device-key-v01.sql?):",
          keyError.message,
        );
      } else {
        deviceKeyStored = true;
      }
    }
    // Límite de registros (avisos de prueba) por hora y usuario: protege
    // contra el abuso de notificaciones de prueba. Si se alcanza, no se
    // envía el aviso (la suscripción queda guardada; se puede reintentar
    // más tarde). Si el RPC falla, fail closed: no se envía el aviso.
    const subLimit = await checkSubscribeRateLimitAtomic(serviceClient, callerId);
    if (!subLimit.allowed) {
      const isLimit = subLimit.retryAfterSeconds !== undefined;
      return jsonResponse(req, isLimit ? 429 : 500, {
        ok: false,
        accepted: false,
        code: isLimit ? "subscribe_rate_limited" : "subscribe_rate_limit_unavailable",
        message: isLimit
          ? `Has alcanzado el límite de ${SUBSCRIBE_RATE_LIMIT_PER_HOUR} registros por hora.`
          : "No se pudo comprobar el límite de registros. No se envió el aviso de prueba; inténtalo de nuevo.",
        ...(isLimit ? { retry_after_seconds: subLimit.retryAfterSeconds } : {}),
      });
    }
    // Aviso de prueba (kind "test"). Si rebota, la suscripción no sirve.
    // (El aviso de prueba NO pasa por el registro de entregas: su
    // noticeId es aleatorio en cada registro y no puede duplicarse.)
    const keys = await getVapidKeys(serviceClient);
    if (!keys.ok) {
      return jsonResponse(req, 500, {
        ok: false,
        code: "vapid_missing",
        message: "No se pudieron leer las claves VAPID persistentes.",
      });
    }
    webpush.setVapidDetails(
      keys.keys.subject,
      keys.keys.publicKey,
      keys.keys.privateKey,
    );
    const noticeId = crypto.randomUUID();
    const testResult = await sendToSubscription(
      serviceClient,
      { id: null, endpoint, p256dh, auth },
      buildPushPayload({
        uid: callerId,
        deviceId,
        kind: "test",
        noticeId,
        preview: true,
      }),
    );
    if (testResult === "expired") {
      await serviceClient
        .from("gyste_push_subscriptions")
        .delete()
        .eq("user_id", callerId)
        .eq("device_id", deviceId);
      return jsonResponse(req, 200, {
        ok: false,
        accepted: false,
        code: "subscription_expired",
        message: "La suscripción fue rechazada por el servicio push.",
      });
    }
    // Si el aviso no llegó, la suscripción NO queda aceptada (en la v2.1
    // se devolvía accepted:true con test:"failed"). La fila se conserva
    // para reintentarlo; no se declara aceptado lo que no se confirmó.
    if (testResult !== "sent") {
      return jsonResponse(req, 200, {
        ok: false,
        accepted: false,
        code: "test_failed",
        test: testResult,
        message:
          "El aviso de prueba no llegó. La suscripción no queda aceptada; vuelve a intentarlo.",
      });
    }
    return jsonResponse(req, 200, {
      ok: true,
      accepted: true,
      test: "sent",
      // v2.5: si el servidor guardó la clave pública del dispositivo,
      // las confirmaciones de este dispositivo exigirán su firma
      // (prueba de posesión, ERROR 003).
      device_key: deviceKeyStored ? "stored" : "none",
    });
  }

  // 5. UNSUBSCRIBE: borrar la suscripción de este dispositivo.
  if (action === "unsubscribe") {
    const deviceId = typeof payload.deviceId === "string" ? payload.deviceId.trim() : "";
    if (!isValidUuid(deviceId)) {
      return badInput(req, "deviceId debe ser un UUID válido.");
    }
    const { error: deleteError, count } = await serviceClient
      .from("gyste_push_subscriptions")
      .delete({ count: "exact" })
      .eq("user_id", callerId)
      .eq("device_id", deviceId);
    if (deleteError) {
      console.error("gyste-push-v2 unsubscribe error:", deleteError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message: "No se pudo borrar la suscripción push.",
      });
    }
    return jsonResponse(req, 200, { ok: true, removed: (count ?? 0) > 0 });
  }

  // 5b. RECEIPT: el dispositivo confirma que el push LLEGÓ (receiptKind
  // "received", cuando el service worker muestra el aviso) o que el
  // usuario lo TOCÓ ("opened", al pulsar el aviso). HONESTIDAD: el
  // servidor solo puede confirmar que el PROVEEDOR aceptó el push
  // (201); la recepción real en el teléfono solo la sabe el
  // dispositivo. Es telemetría best-effort: si falla, la entrega NO se
  // ve afectada.
  //
  // v2.5 — DOS VÍAS DE AUTORIZACIÓN:
  // (a) TOKEN DE ALCANCE LIMITADO (la del service worker): el llamante
  //     presenta receiptToken, el HMAC que la propia función generó al
  //     entregar ESTA notificación a ESTE dispositivo y que viajó en
  //     el payload del push. Antes de registrar NADA se exige TODO
  //     esto (Misión 1, ERROR 003):
  //       · firma y caducidad del vale verificadas;
  //       · el par (noticeId, deviceId) consta en
  //         gyste_push_delivery_log en estado "accepted" (el
  //         proveedor aceptó ese envío a ese dispositivo);
  //       · la suscripción de ese dispositivo sigue ACTIVA y
  //         pertenece al destinatario de la notificación;
  //       · PRUEBA DE POSESIÓN: si la suscripción tiene clave
  //         pública de dispositivo registrada (device_public_key),
  //         la confirmación debe traer la firma ECDSA del
  //         dispositivo sobre (noticeId, estado, instante). Un vale
  //         copiado a otro teléfono no puede firmar: se rechaza.
  //         Sin clave registrada (nivel menor documentado), basta el
  //         vale y queda anotado via="token" en vez de
  //         via="token+device".
  //     El user_id registrado se lee de la notificación EN EL
  //     SERVIDOR, nunca del llamante. Cualquier fallo → 401/403 sin
  //     registrar nada. El SW no guarda ningún JWT.
  // (b) JWT (la de la v2.4, para el cliente de la app): la notificación
  //     debe pertenecer al llamante; si no existe o es de otro
  //     usuario, 404 sin revelar el motivo.
  // La fusión con lo ya registrado la decide mergeReceipt
  // (validators.ts): confirmar dos veces lo mismo NO duplica (la PK de
  // la tabla ya lo impedía) y la respuesta dice duplicate:true.
  if (action === "receipt") {
    const noticeId = typeof payload.noticeId === "string" ? payload.noticeId.trim() : "";
    const deviceId = typeof payload.deviceId === "string" ? payload.deviceId.trim() : "";
    if (!isValidReceipt(noticeId, deviceId)) {
      return badInput(req, "noticeId y deviceId deben ser UUID válidos.");
    }
    const receiptKind: ReceiptKind = isValidReceiptKind(payload.receiptKind)
      ? payload.receiptKind
      : "received";
    let receiptUserId = callerId;
    let receiptVia: "token" | "token+device" | "jwt" = "jwt";
    if (receiptByToken) {
      const verdict = await verifyReceiptToken(
        PUSH_RECEIPT_SECRET,
        typeof payload.receiptToken === "string"
          ? payload.receiptToken.trim()
          : "",
        noticeId,
        deviceId,
        receiptKind,
        Date.now() / 1000,
      );
      if (verdict === "not_configured") {
        return jsonResponse(req, 503, {
          ok: false,
          code: "receipt_token_not_configured",
          message:
            "PUSH_RECEIPT_SECRET no está configurado en la función: la confirmación por token está desactivada. No se registró nada.",
        });
      }
      if (verdict !== "ok") {
        // Firma inválida, token caducado o formato incorrecto: puede
        // ser un token manipulado o de otra notificación/dispositivo.
        // No se registra NADA y no se distingue el motivo.
        return jsonResponse(req, 401, {
          ok: false,
          code: "invalid_receipt_token",
          message:
            "El token de confirmación no es válido para esta notificación y dispositivo. No se registró nada.",
        });
      }
      // ERROR 003 (a): el par debe constar como ACEPTADO por el
      // proveedor para ese dispositivo. El vale viaja dentro del
      // push, así que sin esa fila no hay recepción que confirmar.
      // Solo "accepted": el service worker solo puede confirmar
      // después de que el proveedor entregó el push al dispositivo,
      // y para entonces la fila ya está en "accepted" (el estado
      // "sending" dura lo que tarda la propia llamada de envío).
      const { data: logRow, error: logError } = await serviceClient
        .from("gyste_push_delivery_log")
        .select("status")
        .eq("notification_id", noticeId)
        .eq("device_id", deviceId)
        .maybeSingle();
      if (logError) {
        console.error("gyste-push-v2 receipt delivery-log error:", logError.message);
        return jsonResponse(req, 500, {
          ok: false,
          code: "server_error",
          message: "No se pudo comprobar el registro de entregas.",
        });
      }
      const logStatus = (logRow as Record<string, unknown> | null)?.status;
      if (logStatus !== "accepted") {
        return jsonResponse(req, 403, {
          ok: false,
          code: "receipt_not_delivered",
          message:
            "Esa notificación no consta como aceptada por el proveedor para ese dispositivo. No se registró nada.",
        });
      }
      receiptVia = "token";
    }
    const { data: n, error: nError } = await serviceClient
      .from("gyste_notifications")
      .select("id,user_id,kind")
      .eq("id", noticeId)
      .maybeSingle();
    if (nError) {
      console.error("gyste-push-v2 receipt read error:", nError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message: "No se pudo registrar la confirmación de recepción.",
      });
    }
    const nRow = n as Record<string, unknown> | null;
    if (!nRow) {
      return jsonResponse(req, 404, {
        ok: false,
        code: "not_found",
        message: "No hay ninguna notificación con ese identificador.",
      });
    }
    if (receiptByToken) {
      // El dueño se lee de la fila, en el servidor: el token autoriza
      // confirmar ESTA notificación, no a afirmar una identidad.
      receiptUserId = String(nRow.user_id ?? "");
      if (!isValidUuid(receiptUserId)) {
        return jsonResponse(req, 500, {
          ok: false,
          code: "server_error",
          message: "La notificación no trae un destinatario válido.",
        });
      }
      // ERROR 003 (b): la suscripción de ese dispositivo debe seguir
      // activa y pertenecer al destinatario. Si el dispositivo se dio
      // de baja (o nunca fue suyo), la confirmación no se registra.
      const { data: subRow, error: subError } = await serviceClient
        .from("gyste_push_subscriptions")
        .select("device_public_key")
        .eq("user_id", receiptUserId)
        .eq("device_id", deviceId)
        .maybeSingle();
      if (subError) {
        console.error("gyste-push-v2 receipt subscription error:", subError.message);
        return jsonResponse(req, 500, {
          ok: false,
          code: "server_error",
          message: "No se pudo comprobar la suscripción del dispositivo.",
        });
      }
      if (!subRow) {
        return jsonResponse(req, 403, {
          ok: false,
          code: "receipt_subscription_inactive",
          message:
            "La suscripción de ese dispositivo ya no está activa para el destinatario. No se registró nada.",
        });
      }
      // ERROR 003: PRUEBA DE POSESIÓN. Si la suscripción registró la
      // clave pública del dispositivo, la confirmación debe venir
      // firmada por su clave privada (que nunca sale del dispositivo:
      // es NO extraíble). Sin firma válida no se registra nada: un
      // vale copiado a otro teléfono no puede producirla.
      const storedPublicKey =
        (subRow as Record<string, unknown>).device_public_key;
      if (isValidDevicePublicKey(storedPublicKey)) {
        const proof = await verifyDeviceSignature({
          publicKeySpkiB64Url: storedPublicKey,
          signatureB64Url: typeof payload.deviceSig === "string"
            ? payload.deviceSig.trim()
            : null,
          noticeId,
          kind: receiptKind,
          timestampMs: typeof payload.deviceTs === "number"
            ? payload.deviceTs
            : null,
          nowMs: Date.now(),
        });
        if (proof !== "ok") {
          return jsonResponse(req, 401, {
            ok: false,
            code: "device_proof_failed",
            message:
              "La confirmación no trae una firma válida del dispositivo registrado (" +
              proof + "). No se registró nada.",
          });
        }
        receiptVia = "token+device";
      }
      // Sin clave registrada: nivel menor documentado (vale solo).
    } else if (nRow.user_id !== callerId) {
      return jsonResponse(req, 404, {
        ok: false,
        code: "not_found",
        message:
          "No hay ninguna notificación con ese identificador para este usuario.",
      });
    }
    // Fusión sin duplicados con el estado ya registrado.
    const { data: existing, error: existingError } = await serviceClient
      .from("gyste_push_receipts")
      .select("received_at,opened_at")
      .eq("notice_id", noticeId)
      .eq("device_id", deviceId)
      .maybeSingle();
    if (existingError) {
      console.error("gyste-push-v2 receipt state read error:", existingError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message:
          "No se pudo leer el estado de confirmación. Comprueba que la tabla gyste_push_receipts tiene las columnas de push-receipts-v02.sql.",
      });
    }
    const nowIso = new Date().toISOString();
    const merged = mergeReceipt(
      (existing as { received_at: string | null; opened_at: string | null } | null) ?? null,
      receiptKind,
      nowIso,
    );
    const { error: receiptError } = await serviceClient
      .from("gyste_push_receipts")
      .upsert(
        {
          notice_id: noticeId,
          device_id: deviceId,
          user_id: receiptUserId,
          kind: typeof nRow.kind === "string" ? nRow.kind : null,
          received_at: merged.state.received_at,
          opened_at: merged.state.opened_at,
          via: receiptVia,
        },
        { onConflict: "notice_id,device_id" },
      );
    if (receiptError) {
      console.error("gyste-push-v2 receipt upsert error:", receiptError.message);
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message:
          "No se pudo registrar la confirmación de recepción. Comprueba que existe la tabla gyste_push_receipts con las columnas de push-receipts-v02.sql (opened_at, via).",
      });
    }
    return jsonResponse(req, 200, {
      ok: true,
      recorded: true,
      state: receiptKind,
      duplicate: merged.duplicate,
      // v2.5: nivel de autorización con el que se registró
      // ("token+device" con prueba de posesión, "token" nivel menor,
      // "jwt" la vía de la app).
      proof: receiptVia,
    });
  }

  // RETRY (v2.4): re-impulsar una entrega fallida registrada. Va antes
  // de la entrega en el código porque el control de la acción 6 rechaza
  // todo lo que no es "deliver".
  // La autorización es el propio trabajo (el UUID de job, como en
  // deliver): NO se exige JWT. NO vuelve a reclamar el trabajo de
  // entrega (ya está consumido), pero SÍ reclama el trabajo de
  // recuperación (v2.4.2): el procesamiento lo hace processRetryJob,
  // que reclama antes de procesar; retry_due reclama el lote entero
  // de una vez y procesa cada trabajo ya reclamado.
  if (action === "retry") {
    const job = typeof payload.job === "string" ? payload.job.trim() : "";
    if (!isValidUuid(job)) {
      return badInput(req, "job debe ser un UUID válido.");
    }
    // Claves VAPID ANTES de tocar nada: si fallan, no se pierde nada (el
    // trabajo ya estaba consumido y la fila sigue pendiente).
    const keys = await getVapidKeys(serviceClient);
    if (!keys.ok) {
      return jsonResponse(req, 500, {
        ok: false,
        code: "vapid_missing",
        retryable: true,
        job,
        message: "No se pudieron leer las claves VAPID persistentes.",
      });
    }
    webpush.setVapidDetails(
      keys.keys.subject,
      keys.keys.publicKey,
      keys.keys.privateKey,
    );
    const outcome = await processRetryJob(serviceClient, job);
    return jsonResponse(req, outcome.httpStatus, outcome.body);
  }

  // RETRY_DUE (v2.4.1): re-impulso PROGRAMADO en lote. La llama el
  // trabajo de pg_cron (push-cron-retry-v01.sql) o cualquier programador
  // equivalente. La autorización NO es un JWT ni un trabajo: es el
  // secreto compartido de la cabecera x-cron-secret, comparado con el
  // secreto PUSH_CRON_SECRET de la función.
  // - Sin PUSH_CRON_SECRET configurado: 503 cron_not_configured y no se
  //   procesa nada (el re-impulso automático queda desactivado).
  // - Con secreto pero cabecera ausente o incorrecta: 401 y no se
  //   procesa nada.
  // v2.4.2: el lote se reclama de UNA SOLA VEZ con el RPC
  // gyste_push_claim_due_retries_v1 (máximo RETRY_DUE_BATCH trabajos
  // vencidos, cada uno con su token propietario): dos llamadas
  // solapadas nunca reciben el mismo trabajo, y cada trabajo se
  // procesa ya reclamado con processClaimedRetryJob. Un trabajo que
  // falle no detiene el lote. Si el RPC no existe, 500
  // deployment_incomplete y no se procesa nada.
  if (action === "retry_due") {
    if (!PUSH_CRON_SECRET) {
      return jsonResponse(req, 503, {
        ok: false,
        code: "cron_not_configured",
        message:
          "PUSH_CRON_SECRET no está configurado en los secretos de la función: el re-impulso programado está desactivado y no se procesó ningún trabajo.",
      });
    }
    if (!isValidCronSecret(req.headers.get("x-cron-secret"), PUSH_CRON_SECRET)) {
      return jsonResponse(req, 401, {
        ok: false,
        code: "unauthenticated",
        message:
          "Falta el secreto de cron o no es correcto (cabecera x-cron-secret). No se procesó ningún trabajo.",
      });
    }
    // Claves VAPID ANTES de tocar nada: si fallan, no se procesa nada y
    // los trabajos siguen pendientes para la siguiente llamada.
    const keys = await getVapidKeys(serviceClient);
    if (!keys.ok) {
      return jsonResponse(req, 500, {
        ok: false,
        code: "vapid_missing",
        message:
          "No se pudieron leer las claves VAPID persistentes. No se procesó ningún trabajo.",
      });
    }
    webpush.setVapidDetails(
      keys.keys.subject,
      keys.keys.publicKey,
      keys.keys.privateKey,
    );
    // Reclamación del lote en UNA operación atómica (v2.4.2): el RPC
    // devuelve los trabajos vencidos ya reclamados por ESTE proceso,
    // con su token. Sin el RPC (migración sin ejecutar) no se procesa
    // nada: fail closed, como en el resto de reclamaciones.
    const batch = await claimDueRetryJobs(serviceClient, RETRY_DUE_BATCH);
    if (batch.kind === "missing_function") {
      console.error(
        "gyste-push-v2: falta el RPC gyste_push_claim_due_retries_v1; ejecuta push-retry-claim-v01.sql antes de usar retry_due de la v2.4.2.",
      );
      return jsonResponse(req, 500, {
        ok: false,
        code: "deployment_incomplete",
        message:
          "Falta la migración de reclamación de la recuperación (push-retry-claim-v01.sql). No se procesó ningún trabajo.",
      });
    }
    if (batch.kind === "error") {
      console.error(
        "gyste-push-v2 retry_due claim error:",
        batch.message,
      );
      return jsonResponse(req, 500, {
        ok: false,
        code: "server_error",
        message:
          "No se pudieron reclamar los trabajos pendientes. No se procesó ninguno.",
      });
    }
    const results: Array<Record<string, unknown>> = [];
    for (const claimedJob of batch.jobs) {
      try {
        const outcome = await processClaimedRetryJob(
          serviceClient,
          claimedJob,
        );
        results.push({
          job: claimedJob.row.job,
          http_status: outcome.httpStatus,
          ok: outcome.body.ok === true,
          code: typeof outcome.body.code === "string" ? outcome.body.code : null,
        });
      } catch (err) {
        console.error(
          "gyste-push-v2 retry_due job error:",
          (err as Error).message,
          "job:", claimedJob.row.job,
        );
        results.push({
          job: claimedJob.row.job,
          http_status: 500,
          ok: false,
          code: "server_error",
        });
      }
    }
    return jsonResponse(req, 200, {
      ok: true,
      processed: results.length,
      results,
    });
  }

  // 6. ENTREGA: solo action "deliver" con job. La entrega libre
  // (title/body/to_user_id) NO existe y se rechaza con 400.
  // La autorización es el propio trabajo: NO se exige JWT aquí.
  if (action !== "deliver") {
    if (
      payload.to_user_id !== undefined ||
      payload.title !== undefined ||
      payload.body !== undefined
    ) {
      return badInput(
        req,
        "La entrega libre con title/body/to_user_id no está permitida. Usa action \"deliver\" con job.",
      );
    }
    return badInput(req, `Acción desconocida: "${action}".`);
  }
  const job = typeof payload.job === "string" ? payload.job.trim() : "";
  if (!isValidUuid(job)) {
    return badInput(req, "job debe ser un UUID válido.");
  }

  // 6a. Claves VAPID persistentes (RPC) ANTES de reclamar el trabajo:
  // si fallan, el trabajo NO se consume y se puede reintentar. La
  // reclamación consume el trabajo una sola vez, así que todo lo que
  // puede fallar antes de reclamar debe ir antes.
  const keys = await getVapidKeys(serviceClient);
  if (!keys.ok) {
    return jsonResponse(req, 500, {
      ok: false,
      code: "vapid_missing",
      message: "No se pudieron leer las claves VAPID persistentes.",
    });
  }
  webpush.setVapidDetails(
    keys.keys.subject,
    keys.keys.publicKey,
    keys.keys.privateKey,
  );

  // 6b. Reclamar el trabajo Y registrarlo, EN LA MISMA TRANSACCIÓN
  // (v2.4.1, RPC envoltorio gyste_push_claim_record_v1). Devuelve el
  // UUID de la notificación. Consume el trabajo una sola vez;
  // caducidad de 10 minutos. Si el registro dentro del envoltorio
  // falla, el consumo se revierte: el trabajo sigue reclamable.
  const claimed = await claimAndRecord(serviceClient, job);
  if (!claimed.ok) {
    if (claimed.reason === "invalid_job") {
      return jsonResponse(req, 404, {
        ok: false,
        code: "invalid_job",
        message: "El trabajo (job) no existe o ya fue reclamado.",
      });
    }
    if (claimed.reason === "deployment_incomplete") {
      // El RPC envoltorio no existe: NO se recurre a reclamar sin
      // atomicidad. El trabajo NO se ha consumido (sigue reclamable
      // hasta su caducidad): no se pierde ninguna notificación, pero
      // tampoco se envía nada hasta ejecutar la migración.
      return jsonResponse(req, 500, {
        ok: false,
        code: "deployment_incomplete",
        retryable: false,
        job,
        message:
          "Falta el RPC gyste_push_claim_record_v1 (migración push-claim-record-v01.sql sin ejecutar). El trabajo NO se consumió: sigue reclamable. Ejecuta la migración antes de desplegar esta versión.",
      });
    }
    // claim_failed: la transacción del envoltorio se revirtió, así que
    // el trabajo NO se consumió. Lo que hay que repetir es esta llamada
    // a deliver (no la acción retry: no hay nada registrado).
    return jsonResponse(req, 500, {
      ok: false,
      code: "claim_failed",
      retryable: false,
      job,
      message:
        "La reclamación atómica del trabajo falló y se revirtió: el trabajo NO se consumió. Vuelve a llamar a deliver con el mismo job.",
    });
  }

  // 6b2. El trabajo YA está registrado en la tabla duradera (lo hizo el
  // envoltorio en la misma transacción que la reclamación): si algo
  // falla después, el trabajo no se pierde: queda en estado 'pending'
  // y se puede re-impulsar con action "retry" o con el re-impulso
  // programado "retry_due". Por eso `recorded` es siempre true aquí.
  const recorded = true;

  // 6c. Leer la notificación real y su contenido (remitente, título,
  // vista previa, tipo). Si no existe o es inválida, no enviar. Las
  // lecturas se reintentan (withRetry) porque un fallo temporal después
  // de reclamar perdería la notificación. Si la lectura falla de forma
  // temporal, la fila queda pendiente (reintentable); si la notificación
  // no existe, la fila pasa a 'dead' (terminal).
  let content: DeliveryContent | null;
  try {
    content = await withRetry(() =>
      readDeliveryContent(serviceClient, claimed.notificationId),
    );
  } catch (err) {
    console.error(
      "gyste-push-v2: no se pudo leer la notificación tras reintentos:",
      (err as Error).message,
      "job:", job,
      "notification:", claimed.notificationId,
    );
    if (recorded) {
      await updateFailedDelivery(serviceClient, job, {
        status: "pending",
        last_error: "read_failed",
        next_retry_at: new Date(Date.now() + retryDelayMs(1)).toISOString(),
      });
    }
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      retryable: recorded,
      job,
      message:
        "No se pudo leer la notificación reclamada tras varios intentos. El trabajo queda registrado para re-impulsarlo.",
    });
  }
  if (!content) {
    if (recorded) {
      await updateFailedDelivery(serviceClient, job, {
        status: "dead",
        last_error: "schema_mismatch",
        next_retry_at: null,
      });
    }
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      retryable: false,
      job,
      message:
        "La notificación reclamada no existe o no trae los campos esperados (destinatario, remitente, tipo). Revisar gyste_notifications.",
    });
  }
  if (content.title.length > 100 || content.body.length > 240) {
    if (recorded) {
      await updateFailedDelivery(serviceClient, job, {
        status: "dead",
        last_error: "schema_mismatch",
        next_retry_at: null,
      });
    }
    return jsonResponse(req, 500, {
      ok: false,
      code: "schema_mismatch",
      retryable: false,
      job,
      message: "El título o la vista previa superan la longitud permitida.",
    });
  }

  // Guardar el contenido calculado en la fila del trabajo, para que el
  // re-impulso no tenga que volver a leer la notificación.
  if (recorded) {
    await updateFailedDelivery(serviceClient, job, {
      recipient_id: content.recipientId,
      sender_id: content.senderId,
      kind: content.kind,
      title: content.title,
      body: content.body,
    });
  }

  // 6d–6g. Límite, bloqueo, suscripciones y envío por dispositivo, con
  // idempotencia y confirmación por dispositivo (ver runDelivery).
  const outcome = await runDelivery(
    serviceClient,
    content,
    job,
    recorded,
    1,
  );
  return jsonResponse(req, outcome.httpStatus, outcome.body);
});
