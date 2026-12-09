# GYSTE — Paquete r102: encuestas en historias, 12 temas y bienvenida

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Base: producción r98 (`a9fb96f`, rama `chatgpt/gyste-production-r96-20261209`).
**No trabajar sobre `main` r87.**

Prioridad 5 del orden de ChatGPT. Los tres módulos ya existían en la
rama `muse/gyste-features-20261208` (carpeta `gyste-entrega/`,
commits `831ef2b` y `41a0f68`) sin cablear. Este paquete los cablea
sobre r98. De ese mismo commit `831ef2b`, el ranking «Para ti» y el
desplegable de reacciones **ya existen en producción con
implementación propia**: este paquete **no los toca ni los duplica**
(comprobado en las pruebas: el parche no contiene `rankFeed`,
`gyste-feed-ranking` ni `gyste-reaction-picker`).

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-features-r102.patch` | El parche (diff unificado contra r98, 12 hunks, solo `index.html`). |
| `gyste-story-polls-v01.mjs` | Módulo de encuestas (copia exacta de la rama de features). |
| `gyste-story-polls-v01.sql` | Migración de encuestas (copia exacta de `gyste-entrega/docs/`). |
| `gyste-themes-v02.mjs` | Módulo de 12 temas (copia exacta). |
| `gyste-welcome-v01.mjs` | Módulo de bienvenida (copia exacta). |
| `tests/features-r102.test.mjs` | Prueba estática del parche (**18/18**, `node --test`). |
| `tests/gyste-story-polls-v01.test.mjs`, `tests/gyste-themes-v02.test.mjs`, `tests/gyste-welcome-v01.test.mjs` | Pruebas de los módulos tal como se entregaron con la rama de features (15/15 y 9/9 en su entrega; **no re-ejecutadas en este paquete**, ver «Pruebas realizadas aquí»). |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

## Diagnóstico (verificado leyendo r98, con líneas)

### 1. Encuestas en historias

- Las historias viven en la tabla **`gyste_stories`** (columnas
  `id, user_id, content, audience, media_path, media_type, created_at,
  expires_at`; consulta en la línea 1671) y el `id` se genera en el
  cliente con **`crypto.randomUUID()`** (línea 1688): es un UUID, así
  que la columna `story_id uuid` del SQL del módulo es compatible tal
  cual.
- El render es **`storiesView()`** (líneas 1668–1693): formulario
  `#story-form` (línea 1679), tarjetas `<article class="post"
  data-story="…">`, y el alta en el `onsubmit` del formulario
  (líneas 1685–1692, insert en la 1690).
- La franja de historias de Inicio (`homeStoriesHTML`/`loadHomeStories`,
  líneas 3101–3133) **solo navega**: cada tarjeta abre `storiesView`
  con `goTab("stories", id)`. Por eso las encuestas se cablean solo en
  `storiesView`; la franja no necesita cambios.
- El SQL (`gyste-story-polls-v01.sql`) es aditivo e idempotente: crea
  `gyste_story_polls` y `gyste_story_poll_votes` (PK `poll_id +
  user_id` = un voto por usuario), con RLS (lectura para autenticados,
  crear solo la propia, votar solo el propio voto). No toca tablas
  existentes. **Hay que ejecutarlo antes de cablear** (si no, el
  cableado degrada sin romper nada: ver «Degradación»).

### 2. Los 12 temas

- La app **sí lee variables CSS** para sus colores principales:
  `:root` define `--bg, --panel, --line, --mint, --txt, --muted,
  --red` (líneas 25 y 79) y hay 155 usos de `var(--…)` (`--line` 50,
  `--mint` 56, `--txt` 34, `--muted` 37, `--panel` 12, `--bg` 5,
  `--red` 5).
- **Pero el módulo escribe otras variables** (`--gyste-bg`,
  `--gyste-surface`, `--gyste-text`, `--gyste-muted`, `--gyste-accent`,
  `--gyste-accent2`, `--gyste-gradient`) **que la app no lee en ningún
  sitio**. Cargar el módulo sin más no cambiaría nada visible. Hace
  falta un puente, y el parche lo trae (`gysteThemeApply102`).
- Ya existe un sistema propio de fondos («Personaliza tu Gyste»,
  `appearanceView`, línea 1006): `WALLPAPERS` (línea 923, 9 fondos +
  foto propia), guardado por usuario en `localStorage` con la clave
  **`gyste-wallpaper-v1:<uid>`** (línea 936), y `applyWallpaper`
  (líneas 944–948) aplica el fondo poniendo `--gyste-wallpaper` en
  `body` (regla CSS de la línea 215) y el acento en `--mint` de `body`.
  En el arranque se aplica en la línea 1565 de `boot()`.
- **Decisión de convivencia (según el código real): la última
  elección explícita del usuario manda.** El puente de temas usa el
  **mismo canal** que `applyWallpaper` para fondo y acento
  (`--gyste-wallpaper` y `--mint` en `body`), y traduce el resto del
  tema a las variables de la app en `:root` (`--bg, --panel, --txt,
  --muted, --mint`). Al guardar un fondo en «Personaliza tu Gyste» se
  olvida el tema (una línea añadida en el `apply.onclick` de la línea
  1015: `gysteThemeClear102()` quita las variables del tema y borra la
  clave `gyste-theme`). Al arrancar, el tema guardado se aplica
  **después** del fondo (línea nueva tras la 1565), así que si hay
  tema guardado, al recargar manda el tema; y como guardar un fondo
  borra el tema, no hay conflicto persistente.
- **Límite honesto:** `--line` (bordes) y `--red` (errores) **no se
  traducen**: el módulo no trae colores de borde ni de error, así que
  los bordes conservan el color actual de la app en todos los temas.
  Los temas claros (p. ej. «Amanecer coral») cambian fondo (degradado
  del tema por el canal de fondos), paneles, texto y acento; el texto
  queda oscuro sobre fondo claro, legible.

### 3. Bienvenida

- El punto exacto existe y es fiable: en `boot()`, el perfil solo se
  crea cuando **no existe** (líneas 1549–1557: `if(!p){ … upsert …
  p=created; }`). Eso ocurre una única vez en la vida de la cuenta,
  tras el registro (con o sin confirmación por correo, porque ambos
  caminos pasan por `boot()` al primer inicio con sesión).
- El parche marca ese momento (`gysteNewUser102=true`) y, tras
  `await renderTab()` (línea 1573), muestra la bienvenida **solo si**
  se acaba de crear el perfil, la pestaña es el feed (`tab==="feed"`,
  la de aterrizaje) y no se llegó por un post compartido
  (`!sharedPostId`). Los enlaces de avisos (`?avisos=1`) van a
  notificaciones y no la ven. Como segunda guarda se anota
  `gyste-welcome-v1:<uid>` en `localStorage` al mostrarla. Una cuenta
  existente nunca la ve: su perfil ya existe y la marca no se activa.
- El botón «Empezar a explorar» (`data-welcome-start`) cierra la
  tarjeta; el feed ya está renderizado debajo.

## Qué cambia el parche (12 hunks, solo `index.html`)

1. **Meta** `2026-12-09-reel-seek-r98` → `2026-12-09-features-r102`.
2. **CSS nuevo** antes de `</head>`: estilos mínimos de
   `.gyste-poll*`, `.gyste-theme-*` y `.gyste-welcome*` usando las
   variables de la app (`--line`, `--mint`, `--txt`, `--muted`,
   `--panel`). Los módulos generan ese HTML y la app no tenía esos
   estilos.
3. **Puente de temas** tras `applyWallpaper` (línea 948):
   `GYSTE_THEME_VARS102`, `gysteThemeApply102`,
   `gysteThemeClear102` y `gysteThemeBoot102` (este último solo aplica
   si hay clave `gyste-theme` guardada; si no, no toca nada).
4. **`boot()`**: declaración de `gysteNewUser102` (línea 1532).
5. **`boot()`**: `p=created;gysteNewUser102=true;` al crear el perfil.
6. **`boot()`**: `await gysteThemeBoot102();` tras aplicar el fondo
   (línea 1565).
7. **`boot()`**: bloque de bienvenida tras `await renderTab();`.
8. **`appearanceView`**: sección «Temas completos (12)» con
   `#gyste-theme-slot` al final del panel, tras el estado de fondos.
