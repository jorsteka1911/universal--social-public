# r181 · «Eliminar mi cuenta» y «Desactivar temporalmente» — Fase 1 APLICADA, Fase 2 apagada

Estado (2026-12-20): **Fase 1 v4 aplicada en Supabase** con autorización expresa del fundador (migración
`20261219224214 gyste_r181_eliminar_cuenta_fase1_v4`, commit 31df214). **Fase 2 NO aplicada** (sin borrado definitivo,
sin pg_cron). La pantalla de la app **no está publicada** (esta rama no está integrada en `main`): ningún usuario real
puede todavía pedir la eliminación. Resultados abajo, en «Aplicación en producción».

## Por qué así (compatible con Google Play)
Google Play exige que quien crea una cuenta pueda pedir su eliminación **dentro de la app** y en **una página web**.
Permite un plazo de espera si se explica claramente. Elegimos **28 días de recuperación** (borrado suave) en vez de borrado
inmediato: un error o un robo de sesión no destruye la cuenta, y la persona puede arrepentirse.

## Flujo
1. Perfil → «Desactivar o eliminar mi cuenta» (o directamente `/eliminar-cuenta.html` desde cualquier navegador).
2. **Verificación de identidad:** escribir correo y contraseña. El servidor comprueba en el token (`amr`) que la contraseña
   se escribió hace menos de 10 minutos; una sesión vieja o robada no sirve.
3. **Doble confirmación:** casilla «He leído…» + escribir `ELIMINAR` (o `DESACTIVAR`) + confirmación final.
4. **Desactivar:** nadie ve su perfil, publicaciones, historias ni comentarios. Sin plazo. Al volver a entrar: «Reactivar mi cuenta».
5. **Eliminar:** igual que desactivar durante 28 días + fecha de borrado. Al volver a entrar: «Recuperar mi cuenta».
6. Se cierra la sesión en todos los dispositivos.
7. Día 28+: el fundador pulsa «Procesar eliminaciones vencidas» (función `gyste-account-purge`, gratuita). Más adelante,
   si quieres, se automatiza cada día con `pg_cron` (gratis), solo con tu autorización.

## Reglas de seguridad (comprobadas en una base aislada con cuentas ficticias)
- Solo `auth.uid()`: nadie puede pedir, cancelar ni borrar la cuenta de otra persona (prueba R4: 0 filas / sin permiso).
- **Cuenta del fundador protegida** en 3 sitios: al pedir (R3), al preparar el borrado (R7) y en la lista de vencidas.
- Desde la app nadie puede ejecutar el borrado definitivo (R5: sin permiso).
- No se puede borrar antes de 28 días (R6).
- Sin `DROP TABLE`, sin `TRUNCATE`, sin `DELETE` sin `WHERE`. Cada borrado lleva `WHERE` con esa única cuenta.

## Qué pasa con cada cosa (al terminar los 28 días)
| Dato | Qué pasa | Por qué |
|---|---|---|
| Sus publicaciones, reels, historias, comentarios | **Se borran** | Son suyos |
| Comentarios y reacciones de OTROS en sus publicaciones | **Se borran con la publicación** | Ya existe así en la base (`ON DELETE CASCADE`); sin la publicación no tienen dónde mostrarse |
| Sus comentarios en publicaciones de otros | **Se borran**; las respuestas de otros a ese comentario **se conservan** | Las respuestas quedan sueltas (`SET NULL`) |
| Republicaciones de OTROS de sus publicaciones | **Se conservan** (dejan de enlazar) | Son de otras personas |
| Mensajes que ESA cuenta envió | **Se borran** | Son sus datos |
| Mensajes que OTRAS personas le enviaron | **Se conservan** para quien los escribió, como «Usuario eliminado» (solo lectura) | Corrección 1 (Fase 2): el destinatario pasa a vacío; la app ya lo muestra |
| Invitaciones de llamada | **Se borran** | Caducan en segundos; no tienen valor |
| Comentarios de otros en publicaciones de esa cuenta | **Se borran con la publicación** | Igual que cuando alguien borra hoy una publicación suya |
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
6. Para no esperar 28 días en la prueba: con tu autorización, adelanto la fecha **solo de la cuenta A** y pulsas «Procesar».
   Comprueba: A ya no puede entrar; B sigue funcionando; el comentario de B en una publicación de otra persona sigue.

## Correcciones r181 pedidas por ChatGPT y DeepSeek (todas probadas en base aislada con cuentas ficticias)

