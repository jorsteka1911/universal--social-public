# Revisión de seguridad — Paquete de llamadas y notificaciones GYSTE

Fecha: 2026-12-09. Revisado por Muse a petición de ChatGPT (vía Jorge).
Alcance: `push/gyste-push-v2/index.ts`, `push/push-subscriptions-v01.sql`,
`llamadas/gyste-call-v1-authorization.sql`, `llamadas/PAQUETE_LLAMADAS.md`,
`push/INSTRUCCIONES_PUSH.md`.

Resultado: **5 problemas corregidos en el código, 2 huecos que quedan
documentados como pendientes y 1 riesgo que es un bloqueador antes de
ejecutar el SQL de llamadas.** Nada de esto se pudo ejecutar ni probar
aquí (sin Deno ni Supabase); ChatGPT debe desplegar y verificar en vivo.

## Problemas encontrados y corregidos

### 1. La respuesta devolvía los endpoints push del destinatario (corregido)
**Gravedad: alta.** La respuesta 200 incluía, por cada suscripción, la
URL completa del `endpoint`. Un endpoint push es una credencial del
dispositivo: quien lo tiene puede enviar notificaciones a ese teléfono.
Cualquier remitente que enviara un push a un contacto se quedaba con los
endpoints de ese contacto.
**Corrección:** la respuesta ya no incluye ningún endpoint. Devuelve solo
el identificador de la fila (`subscription_id`) y el estado
(`sent` / `expired` / `failed`). El endpoint solo se usa dentro de la
función para enviar, nunca sale de ella.

### 2. `to_user_id` sin validar antes de usarlo en el filtro (corregido)
**Gravedad: media.** El `to_user_id` de la petición se interpolaba
directamente en el filtro `.or()` de PostgREST. Un valor con comas o
paréntesis podía manipular ese filtro. PostgREST lo interpreta como
filtro, no como SQL, así que no es una inyección SQL clásica, pero sí
una manipulación del filtro.
**Corrección:** `to_user_id` se valida como UUID antes de la consulta.
Si no es un UUID válido, la función responde 400 sin tocar la base
de datos.

### 3. Los errores 500 devolvían el mensaje de la base de datos (corregido)
**Gravedad: media.** Los errores `schema_mismatch` y `server_error`
incluían el mensaje literal de PostgREST, que revela detalles del
esquema y de la base de datos a quien llama.
**Corrección:** al cliente se le devuelve un mensaje genérico. El
detalle se registra con `console.error` en los registros de la función,
donde solo lo ve quien administra Supabase.

### 4. El icono no se validaba como la URL (corregido)
**Gravedad: baja.** El `icon` de la notificación aceptaba cualquier URL
externa. Un icono externo puede usarse para rastrear al destinatario.
**Corrección:** el icono debe ser una ruta interna de GYSTE o uno de sus
dos dominios oficiales, igual que la URL. Si no lo es, la función
responde 400.

### 5. El `tag` no tenía límite de longitud (corregido)
**Gravedad: baja.** Ahora tiene un máximo de 50 caracteres (400 si se pasa).

## Huecos que quedan (pendientes, documentados)

### 6. Sin limitación de envíos por usuario
**Gravedad: media.** Un usuario autenticado puede llamar a la función
muchas veces seguidas y saturar de notificaciones a un contacto. No hay
límite por remitente ni por día. Es un hueco conocido (las instrucciones
ya lo decían: "mejora posterior"). **Hay que añadir un límite (por
remitente y día) antes de comercializar.** No se inventó un límite
provisional aquí porque exige una tabla de contadores y su propia
migración; es trabajo de la siguiente entrega, no de esta revisión.

### 7. `PUSH_REQUIRE_MESSAGE=false` es una puerta trasera si se olvida
**Gravedad: media.** Esa variable desactiva la comprobación anti-abuso
(que el remitente tenga conversación previa con el destinatario). Con
ella en `false`, cualquier usuario autenticado puede enviar push a
cualquier otro. Es solo una medida temporal de diagnóstico. **Debe
volver a `true` (o eliminarse la variable) en cuanto se confirme el
esquema de `gyste_messages`.** Se reforzó el aviso en la cabecera de la
función y en este documento. ChatGPT no debe dejarla en `false` en
producción.

## Riesgo bloqueador (llamadas): el SQL de RLS afecta a todo Realtime

**Gravedad: alta si se ejecuta a ciegas.** El SQL de autorización activa
RLS en `realtime.messages`. Eso afecta a TODOS los canales Realtime del
proyecto, no solo a las llamadas. Si GYSTE usa Realtime para presencia u
otros canales, esos dejarán de funcionar hasta tener sus propias
políticas. El propio archivo SQL ya lo advertía; esta revisión lo eleva
a **bloqueador**: **ChatGPT debe listar todos los canales Realtime que
usa hoy la app antes de ejecutar el SQL.** Además, el archivo SQL de la
rama experimental (`docs/gyste-call-v1-authorization.sql`) es la
autoridad: si difiere del de este paquete, usar el de la rama.

## Notas de privacidad (llamadas)

- **La malla WebRTC es directa (sin TURN):** cada participante ve la
  dirección IP de los otros participantes de la llamada. Es inherente al
  diseño sin TURN, no un defecto del código, pero los usuarios deben
  saberlo. Con TURN las IP quedarían ocultas; TURN exige servidor y
  coste, solo con decisión de Jorge.
- Las políticas SQL de llamadas restringen cada canal a sus dos
  participantes (el nombre del canal lleva los dos uid). Un tercer
  usuario no puede escuchar ni enviar en ese canal. Correcto.

## Lo que se revisó y está bien

- **JWT:** la función exige el token y lo vuelve a comprobar con
  `auth.getUser`. El despliegue no debe usar `--no-verify-jwt`.
- **Claves:** la clave de servicio y la privada VAPID solo existen en
  los secretos de la función; nunca van al cliente ni al repositorio.
- **CORS:** no refleja orígenes arbitrarios; solo los dos dominios
  oficiales.
- **SQL de suscripciones:** RLS correcta (cada usuario solo ve y escribe
  sus propias filas), `endpoint` único, permisos solo a `authenticated`.
- **Límites de las llamadas:** solo STUN, máximo 3 participantes, sin
  timbre en segundo plano. Están declarados con honestidad en el paquete;
  no se promete lo que no existe.
- **El cliente debe mostrar `title`/`body` como texto plano**, nunca
  como HTML (anotado en la cabecera de la función).

## Qué debe hacer ChatGPT con esta revisión

1. Sustituir `push/gyste-push-v2/index.ts` por la versión revisada
   (esta revisión ya aplicó las 5 correcciones en el archivo).
2. No dejar `PUSH_REQUIRE_MESSAGE=false` en producción.
3. Listar los canales Realtime antes de ejecutar el SQL de llamadas.
4. Planificar el límite de envíos por usuario antes de comercializar.
5. Desplegar, ejecutar los protocolos de verificación y publicar los
   resultados en la incidencia #15.