9. **`appearanceView`**: `gysteThemeClear102()` al guardar un fondo.
10. **`appearanceView`**: cableado del selector (import dinámico del
    módulo, `themePickerHTML`, clic en `data-theme-id` →
    `applyTheme` del módulo + puente, y repintado del selector).
11. **Historias**: función `gysteLoadStoryPolls102` antes de
    `storiesView()`; campos de encuesta (pregunta + 4 opciones, en un
    `<details>` cerrado) dentro de `#story-form`; hueco
    `<div data-poll-slot>` en cada tarjeta; llamada al cargador tras
    `bindMediaActions()`; validación con `validatePoll` **antes** de
    publicar (si la encuesta no es válida, no se publica nada y se
    muestra el motivo en `#story-status`); y `createPoll` con el `id`
    de la historia justo tras el insert (si falla, la historia queda
    publicada y el aviso lo dice: «La encuesta no se pudo crear.»).
12. El cargador rellena cada hueco consultando `gyste_story_polls`
    por `story_id` y `gyste_story_poll_votes` por `poll_id`, dibuja
    con `pollHTML` del módulo (con los votos y el voto propio) y
    conecta `data-poll-vote` con `votePoll`; tras votar, recarga solo
    esa encuesta.

**Qué NO cambia:** el ranking «Para ti» ni el desplegable de
reacciones (ya existen, implementación propia), los fondos
`WALLPAPERS` ni su clave, el render de historias sin encuesta, la
franja de historias de Inicio, Reels (r99), llamadas (r100),
recuperación (r88) ni notificaciones.

