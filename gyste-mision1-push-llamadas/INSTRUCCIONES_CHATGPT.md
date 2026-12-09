# MISIÓN 1 — Confirmación de recepción real (service worker) + invitaciones de llamada por push

**Para:** ChatGPT (integración, despliegue en prueba y verificación real).
**De:** Muse. **Fecha:** 2026-12-09.
**Base de cliente:** rama `chatgpt/gyste-cumulative-preview-20261209`. El parche se construyó sobre el commit `c2bbcdf` encargado y se **reconstruyó y verificó sobre la cabeza actual de la rama, `a94d20e`** (tu integración r105), porque la rama avanzó durante la misión: el resultado de aplicar el parche sobre `a94d20e` es idéntico byte a byte al construido.
**Base de la función:** push **v2.4.1** (commit `446dc47`) → esta entrega es la **v2.5**. Conserva TODO lo anterior: reclamación atómica con envoltorio, registro de entregas con idempotencia, límite atómico de suscripciones, bloqueo bilateral fail-closed, vista previa gobernada por `preview`, `retry`/`retry_due` con `PUSH_CRON_SECRET` y la comprobación de receipts antes de reenviar reclamaciones obsoletas.
**Alcance de esta entrega:** errores A (receipt sin conectar al SW) y B (sin timbre con GYSTE cerrado) de la misión, más los ERRORES **007** y **008**, el lado push del **003**, y los ERRORES **003 (posesión)**, **004** y **005** de tu segunda auditoría. El bloqueo a mitad de llamada **no** se duplica: está cubierto por `gyste-fix-calls-r102` (commit `cb6e448`).

Etiquetas de prueba usadas en todo el documento: **REAL** (ejecutada en Node contra el código entregado), **SIMULADA** (réplica fiel de la lógica con el entorno simulado), **PENDIENTE REAL** (solo puede verificarse en Supabase/Android: tuya).

---

## 1. Errores identificados y causa técnica comprobada

### Problema A — El receipt de la v2.4 nunca puede llegar desde el service worker
- **Causa comprobada (lectura del código):** la acción `receipt` de la v2.4.1 exige el JWT del usuario (bloque general de autenticación). El `sw.js` real de tu rama (`c2bbcdf`, 3.251 caracteres) **no envía ninguna confirmación**: muestra el aviso y, al tocarlo, enfoca la ventana o abre `/?avisos=1`. El SW no puede guardar un JWT de larga duración (credencial sensible fuera del control del usuario), así que «recibido por el dispositivo» era indemostrable: el servidor solo sabía «el proveedor aceptó».
- **Además:** la tabla `gyste_push_receipts` de la v2.4 solo guarda UN instante por (notificación, dispositivo): no caben dos confirmaciones distintas («recibido» y «abierto»).

### Problema B — Sin timbre de llamada con GYSTE cerrado
- **Causa comprobada:** el aviso de llamada entrante del motor integrado depende del tema Realtime de un solo usuario `gyste-call:v1:<uid>`, que la función de autorización viva **no autoriza** (confirmado por ti). Con GYSTE cerrado no hay ningún otro camino: no existía notificación de tipo llamada ni metadatos de llamada en el payload push.

### ERROR 007 — Todos los clics van al apartado general de avisos
- **Causa comprobada:** `notificationclick` del `sw.js` real siempre enfoca la ventana + postMessage `GYSTE_OPEN_NOTICES` o abre `/?avisos=1`, sea cual sea el tipo de aviso.

### ERROR 008 — El vale vinculado a (notificación, dispositivo) se puede copiar
- **Causa:** un HMAC demuestra que el servidor emitió el vale, pero quien copie el vale puede presentarlo desde otro teléfono: el UUID del dispositivo no es una prueba de posesión. Se resuelve con la máquina de estados (abajo) y, de forma completa, con el ERROR 003 (firma del dispositivo).

### ERROR 003 — Autorización de la confirmación insuficiente; falta prueba de posesión
- **Causa:** la v2.4.1 comprueba que la notificación pertenece al usuario, pero no que el dispositivo indicado sea suyo ni el destinatario real de la entrega, y nada vincula la confirmación al hardware.

