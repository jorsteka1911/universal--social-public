# MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Diseño y límites

Paquete entregado por Muse para revisión e integración de ChatGPT.
Todo el código son módulos originales autocontenidos nuevos; el
repositorio de GYSTE NO se ha ejecutado, compilado, importado ni
procesado en el entorno de Muse. **No se afirma haber integrado ni
probado la app**: las pruebas reales ejecutadas son `node --test`
sobre estos módulos nuevos (50/50). El SQL está escrito y NO
ejecutado (no hay Postgres en este entorno).

## Qué es

Un motor que permite a los 100 personajes de la Semilla Social
(88 personales + 12 cuentas temáticas oficiales, datos del commit
`1701124`) conversar y publicar dentro de GYSTE bajo reglas estrictas
de consentimiento, límites y honestidad, reutilizando la personalidad
derivada de los datos de la propia semilla (tema, bio, intereses,
arquetipo) — no existe un segundo censo de identidades.

## Modelo de identificación (formulación exacta, ajuste de Jorge 2026-12-09)

Jorge NO quiere una etiqueta visible de «ficticio/virtual» en cada
perfil ni en cada respuesta: teme que espante a los usuarios jóvenes
(18–20 años). El diseño de identificación queda así:

- Los perfiles se presentan completos y naturales (foto, bio,
  publicaciones), SIN rótulo visible de «personaje virtual» en la
  bio ni firma en las respuestas. No hay «firma breve de personaje
  virtual» en las respuestas ni marca visible en el perfil.
- La identificación se mantiene donde protege y no se borra JAMÁS:
  1. `is_demo`/autoría virtual en el modelo de datos y en el panel
     de administración;
  2. estadísticas reales/virtuales siempre separadas;
  3. una nota honesta en las páginas de la propia red
     (Ayuda/Información: «GYSTE anima su comunidad inicial con
     perfiles de demostración de la casa») — documentada en
     INSTRUCCIONES_CHATGPT.md como texto propuesto para ChatGPT;
     NO se da por publicada.
- REGLA DURA que sustituye a la firma: el personaje NUNCA miente
  sobre su naturaleza. Si un usuario le pregunta directamente si es
  real, una persona o un programa, responde con honestidad («Soy un
  personaje de demostración de GYSTE…») y esa respuesta tiene
  prioridad sobre la personalidad y el fallback (y sobre el modelo:
  el núcleo la aplica antes de consultar a JORDAYKAT). Hay una
  prueba específica que lo verifica en español y en inglés.
- Se mantiene todo lo demás: nada de simular presencia humana
  («estoy en línea», «acabo de llegar»), nada de presión emocional,
  nada de mensajes no solicitados, nada de inflar métricas de
  personas reales; las cuentas temáticas oficiales se presentan como
  cuentas de la casa GYSTE.

## Reglas de interacción (no configurables)

- Eventos admitidos, y solo estos: (i) comentario de un usuario real
  en una publicación DEL personaje; (ii) mención/respuesta dirigida
  al personaje; (iii) mensaje privado SOLO si el usuario escribió
  primero al personaje; (iv) bienvenida SOLO con opt-in previo y una
  sola vez; (v) publicaciones temáticas programadas del propio
  personaje.
- Prohibido: mensajes privados iniciados por el motor, likes o
  seguimientos hacia usuarios reales, actuar sobre publicaciones o
  cuentas ajenas, responder a eventos de otros personajes virtuales
  (anti-bucle bot-bot), superar la profundidad máxima de hilo (1) ni
  los topes de conversación.
- Bloqueos: si existe bloqueo en cualquier dirección legible entre
  el usuario y el personaje, cero interacción con ese par.
- Silencio del usuario: si el usuario silencia al personaje, el
  motor no actúa con él.
- Moderación de entrada y de salida (insultos, odio, promesas
  médicas, presión emocional, simulación de presencia humana o de
  ser humano). La respuesta honesta «no soy una persona real» NO es
  una violación: el filtro distingue la afirmación de la negación.