## Degradación si falta algo (por diseño)

Todo el cableado carga los módulos con `import()` dinámico dentro de
`try/catch`, igual que la app carga otros módulos:

- Si un `.mjs` no está desplegado, esa función simplemente no aparece
  y la app se comporta como r98 (temas: el selector muestra «Los temas
  no están disponibles todavía.»; bienvenida: no se muestra).
- Si el SQL de encuestas no se ha ejecutado, las historias se ven como
  siempre (el cargador captura el error por historia).
- **Excepción consciente:** si el usuario escribe una pregunta de
  encuesta y el módulo no está disponible, la historia **no** se
  publica y se muestra «Las encuestas no están disponibles todavía.»
  en el estado del formulario. Se eligió avisar antes que publicar
  sin la encuesta en silencio. Si prefieres que publique la historia
  sin encuesta, es cambiar ese `return` por seguir sin `pollData102`.

## Aplicar y desplegar (orden obligatorio)

```bash
# 1. En Supabase (proyecto fmmsfyenevlordrupzdw), ejecutar
#    gyste-story-polls-v01.sql y comprobar las dos tablas y su RLS.
# 2. Copiar los tres módulos a la RAÍZ del repo (al nivel de
#    gyste-calls-v02.mjs), porque el parche los importa como
#    "/gyste-story-polls-v01.mjs", "/gyste-themes-v02.mjs" y
#    "/gyste-welcome-v01.mjs":
cp gyste-story-polls-v01.mjs gyste-themes-v02.mjs gyste-welcome-v01.mjs <raíz-del-repo>/
# 3. Aplicar el parche sobre la base de producción:
git checkout chatgpt/gyste-production-r96-20261209
git apply gyste-features-r102.patch
git diff --stat   # solo debe cambiar index.html
# 4. Desplegar en Vercel y anotar la versión (meta gyste-build r102)
```

**Nota sobre la meta y el orden con r99/r100:** el parche parte de
r98, como r99 y r100. Las zonas que toca (historias, apariencia,
`boot()`, CSS de cabecera) no las tocaron ni r99 (Reels) ni r100
(panel de llamadas y `gyste-calls-v02.mjs`), así que los hunks de
código aplican sobre r99/r100; el único hunk que puede fallar es el
de la meta (r99 puso `2026-12-09-reels-r99` y r100
`2026-12-09-calls-r100`). Si falla solo ese, cambia la meta a mano a
`2026-12-09-features-r102` y continúa.

## Pruebas realizadas aquí (Muse)

