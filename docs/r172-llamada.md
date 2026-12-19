# r172 — Videollamada a pantalla completa y timbre más fuerte (19/12/2026)

Autorizado por el propietario: «Autorizo las mejoras de pantalla completa y timbre». Sin gastos, sin cambios en la base de datos.

## Cambios
- **Pantalla completa** (`index.html` CSS `.call-panel[data-videocall-live="1"]`; `gyste-calls-v02.mjs` marca la sección):
  - mientras llamas, tu cámara ocupa toda la pantalla;
  - cuando llega la imagen de la otra persona, ella ocupa toda la pantalla y tu cámara queda pequeña arriba a la derecha;
  - sin barra de reproductor; botones grandes y redondos (Colgar y Rechazar en rojo, Aceptar en verde);
  - las llamadas de voz no cambian (siguen con su control de audio).
- **Imagen de mejor calidad**: cámara pedida a 640×480 y hasta 20 fps (antes 320×240 y 15 fps). La adaptación automática
  (Smart Connection) la sigue bajando si la red es mala.
- **Timbre**: se repite cada 2,5 s (antes 3,2 s; el sonido dura 2,38 s → casi sin pausa), más fuerte en la llamada
  entrante (ganancia 2,2 con compresor para no distorsionar) y vibración más larga (800-250-800 ms).
- **Tolerancia de reloj**: la tarjeta de llamada entrante acepta invitaciones hasta 90 s en el futuro (antes 60 s).
  Así un móvil con la hora algo atrasada no descarta la llamada en silencio.

## Pendiente de autorización (NO aplicado)
- 60 s de timbre: `supabase/propuestas/20261219_call_invite_60s.sql` (+ `.down.sql`). Después, `INVITE_TTL_MS=60000`.

## Pruebas
- `tests/browser/gyste_fullscreen_video_call.py` (360 y 390 px): panel fijo a pantalla completa, cámara propia a pantalla
  completa al llamar, imagen remota a pantalla completa sin controles, cámara propia ≤130 px en la esquina, Colgar visible,
  sin desbordamiento horizontal; la llamada de voz no pasa a pantalla completa y conserva controles.
- Unitarias y suite completa de navegador.

## No verificado
- Teléfono real: sonido real del timbre, volumen, vibración, cámara real, conexión real entre España y Cuba.
- La conexión entre redes móviles sigue sin TURN (de pago, no autorizado).
