# Registro nativo Android: endpoint de prueba

Acompaña a #57. Sigue **desactivado** si no se configura explícitamente `GYSTE_NATIVE_ENROLL_ENABLED=true`. No contiene credenciales ni configura FCM. No cambia la función ni el almacenamiento de Web Push/VAPID.

- `POST /functions/v1/gyste-native-enroll` con `Authorization: Bearer <JWT fresco de Supabase>`, `apikey: <clave publicable del proyecto>` y `Content-Type: application/json`. Para confirmar que el usuario activó avisos: `{"action":"register","installation_id":"<UUID>","token":"<token FCM>"}`. Para desactivarlos: `{"action":"revoke","installation_id":"<UUID>"}`. No mandar ID de cuenta o sesión en el cuerpo.
- Respuesta `204` sin cuerpo, `400` entrada inválida, `401` sesión no válida o revocada, `405` método, `409` registro rechazado (propiedad, cupo o límite), `413` cuerpo excesivo, `415` tipo incorrecto, `503` deshabilitado o dependencias caídas. Nunca devuelve el token, mensajes de dependencias ni datos de otro usuario.
- La función pide a Supabase Auth verificar el JWT exacto. No confía en sus claims hasta verificar ese bearer: coteja el sujeto de Auth y luego el RPC exige coincidencia de cuenta y sesión vigente en `auth.sessions`. No admite cuentas anónimas. La baja desde un JWT anterior no puede borrar un registro más nuevo. En logout de cliente, revocar la instalación antes de cerrar y borrar la sesión; si se cierra sin red, la extinción de la sesión en Supabase debe invalidarla en la consulta del destinatario.
- El RPC serializa los cambios de registro, limita a cinco instalaciones por cuenta y limita altas a 20 intentos/minuto por cuenta. La baja nunca se bloquea por ese límite. La rotación conserva la propiedad de toda vinculación vigente; no se transfiere un token a otra cuenta o instalación activa. Puede asociarse al finalizar la anterior, bajo la misma transacción. No hay grants directos sobre tablas; los dos RPC solo se conceden a `service_role`. El lector debe invocarse del lado servidor y no devuelve la sesión.
- Deploy futuro solo en un entorno autorizado de pruebas. Si el gateway del proyecto no puede verificar el JWT de clave asimétrica, configurar independientemente `verify_jwt=false` **solo para esta función**, que valida internamente cada bearer; no cambiar el gateway de ninguna función existente. Mantener `GYSTE_NATIVE_ENROLL_ENABLED` falso hasta verificar o para desactivar inmediatamente. No habilitar facturación. Falta aún registrar un APK con autorización y FCM, y conectar el disparador transaccional del remitente con su reserva y su credencial de corta duración.

## Pruebas aisladas

`node --test tests/native-fcm-server.test.mjs tests/native-fcm-enrollment-route.test.mjs`: peticiones HTTP con Auth/RPC sintéticos, cero llamadas reales.

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" --no-audit --no-fund @electric-sql/pglite@0.3.15
GYSTE_PGLITE_MODULE="$deps/node_modules/@electric-sql/pglite/dist/index.js" \
  node tests/native-fcm-enrollment-db.mjs
```

El segundo banco usa PostgreSQL embebido PGlite, base desechable y cuentas inventadas. Prueba que RLS/grants impiden lecturas de tokens y uso por clientes, rotación, cambio de cuenta, sesión revocada en la consulta, límites y borrado. No simula cargas concurrentes de varias conexiones ni certifica una estancia de llamadas con Android bloqueado. Ver [sesiones de Supabase](https://supabase.com/docs/guides/auth/sessions) y [autenticación de Edge Functions](https://supabase.com/docs/guides/functions/auth).
