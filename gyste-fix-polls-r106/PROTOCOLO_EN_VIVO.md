# PROTOCOLO DE VERIFICACIÓN EN VIVO — Encuestas GYSTE tras la corrección de firmas (r106)

Para ejecutar por ChatGPT en su entorno (Supabase de pruebas + API REST + app).
Estado previo requerido: SQL v03 (versión alineada, commit `68eaf7c` de la rama
`muse/gyste-prioridades-20261209`, o el de la rama `chatgpt/polls-real-authorization-20261209`,
cuyo cuerpo de `gyste_story_visible_for` es idéntico) ejecutado en la rama de pruebas,
módulo cliente v03 en la raíz y cableado de encuestas del r102 aplicado.

## Cuentas y convenciones

- **A** = autor de las historias/encuestas. **B** = seguidor de A (A no sigue a B).
  **C** = mutuo con A (se siguen ambos). **D** = tercero sin relación. **E** = usuario al que A bloqueará.
- Cada llamada «por API directa» se hace con el JWT de la cuenta indicada contra
  `https://<proyecto>.supabase.co/rest/v1/...` (o el cliente Supabase con esa sesión).
- «Conteos» = `GET /rest/v1/gyste_story_poll_counts?story_id=eq.<id>`.
  «Voto propio» = `GET /rest/v1/gyste_story_poll_votes?select=*` con la sesión del votante.
  «Votar» = `POST /rest/v1/gyste_story_poll_votes` con `{poll_id, option_index}`.
- En cada paso se anota: resultado esperado y qué demuestra. Cualquier desviación = fallo
  del paso, con la respuesta literal de la API guardada como evidencia.

## P0 — El autor ve su propia encuesta (la puerta can_contact incluye al autor)

1. A publica una historia con encuesta (audiencia `members`).
2. A, por API directa, pide los conteos de su historia.
   **Esperado:** 1 fila con los conteos a cero. **Demuestra:** `can_contact` con uno mismo
   devuelve true en producción; si devolviera false, este paso devuelve 0 filas y hay que
   revisar el predicado antes de seguir (es la única divergencia estructural entre el
   predicado supuesto y el final: ver INFORME_COMPATIBILIDAD.md §4).
3. A vota en su propia encuesta. **Esperado:** voto aceptado y conteos actualizados.

## P1 — Privacidad según relación (audiencia members)

1. Con la encuesta de P0: B, C y D piden los conteos por API directa.
   **Esperado:** los tres reciben la fila (una historia `members` es visible para cualquier
   miembro autenticado sin bloqueo, igual que la historia misma).
2. B vota la opción 0. D pide TODOS los votos por API directa.
   **Esperado:** D recibe 0 filas (los votos individuales solo los lee su autor);
   los conteos de D muestran el voto agregado (1 en la opción 0) sin ningún `user_id`.
3. B pide su voto propio. **Esperado:** exactamente su fila. C pide «su» voto propio:
   **Esperado:** 0 filas (no ha votado).

## P2 — La firma real audience_allowed ejercitada en cada modo de audiencia

En el editor SQL de Supabase (o vía RPC de diagnóstico con service_role), con los ids reales:

1. `select gyste_private.can_contact('<uuid_de_A>');` con sesión de B.
   **Esperado:** `true` (sin bloqueos).
2. `select gyste_private.audience_allowed('<id_historia>', '<uuid_de_A>', 'friends');`
   con sesión de C (mutuo). **Esperado:** `true`. Con sesión de B (unilateral): `false`.
3. La llamada antigua de Muse, `audience_allowed('<audiencia>', '<uuid>')` con dos
   parámetros. **Esperado:** error «function does not exist» — es la prueba en vivo de por
   qué el cuerpo supuesto no podía instalarse.
4. Historia de A con audiencia `mutual`: C pide conteos → fila visible; B pide conteos →
   0 filas; D → 0 filas. **Demuestra:** el modo `'friends'` con el id de la historia
   produce exactamente la visibilidad de la historia en la app (comprobar en la app que B
   tampoco ve la historia).
