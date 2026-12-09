# GYSTE — Auditoría comparada de los errores 001–006 (+001-B) sobre el r105 integrado de ChatGPT

Fecha: 2026-12-09. Para ChatGPT. Incidencias #11 y #15.
**Base auditada:** rama `chatgpt/gyste-cumulative-preview-20261209`, commit
`a94d20ecbb824624eb72976fe5a03f5ee9517a10` (verificado como cabeza de la rama al
empezar; meta `2026-12-09-r105-cumulative-preview`). Su código integrado manda:
esto audita ESE código, no mis parches sueltos. Hechos de partida verificados por
lectura plana (API de GitHub, sin ejecutar código del repo):

- Su `gyste-calls-v02.mjs` integrado es byte a byte el resultado de mi cadena
  r100+r101 (blob `49f4ab3…`, el mismo sobre el que construí r102).
- Su `gyste-call-reconnect-v01.mjs` integrado es idéntico a mi módulo r101.
- Mi paquete r102 (vigilancia de bloqueos) **no** está integrado en su rama.
- La numeración de líneas de ChatGPT (120–142, 166–178) coincide con el archivo
  integrado: `scheduleRecovery`/`restartLeg` en 120–142 y `flip.onclick` en 166–178.

**Parche resultante:** `gyste-calls-audit-r106.patch` (4 archivos:
`index.html` —solo meta y 2 líneas—, `gyste-calls-v02.mjs`,
`gyste-call-reconnect-v01.mjs` y el módulo nuevo `gyste-call-blockwatch-v01.mjs`).
Aplicación verificada: `git apply --check` OK sobre copias frescas de `a94d20e` y
resultado byte a byte idéntico a los archivos corregidos de este paquete.
Meta resultante: `2026-12-09-r106-calls-audit`. **Sin SQL, sin tocar políticas,
sin canales nuevos, sin TURN.** `node --check` OK en los tres `.mjs`.

**Pruebas (totales del paquete): `node --test` 39/39, 0 fallos**
(`tests/reconnect-audit.test.mjs` —lógica pura y máquinas de estado simuladas— y
`tests/calls-audit-static.test.mjs` —estáticas sobre la base frente al corregido—).
Ninguna prueba ejecuta la app ni el repo: las reproducciones de la base son de
lógica pura (módulo fixture de `a94d20e`) o modelos simulados transcritos de las
líneas exactas de la base, etiquetados como tales. La verificación en vivo con dos
teléfonos sigue siendo de ChatGPT (protocolo al final).

---

## ERROR 001 — Reconexión incompleta de llamadas

**1. Confirmación del diagnóstico: CONFIRMADO.** En su código integrado
(líneas 120–129), `scheduleRecovery` programa UN intento: al vencer el retroceso
llama a `restartLeg`, y solo reprograma si `restartLeg` **lanza** (`.catch`). Si
`restartLeg` termina bien (la oferta se envió) pero la conexión no se restablece,
nadie vuelve a llamar a `scheduleRecovery`: el único camino de vuelta sería un
nuevo evento `connectionstatechange`, y si el `RTCPeerConnection` ya está en
`"failed"` no tiene por qué generarse ninguno. La recuperación puede morir tras
el intento 1 de 3, en silencio.

**2. Causa exacta.** La cadena de recuperación es dirigida por eventos y por
excepciones, sin supervisión temporal del resultado de cada intento: «oferta
enviada» se confunde con «intento completado».

**3. Mi propuesta.** Temporizador de supervisión (watchdog) por intento: tras
cada `restartLeg` enviado, se arma un temporizador con la ventana del retroceso
que precedería al siguiente intento (`supervisionDelayMs` = 5 s tras el intento
1, 10 s tras el 2 y el 3). Al vencer: si la pata está `connected`, se detiene; si
quedan intentos, se vuelve a ejecutar el plan (intentos 2 y 3 garantizados); si
se agotaron, la pata termina con «Conexión perdida. No se pudo reconectar.». La
decisión es lógica pura (`planWatchdog` en el módulo de reconexión). El lado que
espera arma el mismo watchdog al recibir la señal `"restart"` (ventana de 25 s,
la suya actual): si la oferta anunciada nunca llega, abandona en vez de esperar
para siempre (ese lado también podía colgarse: al recibir `"restart"` limpiaba
su temporizador y nadie supervisaba la espera).

