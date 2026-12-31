# Fase 2 · Borrado definitivo de cuentas — Justificación para revisar con ChatGPT (v1)

**Estado:** propuesta probada en la base aislada. **NO aplicada, NO desplegada, NO visible para usuarios.**
**Fecha:** 20-12-2026 · Rama `claude/gyste-fase2-eliminacion`.

## 1. Por qué hace falta
- Google Play exige que cualquier persona pueda **eliminar su cuenta y sus datos**.
- El RGPD (Europa) da derecho a la supresión de datos.
- Hoy la Fase 1 solo **oculta** la cuenta y guarda la petición; nada se borra.

## 2. Qué se borra y qué se conserva (cuenta con eliminación pedida hace 28 días o más)
| Se BORRA (lo que la persona creó) | Se CONSERVA |
|---|---|
| Publicaciones, reels, historias, comentarios, reacciones, encuestas y votos | Mensajes que **otras** personas le escribieron (aparece «Usuario eliminado») |
| Mensajes que ella envió, llamadas, avisos, suscripciones de avisos | Publicaciones, perfiles y Patios de los demás (huellas idénticas en la prueba) |
| Negocio, productos, etiquetas | Espacios públicos (quedan sin dueño) |
| Seguimientos, bloqueos, guardados, denuncias que hizo, opiniones | El Patio que creó: pasa al familiar más antiguo |
| Perfil, perfil antiguo (con correo), fecha de nacimiento, copias internas | Un registro **sin datos personales** (huella con sal, etapa, número de filas) |
| Sus archivos (solo dentro de su carpeta `<id>/`) | La fila de la cuenta, **anonimizada** (sin correo, contraseña ni sesiones) |

## 3. Protecciones
1. La cuenta del **fundador** nunca se borra (se niega antes de tocar nada).
2. Solo cuentas con modo «eliminar», con **28 días cumplidos**. Una desactivación nunca se borra.
3. Nadie con sesión puede ejecutarlo: solo la función de borde, y esta solo si la llama el fundador
   escribiendo «BORRAR VENCIDAS».
4. Cada borrado lleva `WHERE` con la cuenta concreta. Sin `DROP`, sin `TRUNCATE`, sin borrados masivos.
5. Una vez empezado, la persona ya no puede cancelar a medias; si falla un paso, se repite sin romper nada.
6. Reversión (`.down.sql`): quita los permisos y nadie puede volver a ejecutarlo. **Lo ya borrado no se recupera.**

## 4. Pruebas (base aislada PostgreSQL 16, cuentas ficticias, todo se deshace)
`tests/db/fase2-escenario.sql` — 25 comprobaciones, 0 fallos:
- [romper] un usuario normal intenta borrar a otro → rechazado; intenta ver la lista → rechazado.
- [romper] borrar al fundador → rechazado; cuenta solo desactivada, con menos de 28 días o sin solicitud → rechazado.
- Tras el borrado: 0 filas de la persona en 15 tablas; el mensaje que otra persona le escribió se conserva;
  las publicaciones y perfiles de los demás tienen la misma huella; el Patio pasa al otro miembro; el registro no contiene el identificador.
- Repetir el borrado: 0 filas, sin errores. Cancelar después de empezar: no deshace nada.
- Aplicar dos veces: bloqueado. Apagado: quita los permisos.

## 5. Lo que NO está probado
- Borrado de archivos y anonimización de la cuenta (función de borde): solo se puede probar en Supabase real.
  Plan: probarla primero con **una cuenta ficticia** creada para ello (necesita autorización).
- Las copias de seguridad automáticas de Supabase pueden conservar datos durante un tiempo; se indicará en la política de privacidad.
- Una llamada ya en curso no se corta al borrar (va directa entre teléfonos).

## 6. Pasos que necesitan autorización expresa de Jorge (uno por uno)
1. Aplicar `supabase/propuestas/20261221_fase2_borrado.sql` (crea funciones; **no borra nada al aplicarse**).
2. Desplegar la función de borde `gyste-purge` (gratis en el plan actual).
3. Probarla con una cuenta ficticia.
4. Mostrar «Eliminar mi cuenta» a todas las personas y el botón «Procesar eliminaciones vencidas» al fundador.