### ERROR 004 — Las invitaciones de llamada no persisten en el servidor
- **Causa:** la invitación solo existía como señal Realtime efímera (45 s): nada que consultar al abrir el aviso, ningún estado (aceptada/rechazada/cancelada) que respetar.

### ERROR 005 — La cola sin conexión no puede depender solo del SW
- **Causa:** sin disparadores combinados ni reglas para navegador cerrado, cambio de cuenta y vales caducados en cola, las confirmaciones se pierden o se reintentan en bucle.

---

## 2. La solución, por piezas

### 2.1 Vale de alcance limitado POR ESTADO (función v2.5, `validators.ts` + `index.ts`)
- Al entregar a un dispositivo, la función genera **dos** vales HMAC-SHA256 (secreto nuevo **`PUSH_RECEIPT_SECRET`**, solo como secreto de la función, nunca en el repo): uno para `received` y otro para `opened`. El mensaje firmado es `gyste-receipt-v1\n<noticeId>\n<deviceId>\n<estado>\n<exp>`: el vale de un estado **no puede** registrar el otro, ni sirve para otra notificación u otro dispositivo.
- Caducidad: **24 h** — justificación: es el mismo TTL con el que se envía el push; un push puede estar retenido por el proveedor con el teléfono apagado y llegar muchas horas después; una caducidad más corta haría imposible confirmar justo en ese caso. La protección no descansa en la brevedad sino en el alcance (solo confirma un estado de una notificación) y en la máquina de estados.
- Viajan en el payload como `receiptTokens: {received, opened}`. Sin `PUSH_RECEIPT_SECRET` configurado: la entrega funciona igual pero sin vales, y la vía por vale responde 503 `receipt_token_not_configured`.

### 2.2 Acción `receipt` endurecida (ERROR 003, requisitos a–d)
Con vale, antes de registrar NADA se exige **todo**:
a. Fila en `gyste_push_delivery_log` para (noticeId, deviceId) en estado **`accepted`** (solo ese: el SW solo puede confirmar después de que el proveedor entregó el push, y para entonces la fila ya está en `accepted`; el estado `sending` dura lo que la propia llamada de envío). Sin fila → 403 `receipt_not_delivered`.
b. La **suscripción** de ese dispositivo sigue activa y pertenece al **destinatario** de la notificación (el `user_id` se lee de la notificación **en el servidor**, nunca del llamante). Si no → 403 `receipt_subscription_inactive`.
c. **Caducidad y firma del vale** verificadas → si no, 401 `invalid_receipt_token` sin registrar nada.
d. **Anti-reutilización por máquina de estados** (`mergeReceipt`, §2.4).
e. **Prueba de posesión** (§2.3) cuando la suscripción registró clave pública.
La vía JWT de la v2.4 se conserva intacta para el cliente de la app (404 si la notificación no es del llamante).

