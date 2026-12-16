# GYSTE · Timbre de teléfono
Sustituye los pitidos entrantes (solo con la conversación activa en GYSTE) por la misma campana mecánica de doble llamada que se puede escuchar en /prueba-timbre.html. No se toca la señalización, la negociación WebRTC, la reconexión, el micrófono, la cuenta ni el sistema de notificaciones. Quien llama también oye la campana, al 40 % de amplitud, para distinguir la espera y evitar el pitido. Al aceptar o colgar se detiene. Con la app cerrada el aviso y su volumen dependen de Android.

Grabación original de [CianMcCann, Model 500 Telephone British ring](https://commons.wikimedia.org/wiki/File:Model_500_Telephone_British_ring.ogg), original Ogg SHA-1 `f1baddd95a56fd6c072bbfe6c72f8b0beaddd62d`. Se recorta una campanada y se compone una cadencia doble con pausa; ecualización y normalización de GYSTE. El MP3 derivado conserva la [licencia CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) según su archivo LICENSE. No incorpora audio de WhatsApp.

MP3 mono, 2,377 segundos, 24.339 bytes, −13 LUFS, pico real −3,1 dBFS en FFmpeg. Estas son medidas de la señal digital, no mediciones acústicas del teléfono. Empezar con volumen multimedia bajo, ajustarlo al nivel necesario, sin modificarlo por software.

Pruebas: 56 casos Node, incluida entrada simulada al chat y finalización de la campana sin oscilador; prueba del sonido real en Chromium 320/390 px con decodificación y botón Detener. Validación pendiente: sonido y ruta de audio en dos teléfonos físicos, y llamada fuera del chat. No es una certificación de reconexión.