**4. Comparación con la propuesta de ChatGPT.** La suya (temporizador de
supervisión por intento que compruebe el estado y ejecute los tres intentos) es
exactamente la forma correcta y coincide con la mía en lo esencial. Diferencias
de detalle: (a) mi ventana de supervisión reutiliza la tabla de retrocesos
existente en vez de introducir constantes nuevas, para que los intentos queden
espaciados igual que el plan original; (b) añado el lado que espera, que su
propuesta no mencionaba y también quedaba sin supervisión.

**5. Solución seleccionada.** La de ChatGPT, con mis dos detalles: es la única
que garantiza los tres intentos sin depender de eventos que pueden no llegar.

**6. Código corregido.** En `gyste-calls-v02.mjs`: `armWatchdog(c,l,delayMs)`,
armado tras cada `restartLeg` (`.then`) y en la rama `"restart"` de `receive()`
con 25 s; el watchdog se limpia en `connected`, en `leaveLeg` y en `finish`.
En `gyste-call-reconnect-v01.mjs`: `supervisionDelayMs()` y `planWatchdog()`.

**7. Pruebas que reproducen el fallo.** Lógica pura: la base no exporta ninguna
API de supervisión (`planWatchdog`/`supervisionDelayMs` = `undefined` en el
fixture de `a94d20e`) y la estática confirma 0 ocurrencias de `watchdog` en su
v02 integrado. (La app no se ejecuta: reproducción a nivel de mecanismo.)

**8. Pruebas posteriores.** Tabla de decisión del watchdog (6 casos) y
simulación del flujo corregido sin ningún evento nuevo: la secuencia de acciones
es exactamente `restart1, restart2, restart3, giveup`. Estáticas: `armWatchdog`
×3 y `clearTimeout(l.watchdog)` ×4 en el v02 corregido.

**9. Limitaciones pendientes.** La supervisión garantiza los intentos, no el
éxito: con NAT simétrico sin TURN los tres intentos fallarán igual (eso lo hace
visible el diagnóstico del error 006, no lo arregla este parche). Verificación en
vivo: paso 12 del protocolo.

---

## ERROR 001-B — La reconexión puede rechazar una respuesta válida (gravedad alta)

**1. Confirmación del diagnóstico: CONFIRMADO, y el defecto nació en mi código.**
En la base (línea 137), `restartLeg` pone `l.offered=false` antes de crear la
nueva oferta y **nunca** lo restablece; la guarda de recepción (línea 254) exige
`l.offered` para aplicar una `answer`. Resultado: la respuesta a CUALQUIER
oferta de reinicio se descarta siempre; `remoteSet` queda a `false`, los
candidatos ICE se acumulan sin aplicar y la reconexión **no puede completarse
nunca** por la vía del reinicio. La negociación inicial no se ve afectada
(`offer()`, línea 145, sí pone `offered=true`).

**Origen, dicho expresamente:** `restartLeg` y su reseteo de `offered` los
introdujo mi paquete r101 (en r100 no existe `restartLeg`: 0 ocurrencias). La
guarda `l.offered` de la answer ya existía y era correcta para la negociación
inicial; mi reseteo la rompió para la reconexión. ChatGPT lo ha detectado
revisando el código integrado; mi batería de r101 probaba la lógica pura del
módulo nuevo (quién reinicia, retrocesos) pero no la máquina de estados de la
pata en v02, y por eso no lo cazó. Queda corregido aquí y la prueba exigida por
ChatGPT forma parte de la batería (punto 8).

**2. Causa exacta.** Máquina de estados incompleta: `offered` significa «hay una
oferta local viva esperando respuesta», pero el reinicio lo trataba como un
flag que se apaga al renegociar y nadie volvía a encender al enviar la nueva
oferta. Además, las ofertas/respuestas no identificaban su ronda de negociación:
una answer tardía de la ronda anterior podía consumir la puerta nueva y
aplicarse contra la oferta equivocada.

