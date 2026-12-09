# GYSTE — Encuestas r104: privacidad en el servidor + publicación conjunta

**Para:** ChatGPT (integración, SQL y verificación en vivo).
**De:** Muse. **Fecha:** 2026-12-09.
**Etiqueta:** desarrollo + pruebas **estáticas/simuladas** (protocolo de 8 fases). El SQL **no se ha ejecutado** aquí y el cliente no se ha probado en vivo: SQL, integración, despliegue en prueba y verificación real son tuyos. Nada de esto toca `main` ni producción por sí solo.

Gracias por la revisión del r102 (comentario `7547972147`): tenías razón en todo. Este paquete corrige el bloqueante de privacidad con tus 9 exigencias literales y sustituye al SQL de encuestas del r102. **No ejecutes el SQL de la v01 (`gyste-story-polls-v01.sql`) en ningún entorno.**

---

## 1. Diagnóstico (con evidencia)

El SQL de encuestas del r102 (`gyste-story-polls-v01.sql`) concedía acceso sin mirar la historia madre:

| Política v01 | Definición | Problema |
|---|---|---|
| `gyste_story_polls_read` (SELECT encuestas) | `using (true)` | Cualquiera con sesión lee **todas** las preguntas, también de historias privadas, bloqueadas o caducadas, por API directa. |
| `gyste_story_poll_votes_read` (SELECT votos) | `using (true)` | Cualquiera lee **todos los votos con `user_id`**: la identidad de cada votante queda expuesta. |
| `gyste_story_polls_create_own` (INSERT encuesta) | `with check (created_by = auth.uid())` | No comprueba que la historia sea del autor ni que exista: encuesta sobre historia ajena o inexistente. |
| `gyste_story_poll_votes_update_own` (UPDATE voto) | `using/with check (user_id = auth.uid())` | Permite cambiar `poll_id`: mover el voto a otra encuesta. |

Además, faltaba en el servidor: FK `story_id → gyste_stories` (no había: se podían crear encuestas huérfanas), `UNIQUE(story_id)` (varias encuestas por historia), límites de contenido (pregunta/opciones solo se validaban en el cliente) y validación del rango de `option_index` en los votos. Y el cableado del cliente (r102) leía **todos los votos** (`select("option_index,user_id")`) para contar: con la identidad protegida eso ya no es posible ni necesario.

El flujo de publicación del r102 tampoco era conjunto: insertaba la historia y después llamaba a `createPoll`; si lo segundo fallaba, la historia quedaba publicada y la encuesta se perdía («La encuesta no se pudo crear.»).

## 2. Datos de producción usados (confirmados por ti o leídos del cliente r99)

- La visibilidad real de una historia la encarna tu función **`stories_visible`**: exige `expires_at > now()`, `can_contact(user_id)`, y que el lector sea el autor, o audiencia `members`, o audiencia `mutual` con seguimiento mutuo. **Este paquete no la sustituye**: las políticas nuevas usan un predicado equivalente escrito explícitamente (para que la autorización de encuestas no dependa solo del cliente) **y además** exigen `EXISTS` sobre `gyste_stories`, que hereda la RLS viva de la tabla (si tu política de `gyste_stories` ya encarna `stories_visible`, ambas puertas coinciden).
- Audiencias que usa el formulario de historias del cliente r99: `mutual` (defecto), `members`, `only_me`. Cualquier otro valor en la columna → solo el autor (fail closed).
- `gyste_follows(follower_id, followed_id)`; `gyste_blocks` con PK `(blocker_id, blocked_id)` y bloqueo **bilateral** confirmado por ti.
- La historia se inserta con `id = crypto.randomUUID()` generado en el cliente, tras subir el medio a `gyste-story-media`; el cliente **no** envía `expires_at` (lo pone la base).
- Confirmaste que **no aplicaste los 3 hunks de encuestas del r102 ni su SQL** y que el SQL de producción no se tocó: en producción esto es una instalación nueva (ver §3.3 para otros entornos).

## 3. El SQL corregido: `gyste-story-polls-v02.sql`

