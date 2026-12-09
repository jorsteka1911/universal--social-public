# GYSTE — Paquete r101: persistencia de Reels (diagnóstico + adaptador)

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15. Prioridad 3 de tu
orden (persistencia y reproducción de Reels).
Base leída: producción r98 (`a9fb96f`, rama
`chatgpt/gyste-production-r96-20261209`).
**Nota de base:** la rama de producción ya avanzó a r99 (`15d96f0`,
«integrate Muse Reel download and library seek patch on r98»).
He comparado r98 y r99 completos: difieren SOLO en los 3 hunks de
r99 (meta, botón de descarga en el reproductor, ±10 s en el visor
vertical). Todo el código de publicación y lectura de Reels citado
aquí es **idéntico en r98 y r99**. **No trabajar sobre `main` r87.**

## Archivos

| Archivo | Qué es |
|---|---|
| `INSTRUCCIONES_CHATGPT.md` | Este archivo: diagnóstico, punto de integración, comprobaciones y protocolo en vivo. |
| `gyste-reels-upload-queue-v01.mjs` | El módulo v1.1 de persistencia (SIN CAMBIOS respecto a `gyste-fix-reels-persist/`). |
| `gyste-reels-outbox-adapter-v01.mjs` | **NUEVO.** Adaptador entre la interfaz `{load, save, remove}` del módulo y la bandeja real de la app («Archivos pendientes», IndexedDB). |
| `PROTOCOLO_DIAGNOSTICO.md` | Protocolo de diagnóstico en vivo del síntoma (SIN CAMBIOS respecto a `gyste-fix-reels-persist/`). |
| `tests/reels-upload-queue.test.mjs` | Pruebas del módulo v1.1 (18/18, con Storage/DB **simulados**). |
| `tests/reels-outbox-adapter.test.mjs` | Pruebas del adaptador (10/10, con las funciones `pending*` **simuladas** en memoria). |

**Este paquete NO trae parche sobre `index.html`.** El §2 explica por
qué: el cableado completo no se puede determinar con seguridad desde
la lectura, y el flujo actual ya implementa las garantías del
módulo. Aplicar un parche a ciegas aquí sería tocar código que
funciona sin evidencia de que esté roto.

## 1. Diagnóstico: qué hace hoy la publicación de Reels (leído en r98)

### 1.1. El camino de publicación, paso a paso

1. **Entrada de Reels:** `goReelCompose` (`index.html:2025`) reutiliza
   el compositor principal: pone `audience.value="public"`, acepta
   hasta 10 vídeos y los publica **uno a uno** con
   `publish({reelFile, batch:true})` en un bucle (`index.html:2048`).
   Cada vídeo es una publicación independiente.
2. **Identificador de la publicación:** `publish()` (`index.html:3537`)
   mantiene un borrador por elemento `#media`
   (`pendingPostTransfers`, WeakMap). El `postId` es
   `crypto.randomUUID()` (`index.html:3558`). El borrador SOLO se
   reutiliza si coinciden la firma (usuario, texto, espacio,
   audiencia, miembros, batch, modo) **y los mismos objetos File**:
   es decir, al reintentar EL MISMO intento, no al publicar otro Reel
   distinto. Tras un éxito, el borrador se borra
   (`pendingPostTransfers.delete(mediaInput)`).
3. **Ruta de Storage:** `uid + "/" + postId + "-" +
   crypto.randomUUID() + "." + ext` (`index.html:3582`): única por
   publicación y por archivo. Dos Reels nunca comparten ruta.
4. **La fila:** `{id: postId, content, user_id, audience, media_url,
   media_type, media_path}` (+ `space_id` si hay espacios)
   (`index.html:3588`). Columnas = `POST_COLUMNS` (`index.html:2624`):
   **sin `caption`**, como ya verificamos. `media_url`: URL pública si
   es público y un solo archivo; manifiesto `gyste-gallery-v1:`
   (`index.html:2481`) si hay varios archivos; `null` si es privado
   (la lectura usa `media_path` con URL firmada).