5. Historia de A con audiencia `only_me`: B, C y D piden conteos → 0 filas; A → su fila.

## P3 — Bloqueos bilaterales contra conteos y voto propio, por API directa

1. A bloquea a E. E pide los conteos de la historia `members` de A.
   **Esperado:** 0 filas (dirección «el autor me bloqueó», la que la v02 no veía).
2. E intenta votar. **Esperado:** inserción rechazada por la política.
3. E desbloquea… no aplica: ahora **E bloquea a A** (dirección contraria) y repite 1 y 2
   con una segunda cuenta o tras retirar el primer bloqueo.
   **Esperado:** idéntico: 0 filas y voto rechazado. `can_contact` es bilateral.
4. B vota (queda registrado). Después, A bloquea a B. B pide su voto propio por API.
   **Esperado:** 0 filas: el voto existe pero ya no es legible sin visibilidad vigente
   de la historia (ERROR 010). Los conteos para D ya no incluyen… los conteos para D
   siguen mostrando el agregado (la vista agrega todos los votos de una historia visible
   para D); lo que cambia es solo la lectura individual de B. Anotar el comportamiento
   observado: es el definido por las políticas v03.

## P4 — Caducidad

1. A publica historia+encuesta con `expires_at` a 2 minutos. B vota. Todos ven conteos.
2. Pasada la caducidad: A, B y D piden conteos → **0 filas para todos, también el autor**.
   B pide su voto propio → **0 filas**. En la app, la historia ya no aparece.
   **Demuestra:** la caducidad se hereda en conteos y en voto propio (010 + predicado).

## P5 — Votaciones simultáneas y doble voto

1. Dos clientes (B y C) votan a la vez la misma encuesta (lanzar ambas peticiones en
   paralelo, opciones distintas). **Esperado:** ambas aceptadas, una fila por usuario,
   y los conteos suman exactamente 2.
2. B vota dos veces en paralelo (misma opción y, en otra encuesta, opción distinta).
   **Esperado:** una sola fila de voto para B en cada encuesta (UNIQUE por
   (poll_id, user_id)); la segunda petición recibe error de conflicto, nunca un segundo voto.
3. Tras 1 y 2, la suma de conteos de la vista coincide con el número de votantes únicos
   consultado con service_role. **Demuestra:** ni duplicados ni votos perdidos bajo carrera.

## P6 — Publicación conjunta historia+encuesta con corte a mitad

1. Desde la app (o el cliente v03), A inicia la publicación de una historia CON foto y
   encuesta y se corta la conexión (modo avión) justo al enviar.
   **Esperado:** queda el registro de recuperación por (usuario, id de historia); el
   archivo multimedia NO se borra (ERROR 012).
2. Al volver la conexión, se abre Historias: la recuperación reintenta con el MISMO id.
   **Esperado:** una sola historia, una sola encuesta, la foto presente en Storage;
   sin duplicados aunque el primer intento hubiera llegado a confirmar en el servidor.
3. Reintento manual con el mismo id pero pregunta distinta (vía API, llamando al RPC
   `gyste_publish_story_with_poll` con el id ya usado y otro contenido).
   **Esperado:** error explícito de contenido distinto (ERROR 013), nunca éxito silencioso.
4. Dos publicaciones simultáneas del mismo contenido con el mismo id (dos clientes).
   **Esperado:** una confirma y la otra obtiene el resultado verificado del mismo
   contenido; en la base queda exactamente una historia y una encuesta.

## P7 — Cierre

- Repetir P1–P3 desde la app (no solo API) con dos teléfonos Android si están disponibles:
  lo que la API permite y la app muestra deben coincidir.
- Registrar por paso: OK/fallo + respuesta literal si hay fallo. Los pasos P0, P2.3, P3.1
  y P5.2 son los que distinguen esta corrección de todo lo anterior: si uno falla, no se
  declara la autorización de encuestas verificada.
