# Plan: avisos de red social (amistad, menciones y publicaciones) — 19/12/2026

Estado: **propuesta v2, NO aplicada** (ajustada a las condiciones del 19/12: copia de seguridad, máx. 5 menciones, control anti-cansancio). Archivos: `supabase/propuestas/20261219_avisos_red_social.sql` (cambio) y
`supabase/propuestas/20261219_avisos_red_social.down.sql` (vuelta atrás).

## Lo que ya existe (comprobado leyendo la base de datos, sin cambiar nada)
- Avisos de: seguir («ha comenzado a seguirte»), comentarios, reacciones, mensajes y llamadas.
- Todo aviso nuevo se envía ya al teléfono (disparador `gyste_push_notice_v2`), así que los avisos nuevos llegarán solos.
- No existen las menciones con @usuario.

## Qué cambia
| Situación | Aviso que recibe la otra persona |
|---|---|
| Envías una solicitud de amistad | «Jorge te envió una solicitud de amistad» |
| Te aceptan | «Hija aceptó tu solicitud de amistad. Ya sois amigos» |
| Escribes @usuario en una publicación o comentario | «Jorge te mencionó en una publicación / en un comentario» |
| Publicas algo (público o para amigos) | Tus amigos: «Jorge publicó algo nuevo» |

Protecciones: nada a quien te bloquea o bloqueas; «solo yo» y audiencias elegidas no avisan; en publicaciones para
amigos solo se avisa a amigos; máximo 10 menciones por texto y 200 amigos por publicación; quien ya fue mencionado no
recibe un segundo aviso por la misma publicación; un fallo del aviso nunca impide publicar.

## El único paso delicado
Para admitir los tipos nuevos (`friend`, `mention`, `post`) hay que **sustituir la regla de tipos permitidos**
(`DROP CONSTRAINT` + `ADD CONSTRAINT`). No borra ni cambia ningún aviso: la regla nueva incluye todos los tipos antiguos.
Como tu norma prohíbe DROP sin permiso, este paso necesita tu autorización expresa.

## Pruebas hechas (PostgreSQL 16 local, copia de la estructura; tu base de datos no se tocó)
- Solicitud, aceptación, menciones (públicas, para amigos, bloqueos, usuario inexistente, mencionarse a sí mismo),
  aviso de publicación a amigos y no a quien no es amigo, «solo yo» sin avisos, demostración sin avisos.
- Vuelta atrás: deja la regla y los disparadores como estaban; los avisos creados se conservan (pasan a «follow»/«comment»).

## Después de aplicarlo (en la app, sin base de datos)
- Botón «Ver publicación» en los avisos de mención y publicación.
- Al escribir «@» en publicaciones y comentarios, sugerir nombres de amigos.

## No incluido
- Foto de la persona dentro del aviso del teléfono (cambio en la función `gyste-push-v2`, plan aparte).
- Grupos: GYSTE todavía no tiene chats de grupo; las menciones en grupos llegarán cuando existan.

## v2 (19/12/2026)
- Comprobación de solo lectura: la regla es un **CHECK** sobre una columna `text` (no ENUM). Avisos existentes: follow 20,
  like 4, message 50, comment 2, call 150 (total 226). Los cinco tipos están en la regla nueva: ninguno queda fuera.
- Copia de seguridad dentro de la misma transacción (esquema `gyste_backup_20261219_avisos`, cerrado), con comprobación
  de que tiene las mismas filas; si no coinciden, no se aplica nada.
- Menciones: máximo 5 por texto, sin repetidos, nunca a uno mismo ni a bloqueados; usuarios de hasta 40 caracteres.
- «Publicó algo nuevo»: solo amigos, nunca bloqueados, máximo 1 por autor y amigo cada 12 horas, máximo 50 amigos.
- Pruebas locales (PostgreSQL 16): todo lo anterior, la copia de seguridad, un fallo a mitad (no queda nada aplicado) y la reversión.
- Pendiente de decisión: preferencias por persona (qué avisos recibir) necesitan una tabla nueva con sus propias reglas
  de privacidad (RLS), algo que la condición «no tocar RLS» no permite. Alternativa sin base de datos: elegir en la app qué
  tipos se muestran en la lista de avisos (los avisos del teléfono seguirían llegando).