### 2.3 Prueba de posesión: clave de dispositivo ECDSA (ERROR 003)
- Al suscribirse, la app genera **una vez** un par **ECDSA P-256** con WebCrypto (`gysteEnsureDeviceKey` en el parche de cliente): la privada es **NO extraíble** (`generateKey(..., false, ...)`) y queda en IndexedDB, en la base del SW (`gyste-push-receipts-v1`, almacén `keys`, clave `devicekey`) — la misma base y origen, así que el SW la usa sin copiarla. La pública (SPKI, base64url, 91 bytes) viaja con la suscripción como `devicePublicKey`.
- La función la guarda con una actualización directa sobre la fila recién registrada (el RPC `gyste_push_subscribe_upsert` **no cambia**), best-effort: si la columna no existe aún, la suscripción funciona igual. Respuesta de `subscribe` incluye `device_key: "stored"|"none"`. Columna: `push-subscriptions-device-key-v01.sql`.
- Cada confirmación por vale lleva, si hay clave, la **firma del dispositivo** sobre `gyste-device-v1\n<noticeId>\n<estado>\n<instante ms>`, firmada por el SW **al enviar** (no al encolar: la firma ha de ser fresca). El servidor la verifica con `verifyDeviceSignature` (validators.ts): ventana de ±10 min (`stale` fuera de ella), y veredictos `ok|missing|malformed|stale|bad_signature`.
- **Regla de niveles (sin bloquear a nadie):** si la suscripción tiene clave registrada, la firma es **obligatoria** (sin ella o inválida → 401 `device_proof_failed`, no se registra nada). Si no la tiene (navegador sin WebCrypto al suscribirse, o suscripción anterior), basta el vale y la confirmación queda registrada con `via = "token"` en vez de `via = "token+device"` (nivel menor, visible en auditoría).
- Consecuencia: un vale copiado a otro teléfono **no puede** producir la firma (la privada nunca sale del dispositivo ni es extraíble) → la confirmación se rechaza. Si el usuario borra los datos del navegador, la clave se pierde: sus confirmaciones se rechazarán hasta que reactive las notificaciones (la app genera un par nuevo y lo vuelve a registrar al suscribirse); la cola descarta esos rechazos sin bucle (§2.5).

### 2.4 Cuatro estados y máquina de estados (ERROR 008)
- Estados demostrables (`deliveryState`, validators.ts): `sent` (intento en el delivery-log), `accepted_by_provider` (delivery-log `accepted`), `received` (`gyste_push_receipts.received_at`), `opened` (`gyste_push_receipts.opened_at`). Sin receipt del dispositivo, la función **nunca** afirma `received`/`opened`.
- SQL: `push-receipts-v02.sql` añade `opened_at` y `via` (`token+device`/`token`/`jwt`, solo auditoría) a `gyste_push_receipts`. Idempotente; sin cambios de RLS (la función es el único escritor, con service_role).
- `mergeReceipt`: las transiciones solo van **hacia adelante** y cada una se registra **una sola vez**: repetir el mismo vale para el mismo estado es idempotente e inocuo (`duplicate: true`, sin cambiar horas); para otro estado, ese estado exige **su propio** vale (y su propia firma); tras caducar, rechazado. `opened` sin `received` previo implica ambos a la misma hora.
- **Modelo de amenazas del vale (ERROR 008), en claro:** el vale solo sirve para confirmar la recepción/apertura de ESA notificación en ESE dispositivo. **Impacto máximo de un vale robado: un falso «recibido»/«abierto» de una notificación — sin acceso a datos, sin capacidad de envío, sin sesión.** Y con la clave de dispositivo registrada (§2.3), ni siquiera eso: sin la privada no hay firma válida.
- **Tercer vínculo (endpoint de la suscripción): RECHAZADO, con justificación.** El endpoint es en sí mismo una credencial portadora: quien puede copiar el vale del dispositivo puede copiar también el endpoint, así que no añade ningún factor independiente (la prueba de posesión de verdad es la clave ECDSA). Además los endpoints rotan legítimamente (re-suscripciones del navegador): vincular el vale al endpoint rompería confirmaciones válidas y debilitaría la deduplicación por receipts de la v2.4.1. El impacto ya es mínimo por alcance; no compensa.

