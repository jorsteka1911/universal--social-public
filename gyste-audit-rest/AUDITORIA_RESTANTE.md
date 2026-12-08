# GYSTE — Auditoría restante: comunicaciones, perfiles/diseño, seguridad y #9

Fecha: 2026-12-08. Base auditada: rama `main`, commit `3a739d9` (r87).
Este documento NO es un parche: recoge lo que ya existe, lo que falta y el plan
exacto de integración para lo que no se puede cerrar con un parche pequeño.
Los paquetes r88 (autenticación), r89 (reacciones por foto) y r90 (Reels ±10 s)
están en `gyste-fix-auth/`, `gyste-fix-reactions/` y `gyste-fix-reels/`.

## 1. Comunicaciones (prioridad 4)

### 1.1 Lo que ya existe en `main` r87 (verificado en código)

- **Mensajes de texto y voz**: `gyste_messages` con texto, foto, vídeo y mensajes
  de voz (MediaRecorder). Confirmación de lectura (`read_at`). Sondeo cada 8 s
  en chat visible (24 s en segundo plano). Envío con copia local reanudable.
- **Escuchar respuestas con voz local**: el asistente de accesibilidad indica
  «Usa Escuchar junto a publicaciones y mensajes»; las burbujas de chat incluyen
  `assistHTML` (lectura con `speechSynthesis`, solo voces locales del dispositivo).
- **Estado en línea / última conexión**: presencia por `last_seen` («🟢 En línea
  recientemente» si < 90 s, «⚪ Activo hace X min/h/días»).
- **Notificaciones push reales (lado cliente)**: permiso, registro del service
  worker, suscripción Web Push con VAPID, aviso de prueba del servidor y prueba
  local en Android, con instrucciones de diagnóstico. Existen pruebas
  (`tests/push-registration*.mjs`, `push-subscription-validation.test.mjs`).
- **Seguridad de mensajes**: privacidad de mensajes (todos / amigos y
  conversaciones previas / solo mutuos / nadie), bloqueos y denuncias.

### 1.2 Push: lo que no se puede verificar desde el repositorio

- El cliente llama a la Edge Function
  `https://fmmsfyenevlordrupzdw.supabase.co/functions/v1/gyste-push-v2`.
- **En `main` no existe `supabase/functions/`**: la función no está versionada en
  el repo. No se puede comprobar desde aquí si está desplegada, qué clave VAPID
  usa ni si entrega realmente.
- Verificación para ChatGPT (panel de Supabase → Edge Functions):
  1. Confirmar que `gyste-push-v2` existe y está desplegada; anotar su última
     versión y sus registros de invocación.
  2. Con dos cuentas: A envía un mensaje a B con la app de B cerrada. B debe
     recibir la notificación push. Repetir con la app abierta y con Android.
  3. Si la función no existe o no entrega, NO inventar una: subir su código al
     repo (`supabase/functions/gyste-push-v2/`) y desplegarlo, o declarar el
     estado real.
  4. Probar el aviso de prueba del servidor y la prueba local por separado para
     distinguir un fallo del servidor de un fallo de permisos del teléfono.

### 1.3 Llamadas de voz y vídeo: ausentes en `main`, implementadas sin consolidar

- En `main` r87 **no hay** `RTCPeerConnection` ni interfaz de llamada.
- La rama `fix/gyste-auth-recovery-20261208` (commit `c96fad6`) contiene una
  implementación real y sustancial, **experimental**, que nunca se fusionó:
  - `gyste-calls-v02.mjs` (16 KB): malla WebRTC directa, máximo 3 participantes,
    canales privados autorizados de Supabase Realtime por pareja
    (`gyste-call:v1:<uid-a>:<uid-b>`), invitación/aceptación/fin, incorporación
    de un tercer participante con aprobación del propietario y del otro
    participante, silenciar/apagar cámara, temporizador de 45 s, reintentos.
  - `gyste-calls-v01.js` (8 KB): versión anterior; usar v02.
  - `gyste-group-roster-v01.mjs`: lista de miembros del grupo.
  - `gyste-call-signal-gate.mjs`: puerta de autorización de la señalización.
  - `docs/gyste-call-v1-authorization.sql`: autorización de los canales
    Realtime.
  - La propia cabecera del módulo advierte: «Experimental direct mesh, at most
    three participants. Each pair uses a private authorized Realtime topic. No
    TURN or background ring.»