5. **Bucket por audiencia:** `audience === "public"` → `gyste-media`
   (`BUCKET`, `index.html:587`); cualquier otra → `gyste-private-media`
   (`PRIVATE_BUCKET`, `index.html:2460`). Lectura privada con URL
   firmada de **300 s** (`index.html:2295` y `2469`).
6. **Bandeja duradera (la autoridad):** el trabajo
   `{id: postId, uid, kind: "post", bucket, files, transfers, members,
   row, created}` (`index.html:3590`) se guarda en IndexedDB
   `gyste-pending-v1`, almacén `jobs` (keyPath `id`, índice `uid`),
   ANTES de subir nada, vía `processPending` (`index.html:3461`) y
   `pendingSave` (`index.html:3436`).
7. **Orden e idempotencia al procesar:** `runPending`
   (`index.html:3410`) PRIMERO confirma si la publicación ya existe
   en el servidor (`confirmPublishedPost`, `index.html:3533`: select
   por `id` y `user_id`). Si existe, no sube ni inserta nada: solo
   asegura la audiencia y retira el trabajo local. Si no existe, sube
   los archivos (tus reanudable con checkpoints por bytes
   confirmados, `gysteResumableTransfer` `index.html:3367`; con
   reintento por subida directa `upsert:false` verificando por
   listado y tamaño, `index.html:3485`), DESPUÉS inserta la fila y la
   vuelve a confirmar; si el insert falla, la confirmación decide.
8. **Inserción:** `insertGystePost` (`index.html:3520`): `insert`
   simple en `posts`. SOLO para audiencias `selected`/`except` usa el
   RPC `gyste_publish_with_audience_v1` (servidor; ver §1.4).

### 1.2. Superficie de borrado y sobrescritura revisada

Buscado en TODO `index.html` de r98:

| Qué se buscó | Resultado |
|---|---|
| `from("posts").delete` | **1 solo:** `deletePost` (`index.html:3646` en la función de `index.html:3636`): manual, con `confirm()`, filtrado por `id` **y** `user_id`, y después borra de Storage SOLO las rutas de ESA publicación (`index.html:3651`). |
| `from("posts").update` / `upsert` | **0.** No hay ninguna actualización ni upsert de `posts` en el cliente. Los `upsert` del archivo son de perfiles, reacciones, notas y presencia, no de publicaciones. |
| Borrados de Storage (`.remove(`) | Solo: historias (su propia ruta, `index.html:1684` y `1691`), `deletePost` (rutas propias) y reemplazo de foto de perfil (su ruta antigua, `index.html:4193`). Ninguno toca archivos de otra publicación. |
| Reutilización de IDs o rutas | No existe: `postId` y sufijo de ruta son `crypto.randomUUID()` nuevos por intento (ver §1.1, puntos 2–3). |
| Limpieza de la bandeja | `pendingRemove` solo retira el trabajo propio al confirmarse. `clearAccountPending` (`index.html:3440`, llamada en `index.html:1495`) borra solo copias LOCALES al cerrar/borrar la cuenta, nunca publicaciones del servidor. `discardOldChatVideos` solo descarta trabajos de chat, no de publicaciones. |

### 1.3. Cómo se leen los Reels (visibilidad ≠ borrado)

- `reelsView` (`index.html:2279`): select con `POST_COLUMNS`,
  `.or("media_type.like.video/%,media_url.like.gyste-gallery-v1:%")`,
  filtro `mine` → `eq("user_id", uid)`, `following` → `in(...)`,
  orden `created_at` desc + `id` desc, `.limit(reelLimit)` con
  `REEL_BATCH = 30` (`index.html:2277`) y botón «Cargar más Reels»
  (+30, hasta 900). La biblioteca de vídeos usa el mismo patrón con
  límite 60 (`index.html:2814`).
