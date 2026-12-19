# Plan de diagnóstico de llamadas GYSTE — 19/12/2026

Solo diagnóstico. **No se ha cambiado nada de la app.**

## Cómo funciona una llamada hoy (pieza por pieza)

```
A pulsa 📞 ──► RPC gyste_call_invite_create (Supabase) ──► fila "pending" en gyste_call_invites (caduca a los 45 s)
                                    │
           ┌────────────────────────┴──────────────────────────┐
  B con GYSTE ABIERTO en pantalla                    B con GYSTE cerrado / pantalla bloqueada
  sondeo cada 6 s (NO es Realtime)                   Web Push (función push en Supabase → sw.js)
  index.html: gystePollForegroundCall()              sw.js: evento "push" → notificación
           └────────────────────────┬──────────────────────────┘
                         B pulsa Aceptar ──► RPC gyste_call_invite_accept
                                    │
       Canal privado Realtime "gyste-call:v1:<uidA>:<uidB>" (broadcast): offer / answer / ice
       gyste-calls-v02.mjs  (+ gyste-call-signal-gate.mjs)
                                    │
       Conexión de audio/vídeo WebRTC con servidores ICE de /api/turn (gyste-ice-v01.mjs)
```

## 1. Señalización (aviso de llamada entrante)

**Corrección importante:** el aviso de llamada entrante con la app en primer plano **no** llega por Supabase
Realtime. Llega porque el teléfono de B **pregunta cada 6 segundos** a la tabla `gyste_call_invites`
(`index.html`, función `gystePollForegroundCall`, `setInterval(...,6000)`). Realtime solo se usa
**después de aceptar**, para negociar la conexión (canal privado por pareja, `gyste-call-v02.mjs`, función `channel`).

### 🔴 Sospecha nº 1: la hora del teléfono
El sondeo descarta la invitación **en silencio** si el reloj del móvil de B no coincide con el del servidor:
- comprueba `expires_at > hora del móvil` y `expires_at <= hora del móvil + 60 s`;
- el servidor pone `expires_at = hora del servidor + 45 s`.

Por tanto, si el móvil de B va **más de 45 s adelantado** o **más de 15 s atrasado**, la llamada **nunca suena**
aunque todo lo demás funcione. En Cuba es frecuente tener la hora puesta a mano.

**Prueba manual 1.1 (sin tocar nada):** en los dos móviles, Ajustes → Sistema → Fecha y hora →
activar «Fecha y hora automáticas» y «Zona horaria automática». Comparar con https://time.is (debe decir
«Your time is exact» o un desfase de menos de 5 s). Repetir la llamada.

### Otras condiciones para que suene en primer plano
- B tiene sesión iniciada y GYSTE **visible** (si la pantalla se apaga o cambia de app, el sondeo se detiene).
- B no ha bloqueado a A.
- La app de B está en la versión actual (Ayuda → «Versión y actualización de Gyste»; debe decir `2026-12-19-r171-video`).

**Prueba manual 1.2:** los dos con GYSTE abierto en la pantalla de inicio. A llama. B debe ver la tarjeta de
llamada entrante en **≤ 6–10 s**. Anotar: ¿apareció? ¿cuántos segundos?

**Prueba manual 1.3 (servidor, solo lectura, necesita tu autorización):** justo después de la prueba 1.2:
```sql
SELECT created_at, status, video, expires_at - created_at AS vida
FROM gyste_call_invites ORDER BY created_at DESC LIMIT 5;   -- sin nombres ni ids
```
- No hay fila → el fallo está al **llamar** (A).
- Hay fila `pending` que pasa a `expired` → llegó al servidor, pero B **no la vio** (reloj, versión, pantalla).
- Hay fila `accepted` → el aviso funcionó; el problema está en la **conexión** (sección 2).

### Con la app cerrada (Web Push)
- **Prueba 1.4:** Ayuda → avisos → «Prueba local». Si no aparece → permisos de Chrome/Android.
- **Prueba 1.5:** Ayuda → avisos → «Prueba del servidor». Si la local sí y esta no → el aviso no llega desde
  el servidor (en Cuba el servicio push de Google puede fallar o tardar).
- Limitación real: una web **no puede** hacer sonar un timbre largo con el teléfono bloqueado (ver sección 4).

## 2. Medios (ICE / TURN)

Archivo: `gyste-ice-v01.mjs` pide la lista a `/api/turn` (`api/turn.js`); `gyste-calls-v02.mjs` la usa en
`new RTCPeerConnection({iceServers:currentIce()})`.