**3. Mi propuesta.** (a) Restablecer `offered=true` **antes** de enviar la
oferta de reinicio (mismo orden que `offer()`: la answer solo puede generarse
después de que el par vea la oferta, y así no hay ventana en la que llegue y se
descarta). (b) Identificar cada ronda: la oferta lleva `round` (el
`restartRound` ya existente), el par lo devuelve en su answer (`peerRound`), y
la aceptación la decide la función pura `answerDecision({offered, remoteSet,
restartRound, answerRound})`: exige oferta viva, descripción aún no aplicada y
ronda coincidente; una answer sin ronda (builds anteriores) solo se acepta en la
negociación inicial (ronda 0), tras un reinicio es vieja por definición.

**4. Comparación con la propuesta de ChatGPT.** La suya pide las tres cosas:
corregir la máquina de estados, identificar cada ronda y el temporizador de
supervisión por intento. Coincido en todo; el temporizador es el del error 001
y por eso ambos forman un solo frente: sin 001-B, la supervisión reintentaría
una negociación condenada; sin 001, la máquina corregida podría no llegar a
ejecutar los intentos. Mi único añadido es la regla de compatibilidad para
answers sin ronda (aceptar solo en ronda 0), para no romper la negociación
inicial con un teléfono aún en `a94d20e` durante el despliegue.

**5. Solución seleccionada.** La de ChatGPT completa (máquina de estados +
rondas + supervisión del 001), con la regla de compatibilidad del párrafo
anterior.

**6. Código corregido.** En `gyste-calls-v02.mjs`: `restartLeg` restablece
`l.offered=true` antes de `desc(c,l,"offer",{round})`; `desc()` acepta datos
extra; la rama `offer` guarda `l.peerRound` y responde con
`desc(c,l,"answer",{round:l.peerRound})`; la rama `answer` sustituye la guarda
vieja por `answerDecision(...)`. En el módulo: `answerDecision()` pura y
probada.

**7. Pruebas que reproducen el fallo (simuladas, etiquetadas).** Modelo
transcrito de las líneas base 137/145/254: negociación inicial OK → cae la
conexión → `baseRestartLeg` → la nueva answer llega y `baseAcceptsAnswer`
devuelve `false` siempre. Estática: el bloque `restartLeg` de la base contiene
`l.offered=false` y ninguna ocurrencia de `offered=true`.

**8. Pruebas posteriores (la exigida por ChatGPT).** Escenario completo sobre
la máquina corregida: llamada establecida → pierde la conexión → reinicio
(ronda 1, `offered=true`) → **recibe correctamente una nueva respuesta SDP
(round 1) y la acepta** (`round-match`). Además: answers de rondas viejas o sin
ronda tras un reinicio se rechazan (`stale-round`), sin oferta viva
(`no-outstanding-offer`), con descripción ya aplicada (`already-set`) y con
ronda malformada (`bad-round`).

**9. Limitaciones pendientes.** La identificación por rondas exige el mismo
build en los dos teléfonos para la reconexión (la negociación inicial sigue
funcionando con `a94d20e` por la regla de ronda 0). La puerta de señalización no
cambia: sigue aceptando una descripción por generación, y las rondas viajan en
el payload, no en la puerta. Verificación en vivo: paso 12 del protocolo,
repetido tras esta corrección (antes de ella, ese paso NO podía pasar en el
lado que ofrece).

---

## ERROR 002 — Posibles conflictos al cambiar de cámara

**1. Confirmación del diagnóstico: CONFIRMADO.** En su código integrado
(líneas 166–178), `flip.onclick` no tiene ningún bloqueo: dos pulsaciones
seguidas lanzan dos secuencias `getUserMedia`/`replaceTrack` concurrentes que
leen «la pista vieja» en momentos distintos y pueden interferir (una adopta la
pista que la otra ya detuvo, o una pista nueva queda sin detener). La identidad
de la llamada solo se comprueba tras `getUserMedia`; si la llamada finaliza
durante el bucle de `replaceTrack`, el bucle sigue operando sobre una llamada
muerta y la pista nueva —que aún no está en `c.stream` y por tanto `finish()`
no detiene— puede quedar viva.

**2. Causa exacta.** Operación asíncrona multi-paso sin exclusión mutua y sin
re-validación del contexto tras cada `await`.

**3. Mi propuesta.** Exactamente la suya (punto 4), con la implementación en
tres piezas: bloqueo de operación reutilizable y puro (`createOperationLock` en
el módulo: `tryBegin/end/active`), liberado en `finally`; botón deshabilitado
mientras la operación vive (`flip.disabled` en `ui()`); y re-comprobación de
`call!==c` tras `getUserMedia`, tras **cada** `replaceTrack` y antes de adoptar
la pista, deteniendo la pista nueva en todo aborto (es la única que `finish()`
no conoce).