- Consecuencia: con MÁS de 30 publicaciones de vídeo más recientes,
  un Reel antiguo no sale en la primera página (hay que pulsar
  «Cargar más»), pero **sigue existiendo**. Eso es un límite de
  lista, no un borrado, y no explica que «el segundo Reel borre el
  primero» en una cuenta con pocos Reels.

### 1.4. Conclusión honesta del diagnóstico

**En el código cliente de r98/r99 NO he encontrado ninguna ruta por
la que publicar un segundo Reel borre, sobrescriba u oculte el
primero.** La publicación ya es: identificador único por intento,
ruta única por archivo, fila insertada solo tras la subida, con
confirmación previa anti-duplicados y bandeja duradera con
reanudación. Es, punto por punto, lo mismo que endurece el módulo
v1.1 (ver la tabla del §2.1).

Lo que **no se puede verificar desde el repositorio** (y por tanto
sigue abierto):

1. **El RPC `gyste_publish_with_audience_v1`**: su definición no está
   en el repo (en `docs/` no hay ningún SQL de `posts`: solo
   admin, métricas y llamadas). Solo se usa con audiencias
   `selected`/`except` — los Reels entran por defecto en `public`
   (insert simple) —, pero un usuario puede cambiar la audiencia
   antes de compartir. Si ese RPC hiciera un upsert o reutilizara
   IDs, sería invisible desde el cliente. **Compruébalo en Supabase.**
2. **Triggers o políticas RLS sobre `posts` en Supabase**: no están
   en el repo. Un trigger de «una sola publicación de vídeo por
   usuario» o una RLS de lectura restrictiva produciría exactamente
   este síntoma sin dejar rastro en el cliente.
3. **La versión desplegada cuando se observó el síntoma**: si era
   anterior a este código, el defecto puede ya no existir. El
   protocolo lo resuelve anotando la versión en cada paso.

**Por tanto: el diagnóstico en vivo de `PROTOCOLO_DIAGNOSTICO.md`
sigue siendo OBLIGATORIO antes de declarar corregido nada.** Si el
síntoma no se reproduce en vivo con r99, no hay nada que parchear en
el cliente; si se reproduce, la tabla de interpretación (§7 del
protocolo) dirá si el defecto está en la escritura, en Storage, en
la vista/RLS o en el RPC.

## 2. Punto de integración del módulo v1.1

### 2.1. La app ya implementa las garantías del módulo

| Garantía del módulo v1.1 | Equivalente ya en la app (r98) |
|---|---|
| Fila solo tras verificar el objeto en Storage | `runPending`: sube primero, inserta después y confirma (`index.html:3410-3425`); la subida directa de reserva verifica por listado + tamaño (`index.html:3485`) |
| ID único por publicación; ruta única | `crypto.randomUUID()` para `postId` y para el sufijo de ruta (`index.html:3558`, `3582`) |
| Idempotencia (republicar ≠ duplicar) | Confirmación previa por `id`+`user_id` en `runPending` y tras el insert (`index.html:3410`, `3533`) |
| Outbox duradero antes de subir; reanudación | IndexedDB `gyste-pending-v1` + tus reanudable con checkpoint de bytes (`index.html:3430-3436`, `3367`) — **mejor** que la subida simple del módulo para conexiones lentas |
| Bucket por audiencia; URL firmada privada | `index.html:3588` (fila), `587`/`2460` (buckets), `2295` (firmada 300 s) |

Sustituir el interior de `publish()`/`processPending()` por el
módulo sería reescribir código que funciona — audiencias con RPC,
espacios, manifiesto multiarchivo, comprobación guardián de medios,
modo «desacoplado» para seguir navegando mientras sube — y cambiar
el tus reanudable por la subida simple de supabase-js del módulo:
una **regresión** para las conexiones lentas de Cuba. Por eso este
paquete NO trae parche: el cableado completo no se puede determinar
con seguridad desde la lectura, y hacerlo a ciegas viola la norma de
no tocar lo que funciona sin evidencia.