**Estado actual en producción (comprobado hoy en ambos dominios):**
```
https://gyste2025.vercel.app/api/turn  → turn: false
iceServers: stun:stun.l.google.com:19302, stun:stun.cloudflare.com:3478
```
- **No se usa TURN.** No hay ninguna URL `turn:` ni `turns:`, ni puerto 443.
- Sin TURN, cuando una de las dos redes tiene NAT estricto (muy típico en datos móviles de Cuba), la llamada
  puede **sonar y aceptarse pero quedarse en «conectando» sin audio**.

**Qué mirar (desde el propio móvil, sin consola):** durante una llamada, botón **«Diagnóstico»** de la llamada:
- `Señalización: canal conectado` → Realtime funciona.
- `ICE: connected · conexión: connected` → hay audio/vídeo.
- `ICE: checking` mucho rato y luego `failed` → **falta TURN** (o el TURN no es accesible).
- El tipo de par seleccionado: `host`/`srflx` = directo; `relay` = pasa por TURN.
- «Copiar diagnóstico» copia el informe localmente (no se envía a nadie) para pegármelo.

**Si se usa un ordenador con Chrome:** abrir `chrome://webrtc-internals` durante la llamada y buscar:
- en `iceServers` → ¿aparece `turns:...:443?transport=tcp`?
- candidatos `candidateType: relay` → el TURN responde;
- `selectedCandidatePairId` → su local candidate `relay` = la llamada usa TURN;
- `icecandidateerror` con `errorCode 701` → TURN inaccesible desde esa red.

## 3. TURN (coturn)

**No existe ningún coturn de GYSTE.** No hay `turnserver.conf` desplegado ni en el repositorio, y Vercel no tiene
`TURN_URLS`/`TURN_SHARED_SECRET` configurados (por eso `turn:false`). Metered queda descartado por su cláusula
de sanciones (Cuba). Un coturn propio cuesta ~4–6 €/mes y **necesita tu autorización**.

Configuración recomendada si lo autorizas (para atravesar redes que solo dejan pasar HTTPS):
```
listening-port=3478
tls-listening-port=443
fingerprint
use-auth-secret
static-auth-secret=<SOLO EN EL SERVIDOR Y EN VERCEL, NUNCA EN GITHUB>
realm=turn.<dominio>
cert=/etc/letsencrypt/live/turn.<dominio>/fullchain.pem
pkey=/etc/letsencrypt/live/turn.<dominio>/privkey.pem
no-multicast-peers
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
total-quota=50
```
(En coturn no existe `proto=tcp`; el transporte lo elige el cliente con `?transport=tcp` en la URL.)
Vercel: `TURN_URLS=turns:turn.<dominio>:443?transport=tcp,turn:turn.<dominio>:3478?transport=udp`.
`api/turn.js` ya genera credenciales temporales de 1 h con ese secreto.

**Herramientas para probar desde España y desde Cuba (sin instalar nada, en el móvil):**
1. Abrir https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/
2. Añadir el servidor `turns:turn.<dominio>:443?transport=tcp` con usuario/contraseña temporales
   (te los daría `/api/turn` una vez configurado).
3. Pulsar «Gather candidates». **Si aparece una línea `relay`** → el TURN funciona desde esa red.
   Si solo salen `host`/`srflx` → esa red no alcanza el TURN.
Desde un ordenador con Linux: `turnutils_uclient -t -S -p 443 -u <usuario> -w <clave> turn.<dominio>`.

## 4. App nativa Android mínima (plan, sin implementar)

**Coordinación:** Dot ya tiene borradores abiertos de un piloto nativo (PR #46, #59, #60, #62, #63, #64, #68…:
receptor FCM, inscripción, sesión nativa, timbre local). Antes de empezar hay que **unificarlos con Dot**, no duplicarlos.

### Componentes
| Pieza | Para qué |
|---|---|
| `MainActivity` + Trusted Web Activity (o WebView) | Abrir gyste-app.vercel.app como hoy (misma PWA) |
| `GysteMessagingService` (FirebaseMessagingService) | Recibir el mensaje FCM «llamada entrante» con prioridad alta, aunque la app esté cerrada |
| `IncomingCallActivity` | Pantalla completa sobre la pantalla bloqueada: Aceptar / Rechazar |
| Notificación con `CATEGORY_CALL` + `fullScreenIntent`, canal con tono de llamada | Timbre largo tipo WhatsApp (hasta que caduque la invitación, 45 s) |
| Vinculación cuenta ↔ token FCM | Guardar el token del teléfono para que el servidor sepa a quién avisar |
| Servidor: emisor FCM (función Supabase o Vercel) | Al crear una invitación, enviar el FCM al destinatario |
| Al aceptar | Abrir la PWA en `/?llamada=<id>&de=<uid>&aceptar=1` (la web ya entiende ese enlace) |

