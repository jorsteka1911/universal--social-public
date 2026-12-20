# r183 v3 · «El Patio» — paquete de revisión (para ChatGPT, DeepSeek y el fundador)

**Estado: NO aplicado en producción.** Espera la confirmación final del fundador después de esta revisión.
No borra cuentas, no genera gastos y la Fase 2 (eliminación definitiva) sigue **apagada**.

## 1. Qué migración se quiere aplicar
- Nombre: `gyste_r183_el_patio` (proyecto Supabase `fmmsfyenevlordrupzdw`).
- SQL literal: `supabase/propuestas/20261220_grupo_familiar.sql` — sha256 `7548c3ac7e582deb0de7d2121223c23c8463f06c605dda62ef663a03b7ac575b` — 474 líneas.
- Reversión (apagado sin borrar): `supabase/propuestas/20261220_grupo_familiar.down.sql` — sha256 `43745f5e546096cdc7b4f70eee02f7644e584f9844681ba9fab73e0aa093a272`.
- Rama `claude/gyste-r183-el-patio`, PR https://github.com/jorsteka1911/universal--social-public/pull/151 (borrador).

## 2. Órdenes destructivas
**DROP: 0 · TRUNCATE: 0 · DELETE: 0 · UPDATE sin WHERE: 0 · capturas «when others»: 0.** Lo comprueban pruebas automáticas.
Las únicas menciones a borrar son reglas de claves foráneas que **no se ejecutan ahora**:
- `gyste_family_members.user_id … on delete cascade`: si algún día la Fase 2 (apagada) elimina a un miembro, su fila se va con él.
- `gyste_family_posts.post_id … on delete cascade`: si el autor borra su propia publicación, se va también su registro familiar.
- **El propietario NO tiene cascada**: no se puede eliminar su cuenta sin traspasar antes el Patio (probado: la base lo impide).

## 3. Qué crea y qué toca
**Crea (nuevo y vacío):** tablas `gyste_family_groups`, `gyste_family_members`, `gyste_family_posts`, `gyste_private.family_rate`;
10 funciones públicas (crear, ver invitación, unirse, aceptar seguimientos, publicar, salir, traspasar, enlace nuevo, apagar invitaciones, expulsar);
7 funciones privadas; 3 políticas de lectura.

**Toca datos existentes solo así (siempre con WHERE):**
| Tabla existente | Operación | Cuándo | Filtro |
|---|---|---|---|
| gyste_follows | INSERT … ON CONFLICT DO NOTHING | al unirse o aceptar, solo si **las dos personas aceptaron**, sin bloqueos y con cuentas activas | nunca modifica ni borra filas existentes |
| gyste_post_audience | UPDATE (añadir o quitar a una persona de la lista) | al entrar, salir o ser expulsado | solo filas de **publicaciones familiares de ese Patio** (`post_id in gyste_family_posts del grupo`) |
| posts | INSERT (con la función existente `gyste_publish_with_audience_v1`) | al publicar en El Patio | — |

## 4. Las 12 correcciones de ChatGPT
| # | Corrección | Cómo | Prueba negativa |
|---|---|---|---|
| 1 | Protección r181 | `family_guard_v1()` en todas las funciones; políticas exigen cuenta activa; ocultos los miembros desactivados | C1a–C1f |
| 2 | Bloqueos entre todos | unirse rechazado si hay bloqueo con **cualquier** miembro; si el bloqueo es posterior, no se ven en la lista ni sus publicaciones | C2a–C2c |
| 3 | Seguimientos con permiso | casilla clara antes de unirse, **desmarcada** por defecto; solo con quien también aceptó; desactivar no borra nada | C3a–C3c, navegador [C3] |
| 4 | Traspaso de propiedad | `gyste_family_transfer`; la dueña no puede salir sin traspasar; la cuenta de la dueña no se puede eliminar sin traspaso; `family_handover_v1` para la Fase 2 | C4a–C4h |
| 5 | Publicaciones familiares | registro `gyste_family_posts`; quien sale o es expulsado deja de verlas; quien vuelve ve la historia; bloqueados y desactivados no las ven | C5a–C5f |
| 6 | Simultaneidad | `pg_advisory_xact_lock` por persona y `FOR UPDATE` del Patio | C6a–C6e con conexiones simultáneas reales |
| 7 | Errores | sin `exception when others`: se comprueba antes y todo fallo inesperado se devuelve | prueba unitaria |
| 8 | Código | alfabeto de **32** (no 31: `abcdefghijk` + `mn` + `pqrstuvwxyz` + `23456789`); 256 = 8×32 → uniforme; longitud verificada | C8: 5000 códigos, 0 incorrectos |
| 9 | Invitaciones | caducan (30 días, 1–90), se pueden apagar, 30 consultas/10 min, 20 intentos de unirse/hora, solo el primer nombre de quien invita | C9a–C9e, navegador [C9] |
| 10 | Reversión completa | quita permisos de funciones públicas y privadas y de las tablas; la app muestra «llega muy pronto» | apagado probado + navegador [C10] |
| 11 | Pruebas | escenario + simultaneidad + navegador + regresión | abajo |
| 12 | Publicación | este documento, SQL literal y resultados en la mesa | — |

