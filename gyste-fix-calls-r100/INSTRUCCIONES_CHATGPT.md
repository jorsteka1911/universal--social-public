# GYSTE — Parche r100: v02 para llamadas 1:1 + puerta de señalización

Fecha: 2026-12-09. Para ChatGPT. Incidencias #11 y #15.
Base: producción r98 (`a9fb96f`, rama `chatgpt/gyste-production-r96-20261209`).
**No trabajar sobre `main` r87.** No desplegar sin pruebas. No activar pagos.

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-calls-r100.patch` | El parche (diff unificado contra r98, 7 hunks, 2 archivos). |
| `gyste-call-v1-authorization.sql` | SQL de autorización (SIN CAMBIOS respecto al paquete de llamadas: ya incluye ENABLE RLS y no depende de `can_message`; se incluye para que el paquete sea autocontenido). |
| `tests/calls-r100.test.mjs` | Prueba estática del parche (13/13, `node --test`). |
| `ALTERNATIVAS_TURN.md` | Opciones TURN gratuitas / de código abierto, con límites y costes reales. |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

## Por qué este parche

En r98 las llamadas 1:1 usan el motor antiguo `gyste-calls-v01.js`
(51 líneas, evento de señalización `"call"`) y `gyste-calls-v02.mjs`
(134 líneas, evento `"group-v2"`) solo se importa para el modo grupal
(`index.html`, línea 4565). La puerta de señalización
(`gyste-call-signal-gate.mjs`) existe en el repo pero **no está cableada
en ningún sitio** (0 referencias en `index.html`, v01 y v02). El síntoma
de la #11 es que las llamadas se quedan en «Llamando…».

Este parche hace dos cosas, y solo dos: (a) usa v02 también para las
llamadas 1:1; (b) activa la puerta de señalización dentro de v02.
No añade TURN, ni cambio de cámara, ni reconexión ICE, ni protección
contra bloqueos: esas funciones NO existen (ver inventario) y son
código nuevo, no parte de este parche.

## 1. Compatibilidad con el cliente (verificado leyendo r98)

### 1.1. El panel de r98 NO tenía todo lo que exige v02

`mountGroupCalls` busca 16 elementos por `data-call-*` y los usa sin
comprobar null (`ui()` pone `add.hidden`, `note.textContent`, etc.).
El panel de r98 (línea 4554) solo tenía 10: `status, audio, video,
accept, reject, end, mute, cam, local, remote`. Faltaban 6: `note,
add, pick, approve, deny, extra`. Montar v02 sobre ese panel habría
roto `ui()` con `TypeError` en la primera llamada. El parche añade
esos 6 elementos al panel, con el marcado **exacto** que el modo
grupal ya añadía a `groupHost` (línea 4565 de r98), así que v02
encuentra lo mismo en 1:1 que encontraba en grupal.

### 1.2. El botón de modo grupal y su host copiado desaparecen

Con v02 montado directamente en el panel, el botón «Activar llamadas
de hasta 3 personas (prueba)» y su copia de `callPanel.innerHTML` a
`groupHost` ya no hacen falta: el botón `data-call-add` de v02 es el
que añade al tercer participante (con aprobación del propietario y del
otro participante, como antes). El parche retira `groupToggle` y
`groupHost` (líneas 4561, 4562 y 4565 de r98). Verificado: `callBusy`,
`groupToggle` y `groupHost` no se usan en ningún otro sitio de
`index.html`; `window.mountGysteCalls` solo se usaba en la línea 4564.

### 1.3. v01 y v02 NO se entienden entre sí (evento distinto)

- v01 envía y escucha el evento `"call"` (`gyste-calls-v01.js`,
  líneas 13 y 45).
- v02 envía y escucha el evento `"group-v2"` (`gyste-calls-v02.mjs`,
  líneas 24 y 30).

Comparten el mismo canal (`gyste-call:v1:<uid>:<uid>`), pero con
eventos distintos **nunca se oyen**. En r98 las dos partes de una
llamada 1:1 usan v01, así que esto NO es la causa actual del
«Llamando…». Pero **sí será una causa durante el despliegue de r100**:
un teléfono en r100 (v02) y otro en r98 (v01) no podrán llamarse.
**Los dos teléfonos deben estar en r100** (comprobar la meta en Ayuda
→ «Comprobar versión publicada» antes de cada prueba).

### 1.4. La puerta NO se podía cablear tal cual: 3 incompatibilidades reales

La puerta (`gyste-call-signal-gate.mjs`, 23 líneas) valida mensajes con
formato `{callId, from, to, id, kind, sdp|candidate}` y kinds
`offer/answer/candidate/hangup` (líneas 11–17). v02 no cumplía tres
condiciones:

1. **Id único por señal.** La puerta guarda cada `id` visto y rechaza
   repeticiones. v02 ponía el **id de la llamada** (`c.id`) en TODAS
   las señales, así que la puerta habría rechazado la segunda señal.
   El parche añade `sid: crypto.randomUUID()` solo a
   `offer/answer/ice` en `send()`.
2. **Kinds distintos.** v02 llama `"ice"` a lo que la puerta llama
   `"candidate"`, y llama `"end"` a lo que la puerta llama `"hangup"`.
   El parche traduce `"ice"` → `"candidate"` al validar. `"end"` NO
   pasa por la puerta a propósito (ver §2.2).
3. **Una puerta por pata, no por llamada.** La puerta acepta una sola
   descripción y exige la dirección correcta según el rol. v02 tiene
   hasta 2 patas por llamada y el que ofrece es el uid menor, no el
   que inició la llamada. El parche crea una puerta por pata en
   `leg()`, con `role: uid<other ? "caller" : "callee"`.

## 2. Qué cambia el parche (7 hunks)

### index.html (3 hunks)

1. **Meta** `2026-12-09-reel-seek-r98` → `2026-12-09-calls-r100`.
2. **Se retira** `<script src="/gyste-calls-v01.js?v=90"></script>`
   (línea 23). El archivo `gyste-calls-v01.js` **NO se borra del repo**;
   solo deja de cargarse. Para revertir basta re-añadir la línea y el
   montaje antiguo (ver §7).
3. **Panel de llamadas (línea 4554):** se añaden `data-call-note`,
   `data-call-add`, `data-call-pick`, `data-call-approve`,
   `data-call-deny` y `data-call-extra` (ocultos; v02 controla su
   visibilidad). El botón «Añadir persona» solo aparece durante una
   llamada activa del propietario, como en el modo grupal.
4. **Montaje (líneas 4561–4565):** se sustituyen el botón grupal, el
   `groupHost`, el montaje de v01 y el `onclick` grupal por:
   `import("/gyste-calls-v02.mjs")` + `mountGysteGroupCalls(callOptions)`
   con las **mismas opciones** que usaba el modo grupal
   (`{db, uid, peer: target, host: callPanel, valid: () => valid() &&
   !callPanel.hidden}`). Si la importación falla, el estado muestra
   «No se pudo cargar el motor de llamadas (v02). Vuelve a abrir el
   chat.»; si el montaje falla, «No se pudo iniciar el canal privado
   de llamadas.» (el mismo mensaje que tenía v01).

### gyste-calls-v02.mjs (4 hunks)

1. **Import** de `createCallSignalGate` desde
   `./gyste-call-signal-gate.mjs` (el archivo ya está en el repo, sin
   cambios) y nota en la cabecera.
2. **`send()`:** añade `sid` único a `offer/answer/ice`.
3. **`leg()`:** cada pata crea su puerta
   (`selfId: uid, peerId: other, callId: c.id, role` según el uid
   menor). La puerta protege: una sola descripción por pata, dirección
   correcta (el que ofrece recibe `answer`, el otro recibe `offer`),
   SDP de 1–65.536 caracteres, candidatos con prefijo `candidate:` y
   longitud ≤ 2.048, y un máximo de 256 señales por pata (una pata
   legítima envía como mucho 1 descripción + 128 candidatos ≈ 129).
4. **`receive()`:** antes de procesar `offer/answer/ice`, la puerta
   los valida; si la rechaza, la señal se descarta y se muestra **una
   sola vez por llamada** el aviso «Señal de llamada rechazada.
   Comprueba que los dos usáis la misma versión de Gyste.».
   Esto es también el único diagnóstico visible de desajuste de
   versión cuando el otro lado usa v02 sin puerta (r98 grupal).

### 2.2. Qué NO cubre la puerta (decisión explícita, no olvido)

- `invite/accept/ready/propose/approve/commit/left/cancel-add` **no**
  pasan por la puerta: la puerta no conoce esos kinds. Los siguen
  validando las reglas propias de v02 (`receive()`: `from===other`,
  `to===uid`, `id` UUID, lista blanca de kinds, límite de 1.500
  señales por llamada) y el canal privado con RLS.
- `"end"` **no** pasa por la puerta a propósito: una llamada siempre
  se tiene que poder terminar, también si la puerta rechazaría el
  mensaje. La autorización de `"end"` es el canal privado (solo los
  dos participantes pueden publicar en él).

## 3. Inventario de funciones (ChatGPT, Misión 2)

Evidencia con archivo y línea de r98. «EXISTE» solo se afirma con
evidencia; lo demás es código nuevo pendiente.

| Función pedida | Estado | Evidencia |
|---|---|---|
| Llamadas individuales de voz | **EXISTE** (v02) | `gyste-calls-v02.mjs:76` `audio.onclick=()=>void start(false)`; `media()` línea 47 con audio y cancelación de eco/ruido |
| Videollamadas individuales | **EXISTE** (v02) | `gyste-calls-v02.mjs:76` `video.onclick=()=>void start(true)`; `media()` línea 47 vídeo 320x240, `facingMode:"user"` |
| Llamadas grupales | **EXISTE** (v02) | `add/pick/approve/deny` (líneas 14–15 y 84) + `createGroupRoster`, máx. 3 participantes |
| Aceptar | **EXISTE** (v02) | línea 77 `accept.onclick`, fase `incoming` → `joining` |
| Rechazar | **EXISTE** (v02) | línea 78 `reject.onclick=()=>finish("Invitación rechazada",true)` (avisa al otro con `"end"`) |
| Finalizar | **EXISTE** (v02) | línea 78 `end.onclick=()=>finish("Llamada finalizada",true)` |
| Silenciar micrófono | **EXISTE** (v02) | línea 79 `mute.onclick` alterna `getAudioTracks()[0].enabled` |
| Desactivar cámara | **EXISTE** (v02) | línea 80 `cam.onclick` alterna `getVideoTracks()[0].enabled` |
| Cambio entre cámara frontal y trasera | **NO EXISTE** | `getUserMedia` fija `facingMode:"user"` (línea 47); no hay botón ni `replaceTrack`/`getCapabilities`; `cam` solo enciende/apaga. Código nuevo. |
| Aviso de llamada entrante | **EXISTE, parcial** (v02) | Estado «Llamada de voz entrante» / «Videollamada entrante» + Aceptar/Rechazar (líneas 94 y 98). **Pero solo si el chat está abierto**: la cabecera de v02 dice «No TURN or background ring». Sin timbre en segundo plano. |
| Reconexión ante interrupciones | **NO EXISTE** | `onconnectionstatechange` (línea 59): `"disconnected"` solo muestra «Conexión interrumpida temporalmente.»; `"failed"` termina la pata. No hay ICE restart ni renegociación. El reintento de `"ready"` (15× cada 2,5 s) solo ocurre durante la conexión inicial, no tras conectar. Código nuevo. |
| Diagnóstico de conexión | **NO EXISTE** | Solo textos de estado. 0 ocurrencias de `getStats`, `restartIce` o información de candidatos en v02. El parche añade un único aviso visible (puerta rechazada → versión distinta). Un panel de diagnóstico real es código nuevo. |
| Liberación de cámara y micrófono al finalizar | **EXISTE** (v02) | `finish()` línea 37: `c.stream?.getTracks().forEach(t=>t.stop())`; `dispose()` llama a `finish()`; `media()` línea 48 detiene el stream si se cancela |
| Protección contra llamadas de usuarios bloqueados | **NO EXISTE** | 0 ocurrencias de `block` en v02 y en v01. `receive()` solo comprueba `from/to`. El SQL del paquete no comprueba bloqueos (lo dice su propia cabecera). `chatContactAvailable` (`index.html:4457`) solo comprueba que el perfil exista: el panel de llamadas se muestra aunque haya un bloqueo. Propuesta en §6. |

El temporizador de 45 s **sí existe** en los dos motores (v02
`setTimer(c,ms=45000)`, línea 34; v01 `timeout(call,45000)`, línea 28).

## 4. Causas del «Llamando…» más allá de TURN

Verificado en código (no es una suposición). Lo que el código muestra
y lo que solo se puede saber en vivo:

### 4.1. Lo que el código demuestra

1. **El «Llamando…» atascado NO es un fallo del canal.** Si el canal
   no se suscribe (`CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED`), v01 deja
   los botones desactivados (`ready=false`) y v02 no inicia la
   llamada (`start()` sale si el canal no está listo). Quedarse en
   «Llamando…» demuestra que el canal **sí se suscribió** y que la
   invitación **sí se envió** (`send` con `ack:true` devolvió `"ok"`).
   El fallo está después de la invitación.
2. **El temporizador de 45 s sí existe y sí resuelve el
   «Llamando…».** En los dos motores, sin respuesta, la llamada
   termina sola a los 45 s con mensaje («La invitación o conexión
   agotó el tiempo.» en v02). Un «Llamando…» **permanente** no debería
   ocurrir en código. El problema real para el usuario es que la
   llamada nunca conecta **y el mensaje no dice por qué**.
3. **Sin el chat abierto no hay aviso.** v02/v01 solo escuchan
   mientras la vista de chat está montada (el canal se suscribe al
   montar y se cierra con `dispose()` al salir o con `pagehide`). Sin
   timbre en segundo plano, si B no tiene el chat abierto, la
   invitación no llega nunca y A espera 45 s.
4. **Permisos no dejan «Llamando…» atascado.** v02 pide
   micrófono/cámara **antes** de enviar la invitación (si se deniega,
   «No se pudo iniciar la llamada.»). v01 la envía primero, pero si B
   deniega el permiso, B envía `"end"` y A ve «La otra persona
   finalizó o rechazó la llamada.».
5. **ICE sin TURN es el fallo más probable tras aceptar.** Tras
   aceptar, el intercambio offer/answer y los candidatos ICE solo
   tienen STUN (`stun:stun.l.google.com:19302`). En NAT simétrico o
   red restrictiva (habitual en Cuba) ningún par de candidatos
   conecta: v01 muestra «La red no permite conectar directamente.»
   y v02 «No se pudo conectar con un participante. Prueba otra red.».
   Además v02 **no reintenta ICE** tras conectar (ver inventario).

### 4.2. Lo que NO se puede saber sin verificación en vivo

- Si el SQL de autorización se ejecutó en Supabase y con qué
  contenido (ver §6, preguntas 1–3). El estado del servidor no está
  en el repo.
- En qué redes concretas falla ICE (datos/Wi-Fi, Cuba/España) y si
  falla en la invitación, en la negociación o en los candidatos.
- Si el usuario ve «Llamando…» 45 s y luego el mensaje, o si
  reintenta antes (el síntoma reportado no distingue ambos casos).

## 5. SQL de autorización: sin cambios, pero con 3 preguntas abiertas

El SQL del paquete (`gyste-call-v1-authorization.sql`) sigue siendo
válido para r100: el canal es el mismo (`gyste-call:v1:<uid>:<uid>`),
la puerta es validación en cliente y no cambia la autorización del
canal. Incluye `ENABLE RLS` y no depende de `can_message`.

Verificado de nuevo el 2026-12-09:

- El SQL de la rama de producción r98 (`docs/gyste-call-v1-authorization.sql`)
  es **idéntico** al de la rama experimental: crea
  `gyste_private.call_topic_allowed(topic)` y las políticas
  `gyste_call_v1_receive` / `gyste_call_v1_send`, **sin** `ENABLE RLS`
  y dependiendo de `gyste_private.can_message` (que **no está definida
  en ningún archivo del repo**: búsqueda en el repo, 0 coincidencias).
- El SQL de la rama usa `(select realtime.topic())` y
  `extension='broadcast'`; el del paquete usa la columna `topic`
  directamente. Cuál es correcto para la versión viva de Supabase es
  una de las preguntas del §6.

## 6. Preguntas concretas para ChatGPT (no inventadas)

1. **RLS en vivo:** ¿está activado RLS en `realtime.messages` en
   Supabase (`select relrowsecurity from pg_class where relname =
   'messages'` en el esquema `realtime`)? ¿Qué políticas existen
   (`select policyname, cmd from pg_policies where schemaname =
   'realtime' and tablename = 'messages'`)?
2. **¿Se ejecutó el SQL de la rama o el del paquete?** Si se ejecutó
   el de la rama sin `ENABLE RLS`, las políticas son inertes (todo el
   mundo puede suscribirse: eso explicaría que el canal funcione pero
   sin autorización real). Si se ejecutó **con** RLS activado por otro
   medio, `call_topic_allowed` llamaría a `can_message` (inexistente)
   y la suscripción fallaría siempre: ¿existe `can_message` en la base
   viva aunque no esté en el repo?
3. **Tema del canal:** ¿la comprobación correcta es la columna
   `topic` (SQL del paquete) o `realtime.topic()` (SQL de la rama)?
   Confirmar contra las columnas reales de `realtime.messages`.
4. **TURN:** ¿probamos primero con el protocolo de §8 y decidimos con
   datos, o quieres añadir ya un TURN de `ALTERNATIVAS_TURN.md`? No
   se contrata nada sin autorización de Jorge.
5. **Bloqueos:** propuesta (no incluida en el parche): en la vista de
   chat, antes de mostrar el panel, consultar `gyste_blocks` en los
   dos sentidos (`blocker_id=uid AND blocked_id=target` y al revés) y
   no montar llamadas si hay bloqueo; y en v02, rechazar `invite` de
   un usuario bloqueado. ¿De acuerdo con este diseño, o prefieres el
   bloqueo en la base de datos (definir `can_message` + SQL de la
   rama + `ENABLE RLS`)?
6. **Cámara frontal/trasera, reconexión ICE y diagnóstico:** son
   código nuevo (ver inventario). ¿Los desarrollo en un r101
   separado, o los dejas para después de verificar r100 en vivo?

## 7. Pruebas realizadas aquí (Muse)

- `git apply --check` del parche sobre copias frescas de r98
  (`index.html` 690.813 caracteres y `gyste-calls-v02.mjs` 16.042
  bytes): **OK**. Tras aplicar, los archivos son byte a byte
  idénticos a los construidos aquí.
- Marcadores tras aplicar: meta r100 (1); `gyste-calls-v01.js` (0);
  `mountGysteCalls` (0); `groupToggle`/`groupHost` (0); panel con los
  16 `data-call-*` (1 cada uno); `mountGysteGroupCalls` en
  `index.html` (1); `createCallSignalGate` en v02 (2: import + uso);
  `gate.accept` (1); `sid:crypto.randomUUID()` (1); `gateWarned` (2).
- Sintaxis JS sin ejecutar código GYSTE: `node --check` de
  `gyste-calls-v02.mjs` modificado (**OK**), de la puerta sin cambios
  (**OK**) y de las líneas JS modificadas de `index.html` extraídas
  (**OK**).
- `node --test tests/calls-r100.test.mjs`: **13/13, 0 fallos**.
- No se ejecutó código de GYSTE (restricción de seguridad de este
  entorno). La verificación en vivo con dos teléfonos es de ChatGPT.

## 8. Aplicar, desplegar y verificar en vivo

```bash
git checkout chatgpt/gyste-production-r96-20261209
git apply gyste-calls-r100.patch
# Comprobar que solo cambian index.html y gyste-calls-v02.mjs
git diff --stat
# gyste-calls-v01.js queda en el repo sin cargar (no se borra)
# Desplegar en Vercel y anotar la versión (meta gyste-build r100)
```

Antes de desplegar, responder a las preguntas 1–3 del §6 y ejecutar
el SQL que corresponda (el del paquete si no se ejecutó ninguno, o el
de la rama + `ENABLE RLS` + `can_message` si se quiere el bloqueo en
base de datos).

### Protocolo con dos teléfonos (A y B, los dos en r100)

Pre-requisitos: r100 desplegado (meta comprobada en los dos
teléfonos), SQL ejecutado, dos cuentas con sesión iniciada y el chat
entre A y B **abierto en los dos** (no hay timbre en segundo plano).

| Paso | Criterio de aceptación |
|---|---|
| 0. Versión | Los dos teléfonos muestran la meta r100 (Ayuda → «Comprobar versión publicada»). Si uno está en r98, la llamada no conectará (evento distinto, §1.3): anotarlo, no declararlo fallo de r100. |
| 1. Voz | A llama (voz), B ve «Llamada de voz entrante» con Aceptar/Rechazar; al aceptar, los dos se escuchan 60 s; el temporizador/estado avanza a «Conectado · 2 participantes». |
| 2. Vídeo | A videollama, B acepta: cada uno ve su imagen local y la remota en movimiento; audio y vídeo a la vez; silenciar y apagar cámara funcionan. |
| 3. Rechazo | B rechaza: A ve «Invitación rechazada», no se queda en «Llamando…». |
| 4. Fin | A cuelga: los dos vuelven al chat; la cámara/micrófono se liberan (el indicador del navegador desaparece). |
| 5. 45 s sin respuesta | A llama y B no contesta: a los 45 s termina sola con «La invitación o conexión agotó el tiempo.», sin quedarse bloqueada. |
| 6. Redes | A en datos + B en Wi-Fi; los dos en Wi-Fi; los dos en datos. Anotar qué conecta y qué no: es la evidencia para decidir TURN. |
| 7. Grupo | Con A y B en llamada, A añade a C: C recibe la invitación; la incorporación exige aprobación del propietario y del otro participante; los tres se escuchan y se ven. Un cuarto no puede entrar. |
| 8. Puerta | Con A en r100 y C en r98 con modo grupal activo (si se puede reproducir): al intentar la llamada, A debe ver «Señal de llamada rechazada. Comprueba que los dos usáis la misma versión de Gyste.» y la llamada no conecta. |
| 9. Tercer usuario | C sin invitación no escucha ni ve nada de la llamada de A y B. |
| 10. Sin regresión | Los Reels (r99), las reacciones por foto y la recuperación siguen funcionando. |

Publicar en la #15: commit, URL desplegada, respuestas a las
preguntas 1–3 del §6 y el resultado de cada paso (fecha, cuentas,
redes, qué se vio).

## 9. Reversión

- Volver a r98: `git revert` del commit de r100 (o `git checkout
  a9fb96f -- index.html gyste-calls-v02.mjs`) y redesplegar. El
  archivo `gyste-calls-v01.js` sigue en el repo, así que r98 vuelve a
  funcionar sin más cambios.
- El SQL no se revierte (las políticas del paquete son compatibles
  con v01 y con v02: el canal y el evento no dependen del SQL).
- Tras revertir, repetir los pasos 0, 1 y 5 del protocolo y publicar
  el resultado en la #15.