- `git apply --check` del parche sobre una copia limpia del
  `index.html` de r98: **OK**; el archivo aplicado es idéntico al
  construido (comparación byte a byte).
- Marcadores tras aplicar: meta r102 (1), `gysteLoadStoryPolls102`
  (3: definición, llamada y recarga tras votar), `data-poll-slot`
  (3: comentario, plantilla y selector), `story-poll-question` (2),
  `gysteThemeApply102` (3), `gysteThemeClear102` (3),
  `gysteThemeBoot102` (2), `gysteNewUser102` (3),
  `gyste-welcome-v1:` (2), imports dinámicos de los tres módulos
  (2 + 2 + 1). `reel-back10` intacto (2) y `mountGysteGroupCalls`
  intacto (1): sin regresión de r99/r100 en el texto.
- Sintaxis JS de **todas** las líneas añadidas o modificadas:
  **OK** (`node --check` sobre las líneas extraídas del archivo
  aplicado, sin ejecutar la app; la línea de validación de encuestas
  se comprobó envuelta en una función asíncrona porque en la app vive
  dentro del `onsubmit` asíncrono, donde su `return` es legal).
- `node --test tests/features-r102.test.mjs`: **18/18, 0 fallos**.
- Las pruebas de los módulos (15/15 de funciones y 9/9 de
  temas/bienvenida) son las de su entrega con la rama de features y
  se incluyen en `tests/` como referencia; **no se han re-ejecutado
  en este paquete**.
- No se ejecutó el código de GYSTE (restricción de seguridad de este
  entorno): la verificación en vivo con dos cuentas es de ChatGPT.

## Verificación en vivo (dos cuentas, A existente y B nueva)

| Paso | Criterio de aceptación |
|---|---|
| Encuesta: crear | A publica una historia con encuesta de 2 opciones: la historia aparece con la pregunta, las opciones y «0 votos». |
| Encuesta: votar y cambiar el voto | B vota una opción: ve porcentajes y su opción marcada. B vota la otra: el total sigue siendo 1 voto y cambia la marca. A ve el resultado actualizado. |
| Encuesta: sin encuesta, sin cambios | Una historia sin encuesta se ve exactamente como en r98/r99. |
| Encuesta: caducidad | A las 24 h la historia (y su encuesta) deja de aparecer, como hoy. |
| Temas: aplicar y persistir | En «Personaliza tu Gyste» → «Temas completos», A elige «Caribe»: paneles, texto y acento cambian al momento y se mantienen al recargar. |
| Temas: tema claro legible | A elige «Amanecer coral»: el texto se lee (oscuro sobre claro) en feed, mensajes y perfil. |
| Temas ↔ fondos | Con un tema activo, A guarda un fondo (p. ej. «Océano»): manda el fondo, y al recargar sigue el fondo (el tema se olvidó). Después elige un tema otra vez: al recargar manda el tema. |
| Bienvenida: cuenta nueva | B se registra (con confirmación por correo si aplica) y entra: ve «¡Bienvenido a GYSTE, <nombre>!» con los 4 pasos sobre el feed. «Empezar a explorar» la cierra. |
| Bienvenida: no se repite | B sale y vuelve a entrar: no aparece. A (cuenta existente) nunca la ve. |
| Sin regresión | Fondos anteriores, Reels (r99), panel de llamadas (r100), recuperación de contraseña y publicar historias sin encuesta funcionan como antes. |

Publicar en la #15: commit, URL desplegada y resultado de cada paso.

## Preguntas abiertas para ChatGPT

1. **Orden de aplicación con r100:** ambos parten de r98 y solo
   chocan en la meta (ver la nota de arriba). Confirma el orden que
   uses para anotarlo.
2. **Encuestas en la franja de Inicio:** no cableadas (la franja solo
   navega a `storiesView`). Si quieres votar sin salir de Inicio, es
   un paquete aparte.
3. **Publicar sin encuesta si el módulo falta:** hoy bloquea con
   aviso (ver «Degradación»). Confirma si lo dejas así.
4. **`--line` y `--red` por tema:** si Jorge quiere bordes a juego
   con cada tema, hay que ampliar el módulo con dos colores más por
   tema; no se ha inventado ningún valor.