### Permisos (AndroidManifest)
`INTERNET`, `POST_NOTIFICATIONS` (Android 13+), `USE_FULL_SCREEN_INTENT` (Android 14+ requiere que el usuario
lo permita), `WAKE_LOCK`, `VIBRATE`, `RECORD_AUDIO`, `CAMERA`, `MODIFY_AUDIO_SETTINGS`,
`FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_PHONE_CALL` (si se mantiene la llamada en segundo plano).

### Costes y límites
- FCM es gratis. Firebase: plan gratuito suficiente.
- Para instalar en los móviles de la familia **no** hace falta Google Play (APK directa).
  Publicar en Play cuesta 25 $ (no se paga sin tu autorización).
- En Cuba los servicios de Google pueden estar limitados: FCM podría tardar o no llegar → hay que probarlo allí.
- No sustituye a TURN: el timbre llegaría, pero la conexión de audio seguiría necesitando TURN.

### Archivos previstos (nada creado todavía)
`android/app/src/main/AndroidManifest.xml`, `.../MainActivity.kt`, `.../GysteMessagingService.kt`,
`.../IncomingCallActivity.kt`, `.../CallNotification.kt`, `android/app/build.gradle`,
servidor: `supabase/functions/gyste-fcm-send/index.ts` + migración aditiva para tokens FCM (con autorización).

## Orden recomendado de pruebas
1. **1.1 hora automática** en los dos móviles (gratis, 2 minutos) → repetir llamada con GYSTE abierto.
2. **1.2 + 1.3** → sabremos si falla el aviso o la conexión.
3. Si suena pero no conecta → **Diagnóstico** de la llamada → casi seguro falta TURN → decidir coturn.
4. Para el timbre con la app cerrada → app nativa (unificar con Dot).

## Resultado de la consulta de solo lectura (19/12/2026, autorizada)
Últimas 15 invitaciones (sin nombres ni ids; personas anonimizadas):
- **Todas llegaron al servidor** y todas generaron aviso push; Google aceptó el envío en 0–4 s.
- **Ninguna fue aceptada ni rechazada**: todas acabaron «cancelada» (quien llamaba colgó a los 6–32 s) o «caducada».
- 16:20:00 y 16:20:05 (hora de España): las dos personas se llamaron a la vez → ninguna vio la llamada de la otra.
- **Persona 3:** su teléfono confirma la recepción del push en 2–3 s (6 recibos en 3 días). El aviso llega, pero no
  sonó o no se vio.
- **Persona 2:** Google acepta los avisos, pero su teléfono **nunca** ha devuelto un recibo de entrega (0 en toda la
  historia). Su suscripción push se renovó hoy a las 16:18.
- Como ninguna llamada llegó a aceptarse, **todavía no se ha probado la conexión de audio/vídeo (TURN)**.

## Revisión del código, solo lectura (19/12/2026, tras las pruebas con la app abierta)
- Pruebas de 16:30–16:32: la de **16:31 sonó y fue ACEPTADA** (a los 16 s) → el aviso con la app abierta funciona.
  Lo que falló es la **conexión de audio/vídeo** después de aceptar.
- El motor actual (`gyste-calls-v02.mjs`) **sí conecta** en la prueba de dos navegadores
  (`tests/browser/gyste_call_startup.py`: «Conectado · 2 participantes», audio fluyendo) cuando la red permite
  conexión directa. No se ha encontrado un error de lógica que impida conectar.
- Historial: desde el primer prototipo (07/12) la app **solo ha usado STUN**, nunca TURN. La vez que conectó, las
  dos redes debían permitir conexión directa; con datos móviles de Cuba (NAT de operador) normalmente no la permiten.
- Límite de tiempo: tras aceptar, la conexión tiene que completarse antes de los 45 s contados desde que se
  **creó** la invitación (`setTimer(c)` con `c.exp`). Si se acepta tarde, queda poco margen.
- Por qué «parece un vídeo»: la imagen remota es un `<video controls>` de 300 px de alto dentro del chat
  (`index.html`, `data-call-remote`), con cámara a 320×240 y 12 fps (`media()` en `gyste-calls-v02.mjs`).
- Timbre en la app: el MP3 de 2,4 s se repite cada 3,2 s durante toda la invitación (45 s, fijados en el servidor).
  Solo suena si antes se tocó la pantalla (política de sonido del navegador).
- Pendiente para confirmar la causa: el «Copiar diagnóstico de la última llamada» del teléfono que aceptó.