- **Límites que hay que asumir o resolver antes de anunciar llamadas:**
  1. Solo STUN de Google (`stun:stun.l.google.com:19302`), sin TURN. En redes
     móviles restrictivas o con NAT simétrico (habitual en Cuba) muchas llamadas
     no conectarán. Un TURN exige un servidor (p. ej. coturn) con coste y
     mantenimiento: **no activar servicios de pago sin autorización de Jorge**.
  2. Sin timbre en segundo plano: el destinatario debe tener el chat abierto
     («Llamadas de prueba: abre el chat en ambos teléfonos»).
  3. Máximo 3 participantes, malla directa (no SFU).
- **Plan de integración para ChatGPT (no fusionar la rama completa):**
  1. Extraer solo estos archivos de la rama (sin tocar el resto de sus 32
     commits): `gyste-calls-v02.mjs`, `gyste-group-roster-v01.mjs`,
     `gyste-call-signal-gate.mjs`, `docs/gyste-call-v1-authorization.sql`.
  2. Ejecutar `docs/gyste-call-v1-authorization.sql` en Supabase y verificar
     que los canales privados `gyste-call:v1:*` solo los abren sus dos
     participantes.
  3. Añadir el panel de llamada en la vista de chat con los elementos
     `data-call-audio/video/accept/reject/end/mute/cam/local/remote/add/pick/
     approve/deny/extra/note/status` (los que espera `mountGroupCalls`) y
     montarlo con `{db, uid, peer, host, valid, createGroupRoster}`. La
     referencia exacta de cableado está en el `index.html` de la rama:
     `git show fix/gyste-auth-recovery-20261208:index.html | grep -n "data-call-"`.
  4. Añadir una prueba de regresión (puerta de señalización + montaje con
     `RTCPeerConnection` simulado) y el paso de CI correspondiente.
  5. Verificación en vivo con dos cuentas y dos teléfonos: llamada de voz,
     videollamada, rechazo, fin, silencio/cámara, llamada con un teléfono en
     datos móviles y otro en Wi-Fi, y llamada de tres con aprobación. Registrar
     qué redes fallan (STUN) antes de decidir sobre TURN.
  6. No anunciar llamadas grupales de más de 3 ni timbre en segundo plano
     hasta que existan y estén probadas.

## 2. Perfiles y diseño (prioridad 5)

### 2.1 Lo que ya existe en `main` r87

- Tocar un perfil abre el perfil, no el chat (`openMemberProfile`, con prueba
  de regresión en CI que verifica el enrutado).
- Seguir / dejar de seguir (`gyste_follows`, inserción y borrado).
- Buscador por nombre con resultados bajo el campo y coincidencia difusa
  (normalización, prefijos, distancia de edición) + prueba
  (`tests/people-search.test.mjs`).
- Feeds «Para ti» y «Siguiendo» (filtro `homeFilter`: all / following / mine).
- Menús que se cierran al tocar fuera (`details.post-menu[open]` se cierra con
  clic externo).
- Centro de seguridad: privacidad de mensajes y de perfil, bloqueos, denuncias,
  normas, panel de moderación para cuentas autorizadas.

### 2.2 Lo que falta (sin parche preparado: necesita decisión o diseño)

- **«Personas que quizá conozca»**: no existe ninguna sugerencia de contactos
  en `main`. Es una función nueva (p. ej. amigos de amigos, miembros del mismo
  espacio, contactos con conversaciones previas). Definir el criterio antes de
  programarla; no inventar un algoritmo sin datos.
- **Lista de seguidos**: no hay una vista «Personas que sigo» con la lista. El
  filtro «Siguiendo» del feed no es una lista. Función nueva y pequeña (listar
  `gyste_follows` con perfiles y botón de dejar de seguir).
- **«Modo linterna»**: no existe nada con ese nombre en el código. Aclarar con
  Jorge qué significa (¿modo claro/oscuro? ¿linterna del teléfono para grabar?).
  No programar nada hasta aclararlo.

## 3. Seguridad y administración (prioridad 6)

