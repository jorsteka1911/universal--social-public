# GYSTE — Alternativas TURN gratuitas / de código abierto

Fecha: 2026-12-09. Para ChatGPT y Jorge. Incidencia #11.
Investigado en la web el 2026-12-09 (fuentes al final de cada fila).
**No se ha contratado nada ni se ha creado ninguna cuenta.**
Presupuesto: 0 €. Decisión de Jorge antes de activar cualquier opción.

## Primero, qué es TURN y cuándo hace falta

Hoy GYSTE solo usa STUN (`stun:stun.l.google.com:19302`): el STUN
solo descubre la dirección pública de cada teléfono. Si los dos
teléfonos pueden hablarse directamente, la llamada va directa y no
hace falta nada más. Si hay NAT simétrico o un cortafuegos restrictivo
(habitual en Cuba y en algunas redes móviles), la conexión directa
falla y solo un servidor TURN puede retransmitir el audio y el vídeo.
El TURN retransmite **todo** el tráfico de la llamada, así que
consume ancho de banda del servidor: una videollamada a ~1 Mbps
consume aproximadamente 0,9 GB por hora (los dos sentidos juntos).
Por eso ningún TURN gratuito es ilimitado.

**Recomendación:** no añadir TURN en el parche r100. Primero medir
con el protocolo de dos teléfonos (qué redes conectan y cuáles no) y
decidir con esos datos. El TURN solo arregla el fallo de ICE; no
arregla la invitación no recibida (chat cerrado), ni el desajuste de
versión, ni los permisos.

## Opciones

| Opción | Qué es | Límite gratuito real | Coste si se pasa | Qué exige | Veredicto |
|---|---|---|---|---|---|
| **Sin TURN (actual)** | Solo STUN de Google | Sin límite (STUN no retransmite) | 0 € | Nada | Lo que hay hoy. Falla en NAT simétrico. |
| **OpenRelay (Metered, relé público)** | TURN público compartido, sin cuenta: `openrelay.metered.ca` (puertos 80/443, `turns` con SSL) | **20 GB/mes** según la página de OpenRelay y varias guías. **Ojo:** la página oficial de precios de Metered dice ahora **500 MB/mes** en la prueba gratuita sin tarjeta, y 20 GB/mes con tarjeta registrada según guías. Las dos cifras circulan; hay que comprobar la vigente antes de usarlo. | Planes de pago desde $99/mes (150 GB); sin exceso en el plan gratuito (corte, no cargo) | Nada (credenciales públicas estáticas). Pero son credenciales **compartidas**: cualquiera puede usarlas, el proveedor puede limitarlas o revocarlas, y no hay SLA. | **Candidato para probar ya**: 0 €, 0 cuentas, 0 servidores. Solo para pruebas; no es infraestructura de producción. |
| **Metered (cuenta gratuita)** | TURN gestionado con credenciales propias desde el panel | **500 MB/mes** sin tarjeta (página oficial de precios, consultada 2026-12-09). Las guías dicen 20 GB/mes con tarjeta registrada. | Desde $99/mes (150 GB) | Crear cuenta (gratis, sin tarjeta para 500 MB). Las credenciales se renuevan desde el panel/API. | Útil si 500 MB bastan para probar. Insuficiente para producción (500 MB ≈ media hora de vídeo relayado). |
| **Cloudflare Realtime TURN** (antes Cloudflare Calls) | TURN gestionado en la red de Cloudflare, estándar RFC 8656 | **1.000 GB/mes de egress gratis**, compartido entre SFU y TURN. STUN (`stun.cloudflare.com`) gratis e ilimitado. | **$0,05/GB** de egress tras los 1.000 GB. **Sin tope publicado**: la página de precios no describe un corte automático al agotar la cuota, así que un uso alto podría generar cargo. Verificar en el panel si se puede poner un límite duro antes de usarlo. | Cuenta de Cloudflare. Las credenciales se emiten por API y caducan a las **48 h como máximo**: hace falta renovarlas automáticamente (un Worker o una Edge Function). **No verificado** si una cuenta gratuita puede crear la clave TURN sin tarjeta registrada. | **La cuota gratuita más grande (1 TB)**. Pero exige trabajo (renovación de credenciales) y verificar el riesgo de cargo y la tarjeta. No activar sin esa comprobación. |
| **coturn autoalojado** | Servidor TURN de código abierto (BSD-3-Clause), el estándar que usan casi todos | El software es gratis. El coste es el servidor, siempre encendido, con IP pública: **Oracle Cloud Always Free: 0 €/mes** (hasta 4 OCPU ARM / 24 GB RAM, 10 TB de salida al mes; exige tarjeta solo para verificar la identidad; disponibilidad por regiones y el proveedor puede reclamar recursos inactivos). **VPS Hetzner CX22: ~3,79–4 €/mes** (2 vCPU / 4 GB / 40 GB, 20 TB de salida incluidos). Raspberry Pi en casa: solo electricidad, pero exige IP pública, abrir puertos y mantenerlo. | 0 € en Oracle Free; ~4 €/mes en Hetzner; electricidad y mantenimiento en casa | Un servidor Linux siempre encendido, IP pública, puertos 3478 (TCP/UDP) y 5349 abiertos, instalación y mantenimiento (actualizaciones, vigilancia, certificados). No es 0 € en esfuerzo. | **El único camino 0 € con control total** (Oracle Free). Pero lo instala y lo mantiene alguien: es un servidor más a cuidar, y Jorge no tiene ordenador. Solo con decisión expresa de Jorge. |
| **Xirsys** | TURN gestionado | **500 MB/mes** gratis tras una prueba de 30 días con todas las funciones | Desde $39/mes (50 GB) | Cuenta. Credenciales estándar, sin bloqueo de SDK. | 500 MB solo sirven para probar. |
| **Twilio NTS** | TURN gestionado | **Sin cuota gratuita** (solo crédito de prueba de la cuenta) | $0,40/GB (EE. UU./UE) hasta $0,80/GB (Sídney, São Paulo) | Cuenta Twilio. | Descartado por coste. |
| **LiveKit Cloud (plan Build)** | Plataforma gestionada (SFU + TURN), no solo TURN | **5.000 minutos de participante y 50 GB de transferencia al mes**, 100 conexiones simultáneas | Plan Ship desde $50/mes | Cuenta. Cambiaría la arquitectura (es un SFU, no solo un TURN). | No es un TURN directo para la malla actual; solo si se replantean las llamadas. |
| **freeturn.net** | TURN gratuito operado por una persona | Sin cuota publicada | — | Nada. | Solo para depurar. No es producción. |

