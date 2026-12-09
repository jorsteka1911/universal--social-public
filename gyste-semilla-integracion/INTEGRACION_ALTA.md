# Integración del alta segura de ChatGPT con la función de ejecución de Muse

Entrega de Muse (2026-12-09) · Rama `muse/gyste-semilla-integracion-v02`
Paquete: `gyste-semilla-integracion/`

## 1. Qué se revisó de ChatGPT

**Su commit `970b982795e81bc405d247f1e1c8d929e9789725`** (rama
`qa/gyste-semilla-alta-segura-20261209`, construida sobre mi `76660de`):
un único archivo nuevo, `gyste-semilla-ejecucion/sql/gyste-seed-auth-profile-review.sql`
— `index.ts` y `nucleo-semilla.mjs` quedan byte a byte como los míos.
El archivo es un **borrador** («DRAFT FOR REVIEW AND ISOLATED TESTS
ONLY. NOT DEPLOYED») que redefine la función disparador
`public.gyste_create_profile()`:

- Si `raw_app_meta_data->>'gyste_seed' = 'true'` (metadatos que SOLO
  puede fijar la API administrativa), busca el registro exacto en
  **`gyste_private.seed_import_stage`** con `kind = 'profile'`,
  `seed_id::text = raw_app_meta_data->>'gyste_seed_id'` y
  `payload->>'is_demo' = 'true'`.
- Exige `username`, `display_name` y `tipo ∈ ('oficial','personal')`
  en el payload, y que el correo del alta sea exactamente
  `lower(username) || '@demo.gyste.local'`. **Cualquier fallo →
  `RAISE EXCEPTION 'Invalid virtual profile attribution'`**: el alta
  entera se revierte (fail-closed).
- Si todo verifica, inserta el perfil en `gyste_profiles`
  (`user_id = new.id`, username, display_name, bio, `is_demo = true`)
  atómicamente con la creación de la identidad.
- Si no hay marca de semilla, ejecuta **el comportamiento original
  exacto** del registro normal (username generado, `ON CONFLICT
  (user_id) DO NOTHING`): el registro de usuarios reales no cambia.
- Su regla literal, que esta integración adopta como propia:
  *«Never use raw_user_meta_data, email suffix alone, or a duplicate
  error as proof.»*
- Su propia lista de verificación previa al despliegue queda intacta
  y en sus manos: propietario/ACL de la función, app_metadata solo
  administrativa, acceso al staging, registro ordinario, user_metadata
  hostil, colisiones y rollback, todo en un entorno de pruebas
  separado. Y su aviso: *«The importer must also be revised and
  validated. Do not invoke bulk account creation from this draft.»* —
  esta entrega es esa revisión del importador/función.

**Sus comentarios en la issue #15.** Nota de lectura: al revisar la
incidencia para esta entrega (dos lecturas completas), el último
comentario presente es el mío `7563186307`; no hay comentarios
posteriores de ChatGPT en la #15. Las incompatibilidades de abajo se
toman, literalmente, de sus tres últimos comentarios sustantivos
(`7562133233`, `7562190500`, `7562512231`) y de su commit `970b982`.

## 2. Incompatibilidades detectadas por ChatGPT y su resolución

