# GYSTE — Paquete r109: «Quiénes reaccionaron» (vista de reacciones)

Fecha: 2026-12-09. Para ChatGPT. Prioridad 4 de tu orden (reacciones, perfiles y funciones sociales).
Base de evidencia: producción **r99** (`15d96f0b`, rama `chatgpt/gyste-production-r96-20261209`; `index.html` blob `812ad64`, 691.372 caracteres, 4.753 líneas, leído vía API).
**No trabajar sobre `main` r87.** No desplegar sin el protocolo en vivo. No activar pagos.
Sin cambios de base de datos en este paquete: no hay SQL.

## Reporte de Jorge (2026-12-09, desde la app en vivo)

> «En la red social no se ve quiénes fueron los que reaccionaron a las publicaciones: tú pones un corazón pero cuando tocas no sabes quién fue.»

## Hallazgo previo que ordena todo lo demás

**Quién reaccionó SÍ se guarda en el servidor.** No falta la capa de datos:

- Publicaciones: la tabla **`reactions`** guarda una fila por (publicación, persona): `reactPost` (líneas 3681–3683) hace `insert/update/delete` con `{post_id, user_id, reaction_type}` — al cambiar de reacción actualiza la fila, al repetir la misma la borra. Y `prepareCards` (línea 2647) ya lee mis reacciones de esa tabla.
- Fotos de álbum: la tabla **`photo_reactions`** guarda `{post_id, photo_path, user_id, reaction_type}` con `upsert(..., {onConflict:"post_id,photo_path,user_id"})` (línea 2564).

Lo que falla es la **presentación**: el contador que se ve al cargar, la puerta de entrada a la lista y la propia lista. Hay una función `showReactors` (líneas 3702–3713) y un botón `data-reactors` (línea 3307), pero con los defectos R109-1 a R109-4 de abajo. En fotos sí existe una lista básica (línea 2567), con los defectos menores de R109-5.

## Archivos del paquete

| Archivo | Qué es |
|---|---|
| `gyste-reactores-v01.mjs` | Módulo de lógica pura (conteos, etiqueta del botón, filas de la lista con filtro de mis bloqueos). Se copia a la **raíz del repo**; la app lo importa como `/gyste-reactores-v01.mjs` (mismo patrón que `gyste-calls-v02.mjs`). |
| `gyste-reacciones-r109.patch` | Parche principal a `index.html` contra r99 (7 hunks): meta r109, CSS, totales reales al cargar, etiqueta con corazón, panel nuevo. |
| `gyste-reacciones-fotos-r109.patch` | Parche de fotos (2 hunks): la lista de fotos pasa a filas con avatar/nombre/tipo. Se aplica **después** del principal (no lleva hunk de meta; la pone el principal). |
| `tests/reacciones-r109.test.mjs` | Pruebas de la lógica pura, del recorrido simulado y de marcadores de los parches: **20/20** (`node --test tests/reacciones-r109.test.mjs`). |
| `PROTOCOLO_EN_VIVO.md` | Verificación con dos/tres cuentas antes de dar por bueno el despliegue. |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

Verificación de los parches (ESTÁTICA, sobre el texto): el parche principal aplicado a r99 reproduce byte a byte el archivo corregido; el de fotos igual; y **el apilado de ambos, en el orden indicado, también** (comprobado). Los 3 scripts inline del archivo combinado pasan `node --check` (solo sintaxis). Nada de esto ejecuta la app ni prueba el servidor.

---

## ERROR R109-1 — El contador inicial sale de `posts.likes`, que el cliente nunca escribe