### 2.2. El adaptador (lo que sí se entrega)

`gyste-reels-outbox-adapter-v01.mjs` conecta la interfaz
`{load, save, remove}` del módulo con la bandeja REAL de la app, sin
crear una segunda bandeja:

- `createAppOutbox({pendingGet, pendingList, pendingSave,
  pendingRemove, uid, attachFile})`: guarda las entradas de la cola
  como trabajos del MISMO almacén `jobs`, marcados con
  `reelQueue: true`. `load()` devuelve SOLO los trabajos marcados
  (los de la app los reanuda la app, no la cola). `save()` conserva
  `files`, `transfers`, `row`, `members` y `created` si el trabajo
  ya existía: nunca destruye un trabajo de la app.
- `createAppResolveFile({pendingGet})`: el `resolveFile(entry)` que
  espera `queue.resumePending()`; devuelve `job.files[0]` o `null`.
- **Límite declarado:** la interfaz de la cola no transporta el
  `File`; el almacén de la app sí lo guarda. Para reanudar tras
  cerrar la app, el cableado debe pasar el gancho
  `attachFile(entry) -> File` al crear el adaptador (en el primer
  `save` el File queda en `job.files[0]`). Sin `attachFile`, la
  reanudación tras reiniciar devuelve «archivo-no-disponible» (fallo
  limpio, sin inventar nada).

### 2.3. Qué debe comprobar ChatGPT antes de cablear (no inventado)

1. **Forma del trabajo:** que un trabajo guardado por el adaptador
   (con `reelQueue: true` y la forma de `jobFromEntry`) no rompe
   `paintPending`/`pendingView` («Archivos pendientes»): la vista
   lista TODOS los trabajos del usuario, incluidos los de la cola.
2. **Doble reanudación:** un trabajo de la cola aparece en «Archivos
   pendientes» y su botón «Reanudar» llama a `processPending` (flujo
   de la app), no a la cola. Decide UNA sola vía de reanudación por
   trabajo: o se excluyen los trabajos `reelQueue` de esa vista, o
   no se usa `resumePending` de la cola para ellos. No dejes las dos.
3. **`row` del adaptador:** para un trabajo nuevo sin `row` previa,
   el adaptador construye la fila con `media_url: null` y
   `media_type: null` (la cola los resuelve al publicar). Comprueba
   que ningún lector intermedio (vista de pendientes) falla con esos
   nulos, y que el `rowMapper` de la cola produce la fila real
   (`space_id` incluido si `spacesReady`).
4. **Audiencias `selected`/`except`:** la cola inserta con
   `db.insertPost` (insert simple vía `createSupabaseAdapters`); la
   app usa el RPC `gyste_publish_with_audience_v1` para esas
   audiencias. Si la cola va a publicar con audiencia no pública,
   hay que adaptar `insertPost` a `insertGystePost` o limitar la
   cola a `public`/`friends`/`only_me`. Y de paso: lee la definición
   del RPC en Supabase (§1.4, punto 1).
5. **Triggers/RLS de `posts`:** anota en la #15 si existe algún
   trigger sobre `posts` y qué políticas RLS de lectura/escritura
   aplican (§1.4, punto 2).

### 2.4. Cableado propuesto (propuesta a verificar, NO parche aplicado)

Solo si el diagnóstico en vivo (§3) encuentra un defecto que el
módulo sí cubre, o si decides usar la cola como vía alternativa de
publicación de Reels:

