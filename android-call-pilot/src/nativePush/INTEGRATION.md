# Piloto integrado, sin datos ni configuración de producción

La variante `gradle -PgysteNativePush=true assembleDebug` habilita una pantalla nativa **Avisos nativos de prueba**, separada del piloto de alarma local. De manera predeterminada es offline: no inicializa Firebase, no abre sesión ni registra teléfonos. Puede abrir el piloto de alarma local sin ninguna cuenta. Su identificador de pruebas independiente es `app.gyste.callpilot.nativeqa`. El piloto anterior no se reemplaza.

## Entorno remoto de prueba, solo si está autorizado

No copiar claves privilegiadas, JSON de cuenta de servicio, JWT ni tokens. La compilación solo admite configuración pública no vacía, toda junta, mediante las variables de entorno `GYSTE_QA_SUPABASE_ORIGIN`, `GYSTE_QA_SUPABASE_KEY` (publishable), `GYSTE_QA_FIREBASE_APP_ID`, `GYSTE_QA_FIREBASE_API_KEY`, `GYSTE_QA_FIREBASE_PROJECT_ID`, `GYSTE_QA_FIREBASE_SENDER_ID`. Compilar y firmar localmente, fuera de CI pública, contra un proyecto separado aprobado, sin facturación. No reutilizar el backend de producción ni distribuir una APK con configuración real a través de CI. Este flujo no crea proyectos de Firebase; requiere que ya exista la app Android con el mismo identificador.

Al abrir, `Application` restaura la sesión de Keystore y enlaza su lease al receptor. Login solo desde la pantalla nativa visible y con la contraseña de **una cuenta de pruebas propia**, nunca repetida por agentes. Un botón separado de inscripción solicita permiso/configuración Android y un token Firebase; el cliente recuerda solo el consentimiento vinculado a la instalación autenticada. El endpoint de alta y baja es `POST /functions/v1/gyste-native-enroll` con bearer de usuario; en recepción utiliza la invitación persistida. No se envían push de producción. El proyecto de pruebas debe instalar el contrato servidor [#62](https://github.com/jorsteka1911/universal--social-public/pull/62) y emitir exclusivamente las cuatro claves del sobre acordado. La verificación de una HTTP 204 solo confirma la inscripción, nunca que suene.

La sesión conservada tras muerte del proceso tiene la duración del bearer. No se guarda refresh token en disco; esta integración no une renovación automática, OAuth/magic link ni respuestas reales de llamada. El aviso solo ofrece **Silenciar** sin fingir aceptar/rechazar. El volumen y la ruta dependen de Android. Falta prueba de notificación con app cerrada normalmente (no «Forzar detención»), pantalla bloqueada, y audio físico por altavoz; no confundir con el timbre de alarma local.

### Abrir la invitación nativa desde el aviso

En la variante opt-in, al tocar el aviso o **Abrir llamada**, el sistema abre una
actividad no exportada con un intent inmutable. El cliente consulta la
invitación bajo la sesión nativa autorizada y exige identificadores exactos,
destinatario vigente, estado pendiente y plazo válido. No cambia el estado de
la llamada ni activa micrófono/cámara. Al navegar, el único dato que cruza al
navegador es el ID opaco en un fragmento HTTPS, nunca el token, destinatario,
remitente o contenido derivado del push.

La raíz pública necesita también el módulo `gyste-native-call-link.mjs` y la
integración en `index.html` de este código. El navegador con la sesión iniciada
vuelve a consultar la fila exacta para su propia cuenta; al pasar esa
verificación, muestra la llamada para que la persona elija **Aceptar** o
**Rechazar** en la interfaz web. El botón nativo **Silenciar** solo cancela el
timbre local, no es un rechazo de servidor. La aceptación/rechazo nativos
requieren transición atómica confirmada por servidor e integración posterior
con los medios; ningún enlace ni hora local por sí solos autorizan esa acción.

Pruebas: `node --test tests/native-call-handoff.test.mjs` y comprobaciones JVM
`NativeCallHandoffTest` en la validación del APK sin configuración remota.
Esto no es una prueba de transporte FCM, altavoz físico o llamada a Cuba.

La interfaz completa también tiene una prueba local con Chromium y Supabase
sintético (sin FCM ni cuentas reales): abre solo la invitación propia y no
inicia WebRTC hasta que se pulse en la web. Con Node en Linux x64:

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" --no-audit --no-fund playwright@1.62.1 @sparticuz/chromium@131.0.1
NODE_PATH="$deps/node_modules" node tests/browser/native-call-handoff.cjs
```

**Rechazar desde Android (solo preparación opt-in).** La opción solo está
disponible con configuración remota completa y al añadir
`-PgysteNativeDecline=true` a una compilación destinada a un entorno donde
esté desplegado y probado el RPC autenticado y versionado
`gyste_native_call_invite_reject_v1`. No se invoca jamás el RPC web antiguo
como plan alternativo. Tras el toque se vuelve a verificar estado, cuenta y
vencimiento; solo se considera confirmado si el servidor permite releer que
esa misma invitación terminó efectivamente como `rejected`. Por defecto
permanece **Silenciar**. **Abrir llamada** no se anuncia como aceptación
nativa: la aceptación y medios siguen detrás de la sesión web verificada.

RPC versionado respaldado por [#65](https://github.com/jorsteka1911/universal--social-public/pull/65), `dd27614ad41765ba147e411cbe8bf57721fd4689`. Debe verificarse su presencia, permisos y comportamiento en el mismo entorno antes de habilitar el botón.

La prueba Android 35 del workflow de APK usa la variante depurada sin red ni Firebase y exige emulador y pantalla dormida. Crea dos notificaciones reales del sistema, comprueba el identificador de sonido r140 y simula una respuesta de servidor fallida (ambas quedan) seguida de resultado confirmado (se retira solo la invitación exacta). No es una pulsación física ni audio registrado ni entrega FCM. La clase de instrumentación solo se construye para el APK de pruebas.
