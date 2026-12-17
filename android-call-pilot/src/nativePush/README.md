# Recepción Android GYSTE: montaje de laboratorio, no desplegado

La variante de depuración optativa añade Firebase Messaging y WorkManager sin cambiar el APK local habitual. Con SDK 35, JDK 17 y Gradle 8.9, desde `android-call-pilot`:

```sh
gradle -PgysteNativePush=true assembleDebug
```

Este build **no contiene proyecto Firebase, credenciales, cuenta, cliente de llamadas ni token registrado**. El servicio se queda inactivo hasta que la app nativa real configura Firebase y el enlace descrito abajo. El antiguo `build-sdk.sh` empaqueta solo el piloto de alarma local; no compila esta variante ni permite probar FCM.

## Instalación en la app autenticada

1. Desde el `Application.onCreate` nativo, restaurar la sesión privada (no usar extras) y configurar el proyecto existente de pruebas mediante `FirebaseOptions` o su configuración Android oficial. No activar facturación. Llamar a `NativeCallRuntime.configure(context, configuredProjectOrigin, publicProjectKey, leaseStore::currentSession, actions)` antes de que arranque el receptor o trabajador. El proveedor de sesión solo devuelve la **misma** referencia durante el inicio de sesión; el proveedor de credenciales de esa sesión puede renovar su JWT fuera del hilo principal. La URL y la clave publicable son configuración de la app, jamás valores del mensaje. Al cerrar/cambiar sesión, invalidar el almacén, llamar a `NativeCallRuntime.sessionChanged()` y revocar la asociación anterior del token FCM.
2. Registrar el token FCM en el backend autorizado para la cuenta autenticada y sincronizar las rotaciones. El backend emite un mensaje **solo data** de alta prioridad y TTL corto: `v=1`, `kind=gyste_call_changed`, `call_id` y `recipient_id`. Nunca utilizar el campo `notification` de FCM ni confiar en otros campos. Una cancelación usa el mismo esquema, se comprueba por la fila del servidor y no actúa sobre otro ID. No se incluyen claves de servidor ni información de perfil.
3. Proporcionar `ActionProvider` únicamente cuando la app disponga de handlers nativos comprobados para aceptar/rechazar: eventos explícitos, revalidación de cuenta, invitación y vencimiento, y RPC autorizado. Sin estos, el aviso solo ofrece **Silenciar**, que no rechaza la llamada en el servidor. No abre cámara/micrófono y no simula aceptación. `CallStyle` se usa desde Android 12 cuando ambos handlers tienen intents válidos.
4. Permitir notificaciones en el teléfono; el nuevo canal «Llamadas entrantes de GYSTE» solicita el timbre r140 con atributos de llamada y vibración. Android controla volumen, silencio, «No molestar», ruta Bluetooth/auriculares y pantalla bloqueada. Esta variante no fuerza el altavoz, no modifica el volumen del usuario y no abre automáticamente pantalla completa.

El callback solo valida campos y solicita WorkManager. En Android 12+ usa trabajo expedito al recibir prioridad alta; si no hay cuota se degrada. Android 8–11 usa trabajo ordinario. La búsqueda se hace fuera del hilo del callback; se revalida el dueño y la sesión antes de publicar, la notificación usa el vencimiento **original**, y la firma de un aviso es su UUID, no un enlace de FCM. El tag local permite cancelar ese aviso incluso si se perdió el estado en memoria. Una entrega sin red, sin credenciales auténticas, para otra cuenta o expirada no activa el timbre.

Referencias: [prioridad de FCM](https://firebase.google.com/docs/cloud-messaging/android/message-priority), [trabajo expedito en Android](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work), [avisos de llamada](https://developer.android.com/develop/ui/views/notifications/call-style).

## Pruebas y límite de la evidencia

`bash android-call-transport/test.sh` cubre 86 casos JVM de autorización y transporte HTTPS sintético. `src/nativePush/test` añade 11 comprobaciones JVM del sobre (cuenta, UUID, campos no confiables, clave de trabajo). El empaquetado del manifiesto/recursos con AAPT2 y la compilación local contra las clases públicas de SDK 35, Firebase Messaging y WorkManager no ejecutan el aviso en Android ni contactan Firebase/Supabase.

Antes de un piloto real: dos cuentas de prueba y Android físico con Firebase autorizado. Marcar envío, aviso y salida de audio del altavoz como tres evidencias separadas. Probar inicio, minimizada, descartada normalmente o en pantalla bloqueada, con auriculares/Bluetooth desconectados y silencios anotados. Probar duplicado, cancelación, cambio de cuenta, expiración bajo retraso y notificación denegada. La opción de Android **Forzar detención** no es el cierre normal y no se debe prometer recepción en ese estado. Esta rama no acredita ninguna entrega FCM, sonido real, ni llamada a Cuba.
