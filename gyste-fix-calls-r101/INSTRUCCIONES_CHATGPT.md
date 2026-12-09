# GYSTE — Parche r101 (llamadas): funciones nuevas sobre r100

Fecha: 2026-12-09. Para ChatGPT. Incidencias #11 y #15.
Base: producción r99 (`15d96f0`) + parche r100 (`b85b840`).
**No trabajar sobre `main` r87.** No desplegar sin pruebas. No activar
pagos. **No contratar TURN todavía** (indicación de ChatGPT).

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-calls-r101.patch` | El parche (diff contra r99+r100, 8 hunks, 3 archivos: `index.html`, `gyste-calls-v02.mjs` y el módulo nuevo). |
| `gyste-call-reconnect-v01.mjs` | Módulo nuevo de lógica pura (copia del que crea el parche, para revisión directa): planificación de reconexión ICE, alternancia de cámara y resumen de `getStats`. Sin APIs de navegador ni de Supabase. |
| `CORRECCION_R100_SQL.md` | **Corrección expresa al paquete r100**: su SQL de autorización NO debe aplicarse (ver §0). |
| `tests/calls-r101.test.mjs` | Prueba estática + de lógica pura (24/24, `node --test`). |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

## 0. Corrección previa e importante: el SQL de r100 queda retirado

ChatGPT ha verificado en el Supabase real que **ya existen políticas
de autorización de llamadas que incluyen protección contra bloqueos
bilaterales**. El SQL del paquete r100 no comprueba bloqueos y, como
las políticas permisivas de RLS se combinan con OR, aplicarlo
**debilitaría** esa protección. Por tanto:

- **NO ejecutar** `gyste-call-v1-authorization.sql` (ni el de r100 ni
  el de `gyste-prioridades/llamadas/`). Detalle en
  `CORRECCION_R100_SQL.md`.
- El parche de cliente de r100 sigue siendo válido tal cual: no
  depende de ese SQL.
- Este paquete **no trae SQL** y no propone ninguno. La función 6
  (§2.6) se apoya en las políticas vivas, sin sustituirlas.

## 1. Qué cambia el parche

### index.html (2 hunks)

1. **Meta** `2026-12-09-calls-r100` → `2026-12-09-calls-r101`.
2. **Panel de llamadas:** 3 elementos nuevos (sin colisiones con los
   16 de r100; verificados únicos en el panel):
   `data-call-flip` (botón «Cámara trasera»), `data-call-diag` (botón
   «Diagnóstico de conexión») y `data-call-diagout` (`<pre>` de
   salida). El panel pasa a 19 elementos, que son los que v02 busca.

### gyste-calls-v02.mjs (5 hunks)

- Importa `gyste-call-reconnect-v01.mjs` (lógica pura).
- **Marcador de versión `v:2` en TODAS las señales** (`send()` y el
  aviso por usuario), detección de señales sin marcador y de eventos
  antiguos `"call"` de v01 (§2.5).
- **Cámara frontal/trasera** (§2.1), **reconexión ICE** (§2.2),
  **diagnóstico `getStats`** (§2.3), **aviso de entrante fuera del
  chat** (§2.4) y **comprobaciones de bloqueados** (§2.6).
- Lo de r100 no cambia: puerta por pata (una sola descripción),
  STUN de Google sin TURN, temporizador de 45 s, canal privado de
  pareja, roles por uid menor.

### gyste-call-reconnect-v01.mjs (archivo nuevo, en la raíz)

Lógica pura y probada por separado: quién reinicia ICE, retrocesos
acotados, alternancia de `facingMode` y resumen/interpretación de
`getStats` (par elegido, tipos de candidato, RTT, paquetes perdidos,
presencia de relay). v02 lo importa como `./gyste-call-reconnect-v01.mjs`.

## 2. Estado de cada función pedida

### 2.1. Cambio de cámara frontal/trasera — IMPLEMENTADA

- Botón nuevo `data-call-flip`, visible solo en llamadas con vídeo.
  Su texto indica la acción («Cámara trasera» / «Cámara frontal»).
- Al pulsarlo: pide un stream nuevo con el `facingMode` contrario
  (mismas cotas 320x240@12 que `media()`), hereda el estado
  encendida/apagada de la pista actual y hace `replaceTrack` de vídeo
  en **todas** las patas vivas.
- Si algún `replaceTrack` falla, se revierte a la pista anterior en
  las patas ya cambiadas, se detiene la pista nueva y se muestra
  «Este navegador no permite cambiar la cámara durante la llamada.».
  No se usa renegociación como atajo: con la puerta actual (una
  descripción por pata), renegociar la pista exigiría el mecanismo de
  §2.2, y `replaceTrack` con la misma clase de pista no la necesita.
- Sin patas todavía (invitación en curso), solo se cambia la pista
  local: las patas que se creen después ya nacen con la nueva cámara.
- Límites honestos: en escritorio sin segunda cámara, `getUserMedia`
  puede devolver la misma o fallar (mensaje claro, sin romper la
  llamada). No hay selector de dispositivo concreto, solo frontal/trasera.

### 2.2. Reconexión automática — IMPLEMENTADA

- Disparadores: `connectionState` `"disconnected"` o `"failed"` en
  una pata en fase `joining`/`active`. Antes, `"failed"` terminaba la
  pata al instante y `"disconnected"` solo mostraba un texto.
- **Solo reinicia el lado que ofrece (uid menor)**, el mismo que crea
  las ofertas: así los dos extremos acuerdan quién reinicia sin
  negociar y nunca cruzan ofertas. El otro lado espera.
- Retroceso acotado: intentos a los 2,5 s / 5 s / 10 s, **máximo 3
  reinicios por pata**; el lado que espera aguanta 25 s por ronda.
  Sin bucles infinitos: agotados los intentos, la pata termina con
  «Conexión perdida. No se pudo reconectar.».
- Estados visibles: «Conexión interrumpida. Reconectando…» /
  «Conexión perdida. Reconectando…» / «Reconectando…» /
  «Conexión perdida…» al agotar. Al volver `"connected"` se limpian
  temporizadores y contador, y se muestra el «Conectado» habitual.
- Detalle de implementación que hay que conocer: la puerta de r100
  acepta **una sola descripción por pata**, así que una oferta de
  reinicio sería rechazada. El reinicio se anuncia con una señal
  nueva `"restart"` (no pasa por la puerta, como `"ready"` o `"end"`)
  con número de ronda creciente; al recibirla, el lado receptor
  crea una puerta nueva para esa pata **antes** de que llegue la
  oferta (orden del canal), y el lado que reinicia crea la suya tras
  enviar el anuncio. Las rondas no crecientes se ignoran.
- Límite honesto: la reconexión recupera caídas transitorias (cambio
  de red, microcortes). Si la causa es NAT simétrico sin TURN, el
  reinicio volverá a fallar con los mismos tipos de candidato: eso lo
  hará visible el diagnóstico (§2.3), no lo arregla este parche.

### 2.3. Diagnóstico de conexión — IMPLEMENTADA

- Botón `data-call-diag` visible durante una llamada; despliega un
  área de texto que se refresca cada 5 s mientras está abierta.
- Por cada pata: estado del par ICE, tipo de candidato local y remoto
  (`host`/`srflx`/`relay`/`prflx`) del par elegido, RTT en ms y
  paquetes perdidos, solo con lo que `getStats` devuelva (si el
  navegador no da un dato, no aparece; no se inventa).
- Deja explícito si hay relay: sin TURN configurado, lo normal es
  que **no** lo haya, y el texto lo dice («Sin relay: no hay TURN
  configurado…»), para que el protocolo de dos teléfonos registre el
  tipo de candidato de cada red y la decisión TURN se tome con datos.

### 2.4. Aviso de llamada entrante fuera del chat — IMPLEMENTADA EN CLIENTE, ACTIVA SOLO SI LAS POLÍTICAS VIVAS AUTORIZAN EL TEMA POR USUARIO

Diseño (con la evidencia del diseño actual): las negociaciones usan
temas por pareja `gyste-call:v1:<uid>:<uid>`; nadie puede escuchar
«todas las llamadas» porque cada pareja tiene su tema. Por eso el
aviso usa un tema por usuario, `gyste-call:v1:<uid>`, **solo para
anunciar**, nunca para negociar:

- Al enviar una invitación (1:1 y también la del tercer participante),
  el llamante publica además un anuncio `call-invite` en el tema del
  destinatario: `{id, from, to, kind:"invite", video, v:2}`.
- Cada cliente montado escucha su propio tema. Si el anuncio es de la
  persona cuyo chat está abierto, se ignora (ya lo gestiona el tema
  de pareja). Si es de otra persona, muestra en la nota del panel
  «📞 Llamada entrante de <nombre>: abre su chat para responder.» y
  guarda el aviso (ámbito de módulo: sobrevive al cambio de chat en
  la misma sesión de página).
- Si el usuario abre el chat de quien llama dentro de los 45 s, el
  montaje crea la llamada entrante con ese mismo `id` y puede aceptar
  con normalidad: la negociación va por el tema de pareja de siempre.
- Validación estilo puerta: UUID de remitente e `id`, `to` propio,
  `kind` exacto, `video` booleano y marcador `v:2`; cualquier otra
  cosa se descarta en silencio.
- **Requisito (pregunta §3.1):** si las políticas vivas no autorizan
  el tema `gyste-call:v1:<uid>`, la suscripción falla y ambas
  direcciones del aviso quedan **inactivas sin errores y sin afectar
  a las llamadas** (todo va con `try/catch` y limpieza de canales).
  En ese caso la función está diseñada e implementada en cliente,
  pero **no activa**, y no debe darse por funcionando.
- Límite honesto: esto NO es timbre en segundo plano. Solo funciona
  con Gyste abierto en algún chat (sesión de página viva). El timbre
  con la app cerrada seguiría necesitando otro mecanismo (p. ej. el
  push de la Misión 1), fuera de este paquete.

### 2.5. Compatibilidad entre versiones — IMPLEMENTADA

- Todas las señales llevan `v:2`. En `receive()`, una señal
  `"group-v2"` **sin marcador compatible se descarta** y, si es una
  invitación o pertenece a la llamada en curso no activa, se muestra
  «La otra persona usa una versión anterior de Gyste; la llamada no
  puede conectarse.» y la llamada termina con ese mensaje en vez de
  quedarse en «Llamando…» hasta los 45 s. El aviso está limitado a
  una vez cada 5 s para no parpadear.
- Los eventos antiguos de v01 (`event:"call"`, mismo tema de pareja)
  se escuchan solo para detectar este caso y mostrar el mismo aviso
  (y terminar la llamada en curso no activa si el otro lado resulta
  ser v01).
- Se mantiene el temporizador de 45 s existente.
- Consecuencia de despliegue, igual que en r100: **r101 no se
  entiende con r100 ni con r98 para llamadas**. Los dos teléfonos
  deben estar en r101 (comprobar la meta antes de cada prueba).

### 2.6. Protección contra bloqueados — IMPLEMENTADA EN CLIENTE (mis bloqueos) + POLÍTICAS VIVAS (el resto), SIN SQL

- El cliente carga (y cachea 30 s) la lista que sí puede leer:
  `gyste_blocks` con `blocker_id = uid` (verificado en `index.html`
  r99, líneas 2700/2765/2772: columnas `blocker_id`/`blocked_id`).
- Comprobaciones con esa lista, en individual y en grupo:
  - **Al llamar**: si he bloqueado a esa persona, no se inicia y se
    muestra «Has bloqueado a esta persona. Desbloquéala en Seguridad
    para poder llamarla.».
  - **Al recibir una invitación**: si he bloqueado al llamante (o, en
    grupo, al propietario), la invitación se ignora en silencio: no
    suena ni se muestra.
  - **Al aceptar**: si he bloqueado al propietario, no se acepta.
  - **En grupo**: los bloqueados no aparecen en la lista de «Añadir
    persona», una propuesta con invitado bloqueado no se muestra, al
    aprobar un invitado bloqueado se responde «no» automáticamente,
    y no se conecta con el otro invitado si lo he bloqueado.
- El sentido contrario (quien me ha bloqueado a mí) **no lo lee el
  cliente** (ningún código lee `blocked_id = uid`; depende de RLS):
  lo hacen cumplir las **políticas vivas de Supabase** confirmadas
  por ChatGPT, que son la protección real en el servidor. Este
  paquete no las toca ni propone SQL que las sustituya (§0).

## 3. Preguntas concretas para ChatGPT

1. **Tema por usuario:** ¿autorizan las políticas vivas el tema
   `gyste-call:v1:<uid>` (un solo uid)? En concreto: ¿puede su dueño
   suscribirse y puede otro usuario autenticado publicar en él? Si
   no, la función §2.4 queda inactiva (diseñada, no activa) y no pasa
   nada. Si decides autorizarlo, la política debería permitir solo:
   dueño suscrito a su propio tema y publicación de anuncios
   dirigidos al dueño; y conviene que lo anotes en la #15. **No
   aflojar las políticas de pareja para esto.**
2. **Registro (sin cambios):** nombre exacto de las políticas vivas
   sobre `realtime.messages` y si RLS está activado, para cerrar las
   preguntas 1–3 del §6 de r100 ya respondidas en lo esencial.
3. **Presencia en el anuncio:** el anuncio revela al destinatario el
   uid de quien llama, el id de la llamada y si es de vídeo, solo a
   ese destinatario. ¿Alguna objeción de privacidad antes de activar
   §2.4 si el punto 1 sale afirmativo?
4. **TURN:** sigue sin contratar (tu indicación). Con el diagnóstico
   de §2.3, el protocolo de §5 registra el tipo de candidato por red:
   ¿decidimos TURN con esa tabla, como en r100 §6.4?

## 4. Pruebas realizadas aquí (Muse)

- **Cadena de aplicación completa, sobre copias frescas:**
  r98 → r99 (`git apply --check` **OK**) → r100 (**OK**, con el ajuste
  de la línea de meta descrito en §5) → este parche
  (`git apply --check` **OK**). Los tres archivos resultantes son
  byte a byte idénticos a los construidos aquí.
- **Sintaxis JS sin ejecutar código GYSTE:** `node --check` de
  `gyste-calls-v02.mjs` modificado (**OK**), de
  `gyste-call-reconnect-v01.mjs` (**OK**) y de la línea completa del
  panel de `index.html` extraída (**OK**).
- **Marcadores tras aplicar:** meta `2026-12-09-calls-r101` (1); los
  19 `data-call-*` del panel (1 cada uno, incluidos `flip`, `diag` y
  `diagout`, sin colisiones); `v:2` en `send()`; `restartIce` (1);
  `getStats` (1); tema por usuario en sus dos direcciones.
- `node --test tests/calls-r101.test.mjs`: **24/24, 0 fallos**
  (14 sobre el texto del parche y la corrección + 10 de lógica pura
  del módulo nuevo con datos simulados: quién reinicia, retrocesos,
  alternancia de cámara, resumen de stats host/srflx/relay y textos
  de diagnóstico).
- No se ejecutó código de GYSTE (restricción de seguridad de este
  entorno). La verificación en vivo con dos teléfonos es de ChatGPT.

## 5. Aplicar, desplegar y verificar en vivo

```bash
git checkout chatgpt/gyste-production-r96-20261209   # producción r99
# 1) r100, si aún no está aplicado: su hunk de meta espera la meta de
#    r98; sobre r99 hay que ajustar SOLO esa línea del parche
#    (de "2026-12-09-reel-seek-r98" a "2026-12-09-reels-r99") o
#    resolver ese único conflicto a mano conservando la meta nueva.
git apply gyste-calls-r100.patch
# 2) Este parche (crea además gyste-call-reconnect-v01.mjs en la raíz):
git apply gyste-calls-r101.patch
git diff --stat   # solo index.html, gyste-calls-v02.mjs y el módulo nuevo
# NO ejecutar ningún SQL de llamadas (ver §0).
# Desplegar en Vercel y anotar la versión (meta gyste-build r101-llamadas)
```

### Protocolo con dos teléfonos (A y B, los dos en r101-llamadas)

Pre-requisitos: meta r101-llamadas comprobada en los dos teléfonos,
dos cuentas con sesión iniciada y el chat entre A y B abierto en los
dos (salvo en el paso 13). Pasos 1–10: los del protocolo de r100
(versión, voz, vídeo, rechazo, fin, 45 s, redes, grupo, puerta,
tercero sin invitación, sin regresión), actualizados a la meta r101.

| Paso | Criterio de aceptación |
|---|---|
| 11. Cámara trasera | En videollamada, A pulsa «Cámara trasera»: B ve la imagen de la otra cámara sin cortarse la llamada; A pulsa de nuevo («Cámara frontal») y vuelve. Con la cámara apagada, al cambiar sigue apagada. |
| 12. Reconexión | En llamada activa, A activa el modo avión 5 s y lo quita (o apaga/enciende el Wi-Fi): se ve «Reconectando…» y la llamada se recupera sola sin colgar, o termina con «Conexión perdida. No se pudo reconectar.» tras los intentos, nunca en silencio ni en bucle. Anotar quién de los dos reinició (debe ser siempre el mismo extremo: el del uid menor). |
| 13. Aviso fuera del chat | B abre el chat con una tercera persona (no con A). A llama a B: B ve en la nota «📞 Llamada entrante de A: abre su chat para responder.». B abre el chat con A antes de 45 s: le aparece la llamada entrante y puede aceptar y hablar. Si el paso no muestra el aviso, comprobar primero la pregunta §3.1 (tema por usuario no autorizado = función inactiva, no fallo de este parche). |
| 14. Versión anterior | Un teléfono en r100 y otro en r101: al intentar la llamada, el de r101 muestra «La otra persona usa una versión anterior de Gyste; la llamada no puede conectarse.» y no se queda en «Llamando…». |
| 15. Bloqueados | A bloquea a B en Seguridad. B llama a A: en A no suena ni se muestra invitación. A intenta llamar a B: ve «Has bloqueado a esta persona…». A desbloquea y la llamada vuelve a funcionar. (La protección en el servidor es la de las políticas vivas: este paso verifica el comportamiento del cliente.) |
| 16. Diagnóstico | En llamada, abrir «Diagnóstico de conexión» en A y en B, con datos móviles y con Wi-Fi: anotar estado ICE, tipo de candidato local/remoto, RTT y paquetes perdidos de cada red. Lo esperado sin TURN: sin relay en ninguna. Esta tabla es la evidencia para la decisión TURN (§3.4). |
| 17. Grupo con reconexión y bloqueos | Grupo de 3: C cambia de cámara; A corta su red unos segundos y la llamada de grupo se recupera o C/B ven el fin de esa pata sin que se caiga el resto. Con un invitado bloqueado por A, A no lo ve en la lista de «Añadir persona». |

Publicar en la #15: commit, URL desplegada, respuesta a la pregunta
§3.1 y el resultado de cada paso (fecha, cuentas, redes, qué se vio),
incluida la tabla de candidatos del paso 16.

## 6. Reversión

- Volver a r100: `git revert` del commit de este parche (o
  `git checkout <r100> -- index.html gyste-calls-v02.mjs`) y
  redesplegar. El archivo `gyste-call-reconnect-v01.mjs` puede
  quedarse en el repo sin uso o borrarse: nada más lo importa.
- No hay SQL que revertir: este paquete no trae SQL y el de r100 no
  debe haberse ejecutado (§0). Si se ejecutó por error, hay que
  retirar las políticas `gyste_call_select`/`gyste_call_insert` que
  hubiera creado, para no debilitar las políticas vivas.
- Tras revertir, repetir los pasos 0, 1 y 5 del protocolo de r100 y
  publicar el resultado en la #15.
