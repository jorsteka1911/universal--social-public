# Justificación para revisar con ChatGPT: prueba de El Patio v5 en producción con cuentas ficticias

**Fecha:** 20-12-2026 · **Proyecto:** GYSTE (Supabase `fmmsfyenevlordrupzdw`) · **Preparado por:** Claude

## 1. Qué es
Un único bloque SQL (`DO $do$ … $do$`), el mismo archivo `tests/db/r183-patio-escenario.sql` del repositorio,
que prueba en la base REAL las reglas de El Patio v5 (ya aplicado el 20-12-2026, migración `20261220141726`).

## 2. Por qué se quiere ejecutar
- La migración ya está aplicada y comprobada solo con lecturas (permisos, huellas de datos sin cambios).
- Esta prueba confirma, en producción y no solo en la base aislada, que:
  - una cuenta desactivada no puede crear, unirse, publicar ni leer El Patio con una sesión antigua;
  - nadie entra con la invitación de un dueño desactivado (corrección F);
  - una publicación del Patio no se lee con una cuenta desactivada por ningún camino (corrección G);
  - los bloqueos, las expulsiones, los límites (3 / 10 / 30) y los traspasos de propiedad funcionan;
  - las publicaciones normales no cambian.

## 3. Qué órdenes «destructivas» contiene y por qué
Todas afectan SOLO a filas creadas dentro del mismo bloque:

| Orden | Sobre qué | Motivo |
|---|---|---|
| `INSERT INTO auth.users` | 8 cuentas inventadas `r183-…@gyste.invalid` (identificadores aleatorios nuevos) | Personas de prueba |
| `DELETE FROM auth.users WHERE id = <inventada>` | Cuentas inventadas B, C, D y A | Comprobar que no se puede borrar a la dueña de un Patio abierto y que sí se puede tras el traspaso (preparación de la Fase 2) |
| `DELETE FROM gyste_account_deletion_requests WHERE user_id = <inventada>` | Solicitudes de desactivación de prueba | Reactivar la cuenta ficticia dentro de la prueba |
| `DELETE FROM gyste_private.family_rate WHERE key = 'j:' || <inventada>` | Contador de intentos de prueba | Reiniciar el límite de intentos de la cuenta ficticia |

No hay `DROP`, `TRUNCATE`, ni `DELETE`/`UPDATE` sin `WHERE`. No se toca ninguna cuenta ni dato real.
La cuenta del fundador está protegida además por el disparador `gyste_guard_founder_user`, que impide borrarla.

## 4. Por qué no queda nada
La última línea es `RAISE EXCEPTION 'PRUEBA R183 v5 (todo se deshace)…'`. En PostgreSQL un error dentro de un bloque
deshace la transacción entera: las cuentas inventadas, los Patios, las publicaciones de prueba y los borrados
desaparecen como si nunca hubieran ocurrido. El resultado de la prueba se lee en el propio mensaje de error.

## 5. Comprobación después
Se repite la lectura de huellas (`md5` de `posts` y `gyste_follows`, número de usuarios = 10) y debe salir idéntica a
la de antes: posts 26 filas `6783229f62fe1baf58993c83d360eafc`, follows `8aeaa121aa65ff08a2445ec32638268f`.

## 6. Riesgos y alternativas
- Riesgo: los disparadores de `auth.users` (perfil automático, fecha de nacimiento) se ejecutan, pero también se deshacen.
- Si hubiera un fallo a mitad, el bloque igualmente se deshace entero (no puede quedar a medias).
- **No es imprescindible**: la misma prueba ya pasó sin fallos (88 comprobaciones) en la base aislada PostgreSQL 16, y los
  permisos de producción se comprobaron con lecturas. Rechazarla no bloquea nada.

## 7. Decisión
☐ Autorizo ejecutarla (pulsar «permitir» en la ventana de permiso)  ☐ No la autorizo
