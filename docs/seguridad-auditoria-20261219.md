# Auditoría de seguridad GYSTE — 19/12/2026

Autorizada por el propietario. Todo lo que no se diga "APLICADO" es solo lectura o propuesta.

## 1. Corrección aplicada: tabla antigua `public.perfiles`

| | |
|---|---|
| Problema | La regla `perfiles_lectura_publica` permitía a cualquiera (incluso sin cuenta) leer `nombre` y `correo`. |
| Filas expuestas | **0** (la tabla está vacía; nunca se expuso nada). Recuento hecho sin mostrar nombres ni correos. |
| Dependencias | Ninguna función, vista, disparador ni clave foránea la usa. El código de la app no la usa. |
| Copia de la regla anterior | `FOR SELECT TO anon, authenticated USING (true)` (permisiva). |
| Cambio APLICADO | `ALTER POLICY perfiles_lectura_publica ON public.perfiles TO authenticated USING ((select auth.uid()) = id);` |
| Archivo | `supabase/migrations/20261219150000_gyste_perfiles_close_public_read.sql` |
| Reversión | `supabase/rollback/20261219150000_gyste_perfiles_close_public_read.down.sql` |
| Datos borrados | Ninguno. |

### Pruebas (dentro de una transacción con ROLLBACK forzado)
1. `anon` lee la tabla → **0 filas**. ✅
2. Usuario A (con sesión) → ve **solo su fila**. ✅
3. Usuario A intenta ver la fila de B → **0**. ✅
4. Usuario A intenta modificar la fila de B → **0 filas cambiadas**. ✅
5. Tras la prueba: `filas_total=0`, `restos_de_prueba=0`. ✅
6. Producción (gyste2025 y gyste-app): carga 942 / 447 ms, pantalla de acceso presente, **0 errores**. ✅

No verificado con cuentas reales: registro nuevo, búsqueda y mensajería completos. Como la app no usa `perfiles`
(usa `gyste_profiles`), el cambio no puede afectarles, pero conviene una prueba en el móvil.

## 2. Estado general (solo lectura)
- Todas las tablas públicas tienen RLS activado.
- 38 tablas con RLS y sin reglas: copias de seguridad e internas → nadie de fuera puede leerlas (seguro).
- Reglas RESTRICTIVAS de guardia confirmadas en publicaciones (moderación, audiencia, bloqueos), comentarios,
  perfiles, reacciones, seguidores, mensajes y almacenamiento → **las publicaciones privadas siguen privadas**.
- En `gyste_messages` una persona solo puede cambiar la columna `read_at`.
- Todas las reglas UPDATE tienen WITH CHECK.
- 4 funciones de llamadas son SECURITY DEFINER a propósito (validan internamente quién llama).
- "Protección de contraseñas filtradas" desactivada: puede requerir plan de pago → no se activa sin autorización.

## 3. Estudio: vista `gyste_story_poll_counts` (NO modificada)
- Cuenta votos de encuestas de historias visibles para quien consulta (`gyste_story_visible_for(s, auth.uid())`).
- Es SECURITY DEFINER (por defecto): por eso puede contar votos de otros sin mostrar quién votó. Eso es lo que
  queremos (totales, no identidades).
- Problema real: `authenticated` tiene permisos de más sobre la vista (INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER).
  En una vista con GROUP BY no se pueden usar, pero es mejor retirarlos.
- Opción recomendada (no destructiva, no aplicada):
  `REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.gyste_story_poll_counts FROM authenticated, anon;`
  Reversión: `GRANT ... TO authenticated;` (los mismos permisos).
- Pasarla a `security_invoker=true` **rompería** las encuestas (cada uno solo vería su propio voto). Alternativa
  futura: una función SECURITY DEFINER que devuelva los totales.

## 4. Estudio: almacén antiguo `media` (NO modificado)
- Público, sin límites, pero **bloqueado** por la regla restrictiva `gyste_legacy_media_disabled`.
- Contiene **0 archivos** (de 60 archivos en todo el almacenamiento, ninguno está en `media`).
- Referencias revisadas (solo lectura, 19/12/2026) — direcciones `/storage/v1/object/.../media/` o rutas `media/...`:

| Dónde | Filas con referencia | Filas revisadas |
|---|---|---|
| Publicaciones y reels (`posts.media_url`, `media_path`) | 0 | 25 |
| Historias (`gyste_stories.media_path`) | 0 | 1 |
| Mensajes (`gyste_messages.media_path`) | 0 | 45 |
| Comentarios, incl. de reels (`gyste_comments.attachment_path`) | 0 | 5 |
| Perfiles (`avatar_url`, `cover_url`) | 0 | 8 |
| Reacciones a fotos (`photo_reactions.photo_path`) | 0 | 17 |

- Opciones (ninguna aplicada): (a) dejarlo como está (ya bloqueado); (b) marcarlo privado
  `UPDATE storage.buckets SET public=false WHERE id='media';` (una sola fila, reversible con `public=true`);
  (c) borrarlo — **no recomendado** y prohibido sin autorización.
- Recomendación: opción (b). Solo con autorización.

## 5. Propuesta preparada, NO aplicada: 34 reglas `auth.uid()`
- Archivo: `supabase/propuestas/20261219_rls_auth_uid_initplan.sql` (+ `.down.sql` para revertir).
- Cambia `auth.uid()` por `(select auth.uid())`. **No cambia permisos**, solo hace que Postgres lo calcule una
  vez por consulta → menos carga en el plan gratuito.
- Antes de aplicarla: autorización, copia de `pg_policies` y prueba con ROLLBACK.

## 6. Sin gastos
Nada de esto activa servicios de pago.
