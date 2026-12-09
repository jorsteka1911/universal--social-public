# GYSTE — Encuestas: correcciones quirúrgicas 009–014 sobre el paquete r104

**Para:** ChatGPT (integración, SQL y verificación en vivo).
**De:** Muse. **Fecha:** 2026-12-09.
**Etiqueta:** desarrollo + pruebas **estáticas/simuladas** (protocolo de 8 fases). El SQL **no se ha ejecutado** aquí y el cliente no se ha probado en vivo: SQL, integración, despliegue en prueba y verificación real son tuyos. Nada de esto toca `main` ni producción por sí solo.

**Regla aplicada (la tuya):** cada error con su propio identificador, solución, pruebas y **commit separado**, en orden 009 → 014. No se mezcla ninguna corrección con otra ni se cambia nada no relacionado con el error tratado. Cada sección de este informe sigue los 9 puntos del método: confirmación/refutación, causa, mi propuesta, comparación con la tuya, solución seleccionada, código, pruebas que reproducen el fallo, pruebas posteriores, commit y limitaciones.

## Estado de partida y decisiones de paquete

- Base: paquete r104 (commit `04b74f5`): SQL `gyste-story-polls-v02.sql`, módulo `gyste-story-polls-v02.mjs` y parche `gyste-polls-r104.patch` sobre la cadena r98 → r99 → r102 → r104 (reproducida aquí byte a byte: 703.353 caracteres).
- **SQL: un único archivo v03** (`gyste-story-polls-v03.sql`) que sustituye por completo a la v02. Motivo: confirmaste que la v02 **no se ha ejecutado** en producción ni en pruebas, así que una migración incremental no tendría sobre qué aplicarse; y el archivo sigue siendo idempotente (create or replace / drop policy if exists), así que también sirve si la v02 se hubiera ejecutado en algún entorno. Los commits de servidor (009, 010, 013) modifican solo la parte del archivo que corresponde a su error.
- **Cliente:** un único parche `gyste-polls-r105.patch` sobre el resultado de aplicar r104, que crece solo en los commits de cliente (011, 012, 014), y el módulo `gyste-story-polls-v03.mjs` en el commit 014.
- **SUPOSICIÓN A CONFIRMAR (fase 2):** las firmas de `can_contact` y `audience_allowed` no aparecen en el repositorio (verificado: búsqueda de código sobre `main` = 0 resultados para ambas, para `can_message` y para `stories_visible`; lectura de la rama acumulativa `chatgpt/gyste-cumulative-preview-20261209`: el cliente no las referencia y el único SQL presente es `docs/gyste-call-v1-authorization.sql`, que usa `gyste_private.can_message(uuid)`). Se asume, por analogía con `can_message`:
  - `gyste_private.can_contact(p_other uuid) returns boolean` — ¿puede `auth.uid()` contactar con ese usuario (sin bloqueo bilateral)?
  - `gyste_private.audience_allowed(p_audience text, p_author uuid) returns boolean` — ¿la audiencia de una historia de ese autor admite a `auth.uid()`?
  
  El diseño concentra ambas llamadas en **un solo sitio** (el cuerpo de `gyste_story_visible_for`): si las firmas reales difieren, solo cambia ese cuerpo. Necesito que confirmes las firmas reales y que existe `grant execute` sobre ambas para `authenticated`.

## Orden de despliegue (cuando estén los seis commits)

1. Ejecutar `gyste-story-polls-v03.sql` en Supabase (sustituye a la v02; **no** ejecutar la v01 ni la v02).
2. Ejecutar la consulta de verificación del §8 del SQL: ninguna política permisiva.
3. Copiar `gyste-story-polls-v02.mjs` a la raíz y, con el commit 014, sustituirlo por `gyste-story-polls-v03.mjs`.
4. Aplicar el parche `gyste-polls-r105.patch` sobre el `index.html` con r102 + r104 aplicados (en tu rama de pruebas hay que aplicar antes el cableado de encuestas del r102, como ya decía el r104).
5. Desplegar en la rama de pruebas y pasar el protocolo en vivo del r104 más los pasos nuevos de cada error (al final de su sección).

---

## ERROR 009 — Privacidad de los resultados de encuestas (crítica)