- Existe: panel de moderación (botón en el perfil propio para cuentas con rol),
  centro de seguridad, bloqueos, denuncias, revisión de sugerencias autorizadas,
  invitaciones para beta (`invitacion.html` + prueba), control de audiencia por
  publicación y por perfil, y SQL de acceso/métricas en `docs/`.
- **Auditoría RLS completa pendiente**: las políticas reales viven en Supabase,
  no en el repo (salvo `docs/admin-access-v01.sql` y las migraciones nuevas de
  este trabajo: `photo-reactions-v01.sql`). Checklist para ChatGPT en el panel
  de Supabase (solo lectura, sin borrar nada):
  1. Listar las políticas de cada tabla (`posts`, `reactions`,
     `photo_reactions`, `gyste_messages`, `gyste_profiles`, `gyste_follows`,
     `gyste_saved_posts`, `gyste_stories`, `gyste_post_audience`) y comprobar
     que ninguna permite leer ni escribir datos ajenos.
  2. Storage: comprobar que los buckets privados exigen autenticación y que el
     bucket público solo contiene archivos de publicaciones públicas.
  3. Confirmar que no hay claves de servicio (`service_role`) en el código del
     cliente (solo la clave publicable `sb_publishable_`).
  4. Revisar los registros de Auth de los últimos 30 días buscando accesos
     anómalos; no borrar cuentas.

## 4. Incidencia #9: academia audiovisual y generación real de vídeo

### 4.1 Academia: los vídeos reales ya existen

- La sección de academia incluye demostraciones reales embebidas con el
  reproductor oficial de YouTube (`youtube-nocookie.com`) y enlace al original,
  con autoría visible: HAHNS ATELIER (fabricación de bolso de piel), J.H.Leather
  (costura manual) y Mulato Studio and Academy (retrato realista, nariz, boca),
  además de Rosau Soriano M. El texto ya no presenta texto como vídeo.
- Pendiente de verificación (no de código): confirmar que cada vídeo sigue
  disponible en YouTube y que la atribución y el enlace al original se mantienen
  en cada ficha. La incrustación oficial de YouTube es el mecanismo adecuado;
  si algún autor pidiera retirarlo, retirarlo.

### 4.2 Generador de vídeo con IA: la interfaz ya es honesta; falta la decisión

- El estudio creativo dice hoy, literalmente: «Próximamente: convierte una
  historia en escenas con personajes, movimiento y sonido. El motor generativo
  aún no está conectado. No se realizan cargos ni se envían tus descripciones a
  proveedores desde esta sección.» Y: «Este editor crea vídeos con texto,
  fondos y fotografías. No genera personajes ni escenas a partir de una
  descripción.» El generador local (canvas + voz propia + música sintetizada)
  sí entrega un archivo de vídeo reproducible y descargable.
- La incidencia #9 exige un motor viable con licencia comercial y costes
  comprobados. Eso requiere una decisión de Jorge (no hay servicios de pago sin
  su autorización): elegir un proveedor de generación de vídeo, comprobar su
  licencia comercial y sus costes, y solo entonces conectarlo con progreso,
  errores reales y descarga. Hasta entonces, mantener el texto honesto de
  «Próximamente» y no anunciar generación de vídeo.
- La función Edge `supabase/functions/gyste-ai-script/index.ts` (rama, 5 KB)
  genera guiones, no vídeo; no confundirla con un generador de vídeo.

## 5. Qué queda pendiente de ChatGPT (resumen)

1. Aplicar los parches r88, r89 y r90 en orden, ejecutar la migración
   `photo-reactions-v01.sql` y desplegar en Vercel.
2. Verificar en vivo con dos cuentas cada paquete (instrucciones en cada
   `INSTRUCCIONES_CHATGPT.md`) y la investigación del Reel borrado (r90).
3. Verificar el despliegue de `gyste-push-v2` y una entrega real de push (§1.2).
4. Integrar las llamadas según el plan de §1.3 (archivos acotados, SQL de
   autorización, prueba y verificación con dos teléfonos).
5. Decidir con Jorge: sugerencias de contactos, lista de seguidos, qué es el
   «modo linterna» y el motor de generación de vídeo de #9.
6. Auditoría RLS y de Storage del §3.
7. Cuando todo esté aplicado y verificado, empaquetar el ZIP consolidado con
   los tres parches, las migraciones, las pruebas, las instrucciones y esta
   auditoría.
