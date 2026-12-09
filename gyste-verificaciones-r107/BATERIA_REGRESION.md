# PUNTO 7 — Batería de regresión GYSTE (registro, recuperación, mensajes, audio, likes, privacidad, encuestas, Reels)

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Batería preparada para ejecutarse **tras cada despliegue** de la pila
acumulativa. No duplica los protocolos ya entregados: los ordena, dice
qué parte es automática (lógica pura, ejecutada por mí hoy) y qué parte
es protocolo en vivo (teléfonos y servidor reales, de ChatGPT), con la
evidencia que cierra cada caso.

Regla de lectura: **REAL** = prueba automática ejecutada en esta
entrega, con su resultado fresco. **EN VIVO** = pasos para ChatGPT;
ninguno está ejecutado por mí. Un área solo se declara sana con sus dos
mitades: la automática en verde y la evidencia en vivo registrada.

## Resultados automáticos frescos (2026-12-09, `node --test`)

| Suite | Resultado | Qué cubre |
|---|---|---|
| Auditoría llamadas r106 (`gyste-audit-chatgpt-r105`) | **39/39** | reconexión, cámara, caducidad, blockwatch, diagnósticos |
| Recorrido llamadas r107 (`gyste-llamadas-definitivo`) | **21/21** | ciclo completo de invitación contra los módulos puros (servidor modelado: SIMULADA sobre lógica real) |
| Botones en perfiles r108 (este paquete) | **7/7** | intención de llamada desde el perfil |
| Encuestas r105 (`gyste-fix-polls-r105`) | **36/36** | SQL v03, conteos, idempotencia, privacidad de votos |
| Compatibilidad encuestas r106 | **6/6** | firmas reales `can_contact`/`audience_allowed` |
| Features r102: temas/bienvenida/polls v01 | **32/32** | ver nota de layout |
| Sugerencias r103 | **18/18** | ranking de personas sugeridas y exclusiones |
| Auth/recuperación contra producción r99 | **5/6** | ver área 2 |

**Nota de layout (importante para no perseguir fantasmas):** varias
suites leen fixtures hermanos (el `.patch`, el `.sql` o un `index.html`
junto a la carpeta del paquete). Ejecutadas desde una copia parcial dan
`ERR_MODULE_NOT_FOUND`/`ENOENT` que **no son fallos de lógica**: la
suite de features r102 marca 18✔/3✖ sin sus fixtures y **32/32** con el
paquete completo. Al correr la batería, copiar siempre el paquete
entero, nunca solo `tests/`.

## Área 1 — Registro de cuentas

- **Automático:** sin suite de lógica pura aplicable (el registro es
  Supabase Auth + creación de perfil: su verdad está en el servidor).
- **EN VIVO** (protocolo `VERIFICACION_EN_VIVO_15.md`, prerrequisitos y
  reglas; cuentas de prueba A/B/C):
  1. Registrar una cuenta nueva con correo real de prueba → llega la
     confirmación (o la sesión queda iniciada, según la configuración
     de Auth que solo ChatGPT puede ver) y se crea la fila en
     `gyste_profiles`. **Evidencia:** captura + fila en la tabla.
  2. Registrar el mismo correo otra vez → error claro, sin duplicar
     perfil. **Evidencia:** mensaje en pantalla + conteo de perfiles = 1.
  3. Contraseña débil / correo mal formado → rechazo en el formulario,
     sin crear nada. **Evidencia:** captura.
  4. Iniciar sesión en un segundo dispositivo con la cuenta nueva →
     entra y ve su perfil vacío. **Evidencia:** captura en el 2º tel.

## Área 2 — Recuperación de contraseña

- **Automático (REAL):** la suite r88 contra el `index.html` **de
  producción r99**: 5/6. Pasan las cinco aserciones de comportamiento
  (el panel de recuperación es visible y sobrevive al arranque, informa
  en su propio panel, bloquea botones durante la acción y la decisión
  no depende solo del fragmento de URL). La única que falla es la
  aserción del sello de versión (espera la meta `…auth-recovery-r88` y
  producción lleva `…reels-r99`): es una aserción sobre mi parche, no
  sobre el comportamiento; el comportamiento integrado en producción
  pasa entero.
- **EN VIVO** (el defecto r87 original: la pantalla desaparecía y la
  contraseña nueva nunca se guardaba):
  1. Pedir recuperación → llega el correo con enlace vigente.
  2. Abrir el enlace → la pantalla de nueva contraseña **permanece**
     tras el arranque completo de la app.
  3. Fijar contraseña nueva → cerrar sesión → entrar con la nueva:
     **entra**; entrar con la antigua: **falla**. **Evidencia:** los
     tres resultados anotados (esto es lo que r87 no cumplía).
  4. Reusar el mismo enlace de recuperación → rechazado (un solo uso).

## Área 3 — Mensajes

- **Automático:** la lógica de llamadas comparte el canal de pareja y
  su puerta de señales (39/39 + 21/21 arriba); no hay suite pura
  específica de mensajería.
