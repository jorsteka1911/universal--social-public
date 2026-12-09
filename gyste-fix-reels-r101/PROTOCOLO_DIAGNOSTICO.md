# GYSTE — Protocolo de diagnóstico: «el segundo Reel borra el primero»

Fecha: 2026-12-09 (actualizado con la auditoría de la base de
producción r98). Base auditada: `main` r87 (commit `3a739d9`) y
producción r98 (`a9fb96f`). Paquete: `gyste-fix-reels-persist/`.

## 1. Por qué hace falta este protocolo

En el código de `main` r87 **no existe ninguna ruta que borre una publicación
anterior al publicar una nueva**: cada Reel se publica con su propio
identificador (`crypto.randomUUID()`), su propia ruta de almacenamiento
(`<user_id>/<id-aleatorio>.ext`), una inserción simple (`insert`, sin `upsert`)
y el único borrado de publicaciones es manual y con confirmación. Por eso el
síntoma **no se puede corregir a ciegas**: hay que reproducirlo en vivo y
mirar la base de datos y el almacenamiento antes y después de cada paso.

Este protocolo no cambia nada ni borra nada. Solo **observa y anota**.
No se declara corregido nada sin haber reproducido el síntoma con esta
evidencia.

**Esquema verificado (2026-12-09):** la fila de `posts` usa `content`
(no `caption`), `audience`, `media_path`, `media_url`, `media_type` y
`space_id` cuando hay espacios. La publicación elige `gyste-media`
(público) solo si `audience === "public"`; en cualquier otro caso,
`gyste-private-media` (privado, URLs firmadas de 300 s). La app ya
tiene su propio sistema duradero de subidas pendientes (IndexedDB,
«Archivos pendientes», reanudación).

## 2. Antes de empezar

- Dos cuentas de prueba: **A** (la que publica) y **B** (la que solo mira).
- La versión desplegada en producción debe ser la misma en toda la prueba.
  Anotarla (meta `gyste-build` o Ayuda → «Comprobar versión publicada»).
- Acceso al panel de Supabase del proyecto `fmmsfyenevlordrupzdw`
  (SQL Editor y Storage). Solo lectura: no borrar filas ni objetos.
- Dos vídeos cortos distintos y pequeños (para que la subida sea rápida),
  por ejemplo `reel-1.mp4` y `reel-2.mp4`.
- No borrar ninguna publicación durante la prueba, ni siquiera las de prueba
  al final: se dejan para poder revisarlas después.

## 3. Paso 0 — Identificar el bucket y la cuenta A

El bucket se elige por audiencia (verificado): `gyste-media` (público)
si `audience === "public"`, `gyste-private-media` (privado) en cualquier
otro caso. Confirmar en el SQL Editor de Supabase:

```sql
-- 3.1 Listar los buckets y su visibilidad
select id, name, public
from storage.buckets
order by name;
```

Anotar el bucket **público** que contiene los archivos de publicaciones
(es el que usa la subida de Reels). En el resto del protocolo, `<bucket>` es
ese nombre.

```sql
-- 3.2 Confirmar el user_id de la cuenta A (su UUID de Auth)
select id, email, created_at
from auth.users
where email = '<correo de la cuenta A>';
```

Anotar el `id` (UUID). En el resto del protocolo, `<user_A>` es ese UUID.

```sql
-- 3.3 Estado inicial: cuántas publicaciones tiene A y qué objetos tiene en Storage
select count(*) as publicaciones_de_A
from posts
where user_id = '<user_A>';

select name, bucket_id, created_at
from storage.objects
where bucket_id = '<bucket>'
  and name like '<user_A>/%'
order by created_at desc;
```

Anotar los dos números en la tabla de registro (§6). Si A ya tiene
publicaciones anteriores, anotar también sus identificadores para no
confundirlas con las de la prueba.

## 4. Paso 1 — Publicar el Reel 1 con la cuenta A

1. Con la cuenta A, publicar `reel-1.mp4` como Reel.
2. Anotar en la tabla de registro: la hora, el mensaje que mostró la app
   («Publicado», «Subiendo…», error, etc.) y el identificador de la
   publicación si la app lo muestra (si no lo muestra, se obtiene en el
   paso siguiente).
3. Inmediatamente después, en el SQL Editor:

```sql
-- 4.1 La publicación más reciente de A (debe ser el Reel 1)
select id, user_id, created_at
from posts
where user_id = '<user_A>'
order by created_at desc
limit 5;

-- 4.2 La fila completa del Reel 1 (para ver la columna del vídeo)
select *
from posts
where id = '<id del Reel 1>';
```

Anotar el `id` del Reel 1 y el valor de la columna que guarda el vídeo
(ruta o URL). Esa columna es la que hay que seguir en los pasos siguientes.

```sql
-- 4.3 El objeto del Reel 1 en Storage (debe existir UNO)
select name, bucket_id, created_at, updated_at,
       (metadata ->> 'size') as tamano_bytes
from storage.objects
where bucket_id = '<bucket>'
  and name like '<user_A>/%'
order by created_at desc
limit 5;
```

4. Comprobar en la app, con la cuenta A, que el Reel 1 se ve en la sección
   Reels (filtro «Mis Reels») y con la cuenta B (filtro «Todos»).

**Resultado esperado:** 1 fila en `posts` para el Reel 1 y 1 objeto en
Storage con su ruta. Si falta alguno, anotarlo y NO seguir al paso 2 hasta
entenderlo (ver §5).

## 5. Paso 2 — Publicar el Reel 2 con la misma cuenta A

1. Con la cuenta A, publicar `reel-2.mp4` como Reel.
2. Anotar la hora y el mensaje de la app.
3. Repetir las mismas consultas del paso 1:

```sql
-- 5.1 Las publicaciones recientes de A (deben ser DOS: Reel 1 y Reel 2)
select id, user_id, created_at
from posts
where user_id = '<user_A>'
order by created_at desc
limit 5;

-- 5.2 Los objetos de A en Storage (deben ser DOS, con rutas DISTINTAS)
select name, bucket_id, created_at, updated_at,
       (metadata ->> 'size') as tamano_bytes
from storage.objects
where bucket_id = '<bucket>'
  and name like '<user_A>/%'
order by created_at desc
limit 5;
```

4. Comprobar en la app, con la cuenta A («Mis Reels») y con la cuenta B
   («Todos»), que se ven **los dos Reels**.

## 6. Tabla de registro (rellenar en cada paso)

| Paso | Fecha y hora | Cuenta | Versión | Reel | ID publicación | Ruta en Storage | Fila en `posts` | Objeto en Storage | Visible en app (A / B) | Mensaje de la app | Observaciones |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | | A | | — | — | — | nº: | nº: | — | — | Estado inicial |
| 1 | | A | | 1 | | | sí / no | sí / no | sí-no / sí-no | | |
| 2 | | A | | 2 | | | sí / no | sí / no | sí-no / sí-no | | |
| 2b | | A | | 1 (revisión) | | | sí / no | sí / no | sí-no / sí-no | | ¿Sigue el Reel 1 tras publicar el 2? |

## 7. Cómo interpretar cada resultado

| Lo que se observa | Qué significa | Dónde está el defecto | Qué hacer |
|---|---|---|---|
| Tras el paso 2 hay **2 filas** en `posts` y **2 objetos** en Storage, y los dos Reels se ven en la app | La publicación funciona. El síntoma no se reproduce con esta cuenta y esta versión | No hay defecto de publicación en este camino | Repetir la prueba con conexión lenta y con la app cerrada a mitad de la subida (§8). Si sigue sin reproducirse, el síntoma puede venir de una versión anterior o de otro camino (p. ej. publicar desde la biblioteca en vez de desde Reels) |
| Tras el paso 2 hay **1 sola fila** en `posts` (falta el Reel 1) | La fila del Reel 1 desapareció al publicar el Reel 2 | En la escritura: un `delete`, un `upsert` con conflicto, un trigger en `posts` o una operación de limpieza | Buscar en el código todo lo que escriba en `posts` al publicar (además del `insert`), revisar triggers y RLS en `posts`, y revisar si la segunda publicación reutiliza el identificador de la primera |
| Hay **2 filas** pero **1 solo objeto** en Storage (falta el del Reel 1) | La fila sobrevive pero el archivo no | En el almacenamiento: un borrado en Storage, una ruta reutilizada o un fallo de subida que no se notificó | Comprobar si las dos filas apuntan a la **misma ruta** (si es así, la segunda subida sobrescribió la primera: el defecto es la generación de la ruta). Revisar las políticas y los registros de Storage |
| Hay **2 filas** y **2 objetos**, pero el Reel 1 **no se ve** en la app | Los datos están bien; la vista falla | En la consulta del feed o en las políticas RLS de `posts`/Storage | Anotar en qué filtro y con qué cuenta no se ve (A «Mis Reels», B «Todos», o ambos). Revisar la consulta de Reels y las políticas RLS que filtran por `user_id` o por audiencia |
| Las dos filas apuntan a la **misma ruta** de Storage | La ruta no es única por publicación | En la generación de la ruta de subida | El defecto es la reutilización del identificador o de la ruta. Es el caso que debe corregir el módulo de endurecimiento (`gyste-reels-upload-queue-v01.mjs`): ruta única por publicación y verificación antes de insertar la fila |
| El Reel 2 aparece, pero el Reel 1 **cambia su vídeo** por el del Reel 2 | La fila del Reel 1 fue actualizada con el vídeo nuevo | En una actualización (`update`) que alcanza la fila equivocada | Revisar qué `update` se ejecuta al publicar y con qué condición (`where`). Anotar el `updated_at` de la fila del Reel 1: si cambió al publicar el Reel 2, es una actualización, no un borrado |
| La subida del Reel 2 **falla** (error, corte de conexión) y el Reel 1 desaparece | El fallo de la segunda subida afecta a la primera | En el manejo de errores o en la cola de subidas | No es un borrado directo: es un estado inconsistente tras el fallo. El módulo de endurecimiento debe dejar la subida fallida en «pendiente» sin tocar las publicaciones que ya existen |

## 8. Pruebas adicionales (después de la básica)

1. **Conexión lenta:** repetir los pasos 1 y 2 con la conexión limitada
   (datos móviles lentos o modo avión intermitente). El Reel 1 no debe
   desaparecer y el Reel 2 debe quedar en «Archivos pendientes» para
   reanudarlo, sin duplicar la publicación.
2. **Cerrar la app a mitad de la segunda subida:** el Reel 1 debe seguir
   intacto y el Reel 2 debe poder reanudarse desde «Archivos pendientes».
3. **Publicar dos veces seguidas el mismo vídeo:** debe quedar **una sola**
   publicación (idempotencia), no dos ni cero.
4. **Publicar desde la biblioteca** (si la app lo permite) y desde la
   sección Reels: anotar si el síntoma aparece en un camino y no en el otro.

## 9. Qué entregar como evidencia

- La tabla de registro (§6) completa, con fecha, cuentas y versión.
- Las salidas de las consultas de los pasos 0, 1 y 2 (copiar el texto o
  capturas del SQL Editor).
- El mensaje exacto que mostró la app en cada paso.
- La conclusión: en qué fila de la tabla del §7 encaja lo observado.

Sin esta evidencia no se aplica ninguna corrección: el módulo de
endurecimiento de este paquete protege la publicación, pero no sustituye
al diagnóstico.
