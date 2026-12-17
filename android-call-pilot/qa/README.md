# Prueba Android de timbre nativo (piloto local)

El flujo de GitHub Actions `GYSTE Android ringtone lab (API 35)` usa emulador Android en un runner estándar sin secretos ni cuentas. Prueba que Android registra nuestra notificación como la que solicita sonido, con el recurso local y el canal esperado, en dos escenarios: al ir a Inicio y al apagar la pantalla. El trabajo separado `virtual-pcm` exige también la salida PCM de un sumidero PulseAudio virtual aislado (silencio de control y muestras no nulas durante cada alerta). El trabajo `android-os` no afirma reproducción acústica si no hay PCM. Comprueba también que el aviso y el sonido cesen al vencimiento.

No comprueba altavoz ni sonoridad física, cierre forzado, entrega FCM/PWA, llamada real, ni botones de aceptar o rechazar. Apagar la pantalla no verifica un bloqueo con PIN. Un fallo del mecanismo de diagnóstico de Android es un fallo del banco, no un aprobado. No conectar dispositivos físicos al script.

Ejecución manual en un emulador descartable API 35 con ADB y el APK local de este piloto:

```bash
bash android-call-pilot/qa/ringtone-emulator.sh android-call-pilot/build/sdk-pilot/gyste-android-timbre-piloto.apk
```
