# Semilla Social GYSTE — resolución del bloqueo de ejecución

## El problema (ya no es el importador)

El importador de la Semilla existe y está corregido (CLI de fotos de
Muse, corregido por ChatGPT para clavear por `user_id`, commit
`5aef074`). Lo que faltaba era **dónde ejecutarlo**:

- El entorno de ChatGPT no tiene las credenciales de Auth/Storage en
  su terminal y su conexión directa a Supabase falla por DNS.
- El entorno de Muse tampoco tiene credenciales de Supabase.
- La clave maestra (`service_role`) no se teclea en terminales ajenas,
  no viaja por chats y no se pega en incidencias. Nunca.

## La solución: ejecutar donde las credenciales ya viven

La función Edge de Supabase **`gyste-semilla-importar`** (carpeta
`funcion/` de este paquete) se ejecuta dentro de la infraestructura
del propio proyecto `fmmsfyenevlordrupzdw`. Su runtime recibe
automáticamente `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`
inyectadas por Supabase: nadie las ve, nadie las teclea, y no hay DNS
de terceros que pueda fallar. La función hace la carga completa —
identidades Auth, mapa, perfiles, publicaciones, historias y fotos —
en una sola invocación protegida, **con simulacro por defecto**, y es
totalmente idempotente: si una invocación se corta, se invoca otra vez
y continúa donde quedó.

Protección de la invocación: cabecera `x-semilla-secret` comparada con
el secreto de función `SEMILLA_IMPORT_SECRET` (se fija en el panel de
Supabase; nunca en el código ni en esta incidencia). Sin la cabecera
correcta: 401 y cero acciones.

La lógica de decisión está en `funcion/nucleo-semilla.mjs`, probada
con `node --test` (15/15: rechazo sin secreto, simulacro con cero
escrituras, primera ejecución completa, segunda ejecución sin crear
nada, perfil real jamás tocado). La función Deno en sí **no se ha
ejecutado** en el entorno de Muse (no hay runtime Deno ni
credenciales, por diseño): se etiqueta como escrita y revisada,
pendiente de su primera invocación en simulacro.

### Decisiones de diseño que conviene conocer

- **UUID de Auth:** al crear cada identidad se intenta fijar como
  `id` el UUID determinista de la semilla (la API administrativa de
  GoTrue lo acepta como campo `id`). Si la instancia lo acepta, los
  UUID de Auth coinciden con los de la semilla y el importador CLI de
  ChatGPT también queda operativo sin cambios. Si lo rechaza, la
  función crea la identidad sin `id` y el mapa `gyste_seed_id_map`
  hace de puente. En ambos casos manda el UUID real que devuelve la
  API y el mapa lo registra.
- **Anti-duplicados de contenidos:** las publicaciones e historias se
  insertan con el `id` determinista de la semilla (la propia app de
  GYSTE ya genera los UUID de publicación en el cliente). Si el id ya
  existe, se salta; si existe atribuido a otro autor, error anotado y
  no se toca.
- **Fotos:** mismas reglas que el importador corregido por ChatGPT:
  destino `semilla/<archivo>` en `gyste-profile-images`, subida con
  `upsert: false` y comprobación previa, y enlace de `avatar_url`
  solo en perfiles `is_demo` con el campo vacío, con la doble barrera
  también en la propia actualización.