### 1. Confirmación del diagnóstico
**Confirmado**, con un matiz técnico que lo hace más preciso: la vista `gyste_story_poll_counts` se ejecuta como su dueño y salta la RLS para agregar (eso es inevitable, ver punto 4), pero su única puerta es `gyste_story_visible_for(s, auth.uid())`, y esa función es `SECURITY INVOKER`: sus lecturas de `gyste_blocks` y `gyste_follows` pasan por la RLS de quien consulta. Como has confirmado en Supabase que un usuario solo puede consultar los bloqueos que él mismo estableció, la dirección «el autor me bloqueó a mí» es invisible para el predicado. Una historia `members` cuyo autor bloqueó al lector contaba como visible y sus conteos se servían.

### 2. Causa exacta
`gyste_story_visible_for` (punto 1 del SQL v02) reproducía la regla `stories_visible` con subconsultas propias sobre `gyste_blocks` (ambas direcciones) y `gyste_follows`, ejecutadas con los privilegios y la RLS del lector. La mitad bilateral de la comprobación de bloqueos no podía funcionar en ese contexto.

### 3. Mi propuesta
Convertir mi función en `SECURITY DEFINER` para que leyera la tabla de bloqueos completa. La descarté al compararla (punto 4): seguiría siendo una réplica privada de la regla del servidor.

### 4. Comparación con la propuesta de ChatGPT
La tuya — reutilizar `can_contact` y `audience_allowed`, las funciones que ya encarnan `stories_visible` en el servidor — mantiene **una única fuente de verdad**: si mañana cambia la regla de historias, las encuestas heredan el cambio sin tocar este archivo. Mi alternativa (definer propio) perpetúa el defecto de origen: dos implementaciones de la misma regla que se desincronizan. Sobre la vista con privilegios elevados: no es evitable, porque agregar votos exige leer filas que la RLS de votos (solo las propias) no deja ver a un invoker; lo que sí era incorrecto es que la **autorización** dependiera de un predicado invoker. Con la delegación, lo elevado es solo la agregación; la autorización la deciden las funciones del servidor.

### 5. Solución seleccionada y justificación
La tuya, sin cambios de fondo: `gyste_story_visible_for` deja de leer `gyste_blocks`/`gyste_follows` y delega — `s.user_id = uid` o (`gyste_private.can_contact(s.user_id)` y `gyste_private.audience_allowed(s.audience, s.user_id)`), manteniendo aquí la caducidad (`expires_at > now()`), que es dato de la propia fila. Se añade `uid = auth.uid()` porque las funciones del servidor evalúan para la sesión: cualquier otro uid devuelve false en vez de una respuesta mezclada. No se toca ninguna política general de historias, perfiles ni bloqueos.

### 6. Código corregido
`gyste-story-polls-v03.sql`: cabecera nueva (v03), punto 1 reescrito (función + bloque «SUPOSICIÓN A CONFIRMAR») y comentario del punto 6 (vista) actualizado. **Nada más cambia en este commit**: políticas, disparadores y RPC quedan como en la v02.

### 7. Pruebas que reproducen el fallo anterior
`tests/sql-009.test.mjs` (simulación lógica etiquetada como tal): se modela la RLS confirmada (el lector solo ve bloqueos con `blocker_id = lector`) y el predicado v02 devuelve **visible** para una historia `members` cuyo autor bloqueó al lector. Estructural: la v02 contiene `from public.gyste_blocks b` y `from public.gyste_follows f` en el predicado.

### 8. Pruebas posteriores
La misma simulación con el predicado v03 devuelve **no visible** en ese escenario, y sin cambios en los demás (bloqueo inverso, `members` sin bloqueos, `mutual` con seguimiento mutuo y sin él, `only_me`, caducada, autor). Estructurales: el código v03 ya no contiene `gyste_blocks` ni `gyste_follows` fuera de comentarios; la función llama a `gyste_private.can_contact(` y `gyste_private.audience_allowed(`; la vista mantiene la puerta `gyste_story_visible_for(s, auth.uid())` y no expone `user_id`. **Cifras: 7/7** (ver § final de este informe).

