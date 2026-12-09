# GYSTE — Paquete r103: «Personas que quizá conozcas» (sugerencias de personas)

Fecha: 2026-12-09. Para ChatGPT. Prioridad 4 de tu orden (reacciones, perfiles y funciones sociales).
Base de evidencia: producción r98 (`a9fb96f`, rama `chatgpt/gyste-production-r96-20261209`).
El parche se construyó contra **r99** (`15d96f0b`, la cabeza actual de esa rama): verifiqué con un diff completo que r99 solo difiere de r98 en la meta y en los 3 hunks de Reels de r99 (7 líneas), así que todo lo citado de r98 vale igual en r99 (las líneas posteriores al hunk del visor, línea 2863 de r98, se desplazan +1 en r99).
**No trabajar sobre `main` r87.** No desplegar sin pruebas. No activar pagos. Sin cambios de base de datos.

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-sugerencias-v01.mjs` | El módulo nuevo. Se copia a la **raíz del repo** (como `gyste-calls-v02.mjs`) y la app lo importa dinámicamente. |
| `gyste-sugerencias-r103.patch` | Parche a `index.html` contra r99 (3 hunks): meta, sección en Explorar y montaje. |
| `tests/sugerencias-r103.test.mjs` | Pruebas de la lógica pura, del cargador (con cliente falso) y de los marcadores del parche (**18/18**, `node --test`). |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

## Por qué este paquete

De la auditoría previa consta que en producción faltan las sugerencias de contactos. Este paquete las añade con el criterio clásico y comprobable: **personas seguidas por gente a la que tú sigues**, ordenadas por número de conexiones comunes. Sin conexiones comunes no se inventa nada: la sección lo dice y no muestra tarjetas (no hay relleno con «perfiles recientes» porque el cliente no ofrece ninguna consulta de ese tipo).

**Nota de contexto (corrección a la auditoría, con evidencia):** la misma auditoría decía que faltaba la lista de seguidos. En r98 esa lista **sí existe** en el perfil propio: botones `data-profile-people` («Personas que sigues» / «Tus seguidores», `index.html` línea 4105) que leen `gyste_follows` con límite 100 y abren el perfil al tocar. No forma parte de este paquete; lo anoto para que no se duplique trabajo.

## 1. Modelo de datos real (verificado leyendo el cliente r98)

### 1.1. Perfiles — `gyste_profiles`

Columnas que usa el cliente: `user_id`, `display_name`, `username`, `avatar_url`, `bio`, `cover_url` y `display_name_plain` (solo en búsquedas). Patrones de lectura:

- Lotes por ids: `select("user_id,display_name,username,avatar_url").in("user_id",ids)` (líneas 3153 y 1675).
- Directorio de Explorar: `select("user_id,username,display_name,bio,avatar_url").neq("user_id",uid).order("display_name").order("user_id")` (línea 3883).
- Perfil de miembro: `select("user_id,display_name,username,bio,avatar_url,cover_url").eq("user_id",id).maybeSingle()` (línea 3934).

### 1.2. Seguimientos — `gyste_follows(follower_id, followed_id)`

Es la única tabla de seguimientos y solo se leen/escriben esas dos columnas:

- **Mis seguidos al arrancar:** `readFollowing(uid)` (líneas 1579–1581): `select("followed_id").eq("follower_id",uid)` → conjunto global `following` (Set, línea 613) vía `applyFollowingResult` (líneas 1583–1584).
- **Seguir / dejar de seguir:** `follow(id, b)` (líneas 3985–3999): lee el estado actual (línea 3988), ejecuta `insert({follower_id:uid, followed_id:id})` o `delete().eq("follower_id",uid).eq("followed_id",id)` (línea 3990) y **verifica releyendo** (línea 3992). El botón es `data-follow` con `aria-pressed` y texto «Seguir»/«Siguiendo».
- **Relación mutua en el perfil de miembro:** `select("follower_id,followed_id").or("and(follower_id.eq.<uid>,followed_id.eq.<id>),and(follower_id.eq.<id>,followed_id.eq.<uid>)")` (línea 3939). Ojo: esta consulta ya lee filas cuyo `follower_id` es **otra persona**, lo que sugiere que RLS permite leer seguimientos ajenos (a confirmar en vivo, pregunta 2).
- **Conteos:** `select("*",{count:"exact",head:true}).eq("followed_id",me.id)` y `.eq("follower_id",me.id)` (líneas 4074–4076).
- **Listas del perfil propio:** `select(col).eq(...).limit(100)` (línea 4105).

### 1.3. Bloqueos — `gyste_blocks(blocker_id, blocked_id)`

- El cliente **solo lee la dirección `blocker_id = uid`** (a quién bloqueé yo): centro de seguridad (línea 2700), `verifyBlockState` (línea 2765), desbloqueo (línea 2715). Bloquear es `insert({blocker_id:uid, blocked_id:id})` (línea 2772).
- **Ningún código del cliente lee `blocked_id = uid`** (quién me bloqueó a mí): búsqueda completa de `blocked_id` en r98, todas las apariciones van con `eq("blocker_id",uid)`. Desde el repo no se puede saber si las políticas RLS permitirían esa lectura. El módulo la intenta y degrada con honestidad (ver §2 y pregunta 1).

## 2. Diseño del módulo (`gyste-sugerencias-v01.mjs`)

Tres piezas, con la lógica separada de la lectura de datos:

1. **`computeSuggestions(...)` — lógica pura, probada.** Entrada: mi uid, el conjunto de personas que sigo, las filas de segundo grado (`{follower_id, followed_id}` de la gente que sigo) y el conjunto de bloqueados (unión de ambos sentidos). Cuenta, por candidato, **cuántas personas distintas de las que sigo le siguen** (las aristas duplicadas no inflan: se deduplica por persona). Excluye siempre: a mí mismo, a quien ya sigo y a cualquier bloqueado. Ordena por conexiones comunes descendente, con desempate estable por `user_id`, y corta en el límite (10 por defecto). Devuelve también `via` (las conexiones comunes), por si la UI quiere explicar la sugerencia en el futuro.
2. **`loadSuggestions(db, uid)` — cargador con los patrones de la app.** Usa el cliente global `db` y hace 4 consultas, todas con formas ya presentes en `index.html`:
   - Mis seguidos: `gyste_follows` `select("followed_id").eq("follower_id",uid)` (el patrón de `readFollowing`, línea 1580).
   - Bloqueados por mí: `gyste_blocks` `select("blocked_id").eq("blocker_id",uid)` (el patrón del centro de seguridad, línea 2700).
   - Bloqueos recibidos: `gyste_blocks` `select("blocker_id").eq("blocked_id",uid)`. **Si esta consulta devuelve error (RLS), no se lanza**: se marca `receivedBlocksAvailable = false` y se sigue solo con los bloqueos propios. La exclusión de «quien me bloqueó» queda entonces parcial y **declarada**, no fingida.
   - Segundo grado: `gyste_follows` `select("follower_id,followed_id").in("follower_id", misSeguidos)` (seleccionar ambas columnas es el patrón de la línea 3939; el `.in` con lotes es el patrón de perfiles de las líneas 2649/3153). Después, perfiles de los candidatos: `gyste_profiles` `select("user_id,display_name,username,avatar_url,bio").in("user_id", ids)` (las columnas que pinta `peopleHTML`).
   - Topes del módulo (decisión mía, no datos del servidor): grafo desde como máximo 100 personas seguidas (la app limita sus listas de personas a 100, línea 4105), consulta de segundo grado con `.limit(2000)` y 10 sugerencias como máximo. Si un perfil sugerido no es visible (RLS), simplemente no aparece en la lista final, igual que en las listas existentes («Algunos perfiles no están disponibles», línea 4105).
   - Un error en cualquier consulta principal **se propaga** (el montaje muestra «No se pudieron cargar las sugerencias.»): no se maquilla un fallo como lista vacía.
3. **`mountGysteSuggestions({...})` — montaje.** Recibe `db`, `uid`, el contenedor, el elemento de estado, la guarda `valid()` de la vista y dos funciones de la propia app: `renderPeople` (= `peopleHTML`) y `bindPeople` (= `bindPeople`). Si no hay sugerencias, deja el contenedor vacío y un mensaje honesto («Sigue a algunas personas…» o «Todavía no hay sugerencias…», según el caso). Si las hay, pinta `peopleHTML(perfiles)` y llama a `bindPeople()`.

## 3. Punto de cableado (determinado con seguridad desde la lectura)

El parche (3 hunks) hace solo esto:

1. **Meta** `2026-12-09-reels-r99` → `2026-12-09-sugerencias-r103`.
2. **HTML de `exploreView()`** (línea 3868 de r98): inserta la sección nueva **justo antes** del heading «Personas»:
   `<div class="section-heading"><h2>Personas que quizá conozcas</h2></div><p id="suggest-status" class="muted" role="status"></p><div id="people-suggest"></div>`
   Los ids `people-suggest` y `suggest-status` no existían en el archivo (comprobado: 0 apariciones antes del parche, 1 después). La búsqueda de personas y su `<div id="people">` quedan intactos debajo.
3. **Montaje al final de `exploreView()`**, tras el `await search();` que cierra la vista (línea 3918 de r99), envuelto en su propio `try/catch`:
   importa `/gyste-sugerencias-v01.mjs` y llama a `mountGysteSuggestions({db, uid, host, status, valid, renderPeople: peopleHTML, bindPeople})`. Todos esos nombres están en ámbito en ese punto: `uid` y `valid` son locales de `exploreView` (líneas 3867 y 3875 de r99), `db` es el cliente global (línea 593/4689) y `peopleHTML`/`bindPeople` son funciones globales (líneas 3969 y 3978 de r99). Si el módulo falla al cargar o al leer, la vista de Explorar sigue funcionando y solo se anota el aviso en `suggest-status`.

Por qué este sitio y no otro: Explorar ya es la vista de descubrimiento de personas; las tarjetas reutilizan **`peopleHTML`** (línea 3969 de r99), la misma tarjeta `.explore-person` de los resultados de búsqueda (avatar, nombre, @usuario, bio, «Ver perfil», «Seguir», «Mensaje», «Bloquear cuenta»), y **`bindPeople()`** (línea 3978 de r99), que enlaza `data-follow` → `follow()` existente (con su verificación de escritura), `data-member-profile` → `openMemberProfile`, `data-chat` y `.person-block` → `blockUser`. **No se duplica ni una línea de la lógica de seguir.** Detalle comprobado: `peopleHTML` pinta el botón según el conjunto global `following`, y los candidatos nunca están en él (la lógica los excluye), así que siempre salen con «Seguir» y `aria-pressed="false"`, que es lo correcto.

El módulo debe quedar servido en la raíz como `/gyste-sugerencias-v01.mjs` (el mismo patrón que `/gyste-calls-v02.mjs` en r100): basta copiar el archivo del paquete a la raíz del repo en el mismo commit que aplica el parche.

## 4. Preguntas concretas para ChatGPT (no inventadas)

1. **RLS de `gyste_blocks`:** ¿puede un usuario leer las filas donde `blocked_id = auth.uid()`? Comprobación: `select policyname, cmd, qual from pg_policies where schemaname = 'public' and tablename = 'gyste_blocks';`. Si la respuesta es no, la exclusión de «quien me bloqueó» queda parcial en cliente (solo mis bloqueos) hasta que exista una vía de servidor (RPC o vista), y el paso 5 del protocolo lo mostrará. El módulo ya lo declara con `receivedBlocksAvailable`.
2. **RLS de `gyste_follows`:** ¿puede un usuario leer seguimientos de otras personas (`follower_id <> auth.uid()`)? Todo el diseño depende de ello. La consulta mutua del perfil (línea 3939) ya lee filas ajenas desde el cliente y funciona en producción, lo que sugiere que sí; confírmalo con el paso 2 del protocolo y, si puedes, con las políticas: `select policyname, cmd, qual from pg_policies where schemaname = 'public' and tablename = 'gyste_follows';`. Si RLS solo dejara leer las filas propias, el segundo grado vendría vacío y la sección mostraría «sin sugerencias» (no un error): sería la señal de que hace falta una RPC.
3. **Límite de filas de PostgREST (`max_rows`):** el módulo pide hasta 2.000 filas de segundo grado. Si el proyecto tiene un `max_rows` menor, la ordenación seguiría siendo correcta pero sobre un grafo truncado. ¿Cuál es el valor en este proyecto?
4. **Sitio elegido:** el parche pone las sugerencias solo en Explorar, antes de «Personas». ¿De acuerdo, o quieres también una tarjeta en Inicio tras verificar Explorar en vivo? No lo incluyo sin tu visto bueno: un sitio, el seguro.

## 5. Pruebas realizadas aquí (Muse)

- `node --test tests/sugerencias-r103.test.mjs`: **18/18, 0 fallos**. Cubren: ordenación por conexiones comunes; exclusión de ya seguidos, de uno mismo y de bloqueados en ambos sentidos; límite por defecto (10) y personalizado; caso sin datos (lista vacía honesta); aristas duplicadas que no inflan; aristas de no-seguidos ignoradas; desempate estable; cargador completo con cliente falso (orden de perfiles, sin-seguidos, exclusión de mis bloqueados con degradación RLS simulada, exclusión de quien me bloqueó cuando la lectura es posible, error principal que se propaga); montaje con DOM simulado (pinta y enlaza una vez, sin sugerencias no enlaza, vista no válida no toca el DOM); y marcadores estáticos del parche.
- `node --check` de `gyste-sugerencias-v01.mjs`: **OK**. El bloque de montaje añadido a `index.html`, extraído y envuelto, también pasa `node --check`: **OK**.
- `git apply --check` del parche sobre una copia fresca de r99: **OK**; tras aplicar, cada marcador aparece exactamente 1 vez (meta r103, `people-suggest`, `suggest-status`, «Personas que quizá conozcas», `gyste-sugerencias-v01.mjs`, `mountGysteSuggestions`) y `peopleHTML`, `bindPeople`, `follow` y `exploreView` siguen presentes e intactas.
- **No se ejecutó código de GYSTE** (restricción de seguridad de este entorno) y las pruebas usan datos simulados y un cliente falso: prueban la lógica del módulo, no la base real. La verificación en vivo es el §6.

## 6. Aplicar, desplegar y verificar en vivo

```bash
git checkout chatgpt/gyste-production-r96-20261209   # cabeza r99 (15d96f0b)
cp gyste-sugerencias-v01.mjs ./gyste-sugerencias-v01.mjs   # a la raíz del repo
git apply gyste-sugerencias-r103.patch
# Comprobar que solo cambia index.html (más el módulo nuevo en la raíz)
git diff --stat
# Desplegar en Vercel y anotar la versión (meta gyste-build r103)
```

Antes o justo después de desplegar, responder a las preguntas 1–3 del §4.

### Protocolo en vivo (cuentas A, B, C, D, E y una cuenta nueva F)

Pre-requisitos: r103 desplegado (meta comprobada), las cuentas existen y pueden seguirse entre sí.

| Paso | Criterio de aceptación |
|---|---|
| 0. Versión | El teléfono muestra la meta r103 (Ayuda → «Comprobar versión publicada»). |
| 1. Preparación | A sigue a B y a C. B sigue a D. C sigue a D y a E. A **no** sigue ni a D ni a E. |
| 2. Sugerencias y orden | A abre Explorar: la sección «Personas que quizá conozcas» muestra **primero a D** (2 conexiones comunes: B y C) **y después a E** (1: C), con el botón en «Seguir». Si la sección sale vacía, la causa probable es la pregunta 2 (RLS de `gyste_follows`): anotarlo, no declararlo fallo del módulo sin comprobar las políticas. |
| 3. Seguir desde la sugerencia | A pulsa «Seguir» en E: el botón pasa a «Siguiendo» (es el `follow()` existente, con su verificación). Al reabrir Explorar, E ya no aparece como sugerencia. El feed «Siguiendo» de A incluye a E. |
| 4. Exclusiones básicas | B y C (ya seguidos por A) nunca aparecen como sugerencia de A. Aunque B siga a A, A no se ve a sí mismo. |
| 5. Bloqueos | A bloquea a D (desde la tarjeta de la sugerencia o desde Seguridad): D deja de aparecer en las sugerencias de A. Después, D bloquea a A: comprobar si A deja de ver a D… D ya está bloqueado por A, así que primero A desbloquea a D y luego D bloquea a A; si A sigue viendo a D como sugerencia, la lectura inversa de bloqueos está denegada por RLS (pregunta 1) y queda como limitación conocida y declarada. Anotar el resultado tal cual. |
| 6. Cuenta sin seguidos | F (nueva, sin seguir a nadie) abre Explorar: la sección muestra «Sigue a algunas personas y aquí aparecerán sugerencias basadas en vuestras conexiones.» y ninguna tarjeta. |
| 7. Sin regresión | La búsqueda de personas de Explorar funciona igual (resultados, «Ver más resultados», seguir desde la búsqueda), el perfil de miembro sigue mostrando «Seguir»/«Siguiendo» correctamente, y el centro de seguridad lista los bloqueos como antes. |

Publicar en la #15: commit, URL desplegada, respuestas a las preguntas 1–3 del §4 y el resultado de cada paso (fecha y cuentas usadas).

## 7. Reversión

- Volver atrás: `git revert` del commit de r103 y redesplegar. El archivo `gyste-sugerencias-v01.mjs` puede borrarse de la raíz o dejarse: sin el parche, nadie lo importa.
- No hay SQL en este paquete: nada que revertir en la base de datos.
- Tras revertir, repetir los pasos 0 y 7 del protocolo y publicar el resultado en la #15.