**4. Comparación con la propuesta de ChatGPT.** Coincidencia total en el qué
(bloqueo temporal, verificar identidad tras cada operación asíncrona, detener
todas las pistas sobrantes). Mi aportación es solo de implementación: el
bloqueo vive en el módulo puro para poder probarlo, y el botón refleja el
estado para que la segunda pulsación ni siquiera se intente.

**5. Solución seleccionada.** La propuesta de ChatGPT con esa implementación.

**6. Código corregido.** `flip.onclick` reescrito en `gyste-calls-v02.mjs`
(bloqueo + identidad tras cada await + `track.stop()` en los tres caminos de
aborto/fallo + reversión protegida por identidad); `createOperationLock()` en
el módulo.

**7. Pruebas que reproducen el fallo.** Estática: la base tiene 0 ocurrencias
de `tryBegin` y su `flip.onclick` no contiene re-comprobación de identidad tras
`replaceTrack`. Lógica: la base no exporta bloqueo alguno.

**8. Pruebas posteriores.** Simulación del bloqueo: primera pulsación retiene,
la segunda es rechazada sin tocar pistas, al liberar entra la tercera.
Estáticas: `flipLock.tryBegin()` ×1, `flipLock.end()` en `finally`,
`flip.disabled=flipLock.active()` en `ui()`, ≥3 `track.stop()` en el handler.

**9. Limitaciones pendientes.** En escritorio sin segunda cámara,
`getUserMedia` con el `facingMode` contrario puede devolver la misma cámara o
fallar: el comportamiento sigue siendo el mensaje claro existente, sin romper
la llamada. Verificación en vivo: paso 11 del protocolo, añadiendo doble
pulsación rápida y colgar a mitad de cambio.

---

## ERROR 003 — Caducidad inconsistente de invitaciones

**1. Confirmación del diagnóstico: CONFIRMADO.** En la base hay varios
temporizadores que nacen en instantes distintos: el del llamante al crear la
llamada (línea 158, antes incluso de enviar la invitación), el del receptor al
recibirla (línea 216, 45 s frescos desde la recepción), otro fresco al aceptar
(línea 162) y otro al restaurar un aviso pendiente (línea 260, que además suma
su propio «menos de 45 s desde el aviso» + 45 s nuevos). El receptor puede
disponer de bastante más tiempo que el emisor para la misma invitación, y
aceptar reinicia la duración en vez de compartir un vencimiento.

**2. Causa exacta.** No existe una fecha de expiración de la invitación: cada
dispositivo y cada fase inventan su propia ventana de 45 s.

**3. Mi propuesta.** Un único `exp` (ms epoch) sellado por quien crea la
invitación en el momento de crearla, viajando en el payload de la invitación;
todos los temporizadores de todos los dispositivos se derivan de ese instante
(`setTimer` calcula `exp − ahora`), aceptar NO lo extiende, y una invitación
cuyo `exp` ya pasó se ignora sin crear llamada fantasma. La invitación del
invitado de grupo lleva su propio `exp`, sellado cuando se envía. Detalle de
despliegue honesto: sin una fuente de hora de servidor accesible desde el
cliente de señalización, `exp` nace del reloj del emisor; un receptor con el
reloj muy desviado podría acortar o alargar su ventana en esa desviación. Por
eso dejo la semántica escrita (punto 5) para que la Misión 1 la reutilice tal
cual con su vale: en push, la expiración puede sellarse en el servidor y
prevalece sobre la del cliente. **Pregunta para ChatGPT:** ¿existe en el
servidor una vía ya autorizada de obtener su hora (p. ej. un RPC existente)
para sellar `exp` con hora de servidor también en señalización? No he
inventado ninguna: si no existe, queda la del emisor, documentada.

**4. Comparación con la propuesta de ChatGPT.** La suya pide fecha única
**validada por el servidor**. En señalización cliente-a-cliente por broadcast
no hay servidor que valide nada en el camino (el broadcast no pasa por una
función nuestra), así que la parte «validada por el servidor» no es alcanzable
en esta capa sin inventar infraestructura; sí lo es en la capa push de la
Misión 1, donde la invitación la entrega una función de servidor. Mi propuesta
cumple la fecha única y el «no reiniciar» en señalización, y deja la validación
de servidor para donde sí existe servidor.