## 5. Resultados (base aislada PostgreSQL 16 con copia de las reglas de producción; cuentas ficticias; todo se deshace)
```
C1a [C1] cuenta desactivada intenta crear → RECHAZADO (GYSTE_CUENTA_NO_ACTIVA: tu cuenta está desactivada o pendiente de eliminación)
P1 A crea El Patio → código de 10 letras
P2 inserción directa en miembros → RECHAZADO
P3 cambio directo del grupo → RECHAZADO
P3b usuario intenta usar el traspaso interno de la Fase 2 → RECHAZADO
P3c usuario intenta cambiar audiencias internas → RECHAZADO
P4 [C9] anónimo ve la invitación: quien invita = Ana, claves = emoji,expires_at,joined,kind,members,name,owner
P5 código inventado → null
P6 anónimo intenta unirse → RECHAZADO
P7 anónimo lee las tablas → RECHAZADO
P8 X sin unirse ve grupos (esperado 0) → 0
P9 X sin unirse ve miembros (esperado 0) → 0
P10 X intenta cambiar el código → RECHAZADO
P11 [C3] B se une SIN seguimientos → {"id": "67c374b8-ab15-4f0e-b9e3-f7daba04699a", "linked": 0, "already": false}
P12 B se une otra vez → {"id": "67c374b8-ab15-4f0e-b9e3-f7daba04699a", "linked": 0, "already": true}
C3a [C3] seguimientos A↔B creados sin aceptar (esperado 0) → 0
P13 [C3] C se une aceptando (esperado linked 1: solo con A, B no aceptó) → {"id": "67c374b8-ab15-4f0e-b9e3-f7daba04699a", "linked": 1, "already": false}
P14 C ve a los miembros (esperado 3) → 3
P16 [C3] seguimientos entre A, B y C (esperado 2: solo A↔C) → 2
C3b [C3] B acepta después (esperado linked 2) → {"ok": true, "linked": 2}
C3c [C3] al dejar de aceptar no se borra ningún seguimiento (esperado 6) → 6
C2a [C2] persona bloqueada por un MIEMBRO (no la dueña) intenta unirse → RECHAZADO
C2b [C2] E (bloqueada después) ve a C en la lista (esperado 0) → 0
C2c E ve al resto (esperado 3: A, B y ella) → 3
P27 C publica solo para la familia → OK
C5a [C5] intentar publicar en el Patio como «pública» → RECHAZADO
C5b [C5] A ve la publicación familiar (esperado A=1 B=1 E=0 bloqueada X=0) → 1
C5b [C5] B ve la publicación familiar (esperado A=1 B=1 E=0 bloqueada X=0) → 1
C5b [C5] E ve la publicación familiar (esperado A=1 B=1 E=0 bloqueada X=0) → 0
C5b [C5] X ve la publicación familiar (esperado A=1 B=1 E=0 bloqueada X=0) → 0
P24 B sale del grupo → {"ok": true}
C5c [C5] B, tras salir, ve la publicación familiar (esperado 0) → 0
P25 B ya no ve miembros (esperado 0) → 0
C5d [C5] B vuelve y ve la historia familiar (esperado 1) → 1
P19 A expulsa a B → {"ok": true}
C5e [C5] B expulsada ve la publicación familiar (esperado 0) → 0
C5f expulsada intenta volver → RECHAZADO
C1b [C1] C desactivada lee El Patio con su token antiguo (esperado 0) → 0
C1c [C1] C desactivada intenta publicar → RECHAZADO
C1d [C1] C desactivada intenta usar El Patio → RECHAZADO
C1e [C1] A ve la publicación de C desactivada (esperado 0) → 0
C1f A ve a C desactivada en la lista (esperado 0) → 0
C4a [C4] dueña intenta salir sin traspasar → RECHAZADO
C4b [C4] traspasar a quien no es miembro → RECHAZADO
C4c [C4] A traspasa el Patio a C → {"ok": true}
C4d [C4] la antigua dueña ya no puede administrar → RECHAZADO
C4e A (ya miembro) sale → {"ok": true}
C4f [C4] borrar la cuenta de la dueña sin traspaso → RECHAZADO (clave foránea)
C4g [C4] traspaso automático de la Fase 2 (esperado transferred 1, a E) → {"closed": 0, "transferred": 1}
C4h nueva dueña es E → true
C9a [C9] E apaga las invitaciones → {"ok": true}
C9b [C9] invitación apagada no se ve (esperado null) → null
C9c [C9] unirse con invitaciones apagadas → RECHAZADO
C9d [C9] unirse con invitación caducada → RECHAZADO
P22 X con el código antiguo → RECHAZADO
C9e [C9] consultas masivas cortadas tras 29 (esperado ~26-30) → RECHAZADO
P30 [C6] cuarto grupo de la misma persona → RECHAZADO
P31 nombre vacío → RECHAZADO
P31b X, sola, cierra su Patio → {"ok": true}
P31e tras cerrar uno puede crear otro → true
P31g tipo de familia inventado → RECHAZADO
P31f el Patio cerrado se conserva marcado (esperado 1) → 1
C8 [C8] 5000 códigos generados con longitud o caracteres incorrectos (esperado 0) → 0
P26 filas conservadas en el Patio (nunca se borran) → 4
P32 al borrar la cuenta ficticia B (no dueña), sale del grupo (esperado 0) → 0
```
**Simultaneidad (conexiones reales a la vez):**
```
miembros antes: 29
      1 ok
      5 rechazado
[C6a] miembros tras 6 uniones simultáneas (máximo 30): 30
      3 ok
      3 rechazado
[C6b] Patios de Z tras 6 creaciones simultáneas (máximo 3): 3
     10 ok
      2 rechazado
[C6c] Patios de W tras 12 uniones simultáneas (máximo 10): 10
unirse rechazado
cerrar ok
[C6d] Patio cerrado con alguien activo dentro (esperado 0): 0
volver ok
expulsar ok
[C6e] expulsada y a la vez activa (esperado 0): 0
```
**Reversión (aplicar → apagar → volver a encender → escenario completo otra vez):**
```
tras apagar: permisos join=false, preview anónimo=false, leer tablas=false, tablas conservadas=4, funciones conservadas=17
escenario tras volver a encender: 64 comprobaciones, 0 fallos
aplicar dos veces: bloqueado por el candado («ya existe algún objeto con estos nombres; no se aplica nada»)
```

