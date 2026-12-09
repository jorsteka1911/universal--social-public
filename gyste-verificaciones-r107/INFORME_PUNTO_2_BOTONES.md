# PUNTO 2 — Botones de llamada y videollamada: dónde nacen, qué los muestra y qué pasa en producción

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Contexto: la hija de Jorge, desde Cuba, no ve los botones de llamada.
Este informe determina con evidencia de código qué existe en producción
(r99), qué existe en la pila definitiva (r107) y qué despliegue exacto
hace aparecer cada cosa. Su conexión no es la causa de ninguna ausencia
descrita aquí: todas son hechos del código desplegado o no desplegado.

Fuentes (lectura plana por API, SHA de blob verificado):
producción = rama `chatgpt/gyste-production-r96-20261209`, cabeza
`15d96f0` (r99); pila = r105 `a94d20e` + r106 + parche definitivo.

## 1. Dónde nacen los botones (chats)

En **ambas** versiones el panel de llamadas nace en un único sitio: la
vista de conversación 1:1 (`chatView`), dentro de la plantilla del hilo:

- Producción r99, `index.html` línea 4555 · Pila r107, línea 4683.
- Condición de nacimiento: `canCompose = chatContactAvailable(person)`,
  es decir, que el perfil del interlocutor se haya podido cargar como
  objeto. Si no, el panel se sustituye por el texto «Llamadas no
  disponibles para este perfil.» y no hay botones.
- Los botones nacen **`disabled`**, con el estado «Preparando llamadas
  de prueba…». Los habilita el motor de llamadas cuando está listo.

## 2. Qué motor los habilita en cada versión (la diferencia clave)

**Producción (lo que ella usa): el motor v01, no el v02.**

- `index.html` línea 23 carga `<script src="/gyste-calls-v01.js?v=90">`
  (script clásico) y la vista de chat (línea 4565) llama a
  `window.mountGysteCalls(...)` si existe.
- En v01, los botones se habilitan solo cuando el canal Realtime de la
  pareja llega a `SUBSCRIBED` (`audio.disabled = video.disabled =
  !ready || busy`, y `ready` se fija en el callback de suscripción).
  Si el canal no se suscribe —autorización, red, lo que sea— los botones
  quedan **presentes pero deshabilitados para siempre**, con un texto de
  estado. Según cómo lo mire, «no se ven botones» = botones grises que
  no responden, o panel fuera de pantalla si no abre un chat 1:1.
- El `gyste-calls-v02.mjs` que también existe en producción (16.089
  bytes) **no** monta el panel 1:1: solo se importa al activar el modo
  grupal (línea 4566). Producción **no tiene** `gyste-call-reconnect-
  v01.mjs` ni `gyste-call-blockwatch-v01.mjs`.
- Señalización v01: invitación por broadcast en el tema de pareja, sin
  servidor: sin RPC, sin invitación persistida, sin push. Y v01 y v02
  **no se entienden entre sí** (hallazgo r100): si un teléfono corre
  producción (v01) y otro la pila (v02), no pueden llamarse.

**Pila definitiva (r107): el motor v02 completo.**

- La vista de chat importa `/gyste-calls-v02.mjs` y monta con
  `mountGysteGroupCalls(callOptions)` (línea 4712); el módulo importa a
  su vez signal-gate, reconnect (r106) y blockwatch (r106).
- Panel completo: Llamar, Videollamada, Aceptar, Rechazar, Colgar,
  Silenciar, Apagar cámara, **Cámara trasera** (no existe en producción),
  Añadir persona, **Diagnóstico de conexión** (no existe en producción),
  nota y vídeos local/remoto/extra.
- Al pulsar Llamar/Videollamada, el motor emite `gyste-call-start` y el
  `index.html` crea la invitación con el RPC `gyste_call_invite_create`
  (r107, ya instalado por ChatGPT); aceptar/rechazar/cancelar mantienen
  la fila con los RPC correspondientes.