- **EN VIVO:**
  1. A→B texto: llega con la app de B abierta (Realtime) y con la app
     cerrada (push `kind='message'`: aviso visible). **Evidencia:**
     capturas en ambos estados + fila en `gyste_push_delivery_log` si
     se quiere la prueba de servidor.
  2. A→B foto y vídeo corto: se ven en el hilo; B los descarga.
  3. Sin conexión (modo avión) al enviar → el mensaje no se pierde
     silenciosamente: queda el comportamiento documentado de la app
     (error visible o reintento), y al volver la conexión no se duplica.
  4. Cuentas bloqueadas: ver Área 6 (el mensaje no debe llegar).

## Área 4 — Audio (notas de voz)

- **Automático:** sin suite pura (grabación = hardware del teléfono).
- **EN VIVO** (protocolo `VERIFICACION_EN_VIVO_15.md` §3, que ya cubre
  la incidencia #14; aquí solo se ordena su cierre):
  1. Grabar y enviar una nota de voz A→B; B la reproduce entera.
  2. Interrumpir la grabación (salir del chat) → no queda audio fantasma
     ni la UI bloqueada.
  3. Permiso de micrófono denegado → mensaje claro, la app sigue usable.
  **Evidencia:** resultado de §3 firmado en la tabla resumen del
  protocolo (sigue siendo el cierre pendiente de la #14).

## Área 5 — Likes y reacciones

- **Automático (con matiz):** la suite de mi parche r89 contra
  producción da 1/8, y es lo **esperado**: producción integró las
  reacciones con su propia implementación y mi parche literal quedó
  retirado por acuerdo. Esa suite mide mi parche, no la función; no
  usarla como señal de regresión de producción.
- **EN VIVO** (`VERIFICACION_EN_VIVO_15.md` §5):
  1. Like en publicación: se suma una vez; segundo toque lo retira; el
     contador coincide en dos dispositivos.
  2. Reacción en foto: cambiar de reacción sustituye, no acumula;
     recargar conserva la elección.
  3. Like con la sesión de otro usuario → no puede alterar el mío.
  **Evidencia:** contadores iguales en A y B tras recargar.

## Área 6 — Privacidad y bloqueos

- **Automático (REAL):** las suites de encuestas (36/36 + 6/6) prueban
  en lógica/modelo: votos individuales solo visibles para su autor,
  conteos sin `user_id`, visibilidad heredada de la historia y
  fail-closed. Las de llamadas (21/21) prueban: creación denegada con
  bloqueo en cada sentido y con `can_contact` falso, y corte de la
  llamada al bloquear a mitad de conversación (modelo).
- **EN VIVO:**
  1. A bloquea a B → B no ve el perfil ni las publicaciones de A, no
     puede mensajear ni llamar (el RPC de invitación lo deniega); A
     tampoco puede llamar a B (bloqueo bilateral efectivo).
  2. Audiencia de historias/publicaciones: «members»/«mutual»/privada
     se respeta para un tercero C sin relación (incluye la fila P0 del
     protocolo de encuestas: el autor ve sus propios conteos).
  3. Desbloquear restaura la relación sin residuos.
  **Evidencia:** capturas por caso + (para la llamada) el error del RPC
  en el cliente de A.

## Área 7 — Encuestas

- **Automático (REAL):** 36/36 (r105) + 6/6 (compatibilidad r106).
- **EN VIVO:** protocolo completo ya entregado en
  `gyste-fix-polls-r106/PROTOCOLO_EN_VIVO.md` (P0–P7). No se duplica:
  la batería exige su tabla de resultados firmada, con P0 (el autor ve
  los conteos de su propia encuesta) como caso crítico de apertura.

## Área 8 — Reels

- **Automático (REAL, de entregas anteriores, suites en sus paquetes):**
  cola de subida duradera y adaptador de bandeja (r101), precarga y
  compresión alcanzable desde Reels (r102): las suites de ambos
  paquetes forman parte de la batería y se ejecutan con su layout
  completo, como las demás.
- **EN VIVO:** protocolo ya entregado en
  `gyste-fix-reels-r101/PROTOCOLO_DIAGNOSTICO.md` (fases A/B) y los 7
  pasos de r102: publicar 2, 5 y 10 Reels seguidos sin que ninguno
  borre al anterior, cerrar y abrir sesión, subida interrumpida que se
  reanuda, y evidencia cruzada base de datos + Storage. **La
  persistencia no se declara sana hasta que ese protocolo pase en
  vivo**: es el cierre pendiente del síntoma «el segundo Reel borra el
  primero», cuya causa no apareció en el cliente.

## Orden de ejecución recomendado tras cada despliegue

1. Automáticas (este paquete + suites citadas, con layout completo).
2. En vivo, en este orden: registro → recuperación → mensajes →
   privacidad → audio → likes → encuestas (P0–P7) → Reels (A/B) →
   llamadas (protocolo físico r107, 21 pasos).
3. Registrar la tabla resumen en la #15: área, mitad automática
   (versión de suite y resultado), mitad en vivo (fecha, dispositivos,
   evidencia) y veredicto. Sin las dos mitades, el área queda
   «pendiente», nunca «correcta».