### 2.5 Service worker nuevo (`sw.js`, sustitución completa)
Conserva **textualmente** los bloques del tuyo: HTML offline, install/activate/fetch y `readPushDevice` (extraídos de forma programática de `c2bbcdf`, sin transcripción manual). Novedades:
- **Cola persistente propia** en IndexedDB `gyste-push-receipts-v1` (almacenes `pending`, `keys`, `dead`), **separada** de `gyste-push-device-v2` a propósito: la app abre aquella con versión 1 y subirla desde el SW la rompería. Clave de entrada `noticeId:estado` → deduplicación antes del envío; las repeticiones tras el envío las deduplica el servidor (§2.4).
- **Tres disparadores de vaciado combinados (ERROR 005):** (1) intento inmediato al encolar + registro de sincronización en segundo plano (`sync`, tag `gyste-receipts`) cuando el navegador lo ofrece; (2) la app avisa al SW por postMessage `GYSTE_FLUSH_RECEIPTS` al arrancar, al volver a primer plano y al volver la conexión — el parche de cliente lo hace en esos tres momentos; (3) cualquier push o clic posterior también intenta vaciar. (El evento `online` lo escucha la ventana de la app y lo convierte en el disparador 2: un SW no recibe `online` de forma fiable en Chrome.)
- **Casos resueltos (ERROR 005):**
  - *Navegador cerrado:* la cola persiste en IndexedDB y se vacía en la siguiente oportunidad real (siguiente push, siguiente apertura, siguiente sync). No se prometen plazos.
  - *Cambio de cuenta:* las confirmaciones llevan su propio vale + firma, **no la sesión**: pueden enviarse aunque la sesión actual sea de otra cuenta, porque no revelan datos de la cuenta ni usan su JWT; van etiquetadas con el `uid` original dentro de la propia entrada (el servidor deduce el destinatario de la notificación, nunca de la etiqueta) y no se mezclan con la cuenta nueva en ninguna interfaz (son telemetría interna del SW).
  - *Vale caducado en cola:* al intentarlo, el servidor responde 4xx y la entrada pasa al almacén `dead` como **no confirmable** (registro local acotado a 50, con motivo `http_<status>`): no se reintenta en bucle. 0/429/5xx conservan la entrada.
- **Destinos por tabla blanca (ERROR 007):** `resolveDestination` construye el destino SOLO desde el tipo y los identificadores validados del payload: `message` con `from` UUID → esa conversación; `call` con metadatos válidos → esa invitación; resto → avisos. **Nunca** se acepta una URL del payload (la función push ya no emite `url`/`path`: `buildPushPayload` no los incluye; si un payload los trajera, el SW los ignora). En el clic se **re-verifica la cuenta activa**: si la sesión actual no es la del destinatario, el destino concreto NO se abre (va a avisos). La confirmación `opened` sí se encola en ese caso (vale + firma, §2.5 cambio de cuenta); lo que se bloquea es la navegación.
- **Llamadas:** ver §2.7.

### 2.6 Invitaciones de llamada persistidas (ERROR 004)
- Tabla `gyste_call_invites` (`push-call-invites-v01.sql`): una fila por invitación, ligada 1:1 a su notificación; `call_id` único; `caller_id`, `recipient_id`, `video`; **`status`**: `pending/accepted/rejected/expired/cancelled`; **`expires_at`: la ÚNICA caducidad** (absoluta, la fija quien llama: inicio + 45 s — ERROR 003 lado push, §2.7).
- RLS: INSERT solo quien llama y solo como sí mismo (`caller_id = auth.uid()`); SELECT **solo el destinatario**; UPDATE destinatario y quien llama, con las transiciones impuestas por el trigger `gyste_call_invites_guard` (el estado solo avanza desde `pending`; identidad y caducidad inmutables; `accepted` exige no caducada y solo la pone el destinatario; `cancelled` solo quien llama); DELETE nadie desde el cliente. La función push lee con service_role y además verifica que caller/recipient de la fila coinciden con el actor/destinatario reales de la notificación (la fila la escribe un cliente: dato no confiable; si no coincide, se ignora y se entrega un aviso normal).
- **REGLA EXPRESA (tuya): el vale de confirmación NO autoriza aceptar llamadas ni iniciar sesión.** La autorización de la llamada es la **sesión del usuario + la invitación vigente**. La notificación push es solo el mensajero que lleva el `call_id`.
- Flujo en la app (parche de cliente): al abrir el aviso, la app consulta la invitación **con su sesión normal** (SELECT por `call_id` y `recipient_id = uid`) y solo ofrece aceptar si sigue `pending` y vigente; al aceptar/rechazar, la app marca el estado (`accepted`/`rejected`); si quien llama cuelga antes, su app marca `cancelled`. Todo best-effort: la RLS y el trigger mandan; un fallo de estado no afecta a la llamada en curso.
- **`can_contact`:** confirmaste que existe en el servidor, pero su firma exacta no consta en el repo. La política INSERT activa exige `caller_id = auth.uid()`; el endurecimiento con `can_contact` queda como **bloque marcado** al final del SQL, listo para activar cuando confirmes la firma (pregunta P5). Mientras tanto, la protección efectiva contra invitaciones indebidas la da la función push: su bloqueo bilateral (paso 6e) impide entregar la invitación si hay bloqueo en cualquier sentido.