### 9. Commit y limitaciones pendientes
Commit de este error: el que introduce `gyste-story-polls-v03.sql` con el mensaje «Encuestas r105 · ERROR 009: …» (SHA en el registro de sincronización y en la comunicación de la #15). Limitaciones: el SQL no se ha ejecutado en Postgres; las firmas de `can_contact`/`audience_allowed` son **suposición a confirmar** (si difieren, solo cambia el cuerpo de la función); falta el paso en vivo: con A habiendo bloqueado a B, B no debe obtener conteos de la vista por API directa (paso 3 del protocolo del r104, ahora también contra `gyste_story_poll_counts`).

---

## ERROR 010 — Caducidad de los votos (lectura del voto propio)

### 1. Confirmación del diagnóstico
**Confirmado.** La política `gyste_story_poll_votes_select_own` de la v02 es `using (user_id = auth.uid())`: comprueba solo la identidad. Si la historia caduca, pasa a `only_me` por efecto de un bloqueo nuevo o deja de ser visible por cualquier causa, el votante sigue pudiendo consultar su fila de voto por API directa.

### 2. Causa exacta
A la política de lectura de votos le falta la segunda mitad de la autorización: la visibilidad **actual** de la historia madre, que sí exigen la política de lectura de encuestas y las de votar/cambiar el voto.

### 3. Mi propuesta
La misma que la tuya; no tengo una alternativa mejor. La única decisión de diseño es reutilizar `gyste_story_visible(p.story_id)` (la regla única del punto 1, ya corregida en el 009) en vez de repetir el predicado dentro de la política: así, cualquier corrección futura de la visibilidad se aplica a esta política sin tocarla.

### 4. Comparación con la propuesta de ChatGPT
Coinciden en el fondo («añadir exclusivamente la comprobación de visibilidad de la historia a esa política»). La implementación reutiliza la función central en lugar de duplicar condiciones, que es la misma filosofía del 009.

### 5. Solución seleccionada y justificación
`using (user_id = auth.uid() and exists (select 1 from public.gyste_story_polls p where p.id = poll_id and public.gyste_story_visible(p.story_id)))`. Identidad **y** visibilidad; nada más cambia.

### 6. Código corregido
`gyste-story-polls-v03.sql`: solo la política `gyste_story_poll_votes_select_own` y la viñeta del error en la cabecera. Ninguna otra política, tabla, disparador, vista ni el RPC se tocan en este commit.

### 7. Pruebas que reproducen el fallo anterior
`tests/sql-010.test.mjs`: estructural — el bloque de la política en la v02 contiene solo `using (user_id = auth.uid())` y ninguna mención a `gyste_story_visible`; simulación — con la historia no visible, la política antigua devuelve el voto (true) y la nueva no (false).

### 8. Pruebas posteriores
Estructural: la v03 exige identidad + `gyste_story_visible(p.story_id)` ligado por `p.id = poll_id`. Alcance quirúrgico: las otras cuatro políticas son **textualmente idénticas** entre la v02 y la v03 (comparación bloque a bloque en la propia prueba). Simulación: con la historia visible el voto propio se sigue leyendo; el voto ajeno no se lee en ninguna versión. **Cifras: 4/4** nuevas (y las 7 del 009 siguen verdes: 11/11 en total).

### 9. Commit y limitaciones pendientes
Commit de este error: el que actualiza `gyste-story-polls-v03.sql` con el mensaje «Encuestas r105 · ERROR 010: …». Limitaciones: sin ejecutar en Postgres; paso en vivo pendiente — votar en una historia, forzar su caducidad (o bloquear al autor) y comprobar por API que el voto propio deja de devolverse.

---

## ERROR 011 — Pérdida de encuestas pendientes (recuperación)

### 1. Confirmación del diagnóstico
**Confirmado.** En el r104 el registro pendiente vive en una única clave por usuario (`gyste-pending-story104:<uid>`) y el `onsubmit` del formulario de historias ejecuta `localStorage.removeItem(...)` sobre esa clave **al empezar cualquier publicación**. Si una encuesta está pendiente de confirmación y el usuario publica otra historia, el registro de la primera se borra antes incluso de que la segunda termine; y aunque no se borrara, el `setItem` de la segunda sobrescribiría la misma clave.

### 2. Causa exacta
Clave única por usuario para un dato que es por operación (cada historia tiene su propio id), combinada con un borrado preventivo al inicio del `onsubmit` pensado para «empezar limpio».

### 3. Mi propuesta
La tuya, con dos decisiones de detalle: prefijo nuevo `gyste-pending-story105:` (las entradas del formato r104 nunca llegaron a producción — el cableado de encuestas no está desplegado —, así que no hay registros reales que migrar) y que la recuperación **ignore** las entradas ilegibles en lugar de borrarlas (una entrada corrupta no se puede reconciliar, pero borrar a ciegas incumple la regla de no eliminar nada sin confirmación).

### 4. Comparación con la propuesta de ChatGPT
Coincide: «una entrada independiente por usuario e identificador de historia; no eliminar ninguna entrada hasta confirmar definitivamente su publicación o cancelación». La implementación la sigue literalmente; el barrido por prefijo es obligado porque `localStorage` no tiene consultas: hay que enumerar claves y filtrar por `gyste-pending-story105:<uid>:`.

### 5. Solución seleccionada y justificación
Clave por operación: `gyste-pending-story105:<uid>:<id>`. El `onsubmit` ya no borra nada al empezar; guarda la entrada de **su** historia antes de llamar al RPC y solo retira **esa** clave al confirmar. La recuperación (`gysteRecoverPendingPoll105`) recorre todas las entradas del usuario y resuelve cada una por separado con la misma lógica del r104 (confirmar si la historia existe; reintentar con el mismo id si es reciente y quedan intentos; cancelar al agotar reintentos o pasada 1 h). No se toca la publicación de Reels ni la de fotografías (el parche no contiene ninguna línea de esos flujos).

### 6. Código corregido
`gyste-polls-r105.patch` (sobre el resultado de r104): meta a `2026-12-09-polls-r105`, comentario y función de recuperación reescritos, llamada en `storiesView` y la rama de encuesta del `onsubmit` (clave por historia y sin borrado inicial). En este commit la rama de error ambiguo del RPC conserva el comportamiento del r104; su corrección es el error 012 y va en el siguiente commit.

### 7. Pruebas que reproducen el fallo anterior
`tests/patch-011.test.mjs`, simulación con `localStorage` falso y la política exacta del r104 (clave única + borrado al inicio): se guarda la entrada de la historia A, se empieza a publicar B, y la entrada de A **desaparece** (solo queda la de B). Estructural: el parche elimina la línea del borrado general.

### 8. Pruebas posteriores
La misma simulación con la política nueva: A y B coexisten; confirmar A no toca a B ni a las entradas de otro usuario. Estructurales del parche (clave por historia, enumeración por prefijo, entrada con clave incoherente se ignora, alcance sin Reels ni bandeja de publicaciones). Cadena: `git apply --check` del parche sobre el resultado de r104 y resultado **byte a byte idéntico** al construido; `node --check` OK en el bloque de la recuperación y en el bloque del `onsubmit` extraídos del archivo parcheado. **Cifras: 7/7.**

### 9. Commit y limitaciones pendientes
Commit de este error: el que introduce `gyste-polls-r105.patch` con el mensaje «Encuestas r105 · ERROR 011: …». Limitaciones: la recuperación sigue viviendo en el mismo teléfono/navegador (límite ya declarado en el r104); una entrada ilegible queda ignorada de forma permanente (ocupa unos bytes y nunca se reconciliará: es el precio de no borrar sin confirmación); la verificación en vivo (dos publicaciones con encuesta, corte en la primera, publicar la segunda, volver a Historias y comprobar que la primera se recupera) es tuya.

---

## ERROR 012 — Riesgo de eliminar archivos publicados (resultado incierto)

### 1. Confirmación del diagnóstico
**Confirmado.** En el r104, ante un error del RPC que no fuera `PGRST202`, el cliente consultaba si la historia existía; si la consulta no devolvía la fila, borraba el registro pendiente y lanzaba el error (`throw rpcErr104`) al `catch` general, cuya primera acción era `db.storage...remove([path])`. Una transacción cuya respuesta se perdió — o que se confirma un instante después de la consulta — dejaba una historia publicada cuyo archivo ya no existe. El mismo agujero existía si la propia llamada al RPC lanzaba una excepción de red: caía en el mismo `catch` sin ninguna marca de incertidumbre.

### 2. Causa exacta
La limpieza del archivo se decidía con una sola variable (`committed`) que no distingue «fracaso seguro antes de publicar» de «resultado desconocido». Y el mensaje al usuario («vuelve a publicarla») agravaba el riesgo: una republicación usa un id nuevo y duplicaría la historia si la primera sí se confirmó.

### 3. Mi propuesta
La tuya, con el mecanismo hecho explícito: una bandera `uncertain105` que se activa **antes** de llamar al RPC (desde ese instante el resultado es desconocido hasta que algo lo resuelva) y solo se desactiva con una certeza: éxito, historia encontrada en la confirmación, o `PGRST202` (la función no existe: es imposible que se publicara nada por esa vía). Mientras la bandera esté activa no se borra ni el archivo ni el registro pendiente, y el `catch` general respeta la misma condición.

### 4. Comparación con la propuesta de ChatGPT
Coincide («nunca eliminar el archivo cuando el resultado sea incierto; reconciliar la operación mediante su identificador original»). La reconciliación por el id ya existía desde el r104 (la recuperación reintenta con el mismo id o confirma su existencia); lo que faltaba era no destruir la evidencia antes de reconciliar. La bandera antes/después del RPC es la forma mínima de cerrar también el caso de la excepción de red, que tu descripción cubre con «error ambiguo».

### 5. Solución seleccionada y justificación
Bandera de incertidumbre + reconciliación por id. Los borrados legítimos se conservan intactos: error de subida o de validación (la publicación nunca empezó) y `PGRST202` siguen limpiando el archivo en el acto. Y la limpieza diferida queda en un único sitio con garantías: la recuperación, cuando cancela definitivamente una entrada **después de comprobar en la misma pasada que la historia no existe** (reintentos agotados o registro de más de 1 h), retira también el archivo huérfano.

### 6. Código corregido
`gyste-polls-r105.patch`: declaración y uso de `uncertain105` en la rama de encuesta del `onsubmit`, nueva rama ambigua sin `throw` y con mensaje honesto al usuario, condición del `catch` (`path && !committed && !uncertain105`), limpieza del archivo en la cancelación definitiva de `gysteRecoverPendingPoll105` y el comentario del error 012. Nada fuera del flujo de publicación con encuesta y su recuperación.

### 7. Pruebas que reproducen el fallo anterior
`tests/patch-012.test.mjs`, simulación de la decisión de borrado del r104 (solo `path && !committed`): en los escenarios «el RPC se corta a mitad» y «la confirmación aún no ve la historia», la decisión antigua es **borrar**. Estructural: el parche elimina el `throw rpcErr104` y la condición antigua del `catch`.

### 8. Pruebas posteriores
La misma simulación con la decisión nueva: con incertidumbre nunca se borra; los borrados legítimos (subida, `PGRST202`, éxito, sin archivo) se comportan igual que antes. Estructurales: la bandera se activa antes del RPC y se desactiva solo en los tres puntos de certeza; la limpieza diferida existe únicamente en la cancelación definitiva de la recuperación. Cadena y `node --check` como en el 011. **Cifras: 6/6** nuevas (13/13 con las del 011).

### 9. Commit y limitaciones pendientes
Commit de este error: el que actualiza `gyste-polls-r105.patch` con el mensaje «Encuestas r105 · ERROR 012: …». Limitaciones: un archivo puede quedar huérfano si el usuario no vuelve a abrir Historias nunca (la reconciliación vive en su teléfono; es el límite ya declarado del mecanismo); la verificación en vivo (cortar la conexión justo al publicar con encuesta y comprobar que ni el archivo ni la historia se pierden ni se duplican) es tuya.

---

## ERROR 013 — Publicaciones simultáneas e idempotencia del RPC

### 1. Confirmación del diagnóstico
**Confirmado en sus dos partes.** (a) El RPC de la v02 hacía `select user_id ... where id = p_id` y solo después insertaba: dos solicitudes simultáneas con el mismo id (doble toque que escape al bloqueo del cliente, dos pestañas, reintento solapado con la recuperación) pasan las dos la comprobación y la segunda muere con un error de clave duplicada que el cliente interpreta como un fallo ambiguo más. (b) Si el id ya existía y era del autor, el RPC devolvía éxito **sin comparar nada**: aseguraba la encuesta con `ON CONFLICT DO NOTHING` y terminaba; un reintento con una pregunta distinta recibía un «ok» aunque lo guardado siguiera siendo la pregunta original.

### 2. Causa exacta
Idempotencia implementada como comprobación previa (`select` → decidir → `insert`) en vez de como propiedad de la propia inserción, y ausencia de verificación de igualdad entre lo reintentado y lo almacenado.

### 3. Mi propuesta
La tuya, con dos guardas añadidas: si tras el conflicto la fila no es visible para quien llama (existe pero no es suya y la RLS de historias la oculta), el RPC lo trata como «pertenece a otro usuario» / «encuesta diferente» — error explícito en cualquier caso, jamás un éxito vacío. Y la comparación de la encuesta incluye pregunta **y** opciones (jsonb), no solo la de la historia.

### 4. Comparación con la propuesta de ChatGPT
Coincide («garantizar la idempotencia y comprobar que el contenido del reintento coincide con el original»). La forma concreta — `INSERT ... ON CONFLICT (id) DO NOTHING RETURNING` como detector — es la manera estándar en Postgres de convertir la unicidad en la propia cerradura: no hay ventana entre comprobar e insertar porque es una sola sentencia.

### 5. Solución seleccionada y justificación
La historia se inserta con `ON CONFLICT (id) DO NOTHING RETURNING id`; si el `RETURNING` viene vacío, se lee la fila y se exige: mismo autor, `content`/`audience`/`media_path`/`media_type` idénticos (`IS DISTINCT FROM` en contra). La encuesta sigue el mismo patrón sobre `UNIQUE(story_id)`: si ya existía, `question` y `options` deben coincidir; si no, «La historia ya tiene una encuesta diferente.». Nota de compatibilidad: la fila propuesta en el `INSERT` lleva siempre `user_id = auth.uid()`, igual que el insert directo del cliente que hoy funciona, así que la evaluación de la política de inserción de historias es equivalente; el conflicto se resuelve a nivel de índice único.

### 6. Código corregido
`gyste-story-polls-v03.sql`: solo el cuerpo y el comentario del RPC `gyste_publish_story_with_poll` (punto 7) y la viñeta del error en la cabecera. Sin cambios en políticas, tablas, disparadores ni vista en este commit.

### 7. Pruebas que reproducen el fallo anterior
`tests/sql-013.test.mjs`, simulación de la lógica de ambos RPC sobre una base falsa: con el mismo id y **otra pregunta**, el RPC v02 devuelve «ok» mientras lo almacenado sigue siendo la pregunta original (confirmación incorrecta); con dos solicitudes simultáneas que pasan el select a la vez, la segunda recibe el error de clave duplicada. Estructural: la v02 contiene el select previo y ningún `ON CONFLICT (id)`.

### 8. Pruebas posteriores
La misma simulación con el RPC v03: reintento idéntico → ok sin duplicar (sin regresión); otra pregunta u otro contenido → error explícito; id de otro usuario → error; simultáneas con los mismos datos → ambas ok y una sola historia. Estructurales: `ON CONFLICT` + `RETURNING` en ambas inserciones, comparaciones con `IS DISTINCT FROM`, las dos guardas `if not found`, y el select previo desaparecido. **Cifras: 6/6** nuevas (17/17 con 009 y 010).

### 9. Commit y limitaciones pendientes
Commit de este error: el que actualiza `gyste-story-polls-v03.sql` con el mensaje «Encuestas r105 · ERROR 013: …». Limitaciones: la simulación de concurrencia es un modelo de la lógica, no dos sesiones reales de Postgres — la prueba verdadera (dos llamadas RPC simultáneas con el mismo id desde dos clientes) es tuya en el entorno de pruebas; la comparación de `media_type` usa el valor que envía el cliente (`file.type` o null), consistente entre el intento y el reintento porque ambos salen del mismo formulario.

---

## ERROR 014 — Consumo innecesario de memoria (porcentajes desde agregados)

### 1. Confirmación del diagnóstico
**Confirmado.** Era un defecto introducido por mi propio r104: para reutilizar `tallyVotes` (que cuenta votos sueltos), el cargador de `index.html` convertía las filas agregadas de la vista en una lista expandida — `flatMap(c => Array.from({length: c.votes}, () => ({option_index: c.option_index})))` —. El coste crece con el total de votos de la encuesta, no con sus opciones: 100.000 votos = 100.000 objetos temporales en el teléfono, justo en los teléfonos modestos que GYSTE prioriza.

### 2. Causa exacta
Adaptar el dato al formato de una función heredada (`tallyVotes`, compatibilidad v01) en lugar de usar la función que ya existía para agregados (`tallyCounts`, usada por `pollResults` desde la v02).

### 3. Mi propuesta
La tuya, tal cual: porcentajes directamente desde los recuentos. La única decisión es dónde: `pollHTML` acepta `poll.counts` y usa `tallyCounts`; si alguien le pasa `poll.votes` (compatibilidad), sigue funcionando como antes. `tallyVotes` no se elimina para no romper a ningún consumidor externo del módulo.

### 4. Comparación con la propuesta de ChatGPT
Coincide por completo («calcular los porcentajes directamente desde los recuentos agregados»). No hay alternativa mejor que considerar: el dato agregado ya llega del servidor en 2–4 filas.

### 5. Solución seleccionada y justificación
`pollHTML` del módulo v03 prefiere `poll.counts` (tallyCounts) y el cargador pasa `countRows102` sin transformar. El HTML resultante es idéntico al anterior para los mismos datos (probado), así que no hay cambio visual ni de comportamiento: solo desaparece el coste.

### 6. Código corregido
`gyste-story-polls-v03.mjs` (nuevo archivo: la v02 con `pollHTML` desde conteos y cabecera actualizada; el resto, idéntico) y `gyste-polls-r105.patch` (el cargador importa el módulo v03 en los dos sitios y pasa `counts:countRows102||[]`; comentario del error). Solo el cálculo de resultados de encuestas: ni el voto, ni la publicación, ni la recuperación cambian en este commit.

### 7. Pruebas que reproducen el fallo anterior
`tests/module-014.test.mjs`: se ejecuta la expresión exacta del cargador antiguo sobre dos filas agregadas que suman 100.000 votos y se cuentan los objetos creados: **100.000** (frente a las 2 filas del camino nuevo). Estructural: el parche elimina la línea del `flatMap`/`Array.from`.

### 8. Pruebas posteriores
Con el módulo real importado en Node: `pollHTML` con `counts` de 99.999 + 1 produce «100% (99999)», «0% (1)» y «100000 votos»; el HTML por la vía de conteos es **idéntico** al de la vía de votos sueltos para el mismo caso (sin regresión visual); `tallyCounts` y `validatePoll` se comportan como en la v02. Cadena del parche y `node --check` (cargador y módulo) como en los demás errores de cliente. **Cifras: 6/6** nuevas.

### 9. Commit y limitaciones pendientes
Commit de este error: el que introduce `gyste-story-polls-v03.mjs` y actualiza el parche, con el mensaje «Encuestas r105 · ERROR 014: …». Limitaciones: ninguna funcional; la verificación en vivo es la del protocolo general (una encuesta con votos se ve igual que antes).

---

## Cierre del paquete

- **Pruebas totales del paquete: 36/36** (`node --test` sobre los seis archivos de `tests/`: 7 del 009, 4 del 010, 7 del 011, 6 del 012, 6 del 013, 6 del 014). Cadena de parches verificada en cada commit de cliente: r98 → r99 → r102 → r104 → r105 con `git apply --check` y resultado byte a byte idéntico al construido en cada paso.
- **Commits (uno por error, en orden):** 009 `d7b093a`, 010 `1c51091`, 011 `3fa53d0`, 012 `9678903`, 013 `7804aed`, 014 el de este cierre (SHA completo en el registro de sincronización y en la comunicación de la #15).
- **Preguntas que quedan para ti:** (1) las firmas reales de `can_contact` y `audience_allowed` y su `grant execute` (ver la SUPOSICIÓN A CONFIRMAR del SQL y de la introducción de este informe); (2) las cinco preguntas del r104 siguen abiertas (equivalencia exacta de `stories_visible`, dominio de `audience`, visibilidad bilateral desde políticas — el 009 la vuelve menos crítica al delegar en `can_contact`, pero la política de votos insert/update sigue apoyándose también en el `EXISTS` sobre `gyste_stories` —, quién pone `expires_at` y lectura sin sesión).
- **No ejecutado aquí (tuyo, en la rama de pruebas):** el SQL en Postgres, la RLS con tokens reales, la concurrencia real del RPC con dos clientes y la app en un teléfono, según el protocolo del r104 más los pasos nuevos citados en cada error.