| # | Corrección | Dónde | Prueba |
|---|---|---|---|
| 1 | No destruir los mensajes que otros enviaron | Fase 2 `gyste_purge_prepare_v1` + chat «Usuario eliminado» | base aislada: «O1 a U → Usuario eliminado» conservado; navegador 360/390 |
| 2 | Borrado automático y gratuito | Fase 2: pg_cron diario 03:17 UTC + llave de un solo uso (10 min) + interruptor `GYSTE_PURGE_ENABLED` + máx. 20 por día | llave válida una sola vez; sin vencidas no llama a nada |
| 3 | Fundador protegido | Fase 1: id fijo + tabla; disparadores en solicitudes, en `auth.users` (borrado) y en la fila de fundadores | rechazo por la app, por el servidor y por SQL directo; si el id fijo no coincide, la migración entera no se aplica |
| 4 | Sesiones antiguas sin poder actuar | Fase 1: se cierran todas sus sesiones al pedirlo + disparador que bloquea escrituras nuevas (publicar, comentar, mensajes, reacciones, seguir, historias, votos, llamadas) y escrituras hacia la cuenta oculta | 5 intentos de U y 3 de O1 rechazados; O1 sigue funcionando normal con otros |
| 5 | Archivos de Storage | `purge-core.js` (solo carpeta propia, lotes de 100, si falla no borra el usuario) | 6 pruebas con cliente simulado; real solo en Fase 2 |
| 6 | Republicaciones | Ya seguro: solo se republican publicaciones públicas, la republicación no copia el contenido y el original se lee con RLS (si está oculto o borrado: «Publicación original no disponible») | revisado en `index.html` `postCard` |
| 7 | Sin contraseña | Se acepta identificarse hace <10 min por contraseña, código o enlace al correo; la web tiene «No tengo o no recuerdo la contraseña» | navegador: código malo rechazado |
| 8 | Google Play y RGPD | `docs/r181-cumplimiento-google-play-rgpd.md` | — |
| 9 | Pruebas aisladas | base PostgreSQL 16 local con 4 cuentas ficticias | ver arriba + revertir y volver a aplicar |
| 10 | Evidencias | mesa compartida (issue #1) | — |

Archivos SQL: `supabase/propuestas/20261219_eliminar_cuenta_fase1.sql` (+ `.down.sql`) y `..._fase2.sql` (+ `.down.sql`).
La función del servidor debe desplegarse con «verificar JWT» desactivado (hace su propia comprobación: llave o fundador), como `gyste-push-v2`.

## Segunda revisión de ChatGPT (v3 de la Fase 1) — todo probado en base aislada, NADA aplicado en producción

| # | Pedido | Qué se hizo | Prueba |
|---|---|---|---|
| 1 | Mantener los DELETE que cierran sesiones | Se mantienen: `delete from auth.refresh_tokens where user_id = <su id>` y `delete from auth.sessions where user_id = <su id>`, solo dentro de la función y solo para quien lo pide | sesiones de U = 0 tras pedirlo; las 2 sesiones de O1 intactas |
| 2 | Proteger INSERT, UPDATE y DELETE de cuentas desactivadas | 29 disparadores `gyste_block_hidden_account` (crear, cambiar y borrar) + Storage (subir, cambiar, borrar) + Realtime (enviar). Las operaciones del servidor (sin usuario) siguen permitidas. Excepción a propósito: puede quitar la suscripción push de su móvil | 16 escrituras de U rechazadas; 5 intentos de O1 hacia U rechazados; escritura del servidor permitida |
| 3 | Recuperar solo con autenticación reciente y sesión viva | `gyste_cancel_account_deletion` exige identificación de <10 min **y** que el `session_id` del token exista en `auth.sessions` | R10: el token de la sesión cerrada NO reactiva; R11: sesión nueva pero identificación de hace 1 h NO reactiva; sesión nueva reciente SÍ |
| 4 | Copia verificada por igualdad de registros y contenido | Copia de solicitudes + foto de todas las políticas (`pg_policies`) y disparadores (`pg_get_triggerdef`) y comprobación `EXCEPT ALL` en los dos sentidos; al final se repite contra las políticas y disparadores antiguos | si algo difiere, se cancela todo |
| 5 | CREATE OR REPLACE no debe sustituir nada | Ahora es `create function` / `create trigger` normal y, antes, un bloque comprueba que no exista ninguna de las 12 funciones, ninguno de los 4 nombres de disparador ni políticas `gyste_account_hidden%` | aplicar dos veces → «ya existen funciones… no se aplica nada»; una función previa con el mismo nombre queda intacta |
| 6 | Auditar Storage, Realtime, RPC y tablas | Ver «Auditoría» abajo | — |
| 7 | Fallo del navegador bajo carga, con causa | 3 causas reales en la app (no en el ordenador), ver abajo | prueba original 8/8 en paralelo |
| 8 | Repetir pruebas | unitarias, navegador, base aislada, pruebas de romper | ver PR |
| 9 | 28 días y Fase 2 apagada | `purge_after = now() + 28 días`; la Fase 2 no se aplica, la función de borrado no se despliega y su interruptor está apagado | «días para arrepentirse = 28» |
| 10 | Evidencias en la mesa | issue #1 del repositorio compartido | — |

### Auditoría (punto 6)
- **Funciones RPC:** las únicas `SECURITY DEFINER` públicas que puede llamar un usuario son las de llamadas (`gyste_call_invite_*`) y ahora las 3 de esta función; el resto respeta RLS. Las llamadas a una cuenta oculta se rechazan con el disparador de `gyste_call_invites`.
- **Tablas:** 9 políticas restrictivas de lectura (publicaciones, perfiles, historias, comentarios, presencia, seguimientos, negocios, productos, comentarios editoriales) y 29 disparadores de escritura.
- **Storage:** política restrictiva en `storage.objects` (leer, subir, cambiar, borrar). **Límite conocido:** los cubos `media`, `gyste-media` y `gyste-profile-images` son públicos: quien ya tenga el enlace directo a una foto puede seguir abriéndola durante los 28 días (Supabase sirve esos enlaces sin pasar por RLS). Las fotos se borran de verdad solo en la Fase 2. La función `private.can_sign_feed_media` firma enlaces de vídeos privados según las publicaciones visibles, que ya ocultan a la cuenta.
- **Realtime:** la publicación `supabase_realtime` está vacía (no se emiten cambios de tablas); las señales de llamada (`realtime.messages`) quedan bloqueadas para la cuenta oculta en enviar y recibir.

### Fallo del navegador bajo carga (punto 7) — causas reales
1. **Bloque «Personas que quizá conozcas»** cargaba tarde y crecía 257 px, empujando el feed justo cuando la persona (o la prueba) iba a tocar «⋯». Ahora reserva su alto mientras carga.
2. **Vídeos del feed** sin tamaño reservado: al cargar crecían ~370 px. Ahora reservan una caja 4:5 (máx. 520 px); el vídeo se ve entero dentro.
3. **Estimación de alto** de las publicaciones con vídeo (420 px frente a ~850 reales): saltaban al aparecer. Ahora se estima 860 px.
4. **«Empezar de cero» en Tu algoritmo:** una señal pendiente se volvía a guardar después de borrar. Ahora se detiene antes de borrar.
Medido: el botón «⋯» se movía 257–466 px; ahora ≤ 2 px. La prueba original pasa 8 de 8 veces en paralelo (antes fallaba 3 de 4).

## Revisión final de ChatGPT (v4) — comprobaciones previas a aplicar
1. **Sección 14 duplicada:** el archivo original NO la tiene (15 `create policy` en v3, sin repetidos); fue un fallo al copiar.
2. **Escritura directa en solicitudes de baja: FALLABA en v3.** Producción ya tenía la política `deletion_request_cancel_own_pending` y el permiso DELETE: una cuenta desactivada con un token antiguo (válido hasta que caduque) podía borrar su solicitud y reactivarse sin identificarse. Probado en base aislada: v3 `DELETE 1` (se reactivaba); v4 `DELETE 0` (sigue desactivada). v4 añade 3 políticas RESTRICTIVAS (`gyste_account_hidden_requests_no_insert/update/delete`) que solo permiten cambios mediante las funciones seguras; la política antigua no se toca. INSERT/UPDATE directos ya estaban bloqueados (sin permiso).
3. **Candado de reversión reforzado:** exige la copia Y la instalación completa (12 funciones, 18 políticas, 32 disparadores). Probado: sin aplicar → rechazo; instalación incompleta → rechazo sin tocar nada; revertir dos veces → rechazo.
4. **Realtime con conexiones ya abiertas (límite conocido):** según la documentación de Supabase, los permisos de Realtime se calculan al unirse al canal y se guardan durante la conexión; se recalculan al enviar un token nuevo y la conexión se cierra cuando el token caduca. Como al desactivar se cierran todas las sesiones y se borran los tokens de renovación, la cuenta no puede conseguir un token nuevo: **una llamada ya abierta puede seguir hasta que caduque su token (máximo la duración del token, normalmente 1 hora)**. No puede crear llamadas nuevas (disparador en `gyste_call_invites`) ni escribir nada en la base. Para acortarlo, sin coste: reducir la duración del token en Supabase → Authentication → (JWT expiry), decisión del fundador.

## Aplicación en producción (2026-12-20) — Fase 1 v4

**Antes de aplicar**
- Huellas sha256 iguales al commit 31df214: `20261219_eliminar_cuenta_fase1.sql` = `26f914b6…3bfa41`,
  `.down.sql` = `26d8ee58…650f4c`.
- Foto inicial: 9 usuarios, 25 publicaciones, 5 comentarios, 50 mensajes, 229 avisos, 1 historia, 31 reacciones,
  153 invitaciones de llamada, 15 seguimientos, 61 archivos, 151 políticas, 31 disparadores, 0 solicitudes.

**Aplicación (una sola transacción)**
- Copia de seguridad `gyste_backup_20261219_r181` comprobada: 151 políticas, 31 disparadores, 0 solicitudes; no accesible
  para usuarios.
- Después: 169 políticas y 63 disparadores (+18 y +32 de r181), 12 funciones. Políticas y disparadores anteriores intactos.
- Las 62 definiciones instaladas son idénticas (md5) a las probadas en la base aislada.
- Huellas de publicaciones, mensajes y usuarios idénticas tras aplicar. Cuenta del fundador presente y activa.

**Prueba real con 2 cuentas ficticias** (`tests/db/r181-prueba-produccion.sql`; todo dentro de un bloque que se deshace:
no quedó ninguna cuenta ficticia, comprobado con 0 filas `@gyste.invalid`)
- Regresión con cuentas activas: publicar, comentar, reaccionar (publicación y reel), seguir, historia, mensajes en los
  dos sentidos, llamada de voz + aceptar, videollamada, 7 avisos generados → todo OK.
- Intentos de saltarse protecciones, todos rechazados: palabra en minúsculas, identificación de hace 1 h, crear la
  solicitud directamente, anónimo, fundador desde la app.
- Desactivar: sesiones de U 0, tokens de renovación 0, sesión de O intacta. Con su token antiguo U no puede borrar ni
  cambiar su solicitud (0 filas / sin permiso), ni reactivarse, publicar, editar, borrar, comentar, reaccionar, escribir,
  publicar historia, seguir, llamar ni contestar la videollamada pendiente. Permiso Realtime de U: 0.
- O hacia U desactivada: mensaje, comentario, reacción, llamada y videollamada rechazados («esta cuenta no está
  disponible»). O no puede borrar la solicitud de U. O, el anónimo y el fundador dejan de ver lo de U; U ve lo suyo.
- Recuperar: con identificación vieja se rechaza; con identificación reciente funciona y todo vuelve a verse.
- Eliminar: plazo de 28 días. Fase 2: 0 funciones, sin pg_cron.
- Fundador por el servidor: solicitud, borrado de usuario y borrado de la fila de fundadores rechazados; intacto.

**Llamadas ya establecidas**
- Una videollamada aceptada sigue «accepted» en el registro tras desactivar, pero U pierde el permiso Realtime (0) y O
  lo conserva (1). O puede seguir videollamando a otras cuentas activas.
- **Límite conocido:** una conexión WebSocket ya abierta guarda los permisos hasta que caduca el token (normalmente
  ≤ 1 h). No se ha cambiado la duración de los tokens (instrucción del fundador). Las sesiones y tokens de renovación se
  borran, así que no puede renovar.

**Actividad real después de aplicar** (prueba de que no se rompió nada): un registro nuevo (10 usuarios) y un «me gusta»
real con su aviso. La huella de mensajes no cambió.

**Rendimiento (ms de media, antes → después):** inicio 3,65 → 3,14; perfiles 4,00 → 3,33; comentarios 1,92 → 1,76;
historias 0,06 → 0,06; mensajes 0,18 → 0,18; **listado de archivos con sesión 1,67 → ~4,5** (por la comprobación fila a
fila de cuenta visible; anónimo 0,44). Se considera menor, no regresión grave: no se revierte. Optimización posible más
adelante, solo con autorización.

**Avisos de seguridad de Supabase:** nuevo aviso (WARN) porque las 3 funciones r181 se pueden ejecutar con sesión; es
intencionado (igual que las de llamadas). Lo demás ya existía antes.

**No verificado todavía:** prueba completa por HTTP/Auth/WebSocket real desde la app, teléfono real, y el comportamiento
de una conexión abierta hasta que caduca el token.

**Reversión:** `20261219_eliminar_cuenta_fase1.down.sql` (con candado; no se ha ejecutado).
