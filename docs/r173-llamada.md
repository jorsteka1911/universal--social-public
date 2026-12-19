# r173 — Botones que no tapan a la persona y timbre nuevo (19/12/2026)

Respuesta a la prueba real del propietario con r172: «sigue el mismo timbre» y «en el medio de la pantalla aparece
colgar, cámara trasera, apagar cámara, diagnóstico y no permite ver a la persona». Sin gastos ni cambios en la base de datos.

## Cambios
- **Botones abajo** (una fila; dos como máximo a 360 px). Ningún botón en el centro de la pantalla.
- **Estado, «Diagnóstico de conexión» y «Copiar diagnóstico»**: pequeños, arriba a la izquierda.
- **Tocar la imagen oculta o muestra los botones.** Con la videollamada conectada se ocultan solos a los 5 s; vuelven al
  tocar, y siempre que la conexión se interrumpe. Al llamar, al recibir y al aceptar se ven siempre.
- **Timbre nuevo y original de GYSTE** (`audio-gyste/timbre-gyste-r173.mp3`, 2,9 s, melodía tipo marimba sintetizada con
  `tools/timbre-gyste-r173.py`). No imita a WhatsApp (derechos de autor). Se repite cada 3 s, sin pausa, con el refuerzo de
  volumen de r172. El timbre anterior se conserva en el repositorio.

## Pruebas
- `tests/browser/gyste_fullscreen_video_call.py` (360 y 390 px): botones abajo (≤2 filas), ninguno cortado ni en el centro,
  estado y diagnóstico arriba sin taparse entre sí ni tapar la cámara propia, modo «sin botones» deja solo la imagen.
- `tests/call-bell.test.mjs`: el timbre apunta al archivo nuevo con su licencia.

## No verificado
- Teléfono real: cómo suena el tono nuevo, volumen real, ocultación al tocar con una llamada conectada de verdad.