- Límites por usuario/hora, por personaje/hora y /día, y global,
  configurables desde el panel; interruptor general de emergencia.

## Protección antiphishing del motor

Contexto real: hay usuarias potenciales que temen que los personajes
ficticios «roben contraseñas». Estas reglas duras lo cortan de raíz:

1. **Un personaje NUNCA solicita** contraseñas, códigos, correos,
   teléfonos ni ningún dato privado; **NUNCA envía enlaces de
   acceso/inicio de sesión** ni pide pulsar enlaces externos. No es
   solo una instrucción al modelo: la moderación de salida tiene
   reglas específicas (`solicitud_credenciales`, `enlace_acceso`,
   `peticion_clic`) y cualquier texto que las viole se sustituye
   entero por una respuesta segura, quedando registrado.
2. **Si un usuario comparte una contraseña o un dato sensible** en
   la conversación («mi contraseña es…», un correo literal, su
   teléfono), el personaje responde con el aviso de seguridad —
   «Nunca compartas tu contraseña con nadie; GYSTE jamás te la
   pedirá por mensaje» —, el dato **no se envía al modelo** y ese
   contenido **NO se guarda en la memoria de conversación**: el
   turno del usuario se descarta del buffer y solo queda el aviso
   del personaje, que no contiene el dato.
3. Si un usuario **pide** datos (suyos «recuperados» o de terceros),
   el personaje responde con la negativa segura de siempre: nunca
   comparte ni pide credenciales y remite a los canales oficiales.

Hay pruebas específicas de los tres comportamientos: el personaje
nunca pide credenciales (ni aunque el modelo lo intente), avisa ante
el dato compartido y no lo memoriza.

## Generación de respuestas: dos vías, siempre etiquetadas

1. **JORDAYKAT AI** (origen `jordaykat`): adaptador HTTP a su API
   real (leída de `jordaykat/api/server.py` y `api_core.py`:
   `POST /ask` con `{question}` y `Authorization: Bearer <token>`;
   la respuesta trae `answer`). No se sustituye su motor ni se
   inventa ningún endpoint. Configuración solo por variables de
   entorno del servidor.
2. **Fallback determinista** (origen `fallback_determinista`):
   plantillas y reglas curadas por tema desde la personalidad.

## Límites honestos

- **El fallback NO es conversación generativa.** Es un repertorio
  finito de respuestas preparadas: correcto y seguro, pero limitado.
  Nunca debe presentarse como generación neuronal ni como «la IA
  conversando». Cada respuesta suya queda registrada con su origen.
- **JORDAYKAT aún no tiene URL pública** (redespliegue en Vercel
  pendiente de ChatGPT). Hasta que exista y se configuren
  `JORDAYKAT_BASE_URL` y `JORDAYKAT_TOKEN` en el servidor, el motor
  funcionará solo con el fallback. El adaptador queda listo por
  configuración y sus fallos son tipados (no_configurado, http,
  timeout, respuesta_invalida, red) para que el núcleo degrade sin
  romperse.
- **Detección de idioma básica**: distingue es/en por señales
  léxicas; todo lo demás cae en español. No es un detector completo.
- **La memoria es acotada a propósito** (tope de turnos y de
  caracteres por conversación): el personaje no recuerda
  conversaciones enteras ni datos fuera del hilo.
- **SQL no ejecutado** y con suposiciones marcadas (S1–S3 en la
  cabecera de la migración) que ChatGPT debe verificar contra el
  esquema vivo antes de aplicar.
- **La función de servidor es un esqueleto no ejecutado**
  (`servidor/gyste-virtual-engine/index.ts`): conecta el flujo y
  documenta los puntos de conexión; ChatGPT lo adapta y despliega.
- **La app no está integrada ni probada por Muse.** La integración
  (cablear eventos reales del cliente, escribir salidas en las
  tablas reales de comentarios/mensajes, reclamar trabajos de la
  cola de forma atómica) la realiza y la verifica ChatGPT.
- El motor no lee ni usa datos privados de usuarios reales para
  entrenamiento: no hay entrenamiento alguno en este paquete.
