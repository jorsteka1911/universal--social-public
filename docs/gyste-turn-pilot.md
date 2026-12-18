# Piloto TURN de GYSTE: opt-in, sin aprovisionamiento

## Estado

Código para un piloto, no configuración de producción. La web que no pasa `turnEnabled: true` a `mountGysteGroupCalls` no descarga el módulo ni llama a la función, y sigue con STUN. Independientemente, la función responde `404 disabled` hasta que **su** variable privada `GYSTE_TURN_ENABLED` sea exactamente `true`. No añade cuentas de proveedor, facturación, variables de producción, migraciones ni cambios a Firebase.

## Contrato y seguridad

- `gyste-turn-v1`: POST JSON `{callId}`, dos orígenes públicos exactos. El JWT de Supabase se verifica contra Auth; una solicitud anónima o ajena al piloto no emite credenciales. Lee la invitación exacta con JWT y RLS de quien llama a la función, no con service role. Revalida el participante y el estado. Acepta pendientes no caducadas o aceptadas de menos de una hora. Canceladas, rechazadas, expiradas y filas que no coinciden se rechazan.
- Emite únicamente una credencial coturn REST con 20 minutos de validez. El identificador de usuario en coturn es seudónimo estable para cuotas, no UUID. La clave maestra no sale de la función. TLS y UDP/TCP dependen de la configuración aprobada del host relay. Respuestas sin caché; el cliente conserva credenciales solo en memoria de la llamada, no usa almacenamiento ni señalización para compartirlas.
- No se puede invalidar retroactivamente una credencial ya enviada. El esquema actual tampoco marca finalizada una llamada después de aceptar: una fila aceptada puede autorizar renovación hasta el límite de una hora aunque se haya colgado. Esto, el ámbito limitado al piloto y las cuotas estrictas de coturn son límites del piloto; no es una política de producción general.
- En la web con piloto activo, la carga opcional del módulo se limita a 400 ms y la espera de la función a 1500 ms. No se fuerza `relay`; STUN y candidatos directos se conservan. Si no obtiene credenciales válidas o el navegador rechaza la configuración, continúa con STUN. Al reiniciar ICE refresca si quedan menos de 60 s de validez. Una invitación que no se guardó aún, llamadas solo Realtime y terceros no participantes de esa fila pueden ir por STUN.
- Configuración privada necesaria para una futura autorización independiente: `GYSTE_TURN_PILOT_UIDS` (UUIDs exactos separados por coma), `GYSTE_TURN_URLS`, `GYSTE_TURN_SHARED_SECRET` (aleatorio, mínimo 32 caracteres), `GYSTE_TURN_ENABLED`. Supabase aporta `SUPABASE_URL` y `SUPABASE_ANON_KEY`. No pegar secretos en GitHub ni en el navegador. La compatibilidad del gateway JWT de la función se debe verificar en un despliegue no productivo primero. Desde la web, activar únicamente para el piloto mediante la opción de montaje explícita y actualizar el parámetro de versión de la importación cuando se integre al flujo público.
- Antes de activar: host público autorizado, presupuesto adicional 0 € verificado, cuotas simultáneas y de ancho de banda estrictas a nivel TURN, impedir encaminamiento a redes privadas/locales, TLS válido, restricciones de firewall y prueba sobre dos dispositivos de laboratorio. No usar la configuración de loopback del banco como configuración real. Si no hay host autorizado, permanecer desactivado.
- Reversión: retirar el opt-in del montaje, apagar la función con el flag y revocar la clave del relay si fuese necesario invalidar credenciales preexistentes (puede cortar llamadas activas). Nunca cambiar registros de usuarios para apagar TURN.

## Opciones de coste (sin activación)

- [coturn](https://github.com/coturn/coturn): software abierto sin tarifa de licencia; requiere host y tráfico cubiertos sin coste marginal. No se ha confirmado un host apropiado.
- [Metered](https://www.metered.ca/pricing): anuncia un piloto de 500 MB/mes, entrada y salida combinadas. No se ha comprobado elegibilidad ni disponibilidad en Cuba; revisar sus [términos](https://www.metered.ca/terms) y límite antes de cualquier prueba.
- [Cloudflare](https://developers.cloudflare.com/realtime/sfu/platform/pricing/): 1.000 GB mensuales compartidos en la capa gratuita, después coste por GB; no se verificó un límite duro que impida gasto. No activar.
- [Twilio](https://www.twilio.com/en-us/stun-turn/pricing): consumo facturable, no apropiado bajo 0 €.

Referencias: [formato TURN REST de coturn](https://github.com/coturn/coturn/blob/master/README.turnserver), [verificación de identidad de Supabase](https://supabase.com/docs/reference/javascript/auth-getuser), [especificación WebRTC W3C](https://www.w3.org/TR/webrtc/).

## Pruebas

```sh
node --check gyste-calls-v02.mjs
node --test tests/gyste-turn.test.mjs
```

El banco Node utiliza Auth y datos sintéticos; no consulta Supabase ni realiza una llamada desde Android. La prueba física España–Cuba y utilización real de un relay autorizado son hitos separados.

Prueba optativa de integración real con coturn local (en Linux, Chromium, Python Playwright, Node y coturn 4.6.1 instalados):

```sh
CHROMIUM_BIN=/ruta/a/chromium python tests/browser/gyste_turn_pilot_loopback.py
```

La prueba crea una clave efímera local, usa el código exacto de emisión de credenciales con Auth/PostgREST simulados, obliga relay únicamente en el banco, corta el proceso coturn y observa la recuperación que decide Chromium. No realiza solicitudes a producción ni usa dispositivos reales.
