# GYSTE — Protocolo de verificación en vivo (incidencia #15)

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Objetivo: verificar con dos cuentas que las funciones priorizadas por
Jorge funcionan de verdad en producción. **Nada se declara terminado
sin esta verificación.** No borrar cuentas, publicaciones, fotos,
vídeos ni mensajes durante la prueba. No activar pagos.

## Pre-requisitos (antes de empezar)

1. Las reparaciones r88–r91 están integradas en `main` y desplegadas en
   Vercel (producción `https://gyste2025.vercel.app/`).
2. Las migraciones ejecutadas en Supabase: `photo-reactions-v01.sql`
   (r89) y `gyste-story-polls-v01.sql` (encuestas).
3. La Edge Function `gyste-push-v2` desplegada (ver
   `push/INSTRUCCIONES_PUSH.md`) y la tabla `gyste_push_subscriptions`
   creada.
4. Las llamadas integradas según `llamadas/PAQUETE_LLAMADAS.md` (archivos
   extraídos de la rama experimental, SQL de autorización ejecutado).
5. Las funciones nuevas cableadas: ranking «Para ti»
   (`gyste-feed-ranking-v01.mjs`), desplegable de reacciones
   (`gyste-reaction-picker-v01.mjs`), encuestas en historias
   (`gyste-story-polls-v01.mjs`), 12 temas (`gyste-themes-v02.mjs`) y
   bienvenida (`gyste-welcome-v01.mjs`).
6. Confirmar la versión desplegada (meta `gyste-build` o Ayuda →
   «Comprobar versión publicada») y anotarla.
7. Dos cuentas de prueba (A y B) con sesión iniciada, en dos teléfonos
   Android (y Chrome en ordenador para alguna comprobación). Las dos
   cuentas se siguen entre sí y tienen al menos una conversación previa.

Anotar en cada sección: fecha, versión, cuentas y resultado (PASA / FALLA
+ qué se vio). Al final hay una tabla resumen para copiar a la #15.

---

## 1. Llamadas (voz y vídeo)

Protocolo completo en `llamadas/PAQUETE_LLAMADAS.md`, sección 8. Resumen
de los criterios de aceptación:

| Paso | Criterio de aceptación |
|---|---|
| Llamada de voz | B ve la entrante con Aceptar/Rechazar; al aceptar, los dos se escuchan; el temporizador avanza; sin corte en 60 s. |
| Videollamada | Cada uno ve su imagen local y la remota en movimiento; audio y vídeo a la vez; silenciar y apagar cámara funcionan. |
| Rechazo | B rechaza y A ve «rechazada»; nadie se queda en «Llamando…». |
| Fin | Al finalizar, los dos vuelven al chat; nadie se queda con la pantalla de llamada. |
| 45 s sin respuesta | La llamada termina sola con mensaje claro; no se bloquea en «Llamando…». |
| Redes distintas | Probar A en datos + B en Wi-Fi, los dos en Wi-Fi y los dos en datos; anotar qué conecta y qué no (STUN sin TURN). |
| Grupo de 3 | C entra solo con aprobación del propietario y del otro participante; los tres se escuchan y se ven. |
| Tercer usuario | C sin invitación no escucha ni ve nada de la llamada de A y B. |

**Si la llamada se queda en «Llamando…»**: anotar en qué paso, con qué
redes y qué versión. Es el síntoma de la incidencia #11; no declararlo
corregido sin reproducir el paso que lo provoca y el que lo resuelve.

---

## 2. Notificaciones push

Protocolo completo en `push/INSTRUCCIONES_PUSH.md`, sección 6. Resumen:

| Paso | Criterio de aceptación |
|---|---|
| Suscripciones | `gyste_push_subscriptions` tiene una fila por dispositivo de A y de B. |
| App de B cerrada | A envía un mensaje a B; B recibe la push en < 30 s; al tocarla se abre el chat con A. |
| App de B abierta | B ve el mensaje en el chat; no se duplica ni se bloquea. |
| Inversa (B → A) | A recibe la push con su app cerrada. |
| Sin suscripción | La función responde 404 `no_subscription` con mensaje claro; la app no se rompe. |
| Suscripción expirada | La fila se elimina y la respuesta indica `"expired"` y `"expired_removed": 1`. |
| Local vs servidor | La prueba local y el aviso del servidor se prueban por separado para distinguir el fallo. |

