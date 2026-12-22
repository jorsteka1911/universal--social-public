# r208 · GYSTE Eclipse y Registro de pruebas (22/12/2026)

## 1. GYSTE Eclipse: los mensajes privados como aplicación aparte
- **Nombre:** «GYSTE Eclipse». Un eclipse es el momento en que **el sol y la luna se encuentran**, igual que dos personas en una conversación privada.
- En la barra de abajo, «Mensajes» pasa a llamarse **Eclipse**. La bandeja se titula «🌗 GYSTE Eclipse». **No se ha borrado ni cambiado ningún mensaje ni ninguna función.**
- **Aplicación aparte, como Messenger:** la dirección `https://gyste2025.vercel.app/?app=eclipse` usa su propio manifiesto (`eclipse.webmanifest`), su icono de eclipse y abre directamente los mensajes. Desde el móvil: ábrela en Chrome → menú ⋮ → «Instalar aplicación» / «Añadir a pantalla de inicio». En **Instalar Gyste** hay un botón nuevo «Abrir GYSTE Eclipse para instalarla».
- **Play Store:** el manifiesto propio es lo que necesita una TWA para publicarla aparte más adelante. **No se ha pagado nada** (los 25 $ de Google Play siguen sin pagar y sin autorizar).

## 2. Registro de pruebas (el «comando» de control del fundador)
- **Qué hace:** cada denuncia recibida, cada cambio de estado de una denuncia (revisada/resuelta) y cada publicación ocultada o restaurada **se anota sola** en la tabla nueva `gyste_moderation_log`: fecha, quién lo hizo, motivo y **una copia de la publicación en ese momento** (la prueba, que se conserva aunque luego la publicación se borre).
- **Por qué sirve como prueba:** cada anotación lleva una **huella SHA-256 encadenada** con la anterior. Nadie puede modificarla ni borrarla (ni moderadores ni el propio dueño de la base: lo impide un disparador). Si alguien lo forzara, el botón «Verificar que nada se ha cambiado» dice exactamente en qué línea.
- **En el Panel de moderación** (solo moderadores): últimas 30 anotaciones, «Verificar» y «Descargar todas las pruebas» (archivo .json para guardar o entregar a un abogado).
- **Privacidad (RGPD):** el registro **no lee conversaciones privadas**. Solo guarda lo que alguien ha denunciado u ocultado.

## 3. Justificación del cambio en la base de datos (solo añade)
| Qué se añade | Por qué |
|---|---|
| Tabla `gyste_moderation_log` | Guardar las pruebas. Nueva; no toca tablas existentes. |
| Funciones `gyste_private.modlog_*` | Calcular huellas y añadir líneas. No las puede llamar nadie desde la app. |
| Disparadores en `gyste_reports` y `gyste_hidden_posts` | Anotar automáticamente. **Solo leen**; no cambian denuncias ni publicaciones. |
| Disparadores que bloquean UPDATE/DELETE/TRUNCATE del registro | Que la prueba no se pueda alterar. |
| `gyste_moderation_log_verify_v1()` | Verificación; solo moderadores. |

- **No hay** DROP TABLE, DELETE, UPDATE ni TRUNCATE sobre datos. No se tocan usuarios, publicaciones, fotos, vídeos ni mensajes. No cambia la duración de los tokens.
- **Reversión:** `supabase/propuestas/20261222_r208_registro_pruebas.down.sql` quita los dos disparadores de anotación y **conserva** el registro.

## 4. Pruebas reales
- Base PostgreSQL 16 aislada (no producción): SQL aplicado **dos veces** sin error + `tests/db/r208-escenario.sql` → **15 comprobaciones OK** (usuario normal no ve ni escribe el registro; 5 anotaciones en orden; prueba guardada; actor guardado; cadena verificada; moderador y dueño no pueden modificar ni borrar; prueba sobrevive al borrado de la publicación; manipulación forzada detectada en la línea 2; retirada por el sistema; reversión conserva las 7 líneas).
- `node --test tests/*.test.mjs` → **431/431**.
- Navegador real: `tests/eclipse-browser.py` (360 y 1280 px, sin desbordes, contenido malicioso no se ejecuta, verificar y descargar), `admin-browser.py`, `r167-sencillo-browser.py`, `home-feed-layout-browser.py` → OK. `/?app=eclipse` carga `eclipse.webmanifest` y título «GYSTE Eclipse»; `/` sigue con `gyste.webmanifest`.

## 5. Estado
- Parte visual (Eclipse + sección del registro): se publica. Si la tabla aún no existe, el panel dice «El registro de pruebas todavía no está activado en el servidor» y todo lo demás funciona igual.
- **SQL aplicado en producción el 22/12/2026** con la autorización de Jorge («el registro de datos si es necesario hazlo»), migración `r208_registro_pruebas`. Antes de aplicarlo se quitaron las sentencias `DROP ... IF EXISTS` de idempotencia (ahora `CREATE OR REPLACE TRIGGER` y comprobación de la política) y se cerró `modlog_post_snapshot` a usuarios; re-probado en la base aislada: 15/15 OK.
- Comprobado en producción tras aplicarlo: tabla con RLS y 0 filas; 4 disparadores creados; anónimos no leen; nadie puede insertar ni llamar a `modlog_append`; denuncias (0) y publicaciones (26) intactas. Asesor de seguridad: solo avisa de que `gyste_moderation_log_verify_v1` la pueden llamar usuarios con sesión, lo cual es intencionado (dentro comprueba que sea moderador).
- Una prueba completa en producción dentro de una transacción que se deshacía fue **rechazada por el sistema de permisos** y no se ejecutó; la prueba real llegará con la primera denuncia de verdad.
- Próximo: «contenido sensible» difuminado y grupos +18 con la fecha de nacimiento ya existente; acciones avisar/suspender 7 días con su anotación.