## 3. Perfiles: los botones NO existen en ninguna versión

Búsqueda exhaustiva en producción, en r105 y en la pila final: la vista
de perfil de miembro (`memberProfileView`) ofrece Seguir, **Mensaje** y
Bloquear, pero **ningún botón de llamada o videollamada**. Tampoco hay
botones en la lista de conversaciones. Quien busque llamar desde un
perfil no encontrará nada: esto es un hueco real frente a lo pedido
(«botones en chats y perfiles»), no un problema de despliegue parcial.

### Corrección entregada: `gyste-botones-perfil-r108.patch`

Parche aditivo de 3 hunks **solo sobre el `index.html` de la pila final**
(no forma parte de r107; se aplica después, en su propio paso):

- **A.** En las acciones del perfil, junto a «Mensaje» (mismo criterio de
  visibilidad), nacen `📞 Llamar` y `📹 Videollamada`
  (`data-profile-call` + `data-profile-peer`).
- **B.** Su binding guarda una intención en `sessionStorage`
  (`gyste-call-start-v1`: interlocutor + vídeo sí/no) y abre el chat con
  esa persona por el mismo camino que el botón Mensaje.
- **C.** En la vista de chat, si la intención es para el interlocutor
  abierto, una vigilancia acotada (250 ms × 60 = 15 s) pulsa el botón
  real del panel **cuando el motor lo habilita**; si el motor no lo
  habilita, expira en silencio y el propio panel ya muestra el motivo.
  No es un botón decorativo: termina en el mismo `click` que pulsa el
  usuario, con su `gyste-call-start` y su RPC.

Verificación (REAL): el parche aplica limpio sobre la pila final y el
resultado es byte a byte el archivo editado; los 3 scripts inline del
resultado pasan `node --check` (3/3, igual que la pila sin parche);
pruebas del paquete `tests/perfil-botones.test.mjs`: **7/7** (lógica
pura + aserciones estáticas sobre el parche). Su comportamiento en un
teléfono real queda dentro del protocolo físico (Punto 7).

## 4. Qué despliegue exacto hace aparecer cada cosa

| Para que se vea… | Hace falta desplegar en producción (Vercel) |
|---|---|
| Botones del chat habilitables con el motor definitivo | El `index.html` de la pila final (r107) **junto con** los 4 módulos: `gyste-calls-v02.mjs`, `gyste-call-reconnect-v01.mjs`, `gyste-call-blockwatch-v01.mjs` y los ya presentes `gyste-call-signal-gate.mjs` + `gyste-group-roster-v01.mjs`. Si falta reconnect o blockwatch, el `import()` falla entero, el estado queda en «No se pudo cargar el motor de llamadas (v02)» y los botones **nunca se habilitan**. |
| Que al llamar nazca la invitación y su push | Lo anterior + la migración r107 (**ya instalada** por ChatGPT) + la función push v2.5 (**ya desplegada**, revisión 2) + el disparador de trabajos del Punto 3. |
| Botones en perfiles | Además, aplicar `gyste-botones-perfil-r108.patch` sobre ese `index.html`. |
| Que dos teléfonos se llamen entre sí | **Ambos** con la misma versión desplegada (v01 y v02 son incompatibles). Al desplegar la pila, producción abandona v01: durante la transición, un teléfono con caché antigua (v01) no podrá llamar a uno actualizado (v02). El `sw.js` es network-first para la navegación (idéntico en producción y en r105), así que la actualización llega al recargar con conexión. |

## 5. Resumen para la usuaria de Cuba

Con la versión hoy en vivo: los botones solo existen **dentro de un
chat abierto** con esa persona, nacen deshabilitados y dependen de que
el canal v01 se suscriba; en perfiles no existen. Nada de eso es su
conexión: es el estado del despliegue. Cuando la pila r107 (+ r108 si se
acepta) llegue a producción, los botones del chat serán los del motor
definitivo y los del perfil existirán por primera vez.
