# Respuestas de invitación de llamadas sin carreras

Las RPC públicas de aceptar/rechazar/cancelar mantienen nombres, firma UUID y tipo devuelto. La acción bloquea únicamente su invitación autorizada, comprueba el reloj real de PostgreSQL después de esperar y hace la transición solo si sigue pendiente. Reintentar la misma acción durante los 45 segundos originales devuelve el resultado previo sin otra escritura; una acción enfrentada no cambia un estado final. La caducidad perezosa al crear otra llamada se conserva. No se exponen permisos adicionales ni se activa el transporte nativo.

El cliente nativo utiliza únicamente `gyste_native_call_invite_reject_v1(p_call_id uuid)`. Esta RPC pública de versión explícita se ejecuta como invocador y solo concede permiso al rol `authenticated`; la verificación de cuenta destinataria, plazo y concurrencia se comparte con la RPC de rechazo protegida. Si falta en la instalación, el cliente no recurre a la RPC anterior. No concede derechos a `anon` ni `service_role`.

## Prueba local reproducible

Instalar psycopg 3 y preparar PostgreSQL 16 o posterior desechable y vacío, accesible exclusivamente en `127.0.0.1:55439`, base `gyste_call_fixture`. El script instala una estructura mínima y copia de las funciones de referencia (sin registros ni servicios externos), aplica el parche, y utiliza cuentas y UUID de prueba. Nunca apuntar el script a una base existente.

```sh
GYSTE_DISPOSABLE_FIXTURE=1 GYSTE_CALL_FIXTURE_DATABASE='postgresql://<usuario-de-prueba>:<contraseña-de-prueba>@127.0.0.1:55439/gyste_call_fixture' python tests/call-invite-atomic-actions-db.py
```

La prueba espera a que PostgreSQL confirme el bloqueo de la segunda sesión, luego verifica el resultado ganador, que no se emitió un segundo UPDATE (fuente del evento outbox), y caducidad durante el bloqueo. También cubre repetición autorizada, rechazo, creación tras caducidad, acceso de terceros y permisos. La prueba no verifica entrega FCM, Android ni cuentas reales.
