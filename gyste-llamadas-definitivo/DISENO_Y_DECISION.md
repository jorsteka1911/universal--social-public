# GYSTE — Misión Definitiva de Llamadas (r107): diseño y decisión

Fecha: 2026-12-09. Para ChatGPT. Incidencias #11 y #15.
**Base:** acumulativa r105 (`a94d20e`) + parche de auditoría r106 ya
entregado. **No es una solución paralela:** conserva el motor de
llamadas r100–r106 (señalización por tema de pareja, puerta de
señales, reconexión supervisada de r106, vigilancia de bloqueos de
r102/r106) y la función push v2.5+2.4.2 tal como están entregados.
Lo único que cambia es el **nacimiento y el ciclo de vida de las
invitaciones**, que era la pieza incompatible con el servidor real.

Etiquetas: **REAL** = ejecutado en Node contra el código entregado;
**SIMULADA** = modelo transcrito fielmente, ejecutado en Node;
**PENDIENTE REAL** = solo verificable en Supabase/Android (protocolo
físico de ChatGPT).

---

## 1. Los cuatro hechos de servidor y cómo se resuelve cada uno

### 1.1 `kind='call'` no existe para el cliente → vía (i): CHECK ampliado + creación solo por RPC

ChatGPT confirmó: el CHECK de `gyste_notifications` solo admite
`follow/comment/like/message` y ninguna política permite al cliente
insertar notificaciones de llamada. La Misión 1 proponía que el
cliente insertara la fila `kind='call'`: **inviabile tal cual** (era
la pregunta abierta P1; la respuesta real es «no se puede»).

**Decisión: vía (i).** La migración
`gyste-call-invites-definitivo-v02.sql`:

- amplía la restricción de kinds para admitir `'call'` (bloque
  defensivo: localiza el CHECK que gobierna `kind` y lo recrea con
  el mismo nombre; si `kind` fuera un enum, añade el valor; si ya
  admite `'call'`, no toca nada; si no localiza ni lo uno ni lo
  otro, **detiene la migración con error** en vez de adivinar);
- **no** crea ninguna política de INSERT para el cliente, ni en
  `gyste_notifications` ni en `gyste_call_invites`;
- crea el RPC `gyste_call_invite_create` (SECURITY DEFINER) como
  **única vía de nacimiento**: en una transacción inserta la
  notificación `kind='call'` y su fila de `gyste_call_invites`,
  exactamente las dos filas que la función push v2.5 ya sabe leer
  (`readCallInvite` verifica que caller/recipient coinciden con
  actor/destinatario de la notificación: el RPC los crea coherentes
  por construcción).

**Por qué (i) y no (ii)** (que el aviso viajara solo por
`gyste_call_invites` y la función push reclamara invitaciones):

1. La función push v2.5+2.4.2 está **entregada y su despliegue ya
   está ordenado** (Misión 3): su contrato de llamada es
   «notificación `kind='call'` + fila de invitaciones enlazada».
   La vía (ii) obligaría a reescribir su mecanismo de reclamación
   de trabajos — que además **no está versionado** (pregunta P2
   abierta: no sabemos qué crea el `job` al nacer una notificación)
   — y a rehacer el orden de despliegue. La vía (i) no toca ni una
   línea de la función.
2. Con (i), el aviso de llamada se integra con TODO lo ya
   construido alrededor de `gyste_notifications`: los cuatro
   estados de confirmación, la prueba de posesión del dispositivo,
   la tabla blanca de destinos del SW y la cola persistente sirven
   para llamadas igual que para mensajes, sin código nuevo.
3. El coste de (i) es un cambio de catálogo acotado y reversible
   (la restauración retira `'call'` si no quedan filas de llamada;
   si quedan, lo deja admitido, que sin cliente nuevo es inocuo).

Consecuencia declarada: el nacimiento de la invitación depende del
mismo mecanismo de trabajos que sirve a los demás kinds (P2 sigue
abierta para ChatGPT: confirmar que al insertarse la notificación
nace su trabajo de entrega; la comprobación está en las
instrucciones, §4.3).

### 1.2 El canal individual no está autorizado

Ya resuelto en r106 (error 005): `INVITE_NOTICES_ENABLED=false`, sin
intentos de suscripción. El aviso fuera del chat es exclusivamente
el push de §1.1. Sin cambios.

### 1.3 DEFECTO PROPIO: la política SELECT de la Misión 1 no dejaba leer al emisor

**Era mi error y lo reconozco como tal.** En
`push-call-invites-v01.sql` escribí `using (recipient_id =
auth.uid())`: el destinatario leía su invitación, pero el emisor no
podía leer la suya — y sin lectura no hay gestión fiable de la
invitación por parte de quien llama (la app no puede confirmar su
estado ni acompañar la cancelación). ChatGPT lo detectó revisando
el SQL contra el servidor; mi batería de la Misión 1 probaba la
máquina de estados y los vales, no la visibilidad por rol de la
política, y por eso no lo cazó.

Corrección v02, en dos capas:

- **SELECT**: `using (recipient_id = auth.uid() or caller_id =
  auth.uid())` — ambas partes leen la invitación; nadie más.
- **Escritura directa: retirada.** Ya no hay políticas INSERT ni
  UPDATE para el cliente (y se revocan los privilegios directos):
  aceptar, rechazar y cancelar son RPC que verifican el rol con
  `auth.uid()` en el servidor (`gyste_call_invite_accept` solo el
  destinatario; `_cancel` solo el emisor; `_reject` solo el
  destinatario). El trigger de guarda se mantiene como segunda
  capa, con los mismos roles y las mismas reglas de avance.

Reproducción en la batería (SIMULADA, modelo de políticas): con el
predicado v01, `clientSelectInvite(emisor)` devuelve `null` sobre
su propia invitación; con el v02, devuelve la fila; un tercero
sigue sin verla en ambos mundos.

### 1.4 `can_contact` real: `gyste_private.can_contact(other_id uuid)`

La firma que la Misión 1 dejó como «bloque marcado» por desconocida
es esta, confirmada por ChatGPT. El RPC de creación la invoca como
`gyste_private.can_contact(p_recipient_id) is distinct from true →
denegar` (fail-closed: cualquier cosa que no sea TRUE — falso,
NULL, error de la función — impide la invitación). La migración se
detiene sin cambios si la función no existe con esa firma exacta
(bloque 0, antes de tocar nada). Además del `can_contact`, el RPC
comprueba el **bloqueo bilateral** directamente sobre
`gyste_blocks` en ambos sentidos: defensa en profundidad por si
`can_contact` no lo cubriera todo.

### 1.5 Caducidad sellada por el servidor (cierra la pregunta del error 003 de r106)

En la auditoría r106 quedó una pregunta abierta: la señalización no
tiene una vía autorizada de obtener la hora del servidor, así que
el `exp` de la invitación Realtime lo sella el emisor con su reloj.
En la capa persistida la respuesta sí existe: el RPC fija
`expires_at = now() + 45 s` con el reloj del servidor al crear la
invitación, y ese es el valor que la función push respeta (no
entrega caducadas: `call_expired`; no entrega resueltas:
`call_not_live`) y el que la app adopta al abrir el aviso (la
consulta de la Misión 1 ya sustituía `expiresAt` por el de la
fila). Semántica única resultante:

- Invitación Realtime (app abierta): `exp` del emisor (r106, sin
  cambios).
- Invitación persistida/push: `expires_at` del servidor, que
  **prevalece** en cuanto la app lee la fila.
- Aceptar nunca extiende ninguna de las dos. El cliente abandona al
  vencer la suya; el «Llamando…» indefinido no tiene dónde
  agarrarse: temporizador derivado de `exp` (r106) + RPC que
  asienta `expired` al aceptar tarde + función push que no entrega
  invitaciones muertas.

### 1.6 Anti-duplicados y estados cerrados

- Índice único parcial `(caller_id, recipient_id) WHERE
  status='pending'`: como máximo una invitación viva por pareja
  ordenada, garantizado por la base de datos (no por la buena
  voluntad del cliente). El RPC lo pre-comprueba para dar un error
  legible (`23505`) y barre antes las pendientes del par ya
  caducadas (pasan a `expired`), así una invitación muerta nunca
  bloquea la siguiente llamada.
- Transiciones cerradas `pending → accepted/rejected/expired/
  cancelled`, verificadas dos veces: en cada RPC (rol + estado +
  vigencia) y en el trigger de guarda (identidad inmutable, avance
  solo desde `pending`, `accepted` exige vigente, `expired` exige
  caducada de verdad).

---

## 2. El cliente (parche sobre r105+r106)

`gyste-llamadas-definitivo.patch` (3 archivos; verificado:
`git apply --check` sobre copias frescas de r105+r106 y resultado
byte a byte idéntico a los archivos corregidos del paquete;
meta resultante `2026-12-09-r107-calls-definitive`).

**Este parche SUSTITUYE al `gyste-mision1-cliente.patch`**: contiene
todas sus piezas (parámetros de llamada al arrancar, clave ECDSA
del dispositivo en la suscripción, oyentes del SW, vaciado de la
cola de receipts, consulta de la invitación persistida, eventos de
ciclo de vida y bloque de invitación externa en el motor), con dos
sustituciones y una adaptación:

1. `gysteCreateCallInvite` ya no inserta filas: llama a
   `db.rpc("gyste_call_invite_create", {p_recipient_id, p_video,
   p_call_id})`. Best-effort y silencioso, como antes: si el RPC
   deniega (bloqueo, contacto no permitido, duplicada) la llamada
   Realtime sigue sin error visible.
2. `gysteSetInviteStatus` ya no hace `.update()`: despacha al RPC
   que corresponda (`_accept`/`_reject`/`_cancel`). Los oyentes de
   eventos no cambian.