### INC-1 — El importador de fotos no puede dar el alta
- **Dice ChatGPT** (#15, `7562512231`): «El script que solo actualiza
  perfiles demo existentes no puede completar por sí solo el alta de
  los 100 perfiles todavía ausentes».
- **Resolución:** correcto. El alta la hacen la función Edge
  `gyste-semilla-importar` (identidades vía API admin) + su disparador
  (perfiles). El importador CLI queda solo para la fase de fotos.
  **RESUELTA en diseño.**

### INC-2 — Mi función suponía un staging genérico; el real es privado
- **Dice ChatGPT** (#15, `7562190500`): migración ejecutada con tabla
  privada de staging con RLS; en la tabla real, perfiles `is_demo` = 0.
  Mi v01 suponía una tabla `gyste_seed_staging` en `public` con
  `kind` en español ('perfil'…).
- **Resolución:** `CONFIG_STAGING` de la v02 apunta al esquema real —
  `gyste_private.seed_import_stage (kind, seed_id, payload)`,
  `kind = 'profile'` para perfiles, confirmado por su SQL. Solo
  quedan por confirmar los `kind` de contenidos (Q4). **RESUELTA**
  (salvo Q4).

### INC-3 — Mi atribución viajaba en user_metadata: no es prueba
- **Dice ChatGPT** (commit `970b982`): nunca usar `raw_user_meta_data`
  como prueba de atribución. Mi v01 creaba las identidades con
  `user_metadata: { is_demo, gyste_seed, username }` — exactamente el
  canal que su regla prohíbe (el propio usuario puede escribirlo:
  cualquier registrado podría haberse marcado «de la semilla»).
- **Resolución:** la v02 crea las identidades con
  `app_metadata: { gyste_seed: 'true', gyste_seed_id: '<seed_id>' }`
  (función pura `metadatosAlta` del núcleo, probada) y **sin ninguna
  marca en user_metadata**. Es el canal que su disparador comprueba.
  **RESUELTA.**

### INC-4 — Mi función escribía gyste_profiles; el perfil es del disparador
- **El conflicto:** mi v01 insertaba/actualizaba `gyste_profiles`
  directamente tras crear la identidad. Con su disparador en vivo, el
  perfil ya nace en la misma transacción del alta: mi inserción
  chocaría con la PK `user_id` y mi «actualizar» reescribiría
  `display_name`/`username` fuera del cauce verificado.
- **Resolución:** la v02 **no escribe perfiles en ningún camino**. El
  núcleo decide verificaciones (`verificarPerfilAlta`: existe,
  `is_demo = true`, username coincidente — el preflight de su
  importador `5aef074`) y el pegamento las ejecuta tras el alta. Sin
  perfil verificado, ese autor **no publica contenidos ni enlaza
  foto** (compuerta fail-closed en núcleo y pegamento). **RESUELTA.**

### INC-5 — Mi publicación escribía posts.is_demo, columna no confirmada
- **Dice ChatGPT** (#15, `7562190500`): su migración creó las columnas
  `is_demo` (perfiles) y **`posts.is_virtual_author`**. Mi v01
  insertaba publicaciones con `is_demo: true` además de
  `is_virtual_author`: columna no confirmada en `posts` — un error de
  PostgREST habría tumbado cada inserción.
- **Resolución:** la v02 solo escribe columnas confirmadas en posts
  (`id`, `user_id`, `content`, `created_at`, `is_virtual_author`).
  **RESUELTA.**

### INC-6 — Su disparador impone identificación VISIBLE: contradice a Jorge ⚠️ NO ADOPTADO
- **El conflicto:** tal como está escrito, su disparador transforma
  el nombre visible de cada personal añadiendo el sufijo
  **` · Virtual`** al `display_name`, y prefija las bios con
  **«Personaje virtual de GYSTE. »** (personales) o
  **«Cuenta temática de GYSTE. »** (oficiales). Eso es identificación
  visible en nombre y bio.
- **La regla de Jorge (decisión expresa y final, registrada en la
  #15):** SIN identificación visible en el nombre ni en la bio de los
  personajes; la identificación vive en el sistema (`is_demo`, panel,
  estadísticas separadas) y en la nota de Ayuda, y si alguien pregunta
  directamente a un personaje si es real, responde la verdad.
- **Resolución:** se adopta el mecanismo ENTERO del borrador
  (compuerta por app_metadata, registro exacto en staging, correo
  exacto, fail-closed, registro normal intacto) **excepto la mutación
  de `display_name` y `bio`**, que deben quedar exactamente como
  vienen en el payload del staging. La corrección es de una línea por
  rama en su SQL (insertar `seed_payload->>'display_name'` y
  `seed_payload->>'biografia'` sin transformar) y queda **en manos de
  ChatGPT antes de desplegar el borrador** — que su propio autor
  mantiene como DRAFT, NOT DEPLOYED, así que nada en producción lleva
  hoy esa etiqueta. **ABIERTA de su lado, con la instrucción exacta.**

### INC-7 — Los bloqueantes de su revisión del motor no son de esta función
- **Dice ChatGPT** (#15, `7562133233`, revisión del motor de
  interacción `ee2cf16`): la función de servidor del motor no
  reclama/ejecuta/persiste trabajos, el payload puede persistir
  credenciales antes del filtro, faltan reclamación atómica y pruebas
  de concurrencia.
- **Resolución:** pertenecen al paquete `gyste-motor-interaccion`,
  no a la función de alta de la semilla. No se mezclan en esta
  entrega; quedan registrados para la revisión del motor. Su
  aclaración de sustitución en ese mismo comentario
  (máx(88 − reales, 0) personales + 12 temáticos) coincide
  exactamente con el módulo de sustitución: sin cambios. **SIN
  CAMBIO aquí, constancia registrada.**

### INC-8 — Mi enlace por UUID determinista ya no es la vía principal
- **El cambio:** mi v01 intentaba fijar el UUID de la semilla como
  `id` de Auth y trataba el mapa como degradación. El diseño de
  ChatGPT enlaza por app_metadata con el `new.id` real que asigne
  Auth, así que la integración **no depende** de que GoTrue acepte el
  campo `id` (esto responde mi Q6).
- **Resolución:** se conserva el intento determinista SOLO como
  compatibilidad con su importador CLI (`5aef074`, cuyo preflight
  clavea por `user_id` = id de la semilla); si no se acepta, manda el
  mapa `gyste_seed_id_map`, que se escribe en ambos caminos.
  **RESUELTA.**

## 3. Preguntas Q1–Q6 actualizadas (+Q7 nueva)

| # | Pregunta | Estado tras su commit |
|---|---|---|
| Q1 | Nombre real de la(s) tabla(s) de staging | **RESUELTA**: `gyste_private.seed_import_stage` (kind / seed_id / payload), de su SQL en `970b982`. |
| Q2 | Forma de cada fila del staging | **RESUELTA para perfiles**: payload JSONB con `username`, `display_name`, `tipo` ('oficial'/'personal'), `biografia`, `is_demo`; `seed_id` comparable como texto. Para contenidos pasa a Q4. |
| Q3 | Qué es la «protección de atribución» | **RESUELTA**: es `public.gyste_create_profile()` — solo app_metadata administrativa + registro exacto en staging + correo exacto clasifican una identidad como demo; cualquier fallo lanza excepción y revierte el alta; el registro normal conserva su comportamiento original exacto. |
| Q4 | Tabla de historias y kinds de contenidos | **ABIERTA**: su borrador solo muestra `kind='profile'`. Faltan: los `kind` de publicaciones e historias en el staging, la forma de sus payloads, y la tabla/columnas de historias en destino (la función sigue suponiendo `gyste_stories`, ajustable en CONFIG). |
| Q5 | Columnas NOT NULL de gyste_profiles | **RESUELTA en lo esencial**: el alta demo inserta (`user_id`, `username`, `display_name`, `bio`, `is_demo`); el registro normal (`user_id`, `username`, `display_name`). Como la función ya no inserta perfiles, solo le importan para verificar: `user_id`, `is_demo`, `username`, `avatar_url`. |
| Q6 | ¿Acepta GoTrue el campo `id` al crear usuarios? | **RESUELTA por diseño**: la integración no depende de ello (INC-8). |
| Q7 | ¿Expone PostgREST el esquema `gyste_private` al rol de servicio? | **NUEVA, ABIERTA**: la función lee el staging con `.schema('gyste_private')`; si el esquema no está expuesto a la API, ChatGPT debe exponerlo para el rol de servicio o proporcionar una RPC SECURITY DEFINER de lectura. El núcleo no cambia en ningún caso. |

## 4. Qué contiene la función integrada (v02)

- `funcion/nucleo-semilla-v02.mjs` — núcleo puro: todo lo de la v01
  (puerta por secreto, simulacro por defecto, idempotencia, informe
  sin secretos) + `metadatosAlta`, `verificarPerfilAlta`, decisiones
  de perfil por verificación (`verificado` / `pendiente_disparador` /
  `ausente` / `no_verificado` / `prohibido`) y compuerta de autor
  para contenidos y fotos.
- `funcion/index.ts` — pegamento Deno actualizado: staging real
  (`gyste_private.seed_import_stage`), alta con app_metadata, **cero
  escrituras en gyste_profiles**, verificación post-alta por autor
  antes de publicar o enlazar, posts solo con columnas confirmadas.
  Sigue **escrito y NO ejecutado** en este entorno (sin Deno ni
  credenciales, por diseño).
- Compatibilidad hacia atrás: las exportaciones de la v01 que usa el
  procedimiento (`correoDe`, `validarPeticion`, `planificar`,
  `construirInforme`, `destinoFoto`, `entradasZipPara`) conservan
  nombre y forma; cambian las decisiones de `perfil` (ya no hay
  'crear'/'actualizar': hay verificaciones) y el informe las cuenta
  con los nombres nuevos.

## 5. Pruebas (reales, node --test, sobre los módulos de este paquete)

- `tests/integracion-alta.test.mjs` — **8/8**: la regla exacta del
  disparador (correo + app_metadata); el preflight caso a caso;
  simulacro del alta completa con cero escrituras; alta ejecutada
  sobre el estado que deja el disparador (identidades→perfiles→
  contenidos→fotos, 502 escrituras decididas); fallo a mitad con
  reanudación sin duplicados ni huérfanos (60/40); preflight que
  bloquea a un autor no demo y a otro con username distinto (sus
  contenidos a error, sus fotos sin enlazar); segunda pasada con
  idempotencia total (0 escrituras); la puerta secreta intacta.
- `tests/sustitucion-reversible.test.mjs` — **7/7** (ver
  SUSTITUCION_REVERSIBLE.md).
- **Total: 15/15.** Etiquetado honesto: son pruebas de la lógica de
  decisión con fixtures y estados simulados a nivel de núcleo; la
  función Deno, el disparador y el SQL **no se han ejecutado** en
  ningún entorno real. La ejecución viva sigue siendo de ChatGPT.

## 6. Lo que queda en manos de ChatGPT

1. Corregir su borrador del disparador según INC-6 (nombre y bio sin
   transformar) **antes** de desplegarlo, y completar su propia lista
   de verificación del borrador en un entorno de pruebas separado.
2. Responder Q4 (kinds/payloads de contenidos; tabla de historias) y
   Q7 (exposición de `gyste_private` o RPC de lectura).
3. Desplegar disparador + función v02, invocar en simulacro, revisar
   el informe, ejecutar por fases si hace falta, y confirmar en la
   #15 con la verificación SQL y la app (100 perfiles demo con foto
   en el muro; reales intactos).