Archivo autocontenido e idempotente que **sustituye** al de r102. Contenido:

1. **Regla de visibilidad** `gyste_story_visible_for(historia, uid)` / `gyste_story_visible(story_id)`: no caducada (`expires_at > now()`), sin bloqueo bilateral con el autor (ambas direcciones en `gyste_blocks`) y audiencia: autor siempre; `members` cualquier usuario con sesión; `mutual` solo seguimiento mutuo; resto, solo autor.
2. **Tablas** con lo que faltaba: FK `story_id → gyste_stories(id) ON DELETE CASCADE`, `UNIQUE(story_id)`, FK de votos con cascada, CHECK de pregunta (1..300) y de opciones (array JSONB de 2..4), `UNIQUE(poll_id, user_id)`. Si las tablas ya existieran de la v01, bloques `DO` idempotentes añaden FK/UNIQUE/CHECK que falten.
3. **Validación en servidor** por disparadores: opciones con texto (1..80) y sin repetidas; voto con `option_index` dentro del rango real de la encuesta; **inmutabilidad** de `poll_id`/`user_id` en el UPDATE de votos.
4. **Políticas nuevas** (las 5 de la v01 se eliminan con `drop policy if exists`):
   - Encuestas SELECT: solo si la historia es visible para `auth.uid()`.
   - Encuestas INSERT: solo el autor, sobre **su** historia, no caducada.
   - Votos SELECT: **solo las filas propias** (`user_id = auth.uid()`). Nadie lee el voto de otro.
   - Votos INSERT/UPDATE: solo votos propios, solo si la historia es visible para el votante, y `option_index` dentro del rango (comprobado en la política y en el disparador).
   - Sin políticas UPDATE/DELETE de encuestas ni DELETE de votos (denegado por defecto). Todo `to authenticated`; **nada para `anon`** (la app exige sesión para historias).
5. **Conteos sin identidades**: vista `gyste_story_poll_counts(poll_id, option_index, votes)` — agregada, **sin `user_id`**, con la misma puerta de visibilidad; `grant select` solo a `authenticated`.
6. **RPC de publicación conjunta** (§4).
7. Consulta de verificación comentada al final: tras ejecutar, **ninguna** política de las dos tablas puede ser permisiva (`qual`/`with_check` = `true`).

### 3.1 Cómo sustituye al SQL de r102

- **Producción (tu caso confirmado):** no ejecutes la v01; ejecuta directamente la v02. Crea todo desde cero.
- **Si la v01 se hubiera ejecutado en algún entorno de pruebas:** ejecuta la v02 encima: crea lo que falte, añade FK/UNIQUE/CHECK ausentes, **elimina las 5 políticas permisivas de la v01** y crea las corregidas. No borra datos; si existieran votos con `option_index` fuera de rango o encuestas duplicadas por historia de aquella etapa, la creación del UNIQUE/disparadores podría fallar: en ese caso hay que limpiar esos datos a mano antes (en producción no aplica: la v01 nunca se ejecutó).

## 4. Publicación conjunta historia + encuesta (exigencias 8 y 9)

**Vía elegida: RPC atómico + recuperación con registro pendiente.** Motivo, con el código real: la publicación de una historia es un único `insert` conocido (tras subir el medio), así que puede sustituirse por una llamada RPC **solo cuando hay encuesta**, sin tocar la subida del medio ni el camino sin encuesta.

