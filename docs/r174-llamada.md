# r174 — Timbre potente y llamada que entra aunque la red sea lenta (19/12/2026)

Respuesta a la prueba real del propietario con r173: «ella todavía no recibe mi llamada, solo le sale el anuncio
"Jorge te está llamando"» y «el timbre no se oye muy bien, tiene que ser potente». Sirve para cualquier red lenta del
mundo, no solo la de Cuba. Sin gastos y sin cambios en la base de datos.

## Causa encontrada
- El aviso «te está llamando» (lista de notificaciones) se leía sin límite de tiempo y sí llegaba.
- La tarjeta de llamada entrante leía la invitación con un límite de 3,8 s por consulta y 5,6 s en total. En redes lentas
  la consulta se cortaba antes de terminar y la tarjeta (con timbre) nunca aparecía.
- El tono r173 (tipo marimba) se apagaba rápido (volumen medio −13 dBFS) y el compresor de r172 bajaba los picos.

## Cambios
- **Más tiempo para leer la llamada**: 10 s por consulta y 14 s en total (antes 3,8 s y 5,6 s).
- **El aviso «te está llamando» abre la llamada**: al llegar ese aviso se busca la llamada en el momento; su botón dice
  «📞 Abrir llamada» y dura 45 s. En la lista de notificaciones, tocar una llamada abre el chat de esa persona.
- **Tarjeta de llamada entrante**: «📞 Contestar» (contesta directamente, después de que el servidor confirme la
  invitación), «Rechazar» y «Silenciar».
- **Timbre nuevo, original y más fuerte** (`audio-gyste/timbre-gyste-r174.mp3`, 2,95 s, volumen medio −5,5 dBFS,
  generado con `tools/timbre-gyste-r174.py`). Sin compresor. Se repite cada 3 s. Los timbres anteriores se conservan.

## Pruebas automáticas
- `tests/gyste-foreground-invite-budget.test.mjs`: nuevos límites y una red lenta (6 s + 5 s) que sí muestra la llamada.
- `tests/foreground-calls-browser.py`: «Contestar» acepta la llamada en el servidor; cancelada, bloqueada, caducada,
  oculta y cierre de sesión siguen sin sonar.
- `tests/call-bell.test.mjs`: el timbre apunta al archivo r174 con su licencia.

## No verificado
- Teléfono real: volumen real del tono (depende del volumen MULTIMEDIA del teléfono) y llegada con la red real.
- Con la app cerrada o el teléfono bloqueado sigue sin sonar (necesita aplicación nativa; pendiente, solo plan).
- La conexión entre redes muy cerradas sigue sin servidor TURN (de pago, no autorizado).

# r175 — Sonido de teléfono (19/12/2026)
El propietario pidió un sonido de teléfono como el de WhatsApp, no una melodía. El tono r174 era musical: error mío.
- Nuevo `audio-gyste/timbre-gyste-r175.mp3`: «riiing-riiing» de teléfono electrónico (trino 1050/1320 Hz a 20 Hz),
  dos timbrazos de 0,95 s, se repite cada 3 s. Volumen medio −3,3 dBFS (r174: −5,5). Generador `tools/timbre-gyste-r175.py`.
- No copia el tono de WhatsApp (derechos de autor); es un sonido genérico de teléfono. Los tonos anteriores se conservan.
- Se puede escuchar sin llamada en `/prueba-timbre.html`.
- Pruebas: unitarias 330/330; navegador 38/38 (tu-algoritmo falló una vez por tiempo y pasó 3/3 al repetirlo); workflows OK.