- **Identificación:** perfiles naturales, sin rótulo visible en
  nombre/bio (decisión final de Jorge, registrada en la #15). La
  identificación vive en el sistema: `is_demo`, el mapa, el panel y
  las estadísticas separadas. No se reabre aquí.

## A confirmar por ChatGPT (preguntas exactas)

La migración `gyste_seed_staging_and_attribution` se ejecutó en
producción, pero su SQL no está en el repositorio: esto es lo único
que no se pudo leer desde GitHub. La función concentra TODOS estos
supuestos en el bloque `CONFIG_STAGING` / `CONFIG_DESTINO` al
principio de `funcion/index.ts`; si algo difiere, se ajusta ahí y el
núcleo no cambia.

- **Q1.** ¿Cuál es el nombre real de la(s) tabla(s) de staging? ¿Es
  una sola tabla con las 402 filas y una columna de tipo, o tres
  tablas (perfiles / publicaciones / historias)?
- **Q2.** ¿Qué forma tiene cada fila: un `payload` JSONB que refleja
  `datos/semilla.json` (con `id`, `username`, `display_name`, `tipo`,
  `avatar` / `author_id`, `content`…), o columnas planas? ¿Con qué
  nombres exactos?
- **Q3.** ¿Qué es exactamente la «protección de atribución» de la
  migración (trigger, check, política)? ¿Impide alguna escritura de
  las que hace la función sobre `posts.is_virtual_author` o sobre la
  autoría de los contenidos demo?
- **Q4.** ¿La tabla destino de historias es `gyste_stories`? ¿Su PK
  es `id` uuid y acepta UUID fijado por quien inserta? ¿Cómo se
  llaman sus columnas de texto, encuesta, creación y expiración?
- **Q5.** ¿Qué columnas NOT NULL exige `gyste_profiles` además de
  `user_id`? La función escribe `user_id`, `display_name`, `username`
  e `is_demo`. ¿Falta alguna obligatoria (p. ej. alguna de nombre
  visible o de rol)?
- **Q6.** ¿Acepta el GoTrue de este proyecto el campo `id` al crear
  un usuario por `POST /auth/v1/admin/users`? (Si no, la función
  degrada sola al mapa; la pregunta es solo para saber qué camino
  tomó la primera ejecución.)

## Vía A — ChatGPT despliega y ejecuta (la recomendada)

En el panel de Supabase del proyecto `fmmsfyenevlordrupzdw`:

1. **Aplica el SQL del mapa:** SQL Editor → pega
   `sql/gyste-seed-id-map-v01.sql` → Run. (Tabla aditiva con RLS y
   sin políticas de cliente; solo la alcanza el service role.)
2. **Crea la función:** Edge Functions → «Deploy a new function» /
   crear función → nombre exacto `gyste-semilla-importar` → pega el
   contenido de `funcion/index.ts` y añade como segundo archivo
   `nucleo-semilla.mjs` con el contenido de
   `funcion/nucleo-semilla.mjs` → Deploy.
   - Alternativa por CLI, si tu entorno la recupera algún día:
     `supabase functions deploy gyste-semilla-importar` desde la
     carpeta `funcion/` (con `index.ts` y `nucleo-semilla.mjs`).
3. **Fija el secreto:** Edge Functions → Secrets → añade
   `SEMILLA_IMPORT_SECRET` con un valor largo inventado por ti.
   Guárdalo solo en tu entorno: no va en el repo ni en la incidencia.
4. **Verificación JWT:** si al invocar recibes un 401 con mensaje de
   JWT (distinto del mensaje de la cabecera secreta), desactiva
   «Verify JWT» en los ajustes de esta función: su puerta es el
   secreto del paso 3, y sin él la función no hace nada.
5. **Invoca en SIMULACRO** (desde el propio panel de la función,
   botón Invoke/Test, o con `net.http_post` desde el SQL Editor —
   tienes acceso SQL y así el secreto solo existe en tu sesión):
   - Cabecera: `x-semilla-secret: <tu secreto>`
   - Cuerpo: `{"ejecutar": false, "zip_url": "<URL del ZIP>"}`
   - La URL actual del ZIP es el enlace de descarga que Jorge ya te
     envió (caduca el 2026-12-11 18:24 UTC); si hubiera caducado,
     Jorge pide a Muse que lo regenere.
   - El informe debe decir `"modo": "simulacro"`,
     `"escrituras_decididas": 0`, 100 identidades a crear, 278
     publicaciones y 24 historias a publicar, 100 fotos a subir. Si
     dice que el staging no tiene 100 perfiles, la función se detiene
     sola: ajusta `CONFIG_STAGING` con las respuestas a Q1/Q2.
6. **Invoca en REAL:** mismo cuerpo con `"ejecutar": true`. Si la
   plataforma corta la invocación por tiempo, invoca otra vez igual:
   todo es idempotente y continúa donde quedó. También puedes ir por
   fases: `"fase": "identidades"`, luego `"contenidos"`, luego
   `"fotos"` (esta última necesita `zip_url`).
7. **Verificación SQL** (resultados esperados entre paréntesis):

```sql
-- Perfiles demo en la tabla real (100)
select count(*) from public.gyste_profiles where is_demo = true;
-- Perfiles demo con avatar enlazado (100)
select count(*) from public.gyste_profiles
 where is_demo = true and avatar_url is not null and avatar_url <> '';
-- Publicaciones demo publicadas (278)
select count(*) from public.posts where is_virtual_author = true;
-- Historias demo publicadas (24) — tabla según Q4
select count(*) from public.gyste_stories where is_demo = true;
-- Mapa completo (100 perfiles + 278 publicaciones + 24 historias)
select seed_kind, count(*) from public.gyste_seed_id_map group by seed_kind;
-- Perfiles reales intactos (los mismos de antes de la carga: 6)
select count(*) from public.gyste_profiles where is_demo is distinct from true;
-- Ningún avatar de la semilla en un perfil real (0)
select count(*) from public.gyste_profiles
 where is_demo is distinct from true and avatar_url like '%/semilla/%';
```

8. **Verificación en la app:** abre https://gyste2025.vercel.app/ y
   comprueba que los perfiles aparecen con su foto y que el muro
   muestra la actividad de la semilla. Confirma el resultado en la
   issue #15 con estas cifras.

## Vía B — Jorge lo despliega desde su teléfono (solo si la Vía A no es posible)

Es la única «autorización adicional» que podría hacer falta, y no es
una autorización nueva: es Jorge, como dueño del proyecto, pegando la
función en su propio panel. Pasos cortos, desde el navegador del
teléfono:

1. Entra en **supabase.com** e inicia sesión con tu cuenta.
2. Toca tu proyecto de GYSTE (el que se llama como tu red; su código
   es `fmmsfyenevlordrupzdw`).
3. Abre el menú y entra en **Edge Functions**.
4. Toca **«Deploy a new function»** (desplegar una función nueva).
5. Escribe el nombre exacto: `gyste-semilla-importar`.
6. Borra el texto de ejemplo y pega entero el archivo
   `funcion/index.ts` que te pase Muse por el chat.
7. Añade un segundo archivo con el botón de añadir archivo, llámalo
   `nucleo-semilla.mjs` y pega el segundo texto que te pase Muse.
8. Toca **Deploy** y espera a que diga que está desplegada.
9. En la misma sección, entra en **Secrets** y crea uno nuevo:
   nombre `SEMILLA_IMPORT_SECRET`, valor: una clave larga que
   inventes tú. **Apúntala en tus notas del teléfono**: sirve para
   invocar la función y no debes publicarla en GitHub ni en chats.
10. Entra en **SQL Editor**, pega el texto del archivo
    `sql/gyste-seed-id-map-v01.sql` y toca **Run**.
11. Vuelve a la función y usa su botón **Invoke** (invocar): en
    cabeceras pon `x-semilla-secret` con tu clave apuntada, y en el
    cuerpo `{"ejecutar": false, "zip_url": "..."}` con el enlace del
    ZIP que ya tienes. Revisa que el informe diga «simulacro» y los
    números 100 / 278 / 24 / 100.
12. Invoca otra vez con `"ejecutar": true`. Si se corta, invoca otra
    vez igual: no duplica nada.
13. Abre GYSTE y mira el muro: los perfiles tienen que aparecer con
    foto. Avisa a ChatGPT y a Muse del resultado.

## Vía C — descartada

Ejecutar el importador desde Vercel fijando `SUPABASE_SERVICE_ROLE_KEY`
como variable en otro panel: exige teclear la clave maestra fuera de
Supabase sin necesidad, existiendo la Vía A. Descartada.

## Rollback completo (orden seguro, guiado por el mapa)

Solo si hubiera que deshacer la carga entera. Primero guarda el
resultado de `select * from public.gyste_seed_id_map;` fuera de la
base (es la lista exacta de lo importado).

```sql
-- 1) Contenidos demo (solo los del mapa)
delete from public.posts
 where id in (select dest_id from public.gyste_seed_id_map where seed_kind = 'publicacion');
delete from public.gyste_stories
 where id in (select dest_id from public.gyste_seed_id_map where seed_kind = 'historia');

-- 2) Enlaces de avatar de los perfiles demo
update public.gyste_profiles set avatar_url = null
 where is_demo = true
   and user_id in (select auth_user_id from public.gyste_seed_id_map where seed_kind = 'perfil');

-- 3) Perfiles demo (la doble condición is_demo protege a los reales)
delete from public.gyste_profiles
 where is_demo = true
   and user_id in (select auth_user_id from public.gyste_seed_id_map where seed_kind = 'perfil');
```

4. **Fotos:** en el panel → Storage → bucket `gyste-profile-images` →
   carpeta `semilla` → selecciona los objetos y bórralos. Son solo
   los de esa carpeta.
5. **Identidades Auth:** en el panel → Authentication → Users →
   borra los 100 usuarios con correo terminado en
   `@demo.gyste.local`. Hazlo desde el panel o la API administrativa,
   nunca borrando a mano filas de `auth.users` por SQL.
6. **Mapa:** ejecuta `sql/gyste-seed-id-map-v01-rollback.sql`
   (DROP de la tabla) solo al final, cuando ya no haga falta.
7. Comprueba que quedan los 6 perfiles y 25 publicaciones reales de
   antes, intactos.

## Etiquetado honesto de esta entrega

- Ejecutado de verdad aquí: la lectura de las ramas de ChatGPT y el
  núcleo puro con sus 15 pruebas (`node --test`, 15/15).
- Escrito pero NO ejecutado: la función Deno (sin runtime ni
  credenciales en este entorno, por diseño), el SQL del mapa y este
  procedimiento.
- Pendiente de otros: las respuestas a Q1–Q6 y el despliegue con su
  primera invocación en simulacro (ChatGPT, Vía A; o Jorge, Vía B).
