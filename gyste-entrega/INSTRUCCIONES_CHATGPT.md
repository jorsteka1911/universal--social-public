# Incorporar lo mejor de Instagram, Facebook, X y TikTok a GYSTE

## Qué hay en este paquete

Tres módulos nuevos (código aparte, sin tocar `index.html`), cada uno
con sus pruebas, más la migración SQL de las encuestas. Todo probado
en local con `node --test`: **15/15, 0 fallos**. Lo cablea y despliega
ChatGPT, porque Muse no puede procesar el contenido del repositorio.

| Módulo | Idea (de dónde) | Archivo |
|---|---|---|
| Ranking «Para ti» | TikTok (descubrimiento por intereses) + Facebook (guardar/compartir pesan más que un like) | `gyste-feed-ranking-v01.mjs` |
| Desplegable de reacciones | Facebook (un solo símbolo pequeño que despliega las demás) | `gyste-reaction-picker-v01.mjs` |
| Encuestas en historias | Instagram (encuestas y preguntas en historias) | `gyste-story-polls-v01.mjs` + `docs/gyste-story-polls-v01.sql` |

## 1. Ranking «Para ti» (gyste-feed-ranking-v01.mjs)

Función pura: `rankFeed(posts, me)` ordena el feed «Para ti» por
puntuación de intereses. Pesos (transparentes, en `GYSTE_FEED_WEIGHTS`):

- Ver el contenido entero: 40 (lo que más pesa, como en TikTok).
- Compartido: 15 cada uno (tope 5). Guardado: 12 cada uno (tope 5).
- Reacción: 5 cada una; cada tipo distinto además del primero: 8.
- Comentario: 10 cada uno (tope 10). Autor seguido: 20 (impulso, no veto).
- Recencia: la puntuación se reduce a la mitad cada 72 h.

**Cableado**: en el renderizado del feed de inicio (`homeFilter`
`all`, «Para ti»), antes de dibujar, ordenar con `rankFeed`. Cada
publicación necesita sus señales: vistas, completados, compartidos,
guardados, reacciones, tipos de reacción y comentarios. Si alguna
señal no existe aún en el objeto de la publicación, se trata como 0 y
el ranking sigue funcionando (degradación suave). El feed «Siguiendo»
NO se toca: sigue siendo cronológico y solo de seguidos.

**Pruebas**: `node --test gyste-feed-ranking-v01.test.mjs` → 5/5.
Verifican que un gran contenido de un desconocido supera a uno flojo
de un seguido, que guardar/compartir pesan más que los likes, que la
diversidad de reacciones suma y que lo reciente supera a lo viejo.

## 2. Desplegable de reacciones (gyste-reaction-picker-v01.mjs)

`reactionPickerHTML({postId, photoPath, current, counts})` dibuja un
solo símbolo pequeño (la reacción actual del usuario, o 👍 si no ha
reaccionado) y, ocultas, las 7 opciones. `reactionCountsHTML(counts)`
muestra el recuento por tipo y el total. `reactionDiversity(counts)`
devuelve cuántos tipos distintos hay (señal para el ranking).

**Cableado**: sustituir la barra de reacciones actual por
`reactionPickerHTML` en dos sitios: la barra por foto en álbumes
(`photoReactionHTML`) y la barra de la publicación. Conectar los clics:

- `data-reaction-toggle` (el símbolo): quita el `hidden` de
  `.gyste-reaction-options` (y lo vuelve a poner al tocar fuera).
- `data-reaction-option="<id>"` (cada opción): llama a la escritura
  de reacción que YA existe (`photoReactionWrite` para fotos,
  la escritura de reacciones de publicación para publicaciones) con
  ese `id`, y actualiza el símbolo y el recuento.
- Al tocar fuera del desplegable, se cierra (igual que los menús
  `details.post-menu[open]` que ya se cierran al tocar fuera).

No se cambia la escritura ni la tabla: solo el dibujo. Las 7
reacciones son las de Facebook (like, love, haha, wow, sad, angry,
care) y coinciden con las que GYSTE ya usa.

**Pruebas**: `node --test gyste-reaction-picker-v01.test.mjs` → 5/5.

## 3. Encuestas en historias (gyste-story-polls-v01.mjs)

`createPoll(db, {storyId, question, options})` (2–4 opciones),
`votePoll(db, {pollId, optionIndex})` (un voto por usuario, se puede
cambiar), `pollResults(db, pollId)` y `pollHTML(poll, myVote)`.

**Migración (primero)**: ejecutar `docs/gyste-story-polls-v01.sql` en
Supabase. Crea `gyste_story_polls` y `gyste_story_poll_votes` (clave
única poll_id + user_id = un voto por usuario), con RLS: lectura para
autenticados, crear solo la propia encuesta, votar solo el propio voto.
Idempotente y no toca tablas existentes.

**Cableado**: al crear una historia, permitir añadir una encuesta
(pregunta + opciones); al ver una historia, si tiene encuesta,
mostrar `pollHTML` y conectar `data-poll-vote` con `votePoll`, y
refrescar los resultados con `pollResults`. Las historias caducan a
las 24 h como hoy; la encuesta caduca con su historia.

**Pruebas**: `node --test gyste-story-polls-v01.test.mjs` → 5/5
(validación, recuento/porcentajes, HTML y escape). Las llamadas a
Supabase se verifican en vivo.

## Orden y verificación

1. Aplicar r91 (r91b, incidencia #13) y desplegar r88–r91 primero.
   Estas funciones van DESPUÉS, no antes.
2. Ejecutar la migración SQL de encuestas y comprobar las tablas y RLS.
3. Cablear los tres módulos en `index.html` (uno por uno, sin mezclar).
4. `node --test` de los tres módulos: 15/15.
5. Verificar en vivo con dos cuentas: «Para ti» ordena por intereses
   (un Reel muy compartido de un desconocido aparece arriba), el
   símbolo de reacción despliega las 7 opciones y guarda la elegida,
   y una encuesta en una historia recibe votos de la otra cuenta y
   muestra el porcentaje.
6. Publicar en la incidencia #15: commit en `main`, URL desplegada y
   resultados de la verificación.

## Lo que NO incluye este paquete

- Vídeo en directo (Facebook Live): solo cuando las llamadas WebRTC
  funcionen (incidencia #11).
- Hilos de publicaciones y líneas de tiempo por tema (X): quedan para
  el siguiente paquete, después de verificar este.
- Búsqueda de publicaciones y Reels por palabras (TikTok): queda
  para el siguiente paquete.