### 2.7 Flujo de llamada con GYSTE cerrado (lado push del ERROR 003)
- **Una sola caducidad:** quien llama fija `expiresAt = inicio + 45 s`. La función no entrega invitaciones caducadas (`call_expired`, terminal) ni ya resueltas en el servidor (`call_not_live`, terminal); el TTL del push de llamada es el tiempo restante hasta `expiresAt`. El SW solo hace sonar como llamada viva la que no ha caducado al llegar (si caducó: «Llamada perdida», sin botones ni `requireInteraction`). La app valida `expiresAt` (y el estado persistido, §2.6) antes de conectar, y el temporizador de la entrante es el **tiempo restante**, nunca 45 s nuevos (`externalInviteDecision` + `setTimer(c, remainingMs)`).
- El aviso de llamada lleva botones Aceptar/Rechazar. **Rechazar desde el aviso no envía ninguna señal por sí mismo:** abre la app con la intención de rechazo y es la app quien la envía por el tema de pareja autorizado. Aceptar igual: abre la app y acepta dentro, con su sesión. No se abre ningún canal nuevo.
- **Punto de coordinación (ERROR 003):** si el paquete paralelo de señalización fijó otra semántica de caducidad, hay que unificarla. La de esta entrega es: una fecha absoluta fijada por el emisor; función, SW y app la respetan sin reiniciar relojes.
- El tema de un solo usuario `gyste-call:v1:<uid>` **no está autorizado** (confirmado por ti): la función 4 del paquete de llamadas r101 queda **inactiva por diseño** y el aviso con GYSTE cerrado es exclusivamente este push.

### 2.8 Quién crea la invitación (investigación, Tarea B.1)
En el cliente de tu rama **no existe ninguna inserción** en `gyste_notifications` (solo SELECT de conteo/lista y UPDATE de `is_read`): las filas las crea el servidor (triggers/RPC no versionados en el repo). El parche de cliente, por tanto, crea la invitación así, **best-effort y silencioso** (`gysteCreateCallInvite`): al empezar una llamada, inserta la fila `gyste_notifications` (kind `call`) y su fila `gyste_call_invites`. Si la RLS viva no permite esa inserción, la llamada sigue por Realtime como hoy, sin error visible, y la invitación push simplemente no nace — de ahí la pregunta **P1**, con la opción por defecto propuesta.

---

## 3. Archivos de la entrega

Carpeta `gyste-mision1-push-llamadas/` (rama `muse/gyste-prioridades-20261209`):

| Archivo | Qué es |
|---|---|
| `gyste-push-v2/index.ts` | Función push **v2.5** completa (sustituye a la v2.4.1 desplegable) |
| `gyste-push-v2/validators.ts` | Validadores v2.5: vales por estado, máquina de estados, prueba de posesión |
| `gyste-push-v2/validators.test.ts` | Batería Deno ampliada (no ejecutada aquí: no hay Deno) |
| `sw.js` | Service worker nuevo completo, listo para sustituir en la raíz |
| `gyste-mision1-cliente.patch` | Parche de cliente sobre `a94d20e` (9 hunks, 3 archivos) |
| `gyste-call-reconnect-v01.mjs` | Copia del módulo de ayudas ya parcheado (revisión/pruebas) |
| `push-receipts-v02.sql` | `opened_at` + `via` en `gyste_push_receipts` (idempotente) |
| `push-call-invites-v01.sql` | Tabla de invitaciones persistidas + RLS + trigger (idempotente) |
| `push-subscriptions-device-key-v01.sql` | Columna `device_public_key` en suscripciones (idempotente) |
| `tests/mision1.test.mjs` | Batería Node ejecutable: **21/21** |

