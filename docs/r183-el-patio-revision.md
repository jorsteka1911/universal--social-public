# r183 v2 · «El Patio» — paquete de revisión (para ChatGPT y el fundador)

**Estado: NO aplicado en producción.** Espera la autorización del fundador después de esta revisión.
No borra cuentas, no genera gastos y no toca la Fase 2 (la eliminación definitiva sigue apagada).

## 1. Qué migración se quiere aplicar
- Nombre: `gyste_r183_el_patio` (proyecto Supabase `fmmsfyenevlordrupzdw`).
- Archivo: `supabase/propuestas/20261220_grupo_familiar.sql` — sha256 `1791aa41364dda783b79fcc04792be6abebcd82281d21862015240a3fb48d926`.
- Rama `claude/gyste-r183-el-patio`, PR https://github.com/jorsteka1911/universal--social-public/pull/151 (borrador).

## 2. Por qué Supabase muestra «potencialmente destructiva»
Supabase muestra ese aviso para **cualquier** migración. Esta versión v2 **no contiene ninguna orden de borrar**:
0 `DROP`, 0 `TRUNCATE`, 0 `DELETE` (lo comprueba una prueba automática, `tests/patio.test.mjs`).
Salir de un Patio, quitar a alguien o cerrar un Patio solo **marca** la fila (`left_at`, `closed_at`).
La única mención a «delete» es la regla `ON DELETE CASCADE` de las claves foráneas: no se ejecuta ahora; solo
indica que, si algún día se elimina definitivamente una cuenta (Fase 2, apagada), sus filas de El Patio se van con ella.

## 3. Qué datos, tablas y funciones afecta
**Nada existente cambia.** Solo crea:
- Tablas nuevas y vacías: `public.gyste_family_groups`, `public.gyste_family_members` (RLS activado; nadie puede
  escribir directamente; solo los miembros activos leen su grupo).
- Funciones nuevas: `gyste_family_create`, `gyste_family_preview` (también sin sesión, solo nombre/símbolo/tipo/
  nombre de quien invita/número de miembros), `gyste_family_join`, `gyste_family_leave`, `gyste_family_new_code`,
  `gyste_family_remove`, y privadas `gyste_private.family_member_v1`, `gyste_private.family_code_v1`.
- 2 políticas de lectura.
- Efecto en datos existentes: al **unirse** alguien, se crean seguimientos mutuos (`gyste_follows`) con los miembros,
  respetando bloqueos y cuentas desactivadas. Son seguimientos normales que cada persona puede quitar.
- Candado: si ya existe algo con estos nombres, no aplica nada.

## 4. Resultados de las pruebas de seguridad (base aislada PostgreSQL 16, cuentas ficticias, todo se deshace)
```
P1 A crea El Patio → código de 10 letras
P2 inserción directa en miembros → RECHAZADO
P3 cambio directo del grupo → RECHAZADO
P4 anónimo ve la invitación → {"kind": "familia", "name": "El Patio de los Pérez", "emoji": "🌴", "owner": "Alguien", "joined": false, "members": 1}
P5 código inventado → null
P6 anónimo intenta unirse → RECHAZADO
P7 anónimo lee las tablas → RECHAZADO
P8 X sin unirse ve grupos (esperado 0) → 0
P9 X sin unirse ve miembros (esperado 0) → 0
P10 X intenta cambiar el código → RECHAZADO
P11 B se une (código en mayúsculas) → {"id": "3bf89d44-4b40-450c-9912-a98a1b5a1f07", "linked": 1, "already": false}
P12 B se une otra vez → {"id": "3bf89d44-4b40-450c-9912-a98a1b5a1f07", "linked": 0, "already": true}
P13 C se une (esperado linked 2) → {"id": "3bf89d44-4b40-450c-9912-a98a1b5a1f07", "linked": 2, "already": false}
P14 C ve a los miembros (esperado 3) → 3
P15 C ve el grupo y su código (esperado 1) → 1
P16 seguimientos mutuos entre A, B y C (esperado 6) → 6
P17 persona bloqueada por B (no por la dueña) se une (esperado linked 2) → {"id": "3bf89d44-4b40-450c-9912-a98a1b5a1f07", "linked": 2, "already": false}
P18 seguimiento entre B y quien bloqueó (esperado 0) → 0
P18b persona bloqueada por la dueña intenta unirse → RECHAZADO
P19 A quita a un miembro → {"ok": true}
P20 A cambia el código → nuevo distinto: true
P21 A intenta salir con miembros dentro → RECHAZADO
P22 X con el código antiguo → RECHAZADO
P23 B intenta quitar a C → RECHAZADO
P24 B sale del grupo → {"ok": true}
P25 B ya no ve miembros (esperado 0) → 0
P26 filas conservadas en el grupo (nunca se borran, esperado 4) → 4
P26b miembros activos (esperado 2) → 2
P26c la persona quitada queda marcada (esperado removed) → removed
P26d persona quitada intenta volver con el código nuevo → RECHAZADO
P26e B, que salió por sí misma, vuelve → {"id": "3bf89d44-4b40-450c-9912-a98a1b5a1f07", "linked": 2, "already": false}
P26f B vuelve a ver los miembros activos (esperado 3) → 3
P27–P29 se prueban solo en producción (la copia aislada no tiene esa función)
P30 cuarto grupo de la misma persona → RECHAZADO
P31 nombre vacío → RECHAZADO
P31a tipo de familia guardado (esperado elegida) → elegida
P31b la dueña sola cierra su Patio → {"ok": true}
P31c ya no lo ve (esperado 0) → 0
P31d su enlace ya no invita (esperado null) → null
P31e X, tras cerrar uno, puede crear otro (los cerrados no cuentan) → true
P31g tipo de familia inventado → RECHAZADO
P31f el Patio cerrado se conserva marcado (esperado 1) → 1
P32 al borrar la cuenta ficticia C, sale del grupo (esperado 0) → 0
```
P27–P29 (publicar solo para la familia) solo pueden probarse en producción, dentro de un bloque que se deshace,
después de aplicar.
Además: `node --test tests/*.test.mjs` 356/356; `tests/patio-browser.mjs` (360 y 390 px) todo OK, con pruebas que
intentan romperlo (nombre vacío, Patio lleno, nombres con HTML, tipo de familia inventado).

## 5. ¿El borrado automático sigue desactivado?
Sí. Esta migración no tiene nada de la Fase 2. No existe ningún proceso programado de borrado. La Fase 2 está en
análisis (inventario en la rama `claude/gyste-fase2-eliminacion`, solo lectura).

## 6. Procedimiento de reversión (sin borrar nada)
`supabase/propuestas/20261220_grupo_familiar.down.sql` — sha256 `aef1f4dcff5c27ef975d81813027dfa263caf6fb11fcaf276b8a36f80cf64308`.
Solo **quita permisos**: El Patio deja de funcionar para todos y la app muestra «El Patio llega muy pronto».
No borra tablas, filas ni funciones; los datos quedan intactos. Volver a encenderlo = volver a dar los permisos
(al final del archivo). Probado en la base aislada: apagado → 0 permisos; encendido → el escenario vuelve a pasar.
Aplicar dos veces está bloqueado por el candado (probado).
