# Cloudflare TURN: solo candidato de laboratorio

Este código **no se conecta a Cloudflare en ningún despliegue actual**. El punto de entrada Edge deja el permiso de admisión por factura en `false` literal. Ni secretos de entorno, ni un supuesto plan gratuito, ni el límite interno pueden habilitarlo. El adaptador solo se invoca mediante proveedor simulado en las pruebas; no se buscan tokens ni se configura un proyecto. No se toca el motor web ni el piloto coturn #84. No hay migración automática: `supabase/staging/cloudflare_turn_issuance_pilot.sql` es un borrador de aplicación explícita. Sigue STUN en producción.

## Autorización y cuota

Dos orígenes permitidos explícitos; validar el JWT por Auth; leer invitación exacta con JWT/RLS; comprobar ambos participantes en la lista de piloto; permitir pendientes vivas o aceptadas de menos de 30 minutos. Una reserva SQL llamada solo por service role vuelve a comprobar elegibilidad y obtiene un bloqueo transaccional global no bloqueante. Si PostgreSQL está ocupado o no devuelve admisión inequívoca, no se contacta al proveedor. Límites: 12 emisiones por 24 h, 4 reservas activas de seis minutos, 2 por usuario/min y anti-duplicado de 90 s por usuario+llamada. Las reservas se cuentan incluso si el proveedor produce un resultado ambiguo, y no reintentamos solicitudes externas. No se envían UUIDs al proveedor. Cliente obtiene credencial temporal, nunca el token maestro; la respuesta se marca `no-store`.

Una reserva mide **emisiones**, no asignaciones, velocidad ni bytes: NO es un tope de factura. Los 1.000 GB mensuales se comparten con el SFU y el exceso cuesta 0,05 USD/GB de salida según [precios de Realtime](https://developers.cloudflare.com/realtime/sfu/platform/pricing/). [Spend Management](https://developers.cloudflare.com/billing/understand/usage-based-billing/#set-spending-limits) no documenta un corte duro para Realtime TURN. La activación exigiría una constatación escrita del límite real para esa cuenta y producto, revisión de seguridad, y autorización independiente. Las cuentas/regiones elegibles y las condiciones en Cuba no se han probado.

## Emisión futura y retirada

Se usa el contrato [generate-ice-servers](https://developers.cloudflare.com/realtime/turn/generate-credentials/) con TTL propuesto de **300 segundos**, probado con upstream simulado. Cloudflare documenta el máximo de 48 horas, no el mínimo exacto. Un [ensayo independiente de Alcove](https://alcoveproject.org/docs/notes/cloudflare-turn-sizing) observó 60 s aceptado y 30 s rechazado; GYSTE no ha verificado 300 s contra el servicio real. Se filtran exactamente URLs TURN del proveedor, incluidos 443/UDP y 443/TLS sobre TCP, además de puertos documentados; esto no garantiza conectividad por esas redes. No se integra esta respuesta en el motor coturn ni se activa ningún relay al integrar el código.

El interruptor del candidato evita nuevas emisiones y retira una respuesta si se había apagado durante la solicitud cuando el entorno lo refleja. No revoca automáticamente credenciales emitidas: Cloudflare ofrece un [endpoint de revocación por usuario TURN](https://developers.cloudflare.com/realtime/turn/generate-credentials/#revoke-credentials) y [eliminar la llave](https://developers.cloudflare.com/api/realtime/turn/keys/methods/delete/) corta emisiones nuevas. Planea retirada/revocación antes de cualquier piloto; este candidato no persiste credenciales ni implementa revocación automatizada. El esquema actual deja aceptadas las llamadas después de colgar, por eso la ventana de renovación se limita a media hora. Si se quisiera una puesta en marcha posterior, acordar monitorización, retención de reservas operativas y pruebas físicas separadas; no se necesita tocar datos reales para conservar este candidato.

## Reproducir sin servicios externos

```sh
node --test tests/gyste-cloudflare-turn.test.mjs
TURN_QA_PG_BIN=/usr/lib/postgresql/17/bin python tests/supabase/gyste_cloudflare_turn_quota.py
```

El segundo ensayo levanta PostgreSQL 17 descartable en 127.0.0.1, puerto aleatorio y contraseña efímera. Aplica la migración solo en ese clúster, con datos ficticios. El primer ensayo no hace red: simula Auth, PostgREST y Cloudflare y comprueba el rechazo en el punto de entrada real. Los ensayos no sustituyen un piloto entre teléfonos ni prueban disponibilidad de Cloudflare.