## 6. Lo que NO se ha podido verificar
- Producción: nada aplicado. Tras la autorización, el mismo escenario se ejecutará en producción dentro de un bloque que se deshace.
- La copia de las reglas de producción en la base aislada se hizo leyendo sus definiciones (`tests/db/r183-preparar-base-aislada.sql`).
- Una persona expulsada que ya tenía seguimientos mutuos los conserva (son seguimientos normales; cada uno puede quitarlos).
- Fuera de El Patio: el resto de publicaciones privadas siguen las reglas existentes de r181.

## 7. Precauciones antes de aplicar (respuesta a DeepSeek)
- **Rama de Supabase**: es un servicio de pago → no se crea (regla: sin gastos). Entorno de pruebas = base aislada.
- **Copia de seguridad**: antes de aplicar se guarda la huella de **contenido** (md5 de todas las filas ordenadas) de `gyste_follows`, `gyste_post_audience` y `posts`, y se compara después: solo pueden cambiar por acciones de El Patio.
- **Storage / Vault / cron**: no aplican a El Patio (no toca archivos ni programa tareas). Se exigirán en la Fase 2.

## v4 — correcciones de la revisión de ChatGPT sobre v3 (commit 7c5d006)

| Punto pedido | Qué cambia en el SQL | Prueba |
|---|---|---|
| A. Intentos fallidos contados aunque falle | `gyste_family_join` ya no lanza errores en los fallos esperados: devuelve `{ok:false, error:'GYSTE_FAMILIA_…'}` y la transacción se confirma con el intento anotado | Escenario V4A1–V4A3; concurrencia `[v4-A]`: 22 fallos en 22 transacciones → contador 22; el intento 23, incluso con un código bueno → DEMASIADOS |
| B. Publicar y cambiar audiencia frente a entradas, salidas y expulsiones simultáneas | `gyste_family_publish` y `gyste_family_set_follow` cierran la fila del Patio (`FOR UPDATE`) antes de mirar quién está, igual que unirse, salir, expulsar y traspasar | Concurrencia `[v4-B]`: 6 rondas de publicar + unirse (+ expulsar, + salir) a la vez → 0 personas activas fuera de la audiencia y 0 personas que ya no están dentro |
| C. Propietario en Patios cerrados o sin sucesor | `owner_id` admite vacío con `ON DELETE SET NULL`, y la comprobación `owner_open_chk` exige propietario en todo Patio ABIERTO. `family_handover_v1` cierra los Patios sin sucesor | Escenario C4f (abierto → bloqueado), V4C1–V4C6 (cerrado → la cuenta ficticia se puede eliminar, el Patio se conserva sin referencia; traspaso automático sin sucesor → cerrado) |
| D. Seguimientos mutuos desactivados por defecto | `gyste_family_create(… p_follow default false)`; la casilla de crear sale sin marcar | Escenario V4D; pruebas unitarias v4 |
| E. Traspaso respeta límites | `gyste_family_transfer` toma el candado de quien recibe (orden persona → Patio, igual que unirse) y comprueba sus 3 Patios propios abiertos | Escenario V4E2–V4E3; concurrencia `[v4-E]`: traspaso + 2 creaciones a la vez → nunca más de 3 |
| F. Pruebas | `tests/db/r183-patio-escenario.sql` (V4…), `tests/db/r183-concurrencia.sh` (`[v4-…]`), `tests/patio.test.mjs` (v4) | Todas pasan en la base aislada local PostgreSQL 16 |