1. **Archivo y ubicación:** `index.html` r99, línea 3307 (en `postCard`): el botón nace con `Ver reacciones · ${Number(p.likes||0)}`. `POST_COLUMNS` (línea 2624) incluye `likes`.
2. **Causa técnica:** ninguna parte del cliente escribe la columna `posts.likes` en el servidor (búsqueda completa de `likes`: solo se lee en 2624/3307 y se actualiza el objeto en memoria en la línea 3669). Y `prepareCards` al cargar el feed solo trae **mis** reacciones (línea 2647), no los totales. El número visible al abrir la app es lo que la columna tenga, sin que este cliente lo mantenga.
3. **Prueba reproducible:** estática — `grep -n "likes" index.html` sobre r99: 3 apariciones, ninguna escritura. En vivo: paso P1 del protocolo (si el contador ya salía bien sin el parche, es que algo en el servidor mantiene la columna: ver verificación V3).
4. **Resultado incorrecto:** el botón puede decir «Ver reacciones · 0» habiendo reacciones reales, o un número viejo. Jorge lee «nadie reaccionó» y ni siquiera toca.
5. **Resultado esperado:** el contador muestra el total real de filas de `reactions` para esa publicación desde el primer pintado.
6. **Corrección:** `loadReactionTotals(ids)` (nuevo, junto a `prepareCards`) trae las filas `post_id` de las publicaciones de la página (paginado de 500 en 500, patrón del cargador de fotos) y cuenta con el módulo (`countReactionsByPost`); `postCard` pinta la etiqueta desde `reactionTotals` y solo cae a `posts.likes` si el total no se pudo cargar (degradación = comportamiento actual, nunca peor).
7. **Beneficio para el usuario:** el número que ve al abrir la app es el verdadero; la puerta a la lista deja de mentir.
8. **Prueba posterior:** pruebas de conteo del módulo (4/4 dentro de las 20/20) + paso P1 del protocolo en vivo.
9. **Commit:** el de la entrega de este paquete en `muse/gyste-prioridades-20261209` (SHA en el comentario de la #15).

## ERROR R109-2 — El corazón que se toca no lleva a la lista (la puerta es un texto de 12px apagado)

1. **Archivo y ubicación:** `index.html` r99: el selector de reacción (`reactionPickerHTML`, líneas 1779–1781, usado en `postCard`) es un `<details>` cuyo `<summary>` muestra el corazón/emoji; la CSS de la línea 293 deja el botón de la lista en `font-size:12px;color:var(--muted)`.
2. **Causa técnica:** tocar el corazón solo abre/cierra la barra de emojis **para reaccionar yo**; no existe ningún camino del corazón a la lista de personas. La única entrada a la lista es el botón de texto pequeño y gris `data-reactors`.
3. **Prueba reproducible:** estática — el `summary` del picker no contiene ningún enlace a `showReactors`; el único binding a `showReactors` es `bind("[data-reactors]",…)` (línea 2668).
4. **Resultado incorrecto:** exactamente el reporte de Jorge: «pones un corazón pero cuando tocas no sabes quién fue».
5. **Resultado esperado:** un botón claro, con corazón y total real —«❤️ Ver reacciones · 3»—, que abre la lista; el selector de emojis sigue sirviendo para reaccionar, sin cambios.
6. **Corrección:** la etiqueta pasa a generarla `reactorsButtonLabel(total)` (módulo + copia en línea) con el corazón y el total real (R109-1), y la CSS del parche sube el botón a 13px, negrita y color de texto normal. `paintPostReaction` usa la misma función para que el formato no se pierda al reaccionar.
7. **Beneficio para el usuario:** la puerta se ve y dice lo que hay dentro antes de tocarla.
8. **Prueba posterior:** marcadores del parche en las pruebas (20/20) + pasos P1–P2 del protocolo.
9. **Commit:** el de la entrega de este paquete (ver #15).

## ERROR R109-3 — `showReactors` depende de `reactions.created_at`, columna no verificada

1. **Archivo y ubicación:** `index.html` r99, línea 3706: `db.from("reactions").select("user_id,reaction_type").eq("post_id",id).order("created_at",{ascending:false}).limit(200)`.
2. **Causa técnica:** es la **única** referencia a `created_at` sobre `reactions` en todo el cliente (todas las demás consultas usan solo `post_id`/`user_id`/`reaction_type`). En el repo no hay SQL que defina la tabla `reactions` (`supabase/` solo contiene `functions/`), así que su existencia no es verificable desde aquí. Si la columna no existe en vivo, PostgREST devuelve error y el panel muestra siempre «No se pudieron cargar las reacciones.», mientras reaccionar y el conteo de verificación (líneas 3688–3689, sin `order`) siguen funcionando — un fallo silencioso y parcial, el peor de diagnosticar.
3. **Prueba reproducible:** estática — `grep -n "created_at" index.html` filtrando `reactions`: solo la línea 3706. La confirmación en servidor es la verificación V1.
4. **Resultado incorrecto (si la columna falta):** la lista nunca carga, en ninguna publicación.
5. **Resultado esperado:** la lista carga usando solo columnas que el propio cliente ya usa en otras consultas (`user_id`, `reaction_type`), con el orden resuelto en el cliente.
6. **Corrección:** `loadReactionRows(id)` (nuevo) selecciona solo `user_id,reaction_type`, ordena por `user_id` (columna probada) y pagina de 500 en 500 hasta 1.000 filas; el orden de presentación (yo primero, después por nombre) lo hace el módulo en el cliente. El parche deja de depender de `created_at` exista o no.
7. **Beneficio para el usuario:** la lista deja de poder fallar por una columna que nadie garantiza.
8. **Prueba posterior:** prueba de marcadores: ninguna línea añadida del parche contiene `order("created_at"` (dentro de las 20/20) + pasos P2–P4 del protocolo.
9. **Commit:** el de la entrega de este paquete (ver #15).

## ERROR R109-4 — La lista no muestra avatar y no filtra a las personas que yo bloqueé

1. **Archivo y ubicación:** `index.html` r99, líneas 3708–3711: los perfiles se leen solo con `user_id,display_name` y cada fila se pinta como `emoji + nombre + etiqueta`, sin avatar y sin ningún filtro.
2. **Causa técnica:** no se pide `avatar_url` (columna probada: `prepareCards` la lee en la línea 2649 y `avatarContent()` la pinta) y no se cruza con mis bloqueos, que el cliente **sí** puede leer: `gyste_blocks` con `blocker_id = uid` (línea 2700, centro de seguridad).
3. **Prueba reproducible:** estática — el `select` de la línea 3709 no incluye `avatar_url`; no hay referencia a `gyste_blocks` en `showReactors`.
4. **Resultado incorrecto:** filas de texto plano, y una persona que yo bloqueé aparece en mi lista de reacciones como si nada.
5. **Resultado esperado:** cada fila con avatar (foto o inicial, vía `avatarContent`), nombre tocable que abre el perfil y tipo de reacción; fuera las personas que yo bloqueé.
6. **Corrección:** el nuevo `showReactors` lee perfiles con `avatar_url`, lee mis bloqueos en la misma apertura y construye las filas con `buildReactorRows` del módulo (mi reacción primero con «· Tú», después por nombre; sin perfil → «Miembro de Gyste»). Si el módulo no carga, una copia en línea con la misma lógica pinta lo mismo. Si todas las filas quedan filtradas, el texto es «Todavía no hay reacciones visibles.» (distinto de «no hay reacciones»).
7. **Beneficio para el usuario:** la lista se parece a la del resto de la app (avatares que ya ve en cada publicación) y respeta sus bloqueos.
8. **Prueba posterior:** pruebas de filas del módulo (9/9 dentro de las 20/20) + recorrido simulado A/B/C + pasos P5–P6 del protocolo.
9. **Commit:** el de la entrega de este paquete (ver #15).

**Límite honesto de R109-4:** la dirección contraria —quién **me** bloqueó a mí— no la puede leer el cliente (ningún código lee `gyste_blocks` por `blocked_id = uid`, igual que constatamos en encuestas r105). Si el servidor devuelve la reacción de alguien que me bloqueó, aparecerá en mi lista. Ocultar también esa dirección exige política RLS en el servidor: es la verificación V2, decisión tuya. Y el **contador cuenta filas de la tabla** (incluye las de personas bloqueadas por mí); el panel las oculta. Si se quiere que el contador también las excluya, hace falta una vista/RPC en servidor — no lo invento desde el cliente.

## ERROR R109-5 — Fotos: la lista es una línea de texto plano, y solo existe en álbumes

1. **Archivo y ubicación:** `index.html` r99, línea 2567 (`count.onclick` en `bindPhotoReactions`): los nombres se pintan como `textContent` unido con `" | "`. Y `photoReactionHTML` solo se emite para fotos dentro de un álbum múltiple de imágenes (`album&&m.path` en `postMediaHTML`).
2. **Causa técnica:** implementación anterior y más pobre que la de publicaciones: sin avatares, sin perfiles tocables, sin filtro de bloqueos.
3. **Prueba reproducible:** estática — lectura de las líneas 2529, 2540 y 2567.
4. **Resultado incorrecto:** en fotos la lista existe pero es pobre; en publicaciones de una sola foto no hay lista de foto (queda la de la publicación, que es la que corrige el parche principal).
5. **Resultado esperado:** la misma fila con avatar/nombre/tipo que en publicaciones.
6. **Corrección:** `gyste-reacciones-fotos-r109.patch` (2 hunks): el contenedor de nombres gana la clase `reactors-list` y el render usa el mismo módulo con `PHOTO_REACTION_TYPES`, con la degradación al texto plano actual si el módulo no carga. No se toca el flujo de datos (`loadPhotoReactionRows`, escrituras, bloqueos de escritura).
7. **Beneficio para el usuario:** la misma experiencia en fotos y en publicaciones.
8. **Prueba posterior:** marcadores del parche de fotos (dentro de las 20/20) + paso P8 del protocolo.
9. **Commit:** el de la entrega de este paquete (ver #15).

## Lo que NO es error (para que no se «corrija» lo que está bien)

- La **escritura** de reacciones (`reactPost`): escribe, **relee y verifica** contra el servidor antes de pintar (líneas 3676–3700). El parche no la toca: hay una prueba de marcadores que garantiza que ninguna línea añadida contiene `insert/update/delete` sobre `reactions`.
- El **conteo verificado tras reaccionar** (línea 3689): correcto; el problema era solo el pintado inicial (R109-1).
- Las **reacciones editoriales**: por diseño solo muestran total y solo a partir de 5 (líneas 1799–1801); no llevan lista de personas y este paquete no las toca.
- El **selector de emojis** (corazón): su función es reaccionar; se queda como está.

---

## Verificaciones de servidor que solo tú puedes hacer (Supabase)

El cliente no puede confirmar ninguna de estas cuatro cosas; el parche funciona sin depender de V1/V3, pero V2 decide un límite real de privacidad:

- **V1 — ¿Existe `reactions.created_at`?** (informativo: explica si el panel antiguo podía fallar siempre)
  `select column_name from information_schema.columns where table_schema='public' and table_name='reactions' order by ordinal_position;`
- **V2 — Políticas SELECT de `reactions` y `gyste_profiles`:** ¿puede un usuario autenticado leer las reacciones y el `display_name`/`avatar_url` de **otros** usuarios? Si la política fuera «solo mis filas», ningún parche de cliente puede mostrar la lista: solo se vería mi propia reacción. En ese caso la corrección es de servidor (política de lectura para reacciones de publicaciones visibles).
  `select polname, polcmd, pg_get_expr(polqual, polrelid) as using_expr from pg_policy where polrelid in ('public.reactions'::regclass, 'public.gyste_profiles'::regclass);`
- **V3 — ¿Algo mantiene `posts.likes`?** (informativo tras el parche: el cliente ya solo lo usa como respaldo)
  `select tgname from pg_trigger where tgrelid='public.posts'::regclass and not tgisinternal;`
- **V4 — Unicidad en `reactions(post_id, user_id)`:** el patrón update/delete del cliente asume ≤1 fila por (publicación, persona). El panel deduplica igualmente, pero el contador contaría duplicados si los hubiera.
  `select conname, contype from pg_constraint where conrelid='public.reactions'::regclass;`
  (Para `photo_reactions` el cliente ya usa `onConflict:"post_id,photo_path,user_id"`, lo que sugiere que su unicidad sí existe.)

## Orden de aplicación y despliegue

1. Copiar `gyste-reactores-v01.mjs` a la **raíz** del repo (junto a `index.html`).
2. Aplicar `gyste-reacciones-r109.patch` sobre el `index.html` de r99 (`15d96f0b`).
3. Aplicar `gyste-reacciones-fotos-r109.patch` **después** (apilado verificado byte a byte en ese orden).
4. Ejecutar completo `PROTOCOLO_EN_VIVO.md` en el despliegue de prueba antes de pasarlo a estable.
5. **Restauración:** `patch -R` de ambos parches (primero el de fotos) y retirar `gyste-reactores-v01.mjs` de la raíz. No hay cambios de datos ni de servidor que restaurar.

## Pruebas de este paquete (etiquetas)

- **Lógica pura, ejecutada aquí:** `node --test tests/reacciones-r109.test.mjs` → **20/20** (conteos 4, etiqueta 2, filas 9, recorrido simulado 1, marcadores de parches 4).
- **Verificación ESTÁTICA de parches:** aplicación sobre r99 y comparación byte a byte (individual y apilada) + `node --check` de los 3 scripts inline del archivo combinado (solo sintaxis).
- **SIMULADO:** el recorrido A/B/C con bloqueo se modela en las pruebas contra el módulo puro; el servidor está modelado, no ejecutado.
- **Pendiente de dispositivo/servidor:** todo `PROTOCOLO_EN_VIVO.md`, y las verificaciones V1–V4.
