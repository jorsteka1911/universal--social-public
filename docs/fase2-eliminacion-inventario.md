# Fase 2 · Eliminación definitiva de cuentas — Inventario de datos (v1)

**Estado:** solo análisis. Lectura de producción (proyecto `fmmsfyenevlordrupzdw`, 2026-12-20) **sin cambiar nada**.
No se ha activado ningún borrado ni se ha eliminado ninguna cuenta. La activación necesita una autorización
independiente del fundador después de la revisión de ChatGPT.

Datos generales en el momento de la lectura: 10 usuarios, 25 publicaciones, 50 mensajes, 61 archivos en Storage,
0 solicitudes de eliminación (`gyste_account_deletion_requests`).

## 1. Tablas que apuntan a un usuario

Leyenda «al borrar el usuario de Auth»: **c** = se borra en cascada, **n** = se pone a NULL, **—** = sin clave
foránea (quedaría huérfano si no se limpia a mano).

| Tabla | Columna | Al borrar | Decisión propuesta para la Fase 2 |
|---|---|---|---|
| auth.identities, sessions, mfa_*, one_time_tokens, oauth_*, webauthn_* | user_id | c | Se van con el usuario de Auth (revoca sesiones). |
| auth.scim_users | user_id | n | Sin uso; comprobar. |
| gyste_admin_private.founders | user_id | c | **Fundador protegido: el proceso se niega antes de tocar nada.** |
| gyste_private.birth_dates (r182) | user_id | c | Se borra (requisito 6). Verificación explícita en las pruebas. |
| gyste_private.gyste_comments_backup_before_* (2 tablas) | user_id | — | **Copias internas con datos personales: borrar las filas del usuario** (requisito 16). |
| gyste_private.push_jobs_v2 | (token) | — | Revisar si guarda el destinatario. |
| gyste_account_deletion_requests | user_id | c | Se conserva hasta el final; luego solo queda el registro anónimo (ver §4). |
| gyste_profiles, perfiles (antigua: id, nombre, correo) | user_id / id | c / **—** | `perfiles` no tiene clave foránea: **borrar a mano** (tiene correo). |
| posts, gyste_comments, reactions, photo_reactions | user_id | c | Se borran. Comentarios/reacciones de otros en sus publicaciones caen con la publicación. |
| gyste_stories | user_id | c | Se borran. |
| gyste_story_polls | created_by | — | **Borrar a mano** (y sus votos). |
| gyste_story_poll_votes | user_id | — | **Borrar a mano.** |
| gyste_follows (ambas columnas), gyste_blocks (ambas) | * | c | Se borran. |
| gyste_messages | sender_id, recipient_id | c | ⚠️ **Hoy borraría también lo que otras personas escribieron a esa cuenta.** Ver §3. |
| gyste_notifications | user_id / actor_id | c / n | Avisos propios se borran; en avisos de otros el autor queda vacío. |
| gyste_push_subscriptions | user_id | c | Se borran (requisito 9). |
| gyste_push_receipts, gyste_push_subscribe_rate_limits | user_id | — | **Borrar a mano.** |
| gyste_push_failed_deliveries, gyste_push_rate_limits | sender_id / recipient_id | — | **Borrar a mano.** |
| gyste_push_delivery_log | device_id / subscription_id | — | Borrar las filas de sus dispositivos. |
| gyste_call_invites | caller_id, recipient_id | — | **Borrar a mano** + cortar llamadas activas (§5). |
| gyste_businesses | owner_id | c | Se borran. |
| gyste_products, gyste_post_tags | owner_id | — | **Borrar a mano** (si no, quedan productos huérfanos visibles). |
| gyste_spaces | owner_id | n | El espacio público sigue existiendo sin dueño (decidir si pasa al fundador). |
| gyste_post_audience | owner_id / member_ids[] | c / — | Quitar su id de las listas de otras personas. |
| gyste_hidden_posts, gyste_saved_posts, gyste_reports, gyste_feedback | * | c | Se borran (las denuncias contra otros pueden necesitar conservación legal: decidir). |
| gyste_editorial_* , gyste_reel_comment_hearts, gyste_notice_prefs, gyste_privacy_settings, gyste_presence, gyste_moderators | user_id | c | Se borran. |
| gyste_family_groups / members (r183, si se aplica) | owner_id / user_id | c | Se borran; el Patio de quien lo creó desaparece para todos. Decidir si pasa a otro miembro. |

## 2. Archivos (Storage)

| Bucket | Público | Objetos | Carpeta por usuario |
|---|---|---|---|
| gyste-media | sí | 42 | `<uid>/…` |
| gyste-profile-images | sí | 9 | `<uid>/…` |
| gyste-chat-media | no | 7 | `<uid>/…` |
| gyste-private-media | no | 2 | `<uid>/…` |
| gyste-story-media | no | 1 | `<uid>/…` |
| gyste-reel-comment-media | no | 0 | — |
| media | sí | 0 | — |

Todos los objetos tienen `owner`. Regla propuesta: borrar **solo** objetos con `owner = uid` **y** cuya primera carpeta
sea `uid`; cualquier diferencia se registra y se deja para revisión manual (requisito 7). El borrado de archivos se hace
con la API de Storage (no con SQL directo sobre `storage.objects`).

## 3. Mensajes de terceros (requisito 8)

Hoy `gyste_messages` borra en cascada por remitente **y** destinatario. Propuesta (a decidir y revisar):
- Mensajes **escritos por la cuenta eliminada**: se borran (texto y adjuntos).
- Mensajes **escritos por otras personas a la cuenta eliminada**: no tienen ya destinatario; se borran también,
  porque nadie más que el remitente los ve y el remitente conserva su copia local solo si la tiene. Alternativa:
  conservarlos con destinatario «Cuenta eliminada» (requiere cambiar la clave foránea a SET NULL — cambio de esquema).

## 4. Registro sin datos personales (requisito 15)

Tabla privada nueva propuesta `gyste_private.account_purge_log`: id de ejecución, hash con sal del uid (no el uid),
etapa, número de filas/archivos por etapa, error resumido, fechas. Sin nombre, correo ni contenido.

## 5. Llamadas (requisito 10)

Borrar `gyste_call_invites` no corta una conexión WebRTC ya establecida: el audio/vídeo va entre teléfonos.
Medidas previstas: (1) al desactivar (Fase 1) la cuenta ya no puede iniciar ni aceptar llamadas; (2) la app cuelga si su
sesión deja de ser válida al refrescar; (3) prueba real con dos teléfonos pendiente — no se da por resuelto.

## 6. Pendiente de revisar antes del SQL

- Funciones existentes de la Fase 1: `gyste_request_account_deletion`, `gyste_cancel_account_deletion`,
  `gyste_account_status`, `account_deletion_preflight`.
- Funciones de borde (Edge Functions) que guardan datos por usuario.
- Copias de seguridad de Supabase en plan gratuito: qué conserva y durante cuánto tiempo (requisito 16).
- Tablas `jordaykat_*`: no tienen usuario (conocimiento general) — confirmar.
