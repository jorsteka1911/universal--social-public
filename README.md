# GYSTE — Paquete de reparación (r88–r90 + auditoría restante)

Fecha: 2026-12-08. Base: rama `main`, commit `3a739d9` (r87).

## Contenido y orden de aplicación

1. `gyste-fix-auth/` — **r88 autenticación**: parche de recuperación de
   contraseña, prueba de regresión e instrucciones (incluye las comprobaciones
   del panel de Supabase). Aplicar primero.
2. `gyste-fix-reactions/` — **r89 reacciones por foto (incidencia #8)**:
   parche, migración SQL `photo-reactions-v01.sql`, prueba e instrucciones.
   Aplicar después del r88.
3. `gyste-fix-reels/` — **r90 Reels**: avance/retroceso de 10 s y descarga del
   vídeo propio, prueba e instrucciones (incluye el protocolo de investigación
   del «segundo Reel borra el primero», no reproducido en código). Aplicar
   después del r89.
4. `gyste-audit-rest/` — **auditoría restante**: comunicaciones, perfiles y
   diseño, seguridad y administración, e incidencia #9. Incluye el plan de
   integración de las llamadas (archivos acotados de la rama, SQL de
   autorización y verificación con dos teléfonos) y las decisiones pendientes
   de Jorge (sugerencias de contactos, lista de seguidos, «modo linterna»,
   motor de generación de vídeo, TURN para llamadas).

## Estado

- Nada de esto está aplicado en `main` ni desplegado en producción. No se ha
  borrado ninguna cuenta, publicación ni reacción. No se ha activado ningún
  servicio de pago.
- Cada paquete tiene su `INSTRUCCIONES_CHATGPT.md` con los pasos exactos, las
  pruebas (`node --test tests/`) y la verificación en vivo con dos cuentas.
- Nada se declara terminado sin la verificación en vivo de su paquete.
