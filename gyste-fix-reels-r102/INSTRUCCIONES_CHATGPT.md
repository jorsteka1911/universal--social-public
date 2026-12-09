# GYSTE — Paquete r102: Reels, mejoras de reproducción y subida

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Base: producción r99 (`15d96f0`, rama `chatgpt/gyste-production-r96-20261209`).
**No trabajar sobre `main` r87.**

## Por qué este paquete

Pediste «continúa con Reels»: persistencia definitiva de múltiples
Reels y mejoras de reproducción vertical, pantalla completa, subidas
interrumpidas, compresión, velocidad y almacenamiento. He auditado
los seis puntos contra el código real de r99 (`index.html`, 4.753
líneas; todas las líneas citadas son de esa versión).

Resultado: **cuatro puntos ya están completos en r99** y no se tocan;
**dos faltan de verdad** y son parcheables desde el cliente con
seguridad. El parche trae solo esos dos. La conclusión de r101 sobre
persistencia (el cliente ya publica bien; los sospechosos restantes
están en el servidor) **no se reabre**: no ha aparecido evidencia
nueva en el cliente, y este paquete no toca `publish()`, la bandeja
duradera ni la tabla `posts`.

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-reels-r102.patch` | El parche (diff unificado contra r99, 4 hunks, solo `index.html`). |
| `tests/reels-r102.test.mjs` | Prueba estática del parche (9/9, `node --test`). |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo: auditoría, decisiones y protocolo en vivo. |

## 1. Auditoría punto por punto (r99)

### 1.1. Pantalla completa en el reproductor de Reels — ✅ EXISTE

- El botón `#reel-full` («⛶ Ampliar») se renderiza en `draw()`
  (línea 2297) y se cablea en la línea 2302: `v.requestFullscreen()`
  sobre el **elemento de vídeo**, con reserva `webkitEnterFullscreen`
  (iPhone) y mensaje claro si ninguno está disponible. El vídeo lleva
  `controls`, así que dentro de pantalla completa el usuario tiene
  los controles nativos y la salida nativa (atrás en Android, listo
  en iPhone): salida limpia sin código adicional.
- El visor vertical de la biblioteca también la tiene, y sobre el
  **contenedor**: botón `.media-expand` (línea 2859) cableado en
  `bindMediaActions()` (línea 2571; bloque de pantalla completa en
  2578–2588) con `frame.requestFullscreen()`, salida con el mismo
  botón (`document.exitFullscreen()`), refresco del texto en
  `fullscreenchange`, reserva `.media-overlay` (CSS en líneas
  207–210) y tecla Escape para salir del modo overlay.
- Matiz honesto: en Reels la pantalla completa cubre solo el vídeo
  (controles nativos); en la biblioteca cubre el marco. Es una
  diferencia de diseño, no un defecto. **Sin parche.**

### 1.2. Reproducción vertical — ⚠️ PARCIAL (sin parche; decisión de producto)

- **Pausa de los no visibles: EXISTE por construcción.** El
  reproductor muestra UN vídeo cada vez; `draw()` empieza pausando y
  descargando cualquier vídeo anterior del escenario
  (`stage.querySelectorAll("video").forEach(v=>{v.pause();
  v.removeAttribute("src");v.load();})`, línea 2292). El visor
  vertical hace lo mismo (línea 2843). Nunca hay dos vídeos sonando.
- **Avance: existe, discreto, sin saltos.** Botones ↑/↓, selector de
  lista, deslizamiento vertical sobre el vídeo (umbral 65 px,
  `reelSwipeDirection`, línea 2276) y banda de gesto. No es un feed
  con scroll continuo tipo TikTok: es un paginador de un vídeo cada
  vez, con altura de reproductor fija
  (`clamp(150px,47dvh,440px)`), así que no hay saltos de maquetación.
- **Reproducción automática: NO existe, y es deliberada.** El estado
  inicial dice «Pulsa Reproducir para comenzar» (línea 2297) y
  `bindReelPlayback()` (línea 2251) solo reproduce al pulsar el
  botón. Además: los navegadores bloquean el autoplay con sonido, y
  el autoplay silenciado contradice la postura de ahorro de datos de
  la app (`preload="none"` con el modo ligero activo,
  `gysteDataSaver()`, línea 996). **No lo parcheo**: no es un
  defecto con evidencia, es una decisión de producto con coste de
  datos en conexiones lentas. Si Jorge y tú decidís autoplay
  silenciado al estilo TikTok, es otro paquete, con su propio
  protocolo (consumo de datos incluido).