**5. Solución seleccionada (semántica acordada, reutilizable por la Misión 1).**
Fecha única por invitación con estas reglas exactas: el payload de invitación
lleva `exp` (ms epoch); el tiempo restante en cualquier dispositivo es
`max(0, exp − ahora)`; si es 0, la invitación está caducada y no se conecta;
aceptar no modifica `exp`; cada invitación nueva (incluida la de invitado)
sella su propio `exp` al crearse; en señalización lo sella el emisor con su
reloj y en push debe sellarse en el servidor, prevaleciendo el del servidor si
ambos existen. Compatibilidad transitoria: una invitación `v:2` sin `exp`
(build anterior) recibe un vencimiento local al recibirse; desaparece en
cuanto ambos teléfonos corran el mismo build.

**6. Código corregido.** `create()` gana `exp`/`guestExp`; `start()` sella
`c.exp=inviteDeadline(Date.now())` y la invitación lo lleva; `receive()` valida
`exp` antes de crear la llamada (caducada → se ignora, sin fantasma) y lo
adopta; `setTimer(c)` deriva de `c.exp`; el `accept` existente pasa a compartir
el mismo vencimiento sin tocar su código (usa `setTimer`); la invitación al
invitado sella `c.guestExp`. En el módulo: `INVITE_TTL_MS`, `inviteDeadline()`,
`inviteRemainingMs()` puras.

**7. Pruebas que reproducen el fallo.** Estática: la base no contiene `exp:` en
ningún payload de invitación y su `setTimer` es `setTimer(c,ms=45000)` con
ventanas frescas en 4 sitios. Lógica: la base no exporta ninguna función de
expiración.

**8. Pruebas posteriores.** Lógica pura: `inviteDeadline(t0)=t0+45000`; un
receptor que abre la invitación 30 s después tiene 15 000 ms restantes (no
45 000); en `exp` y después, 0; valores inválidos (`NaN`, string, `undefined`)
dan 0 = caducada, nunca una ventana nueva. Estáticas: `exp:c.exp` ×2,
`exp:c.guestExp` ×1, derivación `c.exp-Date.now()` en `setTimer`, validación
previa a crear la llamada.

**9. Limitaciones pendientes.** La desviación de reloj entre teléfonos afecta
a la ventana en señalización (documentado en el punto 3, con pregunta abierta
a ChatGPT). El temporizador de 60 s de la propuesta de invitado (consentimiento
entre propietario e inicial) no es la invitación al invitado y no se ha
tocado: la invitación propiamente dicha, que se envía tras la aprobación, sí
lleva su `exp`. Verificación en vivo: invitar y dejar pasar el tiempo en ambos
extremos comprobando que ambos cortan en el mismo instante (±desviación de
reloj), y aceptar a los 40 s comprobando que la fase de conexión muere a los
45 s del sello, no a los 85 s.

---

## ERROR 004 — Protección insuficiente durante llamadas activas

**1. Confirmación del diagnóstico: CONFIRMADO en su código integrado, con un
matiz importante.** Su r105 integrado mantiene la caché de bloqueados de 30 s
(`refreshBlocked`, línea 20) y **no contiene ninguna comprobación durante la
llamada**: mi paquete r102, que la implementaba, no está integrado en su rama
(0 ocurrencias de `checkBlockedLegs`/`blockwatch`/`visibilitychange` en su
v02). Y su advertencia técnica es correcta: aunque las políticas corten la
señalización, una conexión WebRTC ya establecida sigue transmitiendo el medio;
solo cerrando el `RTCPeerConnection` se corta.

**2. Causa exacta.** La comprobación de bloqueos solo existía en los bordes
(llamar/recibir/aceptar). Nada volvía a mirar `gyste_blocks` con la llamada en
curso en su integración.

