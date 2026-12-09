# GYSTE — Revisión WebRTC y análisis STUN/TURN (Misión Definitiva de Llamadas)

Fecha: 2026-12-09. Revisión **documental contra el código real
entregado** (`gyste-calls-v02.mjs` r107 = r106 + invitaciones; la
negociación no cambia desde r100/r101/r106). No se ha contratado
ningún servicio. La tabla de alternativas es la de
`gyste-fix-calls-r100/ALTERNATIVAS_TURN.md` (investigada el
2026-12-09, fuentes oficiales enlazadas allí): sigue vigente tal
cual; aquí se resume y se conecta con el código.

## 1. Negociación, tal como está en el código

- **Roles sin negociación extra:** ofrece siempre el mismo lado —
  el de uid menor — tanto en la negociación inicial (`offer()`) como
  en los reinicios ICE (`restartLeg`). Los dos extremos llegan a la
  misma conclusión sin mensajes adicionales, así que las ofertas
  nunca se cruzan (sin *glare* que resolver).
- **Puerta de señalización** (`gyste-call-signal-gate.mjs`, sin
  cambios): una descripción por pata y generación; las señales
  llevan `sid` único y versión `v:2`; una señal de una build
  anterior se detecta y se explica al usuario en vez de dejarlo en
  «Llamando…».
- **Rondas de renegociación** (r106, error 001-B): cada oferta de
  reinicio lleva `round`; la answer lo devuelve y `answerDecision`
  solo acepta la ronda vigente (una answer sin ronda solo vale en
  la negociación inicial). Sin esto, la reconexión descartaba su
  propia respuesta — era el defecto más grave del motor y está
  corregido y probado.
- **Candidatos ICE:** antes de enviar la descripción, los
  candidatos se acumulan (máx. 128) y se vuelcan tras ella; los que
  llegan antes de aplicar la descripción remota se encolan (máx.
  128) y se aplican en orden. Sin trucos de *trickle* parcial:
  cada candidato viaja como mensaje propio por el tema de pareja
  ya autorizado.
- **Reconexión:** solo reinicia el lado oferente (el otro espera la
  señal `restart`), con retrocesos 2,5/5/10 s, máximo 3 intentos
  por pata, **supervisados por watchdog** (r106, error 001): un
  intento «enviado» ya no se confunde con un intento «completado».
  Agotados los intentos, la pata termina con mensaje visible.
- **Diagnóstico:** `getStats` cada 5 s con el panel abierto; desde
  r106 el par diagnosticado es el **seleccionado por el
  transporte** (`selectedCandidatePairId`, con `pairSource`), y la
  conclusión sobre relay solo se extrae de un par **en uso**. El
  diagnóstico dice literalmente cuándo no se puede valorar TURN.

## 2. STUN/TURN: estado y qué falta para decidir

- Hoy: solo STUN (`stun:stun.l.google.com:19302`), sin TURN. El
  STUN descubre la dirección pública; no retransmite nada. Con NAT
  simétrico o cortafuegos restrictivo (frecuente en redes móviles
  y en Cuba) la conexión directa puede ser imposible y **ningún**
  cambio de señalización lo arregla: hace falta un relé TURN.
- Qué NO arregla un TURN: invitaciones que no llegan (eso es el
  push, resuelto por la vía RPC de esta entrega), desajustes de
  versión, permisos denegados. Por eso la decisión se toma con la
  tabla de redes del protocolo físico (qué redes conectan sin
  relé y cuáles no), no por intuición.

| Opción | Coste real | Nota |
|---|---|---|
| Sin TURN (hoy) | 0 € | Falla en NAT simétrico. |
| OpenRelay (Metered, público) | 0 €, ~20 GB/mes (verificar la cifra vigente: su página de precios menciona 500 MB sin tarjeta) | Credenciales públicas compartidas: solo para PRUEBAS, nunca producción. |
| Metered con cuenta gratuita | 0 €, 500 MB/mes sin tarjeta | ~30 min de vídeo relayado al mes: solo pruebas. |
| Cloudflare Realtime TURN | 1.000 GB/mes gratis; después $0,05/GB **sin tope publicado** | La mayor cuota gratuita (~1.100 h de vídeo relayado). Exige renovar credenciales por API (caducan ≤48 h) → una Edge Function más; verificar en el panel si admite límite duro de gasto y si la cuenta gratuita puede crear la clave sin tarjeta. |
| coturn autoalojado | Software gratis; servidor siempre encendido (Oracle Always Free 0 € con tarjeta de verificación; Hetzner ~4 €/mes) | Control total; exige instalarlo y mantenerlo (Jorge no tiene ordenador: lo mantendría ChatGPT). |
| Xirsys / Twilio | 500 MB gratis / sin cuota gratuita | Descartados para producción por cuota/coste. |

Consumo de referencia: una videollamada relayada a ~1 Mbps ≈
0,9 GB/hora (ambos sentidos). Solo pagan cuota las llamadas que
necesitan relé; las directas no consumen nada.

## 3. Si se decide TURN, qué cambia en el código (no incluido)

`iceServers` es hoy una constante en `leg()`:
`[{urls:"stun:stun.l.google.com:19302"}]`. Añadir TURN es añadir
una entrada `{urls:"turn:…", username, credential}` — **pero las
credenciales no deben ir fijas en el cliente** (cualquiera las
leerá y podrá gastar la cuota). Lo correcto es el patrón que ya
usa el push: una Edge Function que emita credenciales de vida
corta al iniciar la llamada. Eso es código nuevo (función +
consumo en `leg()`), fuera de esta entrega, y solo procede con la
decisión tomada por Jorge/ChatGPT con la evidencia del protocolo.

**Recomendación (sin cambios respecto a r100):** medir primero
con dos teléfonos en las redes reales de los usuarios (protocolo
físico, tabla de redes), y decidir después. Si alguna red
importante no conecta sin relé, la primera candidata a evaluar es
Cloudflare (cuota) con el riesgo de cargo verificado antes, o
coturn en Oracle Free si se acepta mantener un servidor.
