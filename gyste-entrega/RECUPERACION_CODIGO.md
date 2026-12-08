# GYSTE — Manifiesto de recuperación de código aprovechable (2026-12-08)

Todo el código aprovechable de llamadas, notificaciones, audios y
mensajería que existe fuera de `main` r87, con su ubicación exacta, para
que ChatGPT lo extraiga sin adivinar y sin fusionar ramas enteras.

## Regla

No fusionar la rama experimental completa. Extraer SOLO los archivos de
esta lista, a una rama independiente, y verificar cada uno con dos
cuentas antes de declarar que funciona.

## Llamadas de voz y vídeo (rama `fix/gyste-auth-recovery-20261208`)

La rama está 32 commits por delante de `main` y contiene trabajo
experimental no relacionado (feed transparente, guardianes, subtítulos,
`función Edge gyste-ai-script`, etc.). NO fusionarla entera. Solo estos
archivos, que son la implementación experimental de llamadas:

| Archivo | Tamaño | Qué es |
|---|---|---|
| `gyste-calls-v02.mjs` | 16.089 bytes | Malla WebRTC directa, máx. 3 participantes, canales Realtime privados por pareja, invitación/aceptación/rechazo/fin, silencio, cámara, temporizador de 45 s y reintentos |
| `gyste-calls-v01.js` | 8.008 bytes | Versión anterior de llamadas (conservar como referencia; usar la v02) |
| `gyste-call-signal-gate.mjs` | 1.548 bytes | Puerta de señalización (autoriza quién puede llamar a quién) |
| `gyste-group-roster-v01.mjs` | 1.320 bytes | Roster grupal (quién está en la llamada de grupo) |
| `docs/gyste-call-v1-authorization.sql` | 1.202 bytes | SQL de autorización de llamadas (ejecutar en Supabase antes de probar) |

Limitaciones conocidas de esa implementación (están en su propio
encabezado): solo STUN público de Google (`stun:stun.l.google.com:19302`),
sin TURN, sin timbre en segundo plano. En redes con NAT restrictivo o
datos móviles (Cuba) la conexión puede no establecerse: ese es el origen
probable de que las llamadas se queden en «Llamando…». Añadir TURN puede
implicar coste: solo con decisión y autorización de Jorge.

Pasos para ChatGPT (detalle en la incidencia #11, comentario 7530524230):
extraer solo esos archivos, ejecutar el SQL, cablear el panel con
elementos `data-call-*`, añadir prueba y verificar con dos teléfonos.

## Notificaciones, audios y mensajería: YA están en `main` r87

No hay que recuperar nada de otra rama: la auditoría confirmó que existen
en `main` (`index.html`):

- **Mensajería**: texto, voz (MediaRecorder), fotos/vídeo, acuses de
  lectura (`read_at`), sondeo del chat cada 8 s o 24 s según modo ligero.
- **Audios**: grabación, subida con content-type y reproducción revisadas
  sin defecto visible en código. Falta verificación en vivo con dos
  cuentas (incidencia #14).
- **Notificaciones push**: el cliente es real (permiso, registro de
  service worker, `pushManager.subscribe` con clave VAPID,
  registro/desregistro). Pero la Edge Function `gyste-push-v2` NO está en
  el repositorio y su despliegue no está verificado. ChatGPT debe
  confirmar en Supabase que la función existe y está desplegada, y probar
  el envío con dos cuentas (app abierta y cerrada). Incidencia #14.

## Lo que NO hay que recuperar

- `supabase/functions/gyste-ai-script/index.ts`: genera GUIONES, no
  vídeo. No confundirla con un generador de vídeo (incidencia #9).
- La rama `fix/gyste-auth-recovery-20261208` entera: contiene 31 commits
  adicionales no relacionados con las llamadas. Fusionarla repetiría el
  error de consolidar trabajo no verificado.
- Ninguna función de `main` se elimina al aplicar r88–r91: la revisión
  de las líneas eliminadas de los cuatro parches confirma que cada línea
  borrada es la versión antigua de algo que el parche sustituye (panel de
  recuperación, escritura de reacciones, controles del reproductor,
  columna del buscador). Ver el comentario de revisión en la #15.
