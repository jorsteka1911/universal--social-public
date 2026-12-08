# GYSTE — Reacciones individuales por foto (incidencia #8): instrucciones exactas para ChatGPT

Fecha: 2026-12-08. Base: rama `main`, commit `3a739d9` (r87).
Aplica DESPUÉS del parche de autenticación r88 (el meta pasa de r88 a r89).
Si se aplica sin el parche r88, el hunk del meta fallará: cambiar su línea antigua
por `content="2026-12-07-home-stories-r87"` y la nueva por
`content="2026-12-08-photo-reactions-r89"`.

Archivos de este paquete:
- `gyste-photo-reactions-r89.patch` (solo `index.html`)
- `docs/photo-reactions-v01.sql` (migración; copiar a `docs/` del repo)
- `tests/photo-reaction-write.test.mjs` (copiar a `tests/` del repo)

## 1. Estado real en `main` r87 (auditado en código)

1. Las reacciones por foto YA existen en `main`: cada foto de un álbum tiene su
   barra (`photoReactionHTML(post_id, photo_path)`), guardada en la tabla
   `photo_reactions` con una reacción por usuario y foto. La publicación conserva
   sus propias reacciones (`reactions`). El defecto original de la incidencia #8
   (las fotos compartían las reacciones de la publicación) ya no se reproduce en
   el código actual.
2. Pero la escritura tiene tres defectos reales, y su corrección existe sin
   consolidar en la rama `qa/photo-reaction-permissions-20261206` (commits
   `47df328` «Fix photo reaction writes and synchronize mounted views» y `28a2e81`
   «Record reproducible mock reaction write tests», 2026-12-06), divergente y
   nunca fusionada:
   - La escritura usaba `upsert(..., {onConflict: ...})`, que exige la restricción
     única en la base de datos y falla sin una vía alternativa verificada.
   - Sin bloqueo por foto: la misma foto puede estar montada en dos vistas (tarjeta
     del feed y visor ampliado) con estado propio cada una; dos toques simultáneos
     podían escribir dos veces o dejar las vistas desincronizadas.
   - Sin protección de refresco obsoleto: un refresco lento podía sobrescribir un
     estado más reciente.
3. **No hay ninguna migración SQL de `photo_reactions` en el repo** (`docs/` solo
   tiene SQL de administración). La tabla y sus políticas RLS, si existen en
   producción, se crearon fuera del repositorio y no están versionadas. Sin la
   restricción única `(post_id, photo_path, user_id)` no hay garantía contra
   duplicados.
4. No hay ninguna prueba de regresión de reacciones por foto en `main`.

## 2. Aplicar el parche y la prueba

```bash
git checkout main
git pull
git apply --check gyste-photo-reactions-r89.patch
git apply gyste-photo-reactions-r89.patch
cp tests/photo-reaction-write.test.mjs tests/photo-reaction-write.test.mjs
cp docs/photo-reactions-v01.sql docs/photo-reactions-v01.sql
node --test tests/photo-reaction-write.test.mjs
node --test tests/
```

- El parche traslada a `main` la corrección de `47df328`: escritura por
  `insert` → `update` verificado ante `23505`, bloqueo por foto, sincronización
  de todas las vistas montadas de la misma foto y refresco con época.
- La prueba extrae `photoReactionWrite` de `index.html` y la verifica contra una
  base de datos simulada (inserción, cambio de tipo, duplicado idempotente,
  aislamiento por foto y por usuario, borrado propio, fallo de permiso sin vía
  alternativa, actualización sin confirmar, escritura simultánea). Es una prueba
  simulada, no un flujo en vivo: no sustituye la verificación de la sección 4.
- Añadir el paso de CI en `.github/workflows/gyste-regression.yml` (la CI solo
  ejecuta los archivos listados):
  ```yaml
      - name: Verify photo reaction writes
        run: node --test tests/photo-reaction-write.test.mjs
  ```
  (Y el equivalente para `tests/auth-recovery.test.mjs` del paquete r88.)
- Si `git apply --check` rechaza algún hunk, aplicar a mano con el contexto exacto
  del parche y volver a pasar la prueba. No fusionar la rama
  `qa/photo-reaction-permissions-20261206` completa ni copiar sus otros archivos.
- Commit propio, por ejemplo: `Fix photo reaction writes and sync mounted views r89`.

## 3. Migración en Supabase (editor SQL, proyecto `fmmsfyenevlordrupzdw`)

Ejecutar `docs/photo-reactions-v01.sql`. Antes, comprobar duplicados existentes:

```sql
select post_id, photo_path, user_id, count(*) as n
from public.photo_reactions
group by post_id, photo_path, user_id
having count(*) > 1
order by n desc;
```

- Si la consulta devuelve filas, la creación del índice único fallará. Revisar
  esas filas y eliminar solo los duplicados exactos conservando la más reciente
  por `(post_id, photo_path, user_id)`; no borrar ninguna otra reacción.
- Después de la migración, verificar:
```sql
select count(*) from public.photo_reactions;
select conname, pg_get_constraintdef(oid)
from pg_constraint where conrelid = 'public.photo_reactions'::regclass;
select policyname, cmd from pg_policies where tablename = 'photo_reactions';
```
- La política de lectura es para usuarios autenticados; la visibilidad de la
  publicación la aplica la app. Una política estricta por audiencia queda como
  trabajo posterior (necesita una función de visibilidad sobre `gyste_posts` y no
  se inventa en este parche).

## 4. Verificación en vivo (criterios de aceptación de la incidencia #8)

Con dos cuentas de prueba (A y B), en Android y en Chrome:

1. A publica un álbum con dos fotos. A reacciona 👍 a la foto 1 y ❤️ a la foto 2.
   La foto 1 debe mostrar solo 👍 y la foto 2 solo ❤️. La publicación conserva
   sus propias reacciones aparte.
2. B abre el álbum y ve las reacciones de A en cada foto. B reacciona 😂 a la
   foto 1. El contador y la lista de la foto 1 muestran a A y a B; la foto 2 no
   cambia.
3. A quita su reacción de la foto 1 (tocar el mismo símbolo). Desaparece solo la
   reacción de A; la de B permanece. Recargar la página: el estado persiste.
4. Abrir la foto 1 en el visor ampliado, reaccionar allí y comprobar que la
   tarjeta del feed muestra el mismo estado sin recargar.
5. Repetir la reacción dos veces seguidas y con conexión interrumpida a mitad:
   no debe haber duplicados ni un estado falso; al recuperar la conexión, el
   estado mostrado debe coincidir con el servidor.
6. Acceso privado: B no debe poder ver ni reaccionar a las fotos de una
   publicación «Solo yo» de A (ni sus reacciones). Si esto falla, es un defecto
   de RLS y no se da por cerrado.
7. Registrar fecha, cuentas de prueba, versión `r89` y el resultado de cada paso.

## 5. Despliegue

1. Subir el commit a `main` y dejar que Vercel despliegue producción.
2. Confirmar la versión `2026-12-08-photo-reactions-r89` (meta `gyste-build` o
   Ayuda → «Comprobar versión publicada»).
3. No declarar la incidencia #8 cerrada hasta completar la sección 4.

## 6. Fuera de alcance de este parche

- Fusionar `qa/photo-reaction-permissions-20261206` o `fix/photo-reactions-dec01`
  completas (ramas divergentes con trabajo no relacionado).
- Cambiar el modelo de álbumes, el visor de fotos o las reacciones de publicación.
- La política RLS estricta por audiencia (trabajo posterior, sección 3).
- Borrar reacciones, publicaciones, cuentas o perfiles.