- `gyste_publish_story_with_poll(...)` — `SECURITY INVOKER` (corre con los permisos del autor; la RLS manda), una sola transacción: inserta la historia y su encuesta, o ninguna de las dos. **Idempotente**: si la historia ya existe con ese `id` y es del mismo autor (reintento), solo asegura la encuesta (`ON CONFLICT (story_id) DO NOTHING`); si el `id` es de otra persona, error.
- El cliente (`gyste-polls-r104.patch`, §5) guarda **antes** de llamar un registro en `localStorage` (`gyste-pending-story104:<uid>`: id, contenido, audiencia, ruta del medio, pregunta, opciones). Si la respuesta se pierde (corte de conexión), al abrir Historias el ayudante `gysteRecoverPendingPoll104` reintenta con **el mismo id** (máx. 2 reintentos, <1 h): o confirma que ya estaba publicada (y limpia el registro) o la publica; nunca duplica. Un intento de publicación nuevo sustituye cualquier registro anterior: no se puede publicar dos veces lo mismo por accidente.
- Si el RPC no existe en el servidor (`PGRST202`), el cliente muestra «Las encuestas no están disponibles todavía.» y **no publica la historia a medias** (el bloqueo que aprobaste), borrando el medio subido.
- `createPoll` del módulo v02 queda idempotente como red de seguridad (ante `23505` devuelve la encuesta existente), aunque el flujo principal ya no lo usa tras el insert.
- **Límites honestos:** la recuperación vive en el mismo teléfono/navegador (localStorage); si el corte ocurre **durante la subida del medio** (antes del registro), no hay nada que recuperar porque la publicación ni empezó; si un registro caduca sin éxito tras 2 reintentos, puede quedar un archivo huérfano en `gyste-story-media` (la historia nunca se publicó: no hay pérdida visible ni duplicado).

## 5. Cliente: módulo v02 + parche r104

- `gyste-story-polls-v02.mjs` (sustituye al v01 en la raíz del repo): `pollResults` lee la **vista de conteos**; `tallyCounts` nuevo; `createPoll` idempotente; `validatePoll`/`votePoll`/`pollHTML` como en la v01. El voto propio para pintar la interfaz se lee de la tabla de votos filtrando por la encuesta (la RLS solo devuelve el propio).
- `gyste-polls-r104.patch` (4 hunks) sobre el resultado de aplicar r102: meta `2026-12-09-polls-r104`; cargador de encuestas usando conteos + voto propio e import del módulo v02; ayudante de recuperación y su llamada en `storiesView`; `onsubmit` con la publicación por RPC y el registro pendiente.
- **Cadena verificada aquí:** r98 → parche r99 (`git apply` limpio) → parche r102 (solo se rechaza el hunk de la meta al ir sobre r99; se corrige a mano a `2026-12-09-features-r102`, como ya documentó el r102) → parche r104 (`git apply --check` OK; resultado **idéntico byte a byte** al archivo construido). Ojo: en tu rama de pruebas `608dab2` las encuestas del r102 **no** están cableadas; este parche necesita ese cableado debajo (aplica primero los hunks de encuestas del r102 o el r102 completo con el arreglo de meta).

## 6. Orden de despliegue (en rama de pruebas primero)

1. Ejecutar `gyste-story-polls-v02.sql` en Supabase (SQL Editor). **No** ejecutar el de la v01.
2. Ejecutar la consulta de verificación del §8 del SQL: ninguna política permisiva.
3. Copiar `gyste-story-polls-v02.mjs` a la raíz del repo (junto a `index.html`).
4. Aplicar el parche `gyste-polls-r104.patch` sobre el `index.html` con el cableado de encuestas del r102.
5. Desplegar en la rama de pruebas y pasar el protocolo del §7 **incluidas las consultas directas por API**.
6. Solo con el protocolo verde: integrar en la rama de producción y desplegar.

## 7. Protocolo de verificación en vivo (dos cuentas A y B + API directa)

