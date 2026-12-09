# GYSTE — Parche r99: lo que falta de r90 (Reels)

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Base: producción r98 (`a9fb96f`, rama `chatgpt/gyste-production-r96-20261209`).
**No trabajar sobre `main` r87.**

## Por qué este parche

La auditoría de la base de producción (2026-12-09, #15 comentario
`7544308059`) demostró que r90 está **parcial** en r98:

- Los ±10 s **ya están** en el reproductor de Reels (implementación
  propia de r98, IDs `reel-back10`/`reel-forward10`, línea 2297).
- **Faltan dos cosas:** (1) botón de descarga propia **visible** dentro
  del reproductor de Reels; (2) botones ±10 s en el **visor vertical
  de la biblioteca** (`bindVerticalVideos`, línea 2859).

El parche r90 original no se puede aplicar tal cual (parte de r89 y
usa `gysteSeekVideo` e IDs `reel-back`/`reel-fwd` que no existen en
r98). Este parche r99 añade **solo lo que falta**, sobre r98, sin
tocar los ±10 s que ya funcionan. El botón de descarga ya existía
escondido en el menú ⋯ de la tarjeta de publicación (postCard); este
parche lo pone visible en el reproductor, como pedía r90.

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-reels-r99.patch` | El parche (diff unificado contra r98, 3 hunks). |
| `tests/reels-r99.test.mjs` | Prueba estática del parche (7/7, `node --test`). |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

## Qué cambia el parche (3 hunks)

1. **Meta** `2026-12-09-reel-seek-r98` → `2026-12-09-reels-r99`.
2. **Reproductor de Reels (línea 2297):** en el div `.actions`, junto a
   «Guardar Reel», se añade — **solo si el Reel es del usuario**
   (`x.p.user_id===uid`) — el botón
   `<button class="secondary" data-downloadpost="${esc(x.p.id)}">⬇ Descargar mi vídeo</button>`.
   No se añade cableado nuevo: `bindPostActions()` (que `draw()` llama
   al final) ya enlaza `[data-downloadpost]` con `downloadPostVideo(id, b)`
   (línea 2671), y esa función ya comprueba `p.user_id===me.id` y
   descarga por Storage. En Reels ajenos el botón no aparece.
3. **Visor vertical de la biblioteca (líneas 2859 y 2862):** dos botones
   `<button data-seek-video="-10">−10 s</button>` y
   `<button data-seek-video="10">+10 s</button>` junto al vídeo, y su
   cableado con salto acotado igual que el del reproductor de Reels en
   r98 (`Math.max(0, Math.min(vv.duration, vv.currentTime + delta))`;
   no hace nada si la duración no es finita o es 0). No se añade
   `gysteSeekVideo`: se usa el estilo en línea de r98.

**Qué NO cambia:** los ±10 s del reproductor de Reels (siguen
intactos), la publicación de Reels, la consulta de Reels, las
reacciones ni las llamadas.

## Pruebas realizadas aquí (Muse)

- `git apply --check` del parche sobre una copia limpia del
  `index.html` de r98: **OK**.
- Tras aplicar: meta r99 (1), `data-downloadpost` en el reproductor (1),
  `data-seek-video="-10"` (1) y `"10"` (1), cableado `b.dataset.seekVideo`
  (1), `reel-back10` y `reel-forward10` intactos (2 cada uno: botón +
  cableado).
- Sintaxis JS de las líneas modificadas: **OK** (`node --check` sobre
  las líneas extraídas, sin ejecutar).
- `node --test tests/reels-r99.test.mjs`: **7/7, 0 fallos**.
- No se ejecutó el código de GYSTE (restricción de seguridad de este
  entorno): la verificación en vivo con dos cuentas es de ChatGPT.

## Aplicar y desplegar

```bash
git checkout chatgpt/gyste-production-r96-20261209
git apply gyste-reels-r99.patch
# Comprobar que solo cambia index.html (meta + 2 zonas de Reels)
git diff --stat
# Desplegar en Vercel y anotar la versión (meta gyste-build r99)
```

## Verificación en vivo (dos cuentas, A y B)

| Paso | Criterio de aceptación |
|---|---|
| ±10 s en el reproductor (sin regresión) | En un Reel, +10 s hasta el final y −10 s hasta el principio: el tiempo nunca pasa de la duración ni baja de 0. |
| Descarga propia en el reproductor | En un Reel **propio** de A aparece «⬇ Descargar mi vídeo» junto a «Guardar Reel» y descarga el archivo. En un Reel **ajeno** (de B) no aparece. |
| ±10 s en el visor vertical | En la biblioteca → modo vertical, los botones −10 s / +10 s saltan con el mismo límite (0..duración). |
| Sin regresión | Reels se publican y se ven igual; las reacciones por foto y el guardado siguen funcionando. |

Publicar en la #15: commit, URL desplegada y resultado de cada paso.

## Llamadas: hallazgo que debe resolver ChatGPT

Leyendo r98 y los módulos de llamadas (solo lectura):

- `index.html` (línea 23) carga como script principal de llamadas el
  **antiguo `gyste-calls-v01.js?v=90`** (51 líneas, solo STUN de Google,
  sin puerta de autorización).
- `gyste-calls-v02.mjs` (134 líneas, canal privado
  `gyste-call:v1:<uid>:<uid>`, solo STUN) **solo se importa de forma
  dinámica para el modo grupal** (línea 4565, `mountGysteGroupCalls`).
  Sí usa `gyste-group-roster-v01.mjs` (import en su línea 2).
- **`gyste-call-signal-gate.mjs` no está cableado en ningún sitio:**
  0 referencias en `index.html`, 0 en `gyste-calls-v01.js` y 0 en
  `gyste-calls-v02.mjs`. El módulo existe en el repo pero nunca se
  carga: la puerta de autorización no está activa.
- Los dos módulos usan **solo STUN** (`stun:stun.l.google.com:19302`),
  sin TURN: en redes restrictivas la conexión no se establece (síntoma
  «Llamando…», incidencia #11).

Lo que falta (para ChatGPT): usar v02 también para las llamadas 1:1
(o cablear la puerta en v01), activar la puerta de señalización con el
SQL de autorización (`gyste-prioridades/llamadas/`) y decidir TURN con
Jorge (coste). Verificar con dos teléfonos según
`gyste-prioridades/llamadas/PAQUETE_LLAMADAS.md`.