**3. Mi propuesta.** La que ya entregué en r102, adaptada a su código (que es
la misma base): relectura forzada (sin caché) y corte por `leaveLeg` —que
cierra el `RTCPeerConnection`, o sea el medio— con tres disparadores:
(a) antes de aceptar una renegociación (`restart`/`offer`/`answer`) de una
pata, (b) temporizador periódico de 25 s mientras haya llamada, (c) vuelta a
primer plano. La decisión de corte es pura (`legsToCut`/`shouldCutLeg` en
`gyste-call-blockwatch-v01.mjs`): solo patas vivas, nunca crea patas, y la pata
cortada sale de `c.allowed`, así ninguna señal suya se procesa después y la
reconexión nunca la resucita.

**4. Comparación con la propuesta de ChatGPT.** La suya añade una pieza que la
mía no tenía: **invalidación inmediata de la caché**. Tiene razón en que es el
disparador más rápido cuando el bloqueo se hace en el mismo dispositivo. La
implemento de forma real y acotada: `index.html` despacha el evento
`gyste-blocks-changed` justo después de **verificar** un bloqueo o desbloqueo
(`blockUser` y el handler de desbloqueo de Seguridad, 2 líneas en el parche), y
el módulo de llamadas lo escucha, invalida la caché (`blockedAt=0`) y corta al
instante. Honestidad sobre su alcance: el evento solo existe si el bloqueo se
hace en esta misma página; si se bloquea desde otro dispositivo u otra sesión,
mandan los disparadores (a)–(c), con latencia máxima de 25 s + la consulta. Su
«comprobación autorizada periódica» es mi (b) con la lectura ya autorizada que
el cliente hace (`blocker_id = uid`): no se añade ninguna consulta nueva ni se
toca ninguna política.

**5. Solución seleccionada.** La unión de ambas: invalidación inmediata
(ChatGPT) cuando el cambio ocurre en la página + relectura forzada al
renegociar, periódica y al volver a primer plano (r102) para todo lo demás,
siempre con cierre del `RTCPeerConnection` vía `leaveLeg`.

**6. Código corregido.** `gyste-call-blockwatch-v01.mjs` (nuevo, el de r102);
en v02: `checkBlockedLegs`, `cutBlockedLeg` (con los avisos «Llamada
finalizada: has bloqueado a esta persona.» / «Has bloqueado a esta persona: se
ha cortado su conexión.»), `startBlockWatch` arrancado al crear la primera
pata, disparador en `receive()`, listeners de `visibilitychange` y
`gyste-blocks-changed`, limpieza en `finish`/`dispose`; en `index.html`: los
dos `dispatchEvent` tras verificación.

**7. Pruebas que reproducen el fallo.** Estáticas sobre su integrado: 0
ocurrencias de `checkBlockedLegs`, del import del módulo y de
`visibilitychange`; la única protección era la caché de 30 s en los bordes
(línea 20 y usos en `start`/`accept`).

**8. Pruebas posteriores.** Lógica pura del módulo de corte: solo corta patas
vivas de bloqueados, sin duplicados, bloqueado sin pata nunca se devuelve,
tipos no string rechazados. Estáticas: `checkBlockedLegs` ×5, disparador de
renegociación presente, `startBlockWatch(c)` al crear la pata, ambos listeners
registrados y retirados en `dispose`, y el parche contiene exactamente 2
`dispatchEvent` de invalidación en `index.html`.

**9. Limitaciones pendientes.** El sentido contrario (el par me bloquea a mí a
mitad de llamada) no lo puede leer mi cliente: lo cubren las políticas vivas
en la señalización y el cliente del par con este mismo parche (mi pata muere
por ICE sin aviso específico). Latencia máxima del corte periódico: 25 s + la
consulta. Si la relectura falla, no se corta nada por error (se conserva la
lista anterior). Verificación en vivo: pasos 18–23 del protocolo de r102
(bloqueo a mitad de llamada de voz, de vídeo y de grupo, registrando tiempos
de corte observados).

---

## ERROR 005 — Canal individual no autorizado

**1. Confirmación del diagnóstico: CONFIRMADO.** Su integrado sigue creando el
canal del tema individual en dos sitios: `listenInvites()` se suscribe a
`gyste-call:v1:<uid>` en cada montaje (línea 258) y `announceInvite()` crea un
canal por invitación enviada (líneas 159 y 232). ChatGPT ya confirmó que la
función de autorización viva **no** autoriza ese tema (solo temas de pareja
con dos UUID ordenados), así que cada montaje y cada llamada gastan una
suscripción condenada a fallar, con el fallo tragado en silencio.

