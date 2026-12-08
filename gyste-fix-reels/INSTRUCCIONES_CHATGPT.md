# GYSTE — Vídeos y Reels: avance ±10 s, descarga propia e investigación del «segundo Reel borra el primero»

Fecha: 2026-12-08. Base: rama `main`, commit `3a739d9` (r87).
Aplica DESPUÉS de los parches r88 (autenticación) y r89 (reacciones por foto).
Si se aplica sin ellos, el hunk del meta fallará: cambiar su línea antigua por la
versión que tenga `index.html` (r87, r88 o r89) y la nueva por
`content="2026-12-08-reels-seek-r90"`.

Archivos de este paquete:
- `gyste-reels-seek-r90.patch` (solo `index.html`)
- `tests/video-seek.test.mjs` (copiar a `tests/` del repo)

## 1. Estado real en `main` r87 (auditado en código)

**Lo que ya funciona:**
- Publicar Reels: cada vídeo se guarda como una publicación propia con su propio
  identificador (`crypto.randomUUID()`) y su propia ruta de almacenamiento
  (`usuario/id-aleatorio.ext`). La subida es reanudable (tus) con copia local en
  IndexedDB y confirmación posterior; un envío interrumpido se reanuda desde
  «Archivos pendientes» sin duplicar la publicación.
- Reproductor de Reels: un vídeo a la vez, anterior/siguiente, deslizamiento,
  selector de lista, pantalla completa, reintento conservando la posición y
  reanudación de la posición.
- Biblioteca de vídeos: modo lista y modo vertical, con los mismos controles.
- Compresión/optimización de vídeo con progreso antes de publicar.

**Lo que faltaba y añade este parche:**
- Botones de avance/retroceso de 10 s: no existían en ningún reproductor (solo la
  línea de tiempo nativa). Se añade la función `gysteSeekVideo(video, segundos)`
  con límites (nunca baja de 0 ni pasa de la duración) y los botones −10 s / +10 s
  en el reproductor de Reels y en el modo vertical de la biblioteca.
- Descarga en el reproductor de Reels: no había botón. Se añade «Descargar mi
  vídeo» solo cuando el Reel es propio, reutilizando `downloadPostVideo` (la misma
  autorización que ya usa la tarjeta de publicación: solo el propietario descarga
  su vídeo; no hay descarga de vídeos ajenos).

**Lo que NO se pudo reproducir en código: «el segundo Reel borra el primero».**
No hay en `main` r87 ninguna ruta de código que borre una publicación anterior al
publicar una nueva: los identificadores y las rutas de almacenamiento son únicos
por publicación y archivo, la inserción es un `insert` simple (no `upsert`) y el
único borrado de publicaciones es `deletePost`, manual y con confirmación. La rama
`gyste-reels-visibilidad-20261203` está contenida por completo en `main` (0 commits
por delante) y no existe ninguna rama de corrección de publicación de Reels sin
fusionar. Por tanto, el síntoma debe reproducirse en vivo contra producción o
rastrearse en Supabase (sección 4). No se declara corregido sin esa reproducción.

**Fuera de este parche (trabajo posterior, no hacer aquí):**
- Reproducción vertical automática estilo TikTok: el diseño actual es deliberado
  («Tú decides cuándo reproducirlos», sin autoplay). Cambiarlo es una decisión de
  producto, no una corrección.
- Creador/editor de vídeo con IA y academia audiovisual: corresponde a la
  incidencia #9 y se audita por separado. El estudio creativo actual genera vídeo
  local (canvas + voz propia) y lo dice así en la interfaz; el panel «GYSTE AI»
  indica que el motor generativo aún no está conectado.

## 2. Aplicar el parche y la prueba

```bash
git checkout main
git pull
git apply --check gyste-reels-seek-r90.patch
git apply gyste-reels-seek-r90.patch
cp tests/video-seek.test.mjs tests/video-seek.test.mjs
node --test tests/video-seek.test.mjs
node --test tests/
```

- Añadir el paso de CI en `.github/workflows/gyste-regression.yml` (la CI solo
  ejecuta los archivos listados):
  ```yaml
      - name: Verify video seek controls
        run: node --test tests/video-seek.test.mjs
  ```
- Si `git apply --check` rechaza algún hunk, aplicar a mano con el contexto exacto
  del parche y volver a pasar la prueba.
- Commit propio, por ejemplo: `Add 10s seek to Reels and vertical videos r90`.

## 3. Despliegue

1. Subir el commit a `main` y dejar que Vercel despliegue producción.
2. Confirmar la versión `2026-12-08-reels-seek-r90` (meta `gyste-build` o
   Ayuda → «Comprobar versión publicada»).

## 4. Verificación en vivo (dos cuentas, Android y Chrome)

**A. Botones nuevos (r90):**
1. Abrir un Reel, pulsar +10 s varias veces hasta el final y −10 s varias veces
   hasta el principio: el tiempo nunca debe pasar de la duración ni bajar de 0.
2. Repetir en el modo vertical de la biblioteca de vídeos.
3. En un Reel propio, pulsar «Descargar mi vídeo»: debe descargarse el archivo.
   En un Reel ajeno, ese botón no debe aparecer.

**B. Investigación del «segundo Reel borra el primero» (sin corregir hasta
reproducir):**
1. Con la cuenta A, publicar el Reel 1. Anotar su identificador y comprobar en
   Supabase (tabla `posts`, filtrar por `user_id` de A) que la fila existe, y en
   Storage (bucket público, carpeta de A) que el objeto existe.
2. Publicar el Reel 2 con la misma cuenta. Repetir la comprobación: deben existir
   DOS filas en `posts` y DOS objetos en Storage. Si falta una fila o un objeto,
   anotar cuál y el mensaje que mostró la app; el defecto está en la publicación
   y hay que corregirlo con esa evidencia.
3. Si las dos filas y los dos objetos existen, abrir la sección Reels con la
   cuenta A (filtro «Mis Reels») y con la cuenta B (filtro «Todos»): deben verse
   los dos Reels. Si alguno no se ve, anotar en qué filtro y con qué cuenta;
   el defecto está en la consulta o en las políticas RLS de `posts`/Storage, no
   en la publicación.
4. Probar también con conexión lenta y cerrando la app a mitad de la segunda
   subida: el Reel 1 no debe desaparecer y el Reel 2 debe quedar en «Archivos
   pendientes» para reanudarlo.
5. Registrar fecha, cuentas, versión y el resultado de cada paso. No borrar
   ninguna publicación durante la prueba.

## 5. Fuera de alcance de este parche

- Autoplay vertical estilo TikTok (decisión de producto).
- Generación de vídeo con IA y academia audiovisual (incidencia #9).
- Borrar publicaciones, cuentas o archivos de Storage.
