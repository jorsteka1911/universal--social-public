# r181 · «Eliminar mi cuenta» y «Desactivar temporalmente» — PLAN (nada aplicado)

Estado: **propuesta para revisión del fundador**. No se ha aplicado SQL en Supabase, no se ha desplegado la función
del servidor y esta rama no está integrada en `main`.

## Por qué así (compatible con Google Play)
Google Play exige que quien crea una cuenta pueda pedir su eliminación **dentro de la app** y en **una página web**.
Permite un plazo de espera si se explica claramente. Elegimos **30 días de recuperación** (borrado suave) en vez de borrado
inmediato: un error o un robo de sesión no destruye la cuenta, y la persona puede arrepentirse.

## Flujo
1. Perfil → «Desactivar o eliminar mi cuenta» (o directamente `/eliminar-cuenta.html` desde cualquier navegador).
2. **Verificación de identidad:** escribir correo y contraseña. El servidor comprueba en el token (`amr`) que la contraseña
   se escribió hace menos de 10 minutos; una sesión vieja o robada no sirve.
3. **Doble confirmación:** casilla «He leído…» + escribir `ELIMINAR` (o `DESACTIVAR`) + confirmación final.
4. **Desactivar:** nadie ve su perfil, publicaciones, historias ni comentarios. Sin plazo. Al volver a entrar: «Reactivar mi cuenta».
5. **Eliminar:** igual que desactivar durante 30 días + fecha de borrado. Al volver a entrar: «Recuperar mi cuenta».
6. Se cierra la sesión en todos los dispositivos.
7. Día 30+: el fundador pulsa «Procesar eliminaciones vencidas» (función `gyste-account-purge`, gratuita). Más adelante,
   si quieres, se automatiza cada día con `pg_cron` (gratis), solo con tu autorización.

## Reglas de seguridad (comprobadas en una base aislada con cuentas ficticias)
- Solo `auth.uid()`: nadie puede pedir, cancelar ni borrar la cuenta de otra persona (prueba R4: 0 filas / sin permiso).
- **Cuenta del fundador protegida** en 3 sitios: al pedir (R3), al preparar el borrado (R7) y en la lista de vencidas.
- Desde la app nadie puede ejecutar el borrado definitivo (R5: sin permiso).
- No se puede borrar antes de 30 días (R6).
- Sin `DROP TABLE`, sin `TRUNCATE`, sin `DELETE` sin `WHERE`. Cada borrado lleva `WHERE` con esa única cuenta.

## Qué pasa con cada cosa (al día 30)
| Dato | Qué pasa | Por qué |
|---|---|---|
| Sus publicaciones, reels, historias, comentarios | **Se borran** | Son suyos |
| Comentarios y reacciones de OTROS en sus publicaciones | **Se borran con la publicación** | Ya existe así en la base (`ON DELETE CASCADE`); sin la publicación no tienen dónde mostrarse |
| Sus comentarios en publicaciones de otros | **Se borran**; las respuestas de otros a ese comentario **se conservan** | Las respuestas quedan sueltas (`SET NULL`) |
| Republicaciones de OTROS de sus publicaciones | **Se conservan** (dejan de enlazar) | Son de otras personas |
| Mensajes (enviados y recibidos) y llamadas | **Se borran para los dos** | La base ya está hecha así (`CASCADE` en emisor y receptor). Conservar la copia del otro exigiría cambiar esa regla: opcional, más adelante |
| Archivos de los mensajes que OTROS le enviaron | **Se conservan** | Están en la carpeta de la otra persona (regla 7) |
| Sus fotos, vídeos, audios y avatar en Storage | **Se borran**, solo si dueño = esa cuenta **y** carpeta = esa cuenta | Cualquier archivo dudoso no se toca y se informa |
| Avisos que OTROS recibieron por algo que hizo | **Se conservan como «Usuario eliminado»** | `actor_id` pasa a vacío (`SET NULL`, ya existe) |
| Grupos que creó | **Se conservan sin dueño** | Hay publicaciones de otras personas dentro |
| Su negocio y productos | **Se borran** | Son suyos |
| Denuncias que otras personas hicieron sobre él | **Se conservan** | Son registros de moderación de otras personas |
| `auth.users` y perfil | **Se borran** (API oficial de Supabase) | — |
| Copias de seguridad antiguas (`gyste_backup_*`) | Se conservan con su plazo | Recuperación ante desastres; se documenta en la política de privacidad |
| Registro | Huella SHA-256 + fecha + recuentos, sin nombre ni correo | Demostrar que se hizo |

## Archivos
- SQL: `supabase/propuestas/20261219_eliminar_cuenta.sql` · reversión: `supabase/propuestas/20261219_eliminar_cuenta.down.sql`
- Función del servidor (sin desplegar): `supabase/functions/gyste-account-purge/index.ts`
- Página web: `eliminar-cuenta.html` · App: enlace en el perfil + aviso «Recuperar/Reactivar» al entrar
- Pruebas: `tests/eliminar-cuenta-browser.py` (360/390 px, contraseña mala, casilla/palabra, fundador protegido)

## Antes de aplicar (cuando lo autorices)
1. Copia de seguridad dentro de la misma transacción (`gyste_backup_20261219_r181`).
2. Aplicar el SQL literal (hash indicado en el PR).
3. Pruebas en producción **solo con 2 cuentas de prueba nuevas** (nunca la tuya ni otras reales).
4. Desplegar la página, el enlace de la app y la función del servidor.
5. Actualizar `privacidad.html` (sección 7) con este plazo.

## Pruebas manuales después de aplicar
1. Crea la cuenta de prueba A y la B. A publica, comenta en B, B comenta en A, se escriben un mensaje.
2. A → Perfil → «Desactivar o eliminar mi cuenta» → contraseña → `DESACTIVAR`. Desde B: A ya no aparece. A entra: «Reactivar». B vuelve a ver a A.
3. A → `ELIMINAR`. Desde B: A no aparece. A entra: ve la fecha y «Recuperar mi cuenta». (Recupera y vuelve a eliminar.)
4. **Romper:** escribe `eliminar` en minúsculas o no marques la casilla → no pasa nada.
5. **Romper:** intenta entrar en la página con tu cuenta de fundador y pulsar Eliminar → «Esta cuenta está protegida».
6. Para no esperar 30 días en la prueba: con tu autorización, adelanto la fecha **solo de la cuenta A** y pulsas «Procesar».
   Comprueba: A ya no puede entrar; B sigue funcionando; el comentario de B en una publicación de otra persona sigue.