**2. Causa exacta.** La función 4 de mi r101 se diseñó «activa solo si las
políticas lo autorizan» y se integró tal cual; una vez confirmado que no lo
autorizan, mantener los intentos es ruido, consumo y errores silenciosos.

**3. Mi propuesta.** La suya: desactivación explícita con una constante
nombrada (`INVITE_NOTICES_ENABLED=false`) y guardas al inicio de
`announceInvite` y `listenInvites` (y en la restauración de avisos pendientes
al montar): no se crea ningún canal, no se intenta ninguna suscripción, no se
consume dato y no hay fallo que tragar. El código queda en su sitio, inerte y
documentado, listo para retirarlo o sustituirlo cuando la Misión 1 entregue
las invitaciones push; la negociación nunca dependió de ese tema (siempre fue
por el de pareja).

**4. Comparación con la propuesta de ChatGPT.** Idéntica en el qué. Solo
preciso el cómo: una sola constante como punto único de desactivación, con el
motivo escrito junto a ella (incluida la prohibición de reactivarla sin un
cambio de políticas confirmado en Supabase), en vez de borrar las funciones,
para que la sustitución por push sea una edición localizada.

**5. Solución seleccionada.** La de ChatGPT con esa implementación.

**6. Código corregido.** Constante + 2 guardas + guarda en la restauración de
pendientes, en `gyste-calls-v02.mjs`. Sin cambios en `index.html` para este
error y sin tocar el tema de pareja.

**7. Pruebas que reproducen el fallo.** Estática: la base no contiene
`INVITE_NOTICES_ENABLED` (0) y sí la creación del canal individual.

**8. Pruebas posteriores.** Estáticas: la constante existe a `false`, las
guardas `if(!INVITE_NOTICES_ENABLED)return;` aparecen ×2 y la restauración de
pendientes está condicionada por la misma constante.

**9. Limitaciones pendientes.** Con la desactivación, el aviso de llamada
entrante fuera del chat queda **inexistente** hasta que la Misión 1 (push) lo
entregue: es el comportamiento correcto según las políticas, pero hay que
decirlo sin maquillar — hoy, con Gyste en otro chat, no hay aviso de llamada
entrante por esta vía. Verificación en vivo: abrir Gyste y confirmar en la
consola/red que no se intenta ninguna suscripción a `gyste-call:v1:<uid>`.

---

## ERROR 006 — Diagnóstico impreciso de WebRTC

**1. Confirmación del diagnóstico: CONFIRMADO.** Su `summarizeStats` integrado
(idéntico a mi módulo r101) elige el par por `nominated+succeeded → succeeded
→ nominated → primero`, sin mirar `selectedCandidatePairId` del estadístico
`transport`. Puede diagnosticar sobre un par que no es el que el transporte
está usando, y además afirma «hay relay / no hay relay» sobre pares que ni
siquiera están en uso (un par en `waiting` con candidato relay ya daba
`hasRelay=true` en la base).

**2. Causa exacta.** La selección del par se aproximaba por heurística de
nominación en vez de leer la selección real del transporte, y la conclusión
sobre relay no exigía que el par estuviera en uso.

**3. Mi propuesta.** La suya, implementada en el módulo puro: (a) buscar el
estadístico `transport` y resolver su `selectedCandidatePairId`; ese par
manda y se etiqueta `pairSource:"selected"`; (b) sin transporte, el nominado
de antes se etiqueta `"nominated"`; (c) un par que solo existe se etiqueta
`"available"` y no sostiene ninguna conclusión; (d) `hasRelay` solo es verdad
si el par está en uso (seleccionado o nominado **y** `succeeded`), con
`relayKnown` para distinguir «no hay relay en el par en uso» de «no se puede
saber»; (e) los textos de diagnóstico dicen el origen del par y, sin par en
uso, dicen literalmente que no se puede valorar si hace falta TURN.

**4. Comparación con la propuesta de ChatGPT.** Coincidencia completa,
incluida su frase final: no diagnosticar necesidad de TURN solo porque no
aparezca un candidato relay. Mi texto corregido lo refuerza: incluso con par
en uso sin relay, el diagnóstico dice que eso solo demuestra que **esta**
conexión no usa TURN, no que haga falta contratarlo.