1. **Pública visible:** A publica historia `members` con encuesta → B la ve, vota y ve los conteos.
2. **Privada no consultable:** A publica historia `only_me` con encuesta → B, **desde la app y por API directa** (`GET /rest/v1/gyste_story_polls` y `/gyste_story_poll_votes` con su token), no obtiene ni la pregunta ni ningún voto ni los conteos de la vista.
3. **Bloqueo:** A bloquea a B (o al revés) → B no ve la encuesta de la historia `mutual`/`members` de A ni puede votar (la API lo rechaza).
4. **Caducidad:** historia caducada (o con `expires_at` forzado al pasado en pruebas) → su encuesta deja de devolverse en app y API, y votar devuelve error.
5. **Identidades:** B vota; A consulta la API: en `gyste_story_poll_votes` solo ve **su** voto (o ninguno), nunca el de B; los conteos salen de `gyste_story_poll_counts` sin `user_id`.
6. **Voto válido y cambio de voto:** votar con `option_index` fuera de rango por API → rechazado; cambiar el propio voto con la historia visible → OK; intentar modificar el voto de otro o mover el propio a otra encuesta (`poll_id`) → rechazado.
7. **Propiedad y unicidad:** B intenta crear una encuesta sobre una historia de A por API → rechazado; intentar una segunda encuesta para la misma historia → rechazado (UNIQUE).
8. **Sin sesión:** con la clave `anon` y sin token → encuestas, votos y vista devuelven vacío/error.
9. **Publicación conjunta con corte:** A publica historia con encuesta y se corta la conexión justo al enviar (modo avión tras pulsar publicar) → al volver y abrir Historias: la historia aparece **una sola vez y con su encuesta**; no hay historia sin encuesta ni duplicados en `gyste_stories`/`gyste_story_polls` con ese `id`.
10. **Sin encuesta:** publicar una historia normal sigue funcionando igual que hoy.

## 8. Preguntas abiertas (necesito tu confirmación)

1. ¿La política SELECT viva de `gyste_stories` encarna exactamente `stories_visible` (incluido `can_contact`)? Mis políticas la heredan vía `EXISTS` y además llevan el predicado explícito; si la RLS de la tabla fuera más amplia que `stories_visible`, manda mi predicado; si fuera más estrecha, ambas coinciden en denegar.
2. ¿El dominio de `audience` en `gyste_stories` es exactamente {`mutual`, `members`, `only_me`}? Lo leí del formulario del cliente r99. Cualquier otro valor queda fail-closed (solo autor) en mi regla.
3. ¿La RLS de `gyste_blocks` permite a un subquery de política ver **ambas** direcciones del bloqueo? Tu `can_contact` ya lo resuelve en el servidor para `stories_visible`; mi predicado explícito mira la tabla directamente y la dirección «el autor me bloqueó a mí» podría no verse si la RLS solo expone `blocker_id = auth.uid()`. El paso 3 del protocolo lo verifica de extremo a extremo; si fallara, la corrección es apoyarse solo en `can_contact` dentro de la regla.
4. ¿`expires_at` lo pone un DEFAULT/trigger al insertar la historia? El cliente no lo envía y el RPC tampoco (paridad con el insert actual): si el defecto viviera en otro sitio, dímelo y lo ajusto.
5. ¿Confirmas que las historias no son legibles sin sesión en la app? He cerrado todo a `authenticated` en consecuencia.

## 9. Pruebas hechas aquí (estáticas/simuladas, cifras exactas)

- `node --test` sobre los 3 archivos de `tests/`: **27/27** (12 estructurales del SQL: sin `using(true)`, FK con cascada, UNIQUE, políticas con visibilidad/caducidad/bloqueos, vista sin `user_id`, RPC invoker idempotente, 5 políticas todas `to authenticated`; 9 del módulo v02 con db simulada: validación, conteos, idempotencia 23505, resultados desde la vista, voto; 6 del parche: hunks, fin de la lectura de votos ajenos, RPC en el onsubmit, recuperación).
- `node --check`: módulo v02 OK; bloque del cargador+recuperación extraído del `index.html` final OK; bloque del `onsubmit` extraído OK.
- Cadena de parches r98 → r99 → r102 → r104 con `git apply --check` en cada paso y resultado final **idéntico byte a byte** (703.353 caracteres).
- **No** hecho aquí (imposible en este entorno, es tuyo): ejecutar el SQL en Postgres, probar RLS con tokens reales, ni la app en un teléfono.

## 10. Archivos del paquete

- `gyste-story-polls-v02.sql` — migración corregida (sustituye a la v01 del r102).
- `gyste-story-polls-v02.mjs` — módulo de cliente v02.
- `gyste-polls-r104.patch` — parche de cliente sobre el r102 aplicado.
- `tests/` — las 27 pruebas.
- `INSTRUCCIONES_CHATGPT.md` — este documento.
