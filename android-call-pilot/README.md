# GYSTE · Piloto nativo de avisos de llamada Android

App separada `app.gyste.callpilot`, Android 8 o posterior. Es **una simulación local** para poner el timbre real r140 en un canal nativo de llamadas y comprobar cómo lo maneja el teléfono. No reemplaza la PWA ni modifica el sitio, sus llamadas, tablas, permisos ni archivos. No usa cuentas, Internet, micrófono, cámara, ni servicios de pago. No tiene canales de instalación o distribución de producción.

## Construcción

Con JDK 17+ y Android SDK 35: `cd android-call-pilot && gradle assembleDebug`. Usa AGP 8.7.3 y Gradle 8.9 o posterior compatible. Resultado: `build/outputs/apk/debug/android-call-pilot-debug.apk` (el nombre exacto de Gradle depende del módulo). El sonido se copia desde el MP3 ya publicado junto con su atribución completa, también visible en **Créditos del timbre**. Consulta la [atribución CC BY-SA](../audio-gyste/timbre-telefonico.LICENSE.txt). El flujo alternativo con SDK y herramientas sin Gradle se explica en `build-sdk.sh`.

## Prueba física, sin auriculares

1. Confirma la huella SHA-256 del APK entregado por el equipo. Instala el piloto; es una app independiente. Activa el permiso desde **Permitir notificaciones**. Comprueba el volumen de timbre del teléfono y que el canal permita el sonido/vibración; no anula silencio, Bluetooth, auriculares ni «No molestar».
2. Pulsa **Simular llamada ahora**. Escucha la campana y pulsa **Aceptar**. Repite con **Rechazar**. Los botones no abren micrófono, cámara ni una sesión con otra persona. Comprueba que se detenga al actuar y, si no haces nada, tras aproximadamente 30 segundos.
3. Pulsa **Simular llamada en 10 segundos** y ve a Inicio, abre otra app o bloquea la pantalla. Anota si el teléfono suena por el altavoz, si vibra y qué botones se ven. Desde Android 14, el usuario decide si permite una pantalla completa; sin permiso el piloto mantiene el aviso normal. Ahora no hay ejecución remota: solo esta alarma local, que Android puede aplazar. El aviso conserva su vencimiento inicial: si la alarma llega tarde, solo suena durante el tiempo restante y no aparece si ya venció.
4. Si necesitas repetirlo, prueba primero en pantalla abierta. Para retirarlo, desinstala solo **GYSTE · Piloto de llamadas**; no toca la PWA.

## Vencimiento y verificación local

La alarma local conserva su vencimiento desde que se programa. Los botones, la notificación de Android y la limpieza mientras vive el proceso usan el mismo límite. El futuro adaptador **solo** podrá pasar a `showUntil` el ID y vencimiento de una invitación autenticada de #49 (en el hilo principal), y a `dismiss` su ID exacto. Los reintentos de un ID todavía vigente no reinician el sonido; los avisos ya vencidos o fuera del límite de 60 s se descartan. El puente que entregue avisos reales y valide acciones no está conectado.

Pruebas reproducibles JDK 17+ desde la raíz:
```sh
out=$(mktemp -d)
javac -d "$out" android-call-pilot/src/{main,test}/java/app/gyste/callpilot/AlertWindow*.java
java -cp "$out" app.gyste.callpilot.AlertWindowTest
rm -r "$out"
```

## Lo que falta para una llamada real

- Recepción de invitación auténtica desde transporte nativo; por ejemplo, FCM data de prioridad alta, corto TTL y sobres de cancelación, con alta/revocación de tokens ligada al usuario validado y al destino. No incrustar clave de servicio ni credenciales de otro usuario; no enviar URLs ni información de perfil en la notificación visible bloqueada.
- Volver a consultar la invitación vigente para destinatario, acción y dispositivo al abrir/aceptar; un aviso jamás concede micrófono, cámara, credenciales ni acceso a una llamada. Decidir la integración con AndroidX Core-Telecom y WebRTC después de probar esto; la app piloto no contiene ninguna de las dos.
- Probar alarma local, timbre y ruta de audio en Motorola; flujo remoto extremo a extremo en dos Android, con audio/vídeo y pérdida de conexión. Forzar detención desde Ajustes no equivale a cerrar normalmente, y no se debe prometer recepción ahí.

Referencias: [CallStyle](https://developer.android.com/develop/ui/views/notifications/call-style), [notificaciones VoIP](https://developer.android.com/develop/connectivity/telecom/voip-app/notifications), [prioridad FCM](https://firebase.google.com/docs/cloud-messaging/android-message-priority).
