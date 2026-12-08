# GYSTE — Protocolo de pruebas para Android y conexiones lentas (2026-12-08)

Pruebas completas que ChatGPT (o Jorge con dos teléfonos) debe ejecutar
después de integrar r88–r91 y desplegar en Vercel. Nada se declara
terminado sin pasar estas pruebas. No borrar cuentas ni publicaciones
reales: usar dos cuentas de prueba.

## Dispositivos y red

- **Teléfono 1 (Cuba)**: Android, Chrome, conexión de datos móviles
  (la real, no Wi-Fi). Si es posible, probar también con el ahorro de
  datos activado.
- **Teléfono 2 (España)**: Android o escritorio, Chrome, Wi-Fi normal.
- **Conexión lenta simulada** (si no se puede probar en Cuba): en Chrome
  DevTools, pestaña Red, limitación «3G lento» (400 kb/s, latencia
  400 ms) y «3G rápido» (1,6 Mb/s). Probar también con la red
  desconectada y reconectada a mitad de una subida.

## Pruebas por función (dos cuentas)

1. **Acceso y recuperación (r88)**
   - Entrar con la cuenta de prueba 1 (correo y contraseña correctos).
   - Cerrar sesión y entrar de nuevo: la sesión debe persistir al
     recargar.
   - «¿Olvidaste tu contraseña?» debe abrir el panel visible, enviar el
     correo y mostrar el mensaje genérico.
   - Seguir el enlace del correo: la pantalla de nueva contraseña debe
     aparecer y NO desaparecer al cargar (el defecto de r87).
   - Cambiar la contraseña, cerrar sesión y entrar con la nueva.
   - Con conexión 3G lenta: el botón debe responder (sin quedarse
     bloqueado por `authBusy`) y mostrar estado de envío.
2. **Reacciones por foto (r89)**
   - Publicar un álbum de 2 fotos con la cuenta 1. Con la cuenta 2,
     reaccionar con ❤️ a la foto 1 y con 😂 a la foto 2.
   - Recargar: cada foto debe conservar SU reacción, sin mezclarse.
   - Abrir el visor de la foto 1 y la tarjeta del feed a la vez:
     reaccionar en una vista debe reflejarse en la otra.
   - Retirar la reacción y recargar: debe desaparecer.
   - Con conexión lenta: reaccionar dos veces rápido no debe duplicar.
3. **Reels (r90)**
   - Publicar un Reel con la cuenta 1 y otro con la cuenta 2: el
     primero NO debe desaparecer (investigar en Supabase filas de
     `posts` y objetos de Storage si desaparece).
   - Botones −10 s / +10 s: deben saltar sin salirse del vídeo (0 ni
     más allá de la duración).
   - Descarga propia: el botón debe aparecer solo en los Reels propios.
   - Subida con conexión lenta: interrumpir la subida a mitad y
     reanudarla desde «Archivos pendientes» sin duplicar la publicación.
4. **Buscador (r91)**
   - Buscar «Roberto González»: debe aparecer el perfil (antes fallaba
     por la columna inexistente `display_name_plain`).
   - Buscar «@roberto_23»: el guion bajo debe tratarse como literal.
   - Buscar una sola letra: no debe consultar.
   - Con 3G lento: los resultados deben aparecer bajo el campo sin
     bloquear la pantalla.
5. **Mensajería y audios**
   - Enviar texto, foto y audio de voz de la cuenta 1 a la 2 y al
     revés. El audio debe grabarse, enviarse y REPRODUCIRSE en el otro
     teléfono (el defecto comunicado).
   - Con 3G lento: el audio debe enviarse (con progreso) y reproducirse
     sin cortarse; si la subida se interrumpe, debe reintentarse.
6. **Llamadas** (cuando se integren, ver RECUPERACION_CODIGO.md)
   - Llamada de voz 1 a 1 Cuba–España: debe conectar (no quedarse en
     «Llamando…») y oírse en ambos sentidos.
   - Videollamada 1 a 1 y llamada de grupo de 3.
   - Con datos móviles en Cuba: si no conecta, es el síntoma de falta
     de TURN; no declarar que funciona.
7. **Notificaciones**
   - Con la app cerrada en el teléfono 2, enviar un mensaje desde la
     cuenta 1: debe llegar la notificación push.
   - Con la app abierta: debe aparecer la notificación dentro de la app.
   - Si no llega nada, revisar el despliegue de `gyste-push-v2` en
     Supabase (no está en el repo).
8. **Rendimiento en Android y conexiones lentas**
   - La página principal debe cargar y ser usable con 3G lento (sin
     quedarse en blanco ni bloquearse).
   - Desplazar el feed y abrir fotos/vídeos no debe congelar la app.
   - Subir una foto y un vídeo con 3G lento: debe haber progreso
     visible y la subida debe completarse o reanudarse.

## Criterio de aceptación

Cada prueba se anota con: dispositivo, red, resultado (pasa/falla) y
captura o texto del error si falla. Se publica en la incidencia #15.
Una función que falla en Cuba con datos móviles NO se declara terminada
aunque funcione en Wi-Fi en España.