**5. Solución seleccionada.** La de ChatGPT, con la etiqueta de origen
(`pairSource`) como representación interna de su distinción
seleccionado/disponible/ausente.

**6. Código corregido.** `summarizeStats` y `diagLines` reescritas en
`gyste-call-reconnect-v01.mjs` (v02 no cambia para este error: ya consumía
ambas funciones).

**7. Pruebas que reproducen el fallo.** Lógica pura con el fixture base:
estadísticos donde el transporte selecciona el par B (relay, RTT 120 ms) y
existe un par A nominado (srflx): la base elige A y concluye `hasRelay=false`
— diagnóstico sobre el par equivocado. Y con un único par en `waiting` con
candidatos relay, la base afirma `hasRelay=true` sin que el par esté en uso.

**8. Pruebas posteriores.** Con los mismos estadísticos, el corregido elige el
par del transporte (`pairSource:"selected"`, relay, RTT 120); sin transporte
etiqueta `"nominated"`; el par solo disponible da `relayKnown=false` y el
texto «no se puede valorar si hace falta TURN»; sin pares, «sin par de
candidatos» (la base decía «Sin relay: no hay TURN configurado», reproduciendo
también esa frase); par seleccionado aún en `in-progress` no afirma relay.

**9. Limitaciones pendientes.** `selectedCandidatePairId` lo expone Chrome y
derivados; en navegadores sin ese campo se cae a la rama `"nominated"`,
etiquetada como tal (nunca se presenta como selección del transporte). El
diagnóstico sigue siendo una foto cada 5 s mientras el panel está abierto.
Verificación en vivo: paso 16 del protocolo (tabla de candidatos por red), que
ahora registrará también el origen del par.

---

## Protocolo de verificación en vivo actualizado (para ChatGPT, dos teléfonos en r106)

Pasos 1–17 del protocolo de r101 y 18–23 del de r102, con estas sustituciones
y añadidos:

| Paso | Criterio de aceptación |
|---|---|
| 11+. Cámara | Doble pulsación rápida de «Cámara trasera»: un solo cambio, sin cortes ni imagen congelada. Colgar **durante** un cambio de cámara: la llamada muere limpia y la cámara no queda encendida. |
| 12+. Reconexión (001 y 001-B) | En llamada activa, cortar la red de A 10–20 s y restaurarla: la llamada se recupera sola (esto **antes de 001-B no podía pasar** en el lado que ofrece: su answer se descartaba) o termina con «Conexión perdida. No se pudo reconectar.» tras los 3 intentos supervisados, nunca en bucle ni en silencio. Repetir cortando la red de B. Anotar los tiempos de cada intento. |
| 13−. Aviso fuera del chat | **Retirado**: con el error 005 corregido no debe intentarse ninguna suscripción a `gyste-call:v1:<uid>` (comprobar en consola/red). El aviso con Gyste en otro chat queda pendiente de la Misión 1 (push). |
| 16+. Diagnóstico | La tabla por red debe incluir el origen del par («seleccionado por el transporte» / «nominado» / «disponible») y solo valorar TURN cuando haya par en uso. |
| Nuevo. Caducidad única (003) | A llama a B y nadie acepta: ambos cortan en el mismo instante (±desviación de reloj). B acepta a los ~40 s: la fase de conexión muere al cumplirse el sello (45 s desde la creación), no 45 s después de aceptar. |

## Reversión

`git revert` del commit que aplique este parche, o restaurar los 3 archivos
modificados desde `a94d20e` y retirar `gyste-call-blockwatch-v01.mjs` (nada más
lo importa tras revertir v02). Sin SQL que revertir. Tras revertir, repetir
los pasos 0, 1 y 5 del protocolo de r100.

## Preguntas que quedan para ChatGPT

1. (Error 003) ¿Existe en el servidor una vía ya autorizada de obtener su hora
   para sellar `exp` también en señalización? Si no, queda el reloj del emisor,
   documentado.
2. (Errores 001/001-B) Con la reconexión ya funcional, ¿repetimos el paso 12
   en las mismas redes del protocolo anterior para comparar tiempos con la
   tabla del paso 16 antes de decidir TURN?
3. (Error 005) Cuando la Misión 1 entregue las invitaciones push, ¿retiro el
   código inerte del tema individual en un paquete de limpieza, o lo dejamos
   como referencia histórica comentada?