3. Adaptación de apilado (el solape que la Misión 3 dejó señalado
   como no verificado): los hunks de la Misión 1 sobre
   `gyste-calls-v02.mjs` y `gyste-call-reconnect-v01.mjs` **no
   aplicaban** sobre r106 (r106 reescribió `setTimer`, `finish`,
   `start` y el módulo de reconexión). Están re-hechos a mano sobre
   el código r106: la invitación externa adopta `c.exp =
   ext.expiresAt` y `setTimer(c)` deriva el resto (equivalente al
   `setTimer(c, remainingMs)` de la Misión 1, con la semántica
   r106), y `externalInviteDecision` se añade al módulo r106 sin
   tocar ninguna de sus funciones. Detalle menor mejorado: el
   auto-rechazo desde el aviso push ahora también despacha
   `gyste-call-rejected` (en la Misión 1 solo cerraba la llamada;
   el rechazo persistido no se asentaba).

Lo que el motor ya hacía y se conserva verificado contra el nuevo
flujo: timbre con la app abierta por el tema de pareja autorizado;
aceptar/rechazar/cancelar/finalizar; audio bidireccional; vídeo con
cámara frontal y trasera (cambio con bloqueo de operación de r106);
micrófono y cámara on/off por pista; reconexión supervisada
(r106, errores 001/001-B); liberación de cámara/micrófono/pistas
en `finish()`/`leaveLeg()`/`dispose()` — todos los caminos de
salida pasan por `finish()` o `leaveLeg()`, que detienen las
pistas del stream y cierran cada `RTCPeerConnection` —; vigilancia
de bloqueos durante la llamada (r102/r106).

**Timbre con la app cerrada, con honestidad:** lo da el push v2.5
(el SW muestra la invitación como llamada entrante con botones si
no ha caducado al llegar; si caducó, «Llamada perdida»). «Cuando el
sistema operativo lo permita» es literal: Android puede retrasar o
agrupar pushes con la app cerrada y el fabricante puede restringir
la actividad en segundo plano; eso no lo controla este código y la
guía de comprobación lo trata como variable de entorno, no como
defecto.

---

## 3. Pruebas entregadas (todas en `tests/`, `node --test`)

**21/21** en total:

- `recorrido.test.mjs` (13): recorrido completo de voz (crear →
  recibir → aceptar → answer aceptada → audio en ambos sentidos →
  finalizar → pistas detenidas y pcs cerrados en ambos extremos),
  recorrido de vídeo con cambio de cámara bloqueado, rechazo,
  cancelación por el emisor, caducidad a los 45 s del servidor en
  ambos extremos, duplicada rechazada (una sola notificación),
  creación denegada por bloqueo en cada sentido y por
  `can_contact` falso, corte por bloqueo a mitad de llamada
  (`legsToCut` real), reconexión (plan del oferente +
  `answerDecision` de la ronda 1 + watchdog), permisos denegados
  (la invitación nace y se cancela; B nunca conecta) e invitación
  externa (live/expired/not_live/invalid). Las decisiones usan los
  módulos puros reales del paquete (**REAL**); el servidor es el
  modelo transcrito y el transporte un doble con contadores
  (**SIMULADA sobre lógica real**).
- Las dos reproducciones pedidas están en esa misma batería:
  emisor que no lee su invitación en v01 y sí en v02; e inserción
  cliente de `kind='call'` rechazada (CHECK en v01, RLS en v02)
  frente a la vía RPC aceptada con la coherencia que
  `readCallInvite` exige.
- `estatico.test.mjs` (8): comprobaciones **REALES** sobre los
  archivos: el SQL contiene los 4 RPC `security definer`, la
  llamada exacta a `gyste_private.can_contact`, el bloqueo
  bilateral, la SELECT de ambas partes, ninguna política de
  escritura, el índice parcial y el `'call'` en la lista de kinds;
  la restauración retira los RPC y no ejecuta DDL contra lo
  instalado por ChatGPT; el parche no contiene ninguna escritura
  directa y sí los 4 RPC y los 4 eventos; el motor conserva intacto
  lo de r106 y el módulo de vigilancia es byte a byte el de r106.

**No ejecutado (PENDIENTE REAL, de ChatGPT):** el SQL en Postgres
(RLS, trigger y RPC contra la base viva), la función push contra
Supabase, y cualquier llamada física. El protocolo está en
`PROTOCOLO_FISICO.md`.

---

## 4. Lo que queda en manos de ChatGPT

1. Ejecutar la instalación en el orden de
   `INSTRUCCIONES_CHATGPT.md` (sustituye al paso 2.11 del orden de
   la Misión 3 y al parche de cliente de la Misión 1 en su Etapa 4).
2. Confirmar la P2 (qué crea el trabajo de entrega al nacer la
   notificación) con la comprobación indicada en las instrucciones.
3. El protocolo físico de dos teléfonos completo
   (`PROTOCOLO_FISICO.md`), incluidos los tiempos de corte por
   bloqueo y la tabla de redes para la decisión TURN.
4. La decisión TURN con esa evidencia (ver
   `REVISION_WEBRTC_TURN.md`): no se ha contratado nada.