Límite conocido (honesto): si una función falla por un error **inesperado** (no uno de los previstos), la transacción
entera se deshace y ese intento no queda contado; PostgreSQL no tiene transacciones autónomas sin extensiones
adicionales. Los fallos previstos (enlace no válido, caducado o apagado; expulsado; bloqueo; lleno; límite) sí cuentan.

Estado: **NO aplicado en producción.** Fase 2 apagada. Sin gastos.

## v5 — dos ajustes de la revisión de ChatGPT sobre v4

| Punto | Cambio | Prueba (base aislada) |
|---|---|---|
| F. Invitación de una dueña desactivada | `gyste_family_join` responde `{ok:false, error:'GYSTE_FAMILIA_NO_EXISTE'}` si la dueña no tiene la cuenta activa (la vista previa ya devolvía null) | V5F1–V5F4: rechazado, no queda dentro; al reactivarse la dueña, sí se puede |
| G. Lectura con cuenta desactivada y sesión antigua, también fuera de El Patio | Regla RESTRICTIVA nueva `gyste_family_posts_guard` en `public.posts` con `gyste_private.family_post_ok_v1` (SECURITY DEFINER): una publicación del Patio solo la leen la autora o un miembro activo del Patio abierto, siempre con la cuenta activa | Antes de v5 se reprodujo el fallo (la cuenta desactivada leía 1). V5G1–V5G7: por id, por perfil y por texto → 0; autora desactivada → 0; persona ajena → 0; publicación pública normal → sin cambios |

- Apagado (`.down.sql`): conserva el permiso de `family_post_ok_v1`. Si se quitara, fallarían todas las consultas de publicaciones. Comprobado: tras apagar, las publicaciones se leen y unirse queda denegado.
- Concurrencia: todas las pruebas C6 y v4 siguen pasando.

Nota para revisión: fuera de El Patio, las publicaciones con audiencia «selected» normales dependen de las reglas r181 ya existentes. Esta v5 no las cambia.