La carpeta canónica `gyste-prioridades/push/` recibe la misma v2.5 de la función y una nota en su `INSTRUCCIONES_PUSH.md`.

**Cambios del parche de cliente (resumen):** arranque con parámetros de llamada/`chat` validados (UUID) → intención en `sessionStorage`; ayudantes `gysteEnsureDeviceKey` (clave ECDSA del dispositivo) y `gysteCreateCallInvite` (notificación + invitación al llamar); suscripción push que envía `devicePublicKey`; `messagesView` que consulta la invitación persistida antes de montar la entrante y mantiene su estado; oyentes de mensajes del SW (`GYSTE_CALL_INTENT`, `GYSTE_OPEN_CHAT`) y avisos de vaciado de la cola (`GYSTE_FLUSH_RECEIPTS` al arrancar, al volver la conexión y al volver a primer plano); módulo de llamadas que crea la entrante con el mismo `call_id` y el tiempo restante, y emite `gyste-call-accepted`/`gyste-call-rejected`.

---

## 4. Pruebas ejecutadas y resultados (antes → después)

**Antes (v2.4.1 + tu `sw.js`):** receipt desde el SW imposible (0 confirmaciones posibles); un solo instante en receipts; todos los clics a avisos; sin aviso de llamada con GYSTE cerrado; sin invitaciones persistidas.

**Después — batería Node REAL, `node --test gyste-mision1-push-llamadas/tests/`: 21/21** (lógica pura contra el código entregado, sin red ni base de datos):

| Grupo | Tipo | Qué comprueba |
|---|---|---|
| Vales por estado (3 pruebas) | REAL | Ida/vuelta por estado; el vale de un estado no registra el otro; otra notificación/dispositivo, firma o `exp` alterados, caducado y sin secreto → rechazados |
| Máquina de estados (2) | REAL | Los 4 estados en orden y sin inventar recepción; duplicado = un solo registro; `opened` implica `received`; solo hacia adelante |
| Cola del SW (4) | SIMULADA (réplica fiel + almacén/fetch simulados) | Deduplicación por (notificación, estado) antes del vaciado; sin red queda guardado y se envía al volver; 4xx → almacén «dead» sin bucle; 5xx conserva; etiqueta `uid` de origen |
| Tabla blanca (2) | SIMULADA (réplica fiel) | Mensaje → su conversación; llamada → su invitación; resto → avisos; URLs del payload ignoradas; UUID inválidos → avisos |
| Caducidad única (2) | REAL (módulo parcheado importado) | A los 30 s quedan 15 s (no 45 nuevos); caducada nunca conecta; estado persistido no-`pending` → `not_live` aunque no haya caducado |
| **Prueba de posesión (3)** | **REAL** (validators + WebCrypto de Node, par ECDSA generado en la prueba) | La firma del dispositivo verifica contra su pública; la firma de OTRA clave (vale copiado a otro teléfono) → `bad_signature`; firma de un estado no confirma otro; de una notificación no confirma otra; ausente → `missing`; antigua (>±10 min) → `stale`; rota → `malformed`. El mensaje firmado del SW y el del servidor coinciden cadena a cadena |
| Payload (1) | REAL | Sin preview no viaja el nombre; nunca `url`/`path`; `call_expired` y `call_not_live` terminales |
| Guardas estructurales (4) | REAL (sobre los archivos entregados) | La función exige vale por estado + fila `accepted` + suscripción activa + firma cuando hay clave; el SW tiene tabla blanca, almacenes `keys`/`dead`, firma al enviar y ningún JWT/URL del payload; los SQL traen estado+trigger+`can_contact` marcado y la columna de clave; el parche lleva clave de dispositivo, consulta de invitación y eventos de estado |