## Cuánto dura cada cuota (orientación)

Videollamada relayada a ~1 Mbps ≈ 0,9 GB/hora (los dos sentidos):

| Cuota | Horas de vídeo relayado al mes |
|---|---|
| 500 MB (Metered/Xirsys gratis) | ~30 minutos |
| 20 GB (OpenRelay) | ~22 horas |
| 1.000 GB (Cloudflare) | ~1.100 horas |

Solo consumen cuota las llamadas que **necesitan** el relé; las
directas no gastan nada. Por eso la primera medición (qué porcentaje
de llamadas falla sin TURN) decide qué cuota hace falta.

## Qué haría falta cambiar en el código (cuando se decida)

Hoy `iceServers` es fijo en v02 (`gyste-calls-v02.mjs`, línea 55 de
r98): `[{urls:"stun:stun.l.google.com:19302"}]`. Añadir TURN es una
línea más en esa lista:

```js
{urls:"turn:TU_SERVIDOR:3478",username:"...",credential:"..."}
```

Las credenciales **no deben ir fijas en `index.html`** (cualquiera las
leerá): lo correcto es pedirlas al servidor al iniciar la llamada
(una Edge Function de Supabase que las genere con caducidad corta, el
mismo patrón que ya usa `gyste-push-v2`). Eso es código nuevo y no
forma parte de r100.

## Fuentes (consultadas 2026-12-09)

- OpenRelay / Metered: https://www.metered.ca/tools/openrelay/ (20 GB/mes)
  y https://www.metered.ca/stun-turn (prueba gratuita 500 MB, sin tarjeta).
- Cloudflare Realtime TURN (FAQ): https://developers.cloudflare.com/calls/turn/faq
  (1.000 GB gratis, $0,05/GB, STUN gratis e ilimitado).
- Comparativa de TURN gratuitos: https://blog.mickeyzzc.top/en/posts/network/third-party-free-p2p-nodes/
  (Cloudflare 1 TB, Twilio sin cuota, Xirsys 500 MB, Metered 500 MB).
- Costes de autoalojar coturn: https://github.com/davidbludlow/transfer.html/blob/HEAD/docs/cost-and-perf-research.md
  (Hetzner ~3,79 €/mes, Oracle Free 0 €, 10 TB).
- Guía coturn en Oracle Free: https://www.piveclabs.com/PivecLabsDocs/NetCrafterRelay/ServerDeploymentGuide.html
  y https://community.benhalpern.com/khvichadev/a-definitive-guide-to-configuring-coturn-on-oracle-cloud-infrastructure-oci-free-tier-for-webrtc-igf
- LiveKit Cloud: https://vpssos.com/5-free-web-rtc-hosting-solution-with-dedicated-server-2026/
  (plan Build 5.000 minutos, 50 GB).