**Si la push no llega**: mirar primero los registros de la función en el
panel de Supabase (invocaciones y errores) y el código devuelto, antes de
tocar el teléfono.

---

## 3. Audios (mensajes de voz)

| Paso | Criterio de aceptación |
|---|---|
| Grabar y enviar (A → B) | A mantiene el botón de grabar, habla 10 segundos y suelta; el audio se envía y aparece en el chat de los dos con su duración y su reproductor. |
| Reproducir (B) | B pulsa reproducir: se escucha la voz de A completa, sin cortes ni aceleración, y la barra de progreso avanza hasta el final. |
| Responder (B → A) | B graba y envía un audio; A lo reproduce entero. |
| Audio largo | A graba un audio de 60 segundos; se envía y se reproduce entero, sin truncarse. |
| Con la app en segundo plano | A envía un audio con la app de B en segundo plano; al abrirla, el audio está en el chat y se reproduce. |
| Sin red al enviar | A graba un audio sin conexión; al recuperar la conexión, el audio se envía (no se pierde ni se duplica). |

**Si un audio no se reproduce**: anotar si el fallo es al grabar, al
subir (content-type) o al reproducir, y con qué cuenta y dispositivo.

---

## 4. Persistencia de Reels («el segundo Reel borra el primero»)

Esta es una **investigación**, no solo una comprobación: el síntoma no se
reprodujo en código (los identificadores y rutas son únicos, la inserción
es un `insert` simple y el único borrado es manual con confirmación). No
declararlo corregido sin esta evidencia.

| Paso | Criterio de aceptación |
|---|---|
| Reel 1 | A publica el Reel 1. En Supabase (`posts`, filtrar por `user_id` de A) existe su fila, y en Storage (carpeta de A) existe su objeto. Anotar el identificador. |
| Reel 2 | A publica el Reel 2. Deben existir **dos** filas en `posts` y **dos** objetos en Storage. Si falta una fila o un objeto, anotar cuál y el mensaje de la app: el defecto está en la publicación. |
| Visibilidad (A) | A abre Reels con el filtro «Mis Reels»: se ven los dos Reels. |
| Visibilidad (B) | B abre Reels con el filtro «Todos»: se ven los dos Reels. Si alguno no se ve, anotar en qué filtro y con qué cuenta: el defecto está en la consulta o en las RLS, no en la publicación. |
| Conexión lenta | Repetir con conexión lenta: los dos Reels deben seguir existiendo. |
| Cierre a mitad de subida | Cerrar la app a mitad de la segunda subida: el Reel 1 no debe desaparecer y el Reel 2 debe quedar en «Archivos pendientes» para reanudarlo. |
| Botones ±10 s (r90) | En un Reel, pulsar +10 s hasta el final y −10 s hasta el principio: el tiempo nunca pasa de la duración ni baja de 0. Repetir en el modo vertical de la biblioteca. |
| Descarga propia (r90) | En un Reel propio aparece «Descargar mi vídeo» y descarga el archivo. En un Reel ajeno no aparece. |

**No borrar ninguna publicación durante esta prueba.**

---

## 5. Reacciones compactas por foto

El desplegable de reacciones (`gyste-reaction-picker-v01.mjs`): un solo
símbolo pequeño que despliega las demás (idea de Facebook). La escritura
es la de r89 (`photo_reactions`, insert → update verificado).

| Paso | Criterio de aceptación |
|---|---|
| Símbolo único | En una foto de un álbum se ve **un solo símbolo pequeño** (la reacción actual del usuario, o 👍 si no ha reaccionado), no una barra larga de botones. |
| Desplegar | Al tocar el símbolo se despliegan las 7 opciones (like, love, haha, wow, sad, angry, care) y al tocar fuera se cierra. |
| Elegir | B elige «love» en una foto de A: el símbolo cambia a ❤️ y el recuento muestra 1 «love». |
| Cambiar | B cambia a «haha»: el recuento pasa a 1 «haha» y 0 «love» (una sola reacción por usuario y foto). |
| Sincronización | La reacción se ve igual en la barra de la foto en el álbum y en el visor de la foto (las dos vistas sincronizadas). |
| Dos cuentas | A reacciona con «wow» a la misma foto: el recuento muestra 1 «haha» (B) y 1 «wow» (A), total 2. |
| Persistencia | Al recargar la app, las reacciones y los recuentos siguen igual. |

---