### 1.3. Velocidad: precarga del siguiente Reel — ❌ FALTABA → PARCHEADO

- En r99, `draw()` resuelve SOLO la URL del Reel actual (líneas
  2295–2296). Del siguiente no se prepara nada: ni su URL firmada ni
  sus metadatos. Para Reels del bucket privado o de galería,
  `mediaItemUrl()` (línea 2493) devuelve vacío y cada navegación
  espera una ida y vuelta a `createSignedUrl` antes de mostrar nada
  («Preparando vídeo…»): en conexiones lentas es la espera dominante
  al pasar de Reel. La caché `mediaUrlCache` existe, pero solo se
  llena con el Reel que se está viendo.
- No hay «póster» que precargar: los vídeos de GYSTE no tienen campo
  de póster en ningún sitio del cliente. Lo aplicable es URL +
  metadatos.
- La reutilización del elemento `<video>` entre Reels no se aplica:
  `draw()` recrea el escenario completo (tarjeta, guardado, descarga)
  en cada navegación; reutilizar el elemento sería una refactorización
  con riesgo de regresión, no un parche mínimo.
- **Parche (hunk 4):** al final de `draw()`, una función `warm()`
  prepara los vecinos: para el siguiente y el anterior deja su URL
  firmada en `mediaUrlCache` con la MISMA regla de TTL que ya usa
  `draw()` (300 s en bucket privado, `MEDIA_SIGNED_URL_TTL` = 3600 s
  en el resto, línea 591) — esto no descarga ni un byte del vídeo.
  Solo para el siguiente, y **solo si el ahorro de datos NO está
  activo**, añade además un `<video>` oculto con
  `preload="metadata"` para calentar los primeros bytes; el propio
  `draw()` siguiente lo retira al limpiar el escenario (línea 2292).
  Todo va protegido por el `active()` de `draw()`: si el usuario ya
  navegó o salió, no se añade nada. Con ahorro de datos activo no se
  descarga nada, solo se cachea la URL.
- El visor vertical de la biblioteca tiene el mismo patrón (su
  `draw()`, línea 2852 en adelante, también resuelve solo el vídeo
  actual). No lo parcheo en este paquete por minimalidad; si quieres,
  la misma `warm()` se traslada allí en un paquete posterior.

### 1.4. Subidas interrumpidas — ✅ EXISTE (confirmado, sin reabrir r101)

- El compositor de Reels no tiene subida propia: `goReelCompose()`
  (línea 2025) publica cada vídeo de su cola con
  `publish({reelFile, batch:true})` (línea 2048), el MISMO camino
  que cualquier publicación. Las otras dos entradas (el botón del
  estudio «Preparar Reel para publicar», línea 2248, y «Usar
  descripción», línea 2179) también desembocan en `goReelCompose()`.
- `publish()` (línea 3538) toma el archivo de `options.reelFile`
  (línea 3544) y, habiendo archivos, pasa SIEMPRE por
  `processPending(job, …)` (línea 3593): la bandeja duradera de
  IndexedDB con subida reanudable y confirmación previa (conclusión
  de r101, §1.1 puntos 6–7). El código de subida directa que sigue a
  ese bloque solo se alcanza sin archivos (publicación de solo
  texto): no hay vía directa distinta para Reels.
- **Sin parche.** La verificación en vivo de la interrupción sigue en
  el protocolo (§3, paso 5) como regresión.

### 1.5. Compresión — ⚠️ PARCIAL → PARCHEADO lo que faltaba

Lo que ya llega a Reels (sin parche):

- La optimización automática de `publish()` se aplica a los Reels
  igual que a las publicaciones, porque es el mismo código: el modo
  sale del selector `#post-optimize` del compositor (línea 3548) y
  cada vídeo pasa por `normalizePostVideo()` +
  `gysteOptimizeVideo(video, mode, …)` (línea 3575). Límites de esa
  optimización (`gysteOptimizeVideo`, línea 2976, y
  `gysteCompressionPlan`, línea 2932): solo en modo «Ligero»
  (ahorro de datos activo o selector en Ligero), MP4 de 6 MB o más,
  duración 4–180 s, hasta 1920×1080, con pista de vídeo y de audio
  capturables; si algo no cuadra o la verificación falla, se conserva
  el original. En modo Equilibrado/Original no hay recompresión de
  vídeo, por diseño.

