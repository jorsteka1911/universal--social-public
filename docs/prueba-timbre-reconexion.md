# GYSTE · Timbre y recuperación de llamadas
Versión candidata interna, no desplegar en producción sin validar en teléfonos.

- En un chat compatible, **Probar timbre** reproduce una sola secuencia del mismo sonido de llamada entrante. No llama, no accede al micrófono y no vibra. Si se oye bajo, el usuario puede subir el volumen multimedia del teléfono.
- Dentro de GYSTE, el aviso entrante usa tres pulsos y vibración. El tono permanece dentro del rango de la señal digital, no fuerza el volumen ni altera el audio de la conversación. Fuera de GYSTE no cambia el canal de notificaciones de Android ni sus ajustes de sonido.
- Al recuperar conexión de red, solo se programa la recuperación de una llamada que ya está desconectada o fallida. No se gasta un intento estando sin conexión, ni se abre una segunda negociación mientras la anterior está en curso o se espera su resultado. Se mantienen los roles y el límite de intentos.
- No se añade TURN ni se modifica el protocolo de señalización, ni se habilitan canales nuevos. La ausencia de TURN sigue siendo una limitación posible en redes restrictivas, no diagnosticada para una llamada concreta.
- Pruebas: `node --test tests/*.test.mjs`; `node tests/browser/call-audio-smoke.cjs` en la copia Linux de QA con sus dependencias Playwright y Chromium. Esta última mide muestras digitales Web Audio, no decibelios acústicos ni volumen físico.
- Validación pendiente: reproducir el tono en dos Android a volumen fijo, probar aviso de sistema con app cerrada/bloqueada y una llamada entre los dos, con cambio de Wi-Fi a datos y vuelta. Probar también audio normal, videollamada y colgar durante recuperación. No pedir que se cambien permisos ni ajustes que no quieran cambiar.
- Referencia de reproducción: https://developer.chrome.com/blog/web-audio-autoplay

Revisión adicional: la supresión de duplicados no detiene la recuperación al volver Internet en estado intermedio («connecting»); una respuesta atrasada no consume la respuesta válida de la ronda actual. Ambos casos se verifican en el arnés del motor con eventos simulados. Un intento adicional en Chromium sin dispositivo ni red real quedó inconcluso (el entorno no produjo candidatos ICE): no certifica una llamada real.

Si el canal de señalización tiene un error temporal a la vez que se corta una llamada ya activa, se esperan hasta 30 segundos a que vuelva ese canal en lugar de colgar de inmediato. Se conserva el cierre si el canal se cierra explícitamente. Se probó la transición simulada «sin red y sin canal → Internet vuelve → canal vuelve».