**Comprobaciones de parseo REALES:** `node --check` OK en `sw.js`, en los dos módulos `.mjs` y en los 3 scripts inline del `index.html` parcheado; `index.ts` parsea (con los imports remotos sustituidos por stubs solo para la comprobación, el único fallo es `Deno is not defined` al ejecutar, que es lo esperado fuera de Deno); `validators.test.ts` parsea con un stub único de `Deno`. El parche se aplicó con `git apply --check` sobre copias frescas de `a94d20e` y el resultado es **idéntico byte a byte** al construido.

**PENDIENTE REAL (tuya, §6):** la función Deno contra Supabase, los SQL en Postgres (RLS y trigger incluidos), el SW en un navegador/Android real, WebCrypto y la IndexedDB del dispositivo, y el flujo completo de llamada con GYSTE cerrado.

---

## 5. Orden de despliegue (en prueba primero, como manda el protocolo)

1. **SQL, en este orden** (todos idempotentes): `push-receipts-v02.sql`, `push-subscriptions-device-key-v01.sql`, `push-call-invites-v01.sql`. (Y la P1 si la RLS de `gyste_notifications` necesita la política de inserción de llamadas.)
2. **Secreto:** configurar `PUSH_RECEIPT_SECRET` en la función (largo y aleatorio; sin él no hay vales ni confirmaciones por vale).
3. **Función:** desplegar la v2.5 (`gyste-push-v2/`) manteniendo `verify_jwt: false`.
4. **Cliente:** aplicar `gyste-mision1-cliente.patch` sobre tu rama acumulativa y sustituir `sw.js` por el de esta carpeta.
5. Verificación real (§6) en prueba antes que en estable.

### ⚠️ Fusión con la v2.4.2 (ERROR 002, en curso en paralelo)
La carpeta push canónica seguía en v2.4.1 al ensamblar esta entrega, así que la v2.5 está construida sobre la **v2.4.1**. La corrección v2.4.2 (reclamación atómica de los trabajos de recuperación, con propietario y caducidad) toca **solo** las secciones `retry`/`retry_due` de la función (`processRetryJob`, `handleRetryDue` y la lectura/reclamación de `gyste_push_failed_deliveries`). La v2.5 **no toca esas secciones** (sus cambios son: cabecera, imports, `readCallInvite`, el bloque 6g0 y la generación de vales en `runDelivery`, la clave de dispositivo en `subscribe` y la acción `receipt`). **Paso exacto de fusión:** aplicar el diff v2.4.1→v2.4.2 restringido a las secciones `retry`/`retry_due` sobre el `index.ts` de la v2.5; no hay solape. Si la v2.4.2 añade validadores, se suman a `validators.ts` sin tocar los de la v2.5.

---

## 6. Protocolo de verificación real (PENDIENTE REAL — Android/Supabase, tuyo)

1. Aviso real: los 4 estados aparecen en orden (`sent` → `accepted_by_provider` → `received` al mostrarse → `opened` al tocarlo), con `via = "token+device"` si el dispositivo registró su clave.
2. Duplicados: confirmar dos veces la misma notificación/estado = un solo registro, mismas horas, `duplicate: true`.
3. Vale manipulado (otra notificación, otro dispositivo, firma alterada) y vale caducado → 401/403 y **nada** registrado.
4. Vale copiado a otro teléfono (sin la clave privada): con clave registrada en la suscripción → 401 `device_proof_failed`. Sin clave registrada → se acepta en nivel `token` (documentado).
5. Cola sin conexión: modo avión al llegar avisos → al recuperar la conexión se vacía (sync, apertura de la app o siguiente push). Vale caducado en cola → queda en «dead» local, sin reintentos.
6. Destinos: un aviso de mensaje abre ESA conversación; uno genérico, avisos; con la sesión cambiada a otra cuenta, el clic va a avisos (y la confirmación `opened` igualmente se registra).
7. Llamada con GYSTE cerrado: llega el aviso como llamada entrante; aceptar abre la llamada viva con el tiempo restante; si pasaron los 45 s, «Llamada perdida» y no conecta; rechazar desde el aviso envía el rechazo por el tema de pareja al abrir la app.
8. Invitación persistida: al abrir el aviso, la app lee `gyste_call_invites` con su sesión; una invitación `cancelled`/`rejected`/`accepted` no se ofrece; aceptar marca `accepted`; colgar antes de que acepten marca `cancelled`.
9. Bloqueo en cualquier sentido → la invitación **no se envía** (paso 6e de la función).
10. Sin `PUSH_RECEIPT_SECRET`: la entrega funciona, sin vales; `receipt` por vale → 503.