Lo que NO llegaba a Reels (parcheado):

- La compresión de vídeos grandes de r85 (50–200 MB,
  `compressLargePostVideo`, línea 3035; elegibilidad
  `canCompressLargePost`, línea 3073) era inalcanzable desde Reels
  por tres motivos, todos en `goReelCompose()`:
  1. Su `isVideo` (línea 2042) rechaza al seleccionar cualquier
     archivo de más de `MAX_POST_BYTES` (50 MB): un vídeo de
     51–200 MB nunca entraba en la cola de Reels.
  2. El botón «Comprimir vídeo grande» solo se muestra si
     `updateCompressionButton()` (línea 3192) lo activa, y eso solo
     ocurre en el `onchange` genérico del compositor (línea 3210)
     que `goReelCompose()` sustituye por el suyo: en modo Reels el
     botón nunca aparecía.
  3. Aunque apareciera, ese botón escribe el resultado en
     `input.files` (línea 3203), pero el flujo de Reels publica
     desde su cola interna, no desde `input.files`: el vídeo
     comprimido nunca se habría publicado como Reel.
- **Parche (hunks 2 y 3), solo aditivo sobre archivos que hoy se
  rechazan:**
  - `isBigVideo(f)`: un archivo es «grande» si supera 50 MB y cumple
    la MISMA elegibilidad que en publicaciones
    (`canCompressLargePost([f], postVideoType, MAX_POST_BYTES)`:
    único, ≤200 MB, tipo de vídeo reconocido).
  - El `onchange` de Reels acepta normales como hoy y, además, UN
    único vídeo grande por cola (si ya hay uno, otro se rechaza);
    textos de la etiqueta, la ayuda y el mensaje de rechazo
    actualizados para decirlo.
  - En el bucle de publicación, si el siguiente de la cola es
    grande, ANTES de `publish()` se ejecuta
    `normalizePostVideo()` + `compressLargePostVideo()` con la
    guarda de sesión del propio compositor (input conectado y mismo
    usuario; la función además se cancela si la página se oculta,
    igual que en publicaciones), mostrando el progreso en el mismo
    elemento de estado de Reels. El resultado se valida (existe y
    ≤50 MB) y Sustituye al original EN LA COLA: si luego la
    publicación falla, el reintento usa ya el comprimido y no
    recomprime. Si la compresión falla, el bucle se detiene con un
    mensaje claro y la selección se conserva, igual que cuando falla
    una publicación.
  - Los vídeos de hasta 50 MB siguen EXACTAMENTE el camino de hoy:
    ni una línea de su flujo cambia.

### 1.6. Almacenamiento — ✅ SIN DUPLICACIÓN (sin parche)

- Rutas y buckets: verificados en r101 (ruta única por publicación
  con doble UUID, bucket por audiencia); r99 no cambió ese código.
- Buscado de nuevo lo único que este paquete debía comprobar —
  subida duplicada del mismo archivo para el mismo post — y no
  aparece: la cola de `goReelCompose()` deduplica por
  nombre+tamaño+fecha (línea 2046); el borrador de `publish()`
  reutiliza `postId` y rutas si coinciden firma y objetos File
  (líneas 3558–3562), de modo que un reintento no crea rutas nuevas;
  y `runPending` confirma la publicación en el servidor ANTES de
  subir (r101, §1.1 punto 7). **Sin parche.**

## 2. Qué cambia el parche (4 hunks, solo `index.html`)

1. **Meta** `2026-12-09-reels-r99` → `2026-12-09-reels-r102`.
2. **Compositor de Reels (líneas 2034–2035):** textos de etiqueta y
   ayuda actualizados (vídeo grande comprimible).
3. **Compositor de Reels (líneas 2042–2048):** `isBigVideo`, el
   `onchange` que acepta un único vídeo grande, y la compresión
   previa en el bucle de publicación.
4. **Reproductor de Reels (tras `bindPostActions()` en `draw()`):**
   la precarga `warm()` del siguiente y del anterior (§1.3).

**Qué NO cambia:** la descarga propia ni los ±10 s de r99 (ni una
línea del parche los contiene), la pantalla completa, la navegación,
`publish()`, `processPending()`, la bandeja, las rutas de Storage,
las reacciones ni las llamadas.

## 3. Pruebas realizadas aquí (Muse)