```js
import { createReelUploadQueue, createSupabaseAdapters } from './gyste-reels-upload-queue-v01.mjs';
import { createAppOutbox, createAppResolveFile } from './gyste-reels-outbox-adapter-v01.mjs';

const { storage, db } = createSupabaseAdapters(supabase);
const filesByKey = new Map(); // idempotencyKey -> File (en memoria)
const outbox = createAppOutbox({
  pendingGet, pendingList, pendingSave, pendingRemove, uid,
  attachFile: (entry) => filesByKey.get(entry.idempotencyKey) || null,
});
const queue = createReelUploadQueue({ storage, db, outbox, userId: uid });

// Al publicar desde el flujo de Reels (sustituye SOLO la llamada de
// subida+insert de ese Reel, no todo publish()):
const key = crypto.randomUUID();
filesByKey.set(key, videoFile);
const r = await queue.publish({ file: videoFile, content: text, audience, idempotencyKey: key });
filesByKey.delete(key);
if (!r.ok) { /* el intento queda en «Archivos pendientes» (mismo almacén);
                NO borrar nada; se reanuda con
                queue.resumePending({ resolveFile: createAppResolveFile({ pendingGet }) }) */ }
```

## 3. Verificación en vivo (dos cuentas) — obligatoria

**Fase A — Diagnóstico (antes de cablear nada).** Sigue
`PROTOCOLO_DIAGNOSTICO.md` pasos 0–2 con la versión r99 desplegada y
rellena su tabla de registro. Sin esta evidencia no se aplica
ninguna corrección.

**Fase B — Con lo que se decida cablear** (o con el flujo actual si
la Fase A no reproduce el síntoma, como regresión):

| Paso | Criterio de aceptación |
|---|---|
| 1. A publica el Reel 1 (público) | 1 fila en `posts` y 1 objeto en Storage; se ve y reproduce con A («Mis Reels») y con B («Todos») |
| 2. A publica el Reel 2 (público) | **2 filas y 2 objetos con rutas distintas**; AMBOS se ven y reproducen con A y con B |
| 3. A publica el Reel 3 (privado, «Solo yo» o amigos) | 3 filas; el Reel 3 está en `gyste-private-media`, A lo reproduce (URL firmada) y B NO lo ve |
| 4. Subida interrumpida | A empieza el Reel 4 y cierra la app (o corta la conexión) a mitad: el Reel 1 sigue intacto; el Reel 4 queda en «Archivos pendientes»; al reanudarlo se publica UNA sola vez y los Reels 1–3 no cambian |
| 5. Mismo vídeo dos veces | Publicar dos veces seguidas el mismo archivo: queda **una sola** publicación nueva (idempotencia), no dos ni cero |
| 6. Conexión lenta | Repetir los pasos 2 y 4 con datos lentos: ningún Reel anterior desaparece |

Publicar en la #15: fecha, cuentas, versión (meta `gyste-build`),
salidas SQL de la Fase A y resultado de cada paso de la Fase B. No
borrar ninguna publicación durante las pruebas.

## 4. Pruebas realizadas aquí (Muse)

- `node --check gyste-reels-outbox-adapter-v01.mjs`: **OK**.
- `node --test "tests/*.test.mjs"`: **28/28, 0 fallos**
  (18 del módulo v1.1 + 10 del adaptador). Ojo: en este entorno
  `node --test tests/` (directorio) falla por el lanzador de Node;
  usa la forma glob o un archivo cada vez.
- **Honestidad:** las 28 pruebas usan Storage, base de datos y
  funciones `pending*` **SIMULADOS** en memoria. Verifican la lógica
  del módulo y del adaptador (mapeos, idempotencia, no destrucción
  de trabajos), NO el comportamiento real contra Supabase ni contra
  IndexedDB. No hay parche, así que no hay `git apply --check` que
  hacer. No se ejecutó código de GYSTE (restricción de seguridad de
  este entorno): toda la lectura de `index.html` fue plana, vía API.

## 5. Fuera de alcance

- No se toca `publish()`, `processPending()`, el reproductor ni los
  parches r99/r100. No se fusiona nada en `main` desde aquí.
- No activar servicios de pago. No borrar cuentas, publicaciones ni
  archivos.
- La decisión de cablear la cola (y con qué alcance) es tuya tras la
  Fase A; si el síntoma no se reproduce, este paquete queda como red
  de seguridad documentada y no se integra nada.