---

## 7. Preguntas numeradas (con opción por defecto propuesta)

- **P1 — Inserción de la notificación de llamada.** ¿Permite la RLS viva que un cliente autenticado inserte en `gyste_notifications` una fila con `user_id` = destinatario, `actor_id` = él mismo y `kind = 'call'`? En el cliente actual no existe ninguna inserción. **Por defecto si no:** política INSERT limitada a `kind = 'call'` con `actor_id = auth.uid()` (o un RPC equivalente que prefieras). Sin esto, la invitación push no puede nacer (la llamada Realtime sigue funcionando).
- **P2 — Quién crea el trabajo de entrega.** Cuando nace una fila de `gyste_notifications`, ¿qué mecanismo crea su trabajo (`job`) de entrega? No está versionado en el repo. **Suposición por defecto:** el mismo mecanismo que sirve a los demás tipos servirá a `call`; confírmalo, por favor.
- **P3 — Secreto.** Configura `PUSH_RECEIPT_SECRET` en la función (§5.2). Sin él, la entrega va sin vales.
- **P4 — Tema de un solo usuario.** Confirmado por ti que `gyste-call:v1:<uid>` NO está autorizado: la función 4 del paquete de llamadas queda inactiva por diseño y el aviso con GYSTE cerrado es exclusivamente este push. Lo dejo escrito aquí para que conste en la entrega.
- **P5 — Firma de `can_contact`.** ¿Cuál es su firma exacta? Con ella se activa el bloque marcado de `push-call-invites-v01.sql` (INSERT de invitaciones solo si quien llama puede contactar al destinatario). **Por defecto mientras tanto:** la política activa (`caller_id = auth.uid()`) + el bloqueo bilateral de la función en la entrega.
- **P6 — Caducidad única (coordinación, ERROR 003).** Esta entrega fija `expiresAt` absoluto (emisor) respetado por función, SW y app. Si el paquete de señalización fijó otra semántica, dime cuál y unificamos.

---

## 8. Limitaciones pendientes (honestas)

- Mi entorno no tiene Deno, Postgres ni navegador: la función, los SQL (RLS y trigger incluidos) y el SW **no se han ejecutado de verdad**; lo ejecutado es la batería Node 21/21 y las comprobaciones de parseo y de aplicación del parche (§4). La batería Deno (`validators.test.ts`) está escrita y parsea, pero no ejecutada.
- La cola del SW y la tabla blanca se prueban con **réplicas fieles** (el SW no se puede importar en Node); las guardas estructurales comprueban que el `sw.js` entregado contiene las expresiones clave de lo replicado.
- Carrera residual conocida: aceptar justo cuando quien llama ya colgó tras los 45 s deja el lado que acepta en «joining» hasta su propio temporizador (la señal `end` pudo llegar antes de montar la entrante). No la he parcheado: pertenece al motor de señalización.
- Las invitaciones de grupo (tercer participante) quedan solo dentro de la app, como hoy: el push invita únicamente al primer destinatario.
- Si la P1 se resuelve en contra, la invitación push queda en silencio (sin error visible) hasta que exista la política o el RPC: la llamada por Realtime no se ve afectada.
- Ventana residual de duplicado de la v2.4.1 (proveedor acepta + teléfono apagado sin receipt → posible reenvío en `retry_due`): sin cambios; la etiqueta `gyste-<noticeId>` del SW evita el duplicado visible.

**Commit:** ver el mensaje de entrega en la incidencia #15 (rama `muse/gyste-prioridades-20261209`).