- `git apply --check` del parche sobre una copia limpia del
  `index.html` de r99: **OK**; tras aplicar, el archivo resultante es
  **byte a byte idéntico** al construido.
- Sintaxis JS de los fragmentos modificados extraídos del archivo ya
  parcheado (`node --check`, sin ejecutar): la función `draw()`
  completa, el bloque `button.onclick` del compositor, las líneas de
  selección (`isVideo`/`isBigVideo`/`onchange`) y el bloque `warm()`:
  **OK** en los 4.
- `node --test tests/reels-r102.test.mjs`: **9/9, 0 fallos**
  (meta, estructura del diff, marcadores de precarga y de compresión,
  y garantías de no tocar lo de r99 ni `publish()`/la bandeja).
- No se ejecutó el código de GYSTE (restricción de seguridad de este
  entorno): la verificación en vivo con dos cuentas es tuya.

## 4. Aplicar y desplegar

```bash
git checkout chatgpt/gyste-production-r96-20261209   # cabeza r99 (15d96f0)
git apply gyste-reels-r102.patch
# Comprobar que solo cambia index.html (meta + compositor de Reels + draw de Reels)
git diff --stat
# Desplegar en Vercel y anotar la versión (meta gyste-build r102)
```

Reversión: `git revert` del commit que lo aplique. Sin SQL, sin
migraciones, sin cambios de servidor.

## 5. Verificación en vivo (dos cuentas, A y B; Android)

| Paso | Criterio de aceptación |
|---|---|
| 1. Pantalla completa en Android (sin regresión) | En un Reel, «⛶ Ampliar» abre el vídeo a pantalla completa y se sale con atrás/controles nativos sin dejar la vista rota. En la biblioteca (modo vertical), «⛶ Pantalla completa» entra y sale con el mismo botón. |
| 2. Navegación entre varios Reels | Con 5+ Reels: pasar con botones, con el selector y deslizando sobre el vídeo. Nunca suenan dos a la vez; al volver a un Reel ya visitado no hay espera larga. |
| 3. Precarga en conexión lenta | Con datos lentos y Reels de «Mis Reels»/privados (URL firmada): abrir un Reel, esperar unos segundos y pasar al siguiente: debe empezar sin la espera de «Preparando vídeo…» de antes (la URL ya estaba cacheada). Repetir con el modo Ligero activo: la navegación sigue siendo rápida y no debe notarse descarga extra (solo se cachea la URL). |
| 4. Vídeo grande como Reel (nuevo) | Con un vídeo MP4 de 60–150 MB, ≤3 min y ≤1080p: en «+ Publicar» de Reels se puede seleccionar (la ayuda lo anuncia); al compartir, muestra «Comprimiendo el vídeo grande…» con progreso; termina publicando UN Reel que se reproduce. El original sigue en el teléfono. Un segundo vídeo grande en la misma selección se rechaza con el mensaje nuevo. |
| 5. Compresión que no puede ser | Con un vídeo de >200 MB, o uno de 60 MB con más de 3 min, o sin pista de audio: no se publica nada, el mensaje explica el motivo y la selección se conserva (se puede quitar el archivo y seguir con los demás). |
| 6. Subida interrumpida (regresión r101) | Publicar un Reel y cerrar la app a mitad de subida: queda en «Archivos pendientes» y al reanudarlo se publica UNA sola vez; los Reels anteriores no cambian. |
| 7. Sin regresión r99/r101 | Publicar dos Reels seguidos: ambos existen y se reproducen con A y con B (protocolo de r101 si aún está pendiente). La descarga propia y los ±10 s del reproductor y del visor vertical siguen funcionando. |

Publicar en la #15: commit, URL desplegada y resultado de cada paso.

## 6. Lo que queda abierto (no es de este paquete)

- **Autoplay de Reels** (§1.2): decisión de producto de Jorge y
  tuya, con coste de datos medible; no lo he implementado.
- **Precarga en el visor vertical de la biblioteca** (§1.3): mismo
  patrón que Reels; disponible si lo pides.
- **Servidor (de r101, sigue pendiente):** definición del RPC
  `gyste_publish_with_audience_v1` y triggers/RLS sobre `posts` en
  Supabase, y la Fase A del protocolo de diagnóstico con r99/r102
  desplegado. Sin esa evidencia, la persistencia no se declara
  corregida en vivo aunque el cliente esté auditado.
