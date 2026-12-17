# Sonido en una llamada conectada

Ámbito: reproductor remoto de una llamada web. No modifica timbre, audio en segundo plano, micrófono, códec, ICE, push, base de datos ni volumen de Android.

## Fallos reproducidos

- Tras fijar el volumen del reproductor remoto al 3 %, cerrar y abrir otra llamada en ese chat conservaba el 3 % en Chromium. El historial de producción del teléfono no fue inspeccionado: se reproduce una causa posible, no un diagnóstico del dispositivo de Jorge.
- Cuando colgaba la persona que inició la llamada, la ruta sin aviso saliente devolvía antes de soltar los reproductores. Quedaba un `srcObject` con pista terminada y la vista seguía mostrando la llamada previa.

Ahora la limpieza de medios precede a la rama según destinatarios, y un nuevo uso del reproductor no hereda volumen o silencio del anterior. Durante una llamada se respeta el ajuste local. Si el reproductor tiene audio remoto y está pausado, silenciado o a menos de su nivel normal, el botón **Restaurar sonido de llamada** reproduce mediante un gesto y solo ajusta el reproductor a su máximo nativo, no al volumen del teléfono ni añade ganancia. [Reproducción](https://developer.mozilla.org/es/docs/Web/API/HTMLMediaElement/play), [volumen del reproductor](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/volume).

## Validación

- Suite de Node, incluyendo `call-invite-recovery.test.mjs`: simula rechazo inicial de `play()`, conserva el nivel reducido hasta la acción manual y comprueba la limpieza al recibir fin remoto.
- Chromium con dos `RTCPeerConnection` reales (bucle local), navegadores móviles emulados de 320 y 390 px, captura falsa con señal PCM sintética y cámara sintética. Solo se simuló la mensajería de señalización. En ambos sentidos llegaron paquetes de audio, aumentó la duración de muestras y la energía entrante fue positiva. Se probaron dos llamadas de voz, cierre remoto, restauración explícita, una videollamada y los controles de cámara y micrófono. Las métricas se observaron en el proceso local y no se añadió telemetría ni grabación. [Métricas WebRTC](https://www.w3.org/TR/webrtc-stats/#dom-rtcinboundrtpstreamstats-totalaudioenergy).
- No es prueba acústica. Android y la ruta altavoz/auricular/Bluetooth requieren prueba física, igual que España–Cuba. En dos teléfonos de prueba: iniciar dos llamadas seguidas desde el mismo chat; mantener volumen Android constante y escuchar en ambos sentidos, probar una segunda con auricular/Bluetooth si aplica. Al colgar por cada lado deben desaparecer imagen y audio. No confundir la prueba pública de campana con voz conectada.