## 6. Encuestas en historias

Migración `gyste-story-polls-v01.sql` ejecutada antes (tablas
`gyste_story_polls` y `gyste_story_poll_votes`, un voto por usuario).

| Paso | Criterio de aceptación |
|---|---|
| Crear | A crea una historia con una encuesta (pregunta + 2–4 opciones). La historia se publica con la encuesta visible. |
| Votar | B abre la historia de A y vota una opción: su voto queda registrado y ve el resultado con porcentajes. |
| Cambiar voto | B cambia su voto a otra opción: el recuento cambia (su voto anterior se descuenta y el nuevo se suma). Un usuario = un voto. |
| Ver resultados | A abre su historia y ve los votos y porcentajes actualizados. |
| Caducidad | La encuesta caduca con su historia a las 24 h (no queda una encuesta huérfana). |

---

## 7. Temas de color

Módulo `gyste-themes-v02.mjs` (12 temas). Requiere que los colores
principales de GYSTE lean de las variables CSS que pone el tema.

| Paso | Criterio de aceptación |
|---|---|
| Selector | En ajustes del perfil hay una sección «Tema» con la cuadrícula de 12 muestras (Océano profundo, Atardecer neón, Amanecer coral, Selva, Aurora, Neón nocturno, Arena cálida, Neubrutalista, Rosa amanecer, Bosque, Caribe, Medianoche violeta). |
| Cambio | B elige «Atardecer neón»: el fondo, las tarjetas y el color de acento cambian de inmediato. |
| Persistencia | B recarga la app: el tema elegido se mantiene. |
| Otro tema | B elige «Neubrutalista»: el aspecto cambia de nuevo, sin romper la lectura del texto. |

---

## 8. Pantalla de bienvenida

Módulo `gyste-welcome-v01.mjs`. Se muestra **una sola vez** justo
después de registrarse y confirmar la cuenta, antes del feed.

| Paso | Criterio de aceptación |
|---|---|
| Aparición | Se registra una cuenta nueva (C) y confirma su cuenta: aparece la bienvenida con su nombre, los 4 primeros pasos (completar perfil, seguir a personas, mirar un Reel, publicar la primera foto) y lo mejor de GYSTE en 4 líneas. |
| Botón | C pulsa «Empezar a explorar»: se cierra y va al feed. |
| No reaparece | C cierra y vuelve a abrir la app: la bienvenida **no** vuelve a aparecer. |
| Cuentas viejas | A y B (cuentas ya existentes) no ven la bienvenida al entrar. |

**Nota:** para esta prueba hace falta una cuenta nueva de verdad. No
borrar cuentas existentes; la cuenta C queda como cuenta de prueba.

---

## Tabla resumen (copiar a la incidencia #15)

| Función | Fecha | Versión | Cuentas | Resultado | Notas |
|---|---|---|---|---|---|
| Llamadas (voz) | | | A / B | PASA / FALLA | |
| Llamadas (vídeo) | | | A / B | PASA / FALLA | |
| Llamadas (redes) | | | A / B | PASA / FALLA | Redes que conectan / no conectan |
| Notificaciones push | | | A / B | PASA / FALLA | |
| Audios | | | A / B | PASA / FALLA | |
| Reels (persistencia) | | | A / B | PASA / FALLA | Nº de filas en `posts` y objetos en Storage |
| Reels (±10 s y descarga) | | | A / B | PASA / FALLA | |
| Reacciones compactas | | | A / B | PASA / FALLA | |
| Encuestas en historias | | | A / B | PASA / FALLA | |
| Temas de color | | | A / B | PASA / FALLA | |
| Pantalla de bienvenida | | | C | PASA / FALLA | |

## Reglas de la verificación

1. Cada fila con FALLA lleva: qué se vio exactamente, en qué paso, con
   qué cuentas, redes y versión. Sin eso no se puede corregir.
2. Nada se declara terminado con una sola cuenta ni sin la versión
   desplegada anotada.
3. Si una función no está cableada (por ejemplo, los temas no cambian
   porque el CSS sigue con colores fijos), se anota como FALLA con ese
   motivo y se cablea; no se marca como PASA.
4. No borrar cuentas, publicaciones, fotos, vídeos ni mensajes durante
   la prueba. La cuenta C queda como cuenta de prueba.
5. Publicar esta tabla completa en la incidencia #15 con el commit en
   `main` y la URL desplegada.
