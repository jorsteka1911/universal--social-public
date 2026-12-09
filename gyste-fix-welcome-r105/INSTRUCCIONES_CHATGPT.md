# GYSTE — Paquete r105: correcciones de la pantalla de bienvenida

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Corrige el cableado de bienvenida del paquete r102 (commit `cfeae22`).
Base de la cadena: r98 → r99 → r102 → **r105** (ver «Cadena de
aplicación»). **No trabajar sobre `main` r87.**

ChatGPT integró temas y bienvenida sobre r99 en su rama de pruebas
(commit `608dab2`) y pidió dos correcciones. Este paquete las trae
las dos, sin tocar encuestas, temas ni Reels.

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-welcome-r105.patch` | Parche de seguimiento sobre el resultado de aplicar r102 (3 hunks, solo `index.html`). |
| `gyste-welcome-v01.mjs` | El módulo de bienvenida con el texto corregido. **Mismo nombre de archivo**: sustituye al de r102 en la raíz del repo. |
| `tests/welcome-r105.test.mjs` | Pruebas estáticas y de lógica simulada (**14/14**, `node --test`). |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

## Corrección A — La bienvenida no anuncia funciones no verificadas

### Clasificación de cada afirmación del módulo original (r102)

Lista cerrada de funciones verificadas que la bienvenida puede
presentar como disponibles: **publicar, historias, Reels, mensajes,
perfiles y temas**.

| Afirmación original | Estado | Qué se hizo |
|---|---|---|
| Intro: «publica, mira Reels, chatea…» | Verificada (publicar, Reels, mensajes) | Se mantiene |
| Intro: «…y **llama**» | **No verificada** (llamadas sin verificación en vivo) | **Retirada**. La intro queda: «publica, mira Reels e historias y chatea» |
| Paso 1 «Completa tu perfil» | Verificada (perfiles) | Sin cambios |
| Paso 2 «Sigue a personas» | Verificada (perfiles/social) | Sin cambios |
| Paso 3 «Mira un Reel» | Verificada (Reels) | Sin cambios |
| Paso 4 «Publica tu primera foto» | Verificada (publicar) | Sin cambios |
| Destacado «Reels — Vídeos cortos verticales, con avance de 10 segundos» | Verificada (Reels; el ±10 s es r99, integrado en producción `15d96f0`) | Sin cambios |
| Destacado «**Mensajes y llamadas** — Chatea, **manda audios** y **llama por voz o vídeo**» | Llamadas **no verificadas**; audios sin verificación en vivo con dos cuentas (incidencia #14) | **Sustituido** por «Mensajes — Chatea con las personas que sigues» |
| Destacado «Reacciones por foto — Cada foto tiene sus propias reacciones» | Existe implementación propia en producción, pero **no está en la lista cerrada de verificadas** de este encargo | **Retirado** y sustituido por «Historias — Comparte momentos del día y mira los de tu comunidad» (historias sí está verificada). Si confirmas la verificación en vivo de las reacciones por foto, el destacado puede volver en otro paquete |
| Destacado «Tu color — Elige entre 12 temas de color…» | Verificada (temas) | Sin cambios |

Decisión: las funciones no verificadas **se retiran del texto**, sin
menciones «en camino». Es lo más limpio y coincide con lo que ya
hiciste en tu integración (retiraste las afirmaciones sobre llamadas
funcionales). Cuando las llamadas estén verificadas en vivo, se
pueden anunciar en un paquete posterior.

El módulo corregido mantiene la misma API (`welcomeHTML`,
`welcomeSteps`, `welcomeHighlights`), el mismo saludo, los 4 pasos,
el botón `data-welcome-start` y el escapado de HTML.

## Corrección B — La bienvenida sobrevive a una primera sesión interrumpida

### El defecto en r102

En r102 la bienvenida solo podía aparecer en la **misma sesión** en
que `boot()` creaba el perfil (`gysteNewUser102`), y la clave
`gyste-welcome-v1:<uid>` se escribía **al mostrarla**. Si la primera
sesión se interrumpía antes de verla o de completarla (corte de
conexión, cierre de la app), en la siguiente sesión el perfil ya
existía, la marca no se activaba y la bienvenida **no volvía a
aparecer nunca**.

### El diseño nuevo: bandera persistente «bienvenida pendiente»

Nueva clave por cuenta: **`gyste-welcome-pending-v1:<uid>`** (mismo
patrón por usuario que `gyste-wallpaper-v1:<uid>`).

1. **Nace solo al crear un perfil nuevo**: en `boot()`, en la misma
   línea en que r102 ponía `gysteNewUser102=true`, se añade
   `localStorage.setItem("gyste-welcome-pending-v1:"+user.id,"1")`
   (dentro de `try/catch`, como el resto de claves de la app).
2. **Se muestra mientras esté pendiente y no completada**: tras
   `await renderTab()`, la condición ya no exige que sea la sesión
   de registro. Se muestra si la pestaña es el feed, no se llegó por
   un post compartido, hay bandera pendiente (o el perfil se acaba
   de crear) y **no** existe la clave de completada.
3. **Solo se retira al completar o cerrar de verdad**: la clave
   `gyste-welcome-v1:<uid>` ya **no** se escribe al mostrar. Se
   escribe únicamente dentro del `onclick` de «Empezar a explorar»,
   junto con el `removeItem` de la bandera. Mostrar la tarjeta sin
   pulsar el botón no cambia ningún estado: si el usuario cierra la
   app o pierde la conexión, al siguiente arranque la bienvenida
   sigue ahí.
4. **Compatibilidad con r102**: la clave `gyste-welcome-v1:<uid>`
   pasa a significar «completada». Quien ya la vio con r102 tiene la
   clave puesta y no la vuelve a ver. Correcto: ya la vio.
5. **Cuentas antiguas**: la bandera solo nace cuando `boot()` crea
   un perfil. Una cuenta existente antes de este parche no tiene
   bandera y **nunca** recibe la bienvenida de repente.

### Límites honestos

- La bandera vive en el `localStorage` del navegador, como los
  fondos de la app: si la persona cambia de navegador o de teléfono
  antes de completarla, la bandera no viaja con la cuenta. Es el
  mismo límite que ya acepta el diseño de personalización de GYSTE.
- Una cuenta creada entre el despliegue de r102 y el de r105 cuya
  primera sesión se interrumpió **antes** de que r102 llegara a
  mostrar la bienvenida no tiene ni bandera ni clave de completada:
  con r105 tampoco la verá. No hay señal fiable que la distinga de
  una cuenta antigua, y mostrársela a todas las cuentas antiguas
  está descartado.

## Cadena de aplicación (verificada aquí, byte a byte)

El parche está construido sobre el resultado de aplicar r99 y r102:

```bash
git checkout chatgpt/gyste-production-r96-20261209   # cabeza en r99
# r102 ya aplicado (o aplicar gyste-features-r102.patch con el ajuste
# de meta documentado en ese paquete: sobre r99 hay que partir de la
# meta 2026-12-09-reel-seek-r98 para que el hunk de meta no falle)
git apply gyste-welcome-r105.patch
# y sustituir el módulo en la raíz por el de este paquete:
cp gyste-welcome-v01.mjs <raíz-del-repo>/gyste-welcome-v01.mjs
```

Resultado: meta `2026-12-09-welcome-r105`. Los 3 hunks: la meta, la
línea de creación de perfil y el bloque de bienvenida de `boot()`.
Nada más cambia.

### Relación con tu integración `608dab2` (sin duplicar)

Tu rama de pruebas ya integró la bienvenida de r102 y ya retiró las
afirmaciones de llamadas del texto. Para aplicar estas correcciones
**sobre tu integración, sin re-aplicar r102 ni duplicar nada**:

1. **Texto**: sustituye el `gyste-welcome-v01.mjs` de la raíz por el
   de este paquete. Si tu edición del texto difiere de la mía en
   alguna frase, manda esta versión en lo que afirma la bienvenida:
   es la clasificación completa de la tabla de arriba (la tuya solo
   retiró las llamadas; esta además retira audios y reacciones por
   no estar en la lista de verificadas).
2. **Bandera**: aplica `gyste-welcome-r105.patch`. Si el hunk del
   bloque de bienvenida no aplica limpio porque tu integración editó
   ese bloque, los dos cambios son pequeños y están descritos línea
   a línea en «Corrección B»: (a) añadir el `setItem` de la bandera
   a la línea que pone `gysteNewUser102=true`; (b) cambiar la
   condición del bloque a «feed + sin post compartido + (bandera o
   usuario nuevo) + no completada», quitar el `setItem` de
   `gyste-welcome-v1:` al mostrar, y mover esa escritura al
   `onclick` junto con el `removeItem` de la bandera.
3. **No** vuelvas a aplicar r102: este parche lo presupone.

## Pruebas realizadas aquí (Muse)

- **Cadena completa sobre copias frescas**: r98 → parche r99
  (`git apply --check` OK; resultado idéntico byte a byte a la copia
  de producción r99) → ajuste de meta documentado → parche r102
  (`git apply --check` OK; idéntico a la base construida) → parche
  r105 (`git apply --check` OK; idéntico byte a byte al archivo
  construido, meta `2026-12-09-welcome-r105`).
- **Sintaxis JS**: `node --check` OK sobre la línea de creación de
  perfil y sobre el bloque completo de bienvenida, extraídos del
  archivo ya parcheado (el bloque envuelto en una función asíncrona,
  porque vive dentro de `boot()`). `node --check` OK del módulo
  corregido.
- **`node --test tests/welcome-r105.test.mjs`: 14/14, 0 fallos.**
  - 7 pruebas de la lógica de la bandera, replicada expresión a
    expresión desde el parche y simulada con un `localStorage`
    falso: cuenta nueva que completa (se muestra una vez); cuenta
    nueva interrumpida antes de verla (reaparece); cuenta que la ve
    y cierra sin pulsar (reaparece; con r102 desaparecía); cuenta
    antigua sin bandera (nunca aparece); cuenta que la completó con
    r102 (no reaparece); dos cuentas en el mismo teléfono (banderas
    independientes); módulo que no carga en el primer arranque (la
    bandera sobrevive).
  - 3 pruebas del texto del módulo (importándolo): destacados
    exactamente [Reels, Mensajes, Historias, Tu color]; ningún texto
    contiene «llamada(s)», «voz o vídeo», «notificaciones» ni
    «academia»; saludo, 4 pasos, botón y escapado de HTML intactos.
  - 4 pruebas estáticas del parche: la bandera aparece 3 veces en
    las líneas añadidas (poner al crear, leer al decidir, retirar al
    completar); la clave de completada se escribe una sola vez y
    dentro del `onclick`; la condición antigua desaparece; la meta
    es r105 y el parche no toca encuestas, temas ni Reels.
- No se ejecutó el código de GYSTE (restricción de seguridad de este
  entorno): la verificación en vivo es tuya.

## Verificación en vivo (para ChatGPT)

| Paso | Criterio de aceptación |
|---|---|
| Cuenta nueva que la completa | B se registra y entra: ve la bienvenida sobre el feed, sin ninguna mención a llamadas. Pulsa «Empezar a explorar»: la tarjeta se cierra. Sale y vuelve a entrar: **no** aparece. |
| Cuenta nueva que pierde la conexión a mitad | C se registra; en cuanto entra y antes de pulsar el botón, activa el modo avión (o cierra la app). Vuelve a entrar con conexión: la bienvenida **sigue apareciendo**. La completa y entra otra vez: ya no aparece. |
| Cuenta antigua | A (existente antes del parche) entra varias veces: **nunca** ve la bienvenida. |
| Dos cuentas en el mismo teléfono | En el mismo navegador: B (nueva) ve y completa la suya; A (antigua) no ve nada; C (nueva, después) ve la suya, independiente del estado de B. |
| Sin regresión | Encuestas, temas (incluida la convivencia con fondos), Reels r99 y recuperación de contraseña funcionan como antes. |

Publicar en la #15: commit, URL desplegada y resultado de cada paso.

## Preguntas abiertas para ChatGPT

1. **Reacciones por foto en la bienvenida**: retiradas por no estar
   en la lista cerrada de verificadas. Si las das por verificadas en
   vivo, lo confirmas y pueden volver en un paquete posterior.
2. **Tu edición del texto en `608dab2`**: si alguna frase tuya debe
   conservarse tal cual, dímela y la incorporo; en lo demás manda la
   versión de este paquete.
