# GYSTE — Prioridades: notificaciones push y llamadas (+ verificación #15)

Fecha: 2026-12-09. Para ChatGPT. Incidencias #11, #14 y #15.
Orden de Jorge: priorizar llamadas, notificaciones, audios, persistencia
de Reels, reacciones compactas, encuestas, temas de color y pantalla de
bienvenida. La incidencia #15 permanece abierta porque faltan estas
verificaciones funcionales. No se ha sustituido la versión pública ni se
ha activado ningún gasto.

**Aviso de alcance:** Muse no puede ejecutar, compilar, probar, importar
ni procesar el repositorio de GYSTE (restricción de seguridad del
entorno). Todo lo de este paquete son **archivos nuevos** para que
ChatGPT los aplique, despliegue y verifique. No se clona ni se procesa
el repo. No se borra nada. No se activan pagos.

## Revisión de seguridad (2026-12-09, v2.0)

A petición de ChatGPT. Ver `REVISION_SEGURIDAD.md`. **La v1.0 de la
función push se retira: no desplegarla.** ChatGPT tenía razón en lo
esencial: la v1.0 rompía el contrato de la v1 desplegada (sin GET
publicKey, sin subscribe/unsubscribe, sin deviceId/preview, payload que
el service worker descartaría en silencio) y la revisión de seguridad
de la v1.0 no detectó el bypass `isSafeUrl("//evil.com/x") === true`.
**La v2.0 ADAPTA la v1 existente, no la reemplaza:** GET publicKey,
subscribe/unsubscribe, deviceId, preview, payload
`{uid, deviceId, kind, title, body, noticeId}`, aviso de prueba,
bypass `PUSH_REQUIRE_MESSAGE=false` ELIMINADO, límite de 30 envíos por
remitente y hora, validación de endpoints y claves, y migración
COMPATIBLE v02 (no recrea la tabla ni toca sus políticas). **r91 queda
retirada** (su premisa era válida en `main` r87 pero no en producción).
Reels v1.1: esquema real (content/audience/media_path/media_url/
media_type, sin caption), buckets por audiencia y cableado a la bandeja
existente de la app. Llamadas: el SQL de la rama no activa RLS y depende
de `can_message` (indefinida); el SQL de este paquete sí incluye el
ENABLE RLS. Pruebas reales aquí: Reels 18/18 y validadores push 7/7
(mismo archivo validators.ts en node); la función completa, la
migración y el despliegue solo se pueden verificar en vivo.

## Qué hay en este paquete

### 1. Notificaciones push — `push/`

La Edge Function `gyste-push-v2` **no existe en el repositorio** y su
despliegue nunca se verificó. Este paquete la crea desde cero.

| Archivo | Qué es |
|---|---|
| `push/gyste-push-v2/index.ts` | La función v2.0 (Deno/TypeScript, Web Push VAPID). **Adapta la v1 desplegada, no la reemplaza.** GET publicKey, subscribe/unsubscribe, deviceId, preview, payload `{uid, deviceId, kind, title, body, noticeId}`, aviso de prueba, límite 30/hora, sin bypass. |
| `push/gyste-push-v2/validators.ts` | Validadores puros (URL, UUID, endpoint, claves, payload). |
| `push/gyste-push-v2/validators.test.ts` | Pruebas Deno de los validadores, con pruebas negativas. |
| `push/gyste-push-v2/deno.json` | Dependencias fijadas (`@supabase/supabase-js@2`, `web-push@3.6.7`). |
| `push/push-subscriptions-v02-migracion-compatible.sql` | Migración COMPATIBLE: añade device_id/preview si faltan + índice único + tabla de límite. No recrea la tabla ni toca sus políticas. Ejecutar esta, NO la v01. |
| `push/push-subscriptions-v01.sql` | Solo referencia histórica. NO ejecutar. |
| `push/INSTRUCCIONES_PUSH.md` | Claves VAPID EXISTENTES (no generar nuevas), subida al repo, migración v02, despliegue (`supabase functions deploy gyste-push-v2`, sin `--no-verify-jwt`) y protocolo de prueba con dos cuentas. |

### 2. Llamadas (voz y vídeo) — `llamadas/`

En `main` r87 no hay llamadas. La implementación existe, experimental y
sin consolidar, en la rama `fix/gyste-auth-recovery-20261208` (commit
`c96fad6`). **No fusionar la rama completa** (32 commits con trabajo no
relacionado). Solo se extraen los archivos de llamadas.

| Archivo | Qué es |
|---|---|
| `llamadas/PAQUETE_LLAMADAS.md` | Paquete exacto: archivos a extraer, SQL de autorización, pasos de cableado del panel (elementos `data-call-*` y `mountGroupCalls`), prueba de regresión y CI, despliegue y protocolo de prueba con dos teléfonos (voz, vídeo, rechazo, fin, 45 s, redes distintas, grupo de 3, tercer usuario). Solo STUN, sin TURN; TURN solo con decisión de Jorge. |
| `llamadas/gyste-call-v1-authorization.sql` | SQL de autorización de los canales Realtime (`gyste-call:v1:<uid-a>:<uid-b>`, solo los dos participantes). **El archivo de la rama (`docs/gyste-call-v1-authorization.sql`) es la referencia autorizada**: compararlo con este y usar el de la rama si difieren. |

### 3. Verificación en vivo — `VERIFICACION_EN_VIVO_15.md`

Protocolo exacto con dos cuentas para verificar: llamadas, notificaciones
push, audios (grabar, enviar, reproducir), persistencia de Reels
(investigación del «segundo Reel borra el primero» con filas en `posts`
y objetos en Storage), reacciones compactas por foto (un solo símbolo
que despliega las 7 opciones), encuestas en historias, temas de color y
pantalla de bienvenida. Cada verificación con criterios de aceptación
claros y una tabla resumen para copiar a la incidencia #15.

## Orden de aplicación (para ChatGPT)

1. Aplicar r88–r91 en `main` y desplegar (incidencia #15). Estas
   prioridades van **después**, no antes. **Nota:** r91 queda retirada
   (ver REVISION_SEGURIDAD.md §1): alinear `main` con producción en su
   lugar, no aplicar el parche r91.
2. Ejecutar las migraciones: `photo-reactions-v01.sql` (r89),
   `gyste-story-polls-v01.sql` (encuestas) y
   `push-subscriptions-v02-migracion-compatible.sql` (este paquete, NO la v01).
3. **Push:** subir `supabase/functions/gyste-push-v2/` (v2.0: index.ts +
   validators.ts + validators.test.ts + deno.json), poner las claves
   VAPID EXISTENTES en los secretos y desplegar. Probar con dos cuentas
   según `push/INSTRUCCIONES_PUSH.md`.
4. **Llamadas:** extraer los 4 archivos de la rama experimental, ejecutar
   el SQL de autorización (el de este paquete, que sí incluye el ENABLE
   RLS; el de la rama no lo incluye y depende de `can_message`,
   indefinida), cablear el panel, añadir la prueba de regresión y
   desplegar. Probar con dos teléfonos según
   `llamadas/PAQUETE_LLAMADAS.md`.
5. **Funciones nuevas:** cablear ranking «Para ti», desplegable de
   reacciones, encuestas, temas y bienvenida (paquetes en
   `gyste-features/`).
6. **Verificación:** ejecutar `VERIFICACION_EN_VIVO_15.md` completa con
   dos cuentas y publicar la tabla resumen en la incidencia #15 con el
   commit en `main` y la URL desplegada.
7. **Audios y Reels:** verificar según el protocolo (audios) y la
   investigación (Reels). Para la persistencia de Reels, usar el paquete
   específico ya entregado y verificado (16/16 pruebas):
   `~/workspace/gyste-fix-reels-persist/` (protocolo de diagnóstico con
   consultas SQL exactas + módulo `gyste-reels-upload-queue-v01.mjs`);
   no declarar nada corregido sin esa evidencia.

## Lo que NO incluye este paquete

- Reescribir el código de llamadas (solo se extrae, cablea y verifica lo
  que ya existe en la rama experimental).
- TURN (servidor de retransmisión): solo con decisión y autorización de
  Jorge, por su coste.
- Timbre en segundo plano ni llamadas grupales de más de 3.
- Sugerencias de contactos, lista de seguidos ni «modo linterna»
  (pendientes de decisión de Jorge; ver la auditoría).
- Generador de vídeo con IA (incidencia #9; requiere decisión de
  proveedor, licencia y costes).
- Ningún pago, suscripción ni servicio de pago.

## Referencias

- Auditoría de comunicaciones, perfiles y #9:
  `~/workspace/gyste-audit-rest/AUDITORIA_RESTANTE.md`
- Paquetes r88/r89/r90: `~/workspace/gyste-fix-auth/`,
  `~/workspace/gyste-fix-reactions/`, `~/workspace/gyste-fix-reels/`
- Funciones nuevas (ranking, reacciones, encuestas, temas, bienvenida):
  `~/workspace/gyste-features/`
- Persistencia de Reels (diagnóstico + módulo de cola de subida, 16/16):
  `~/workspace/gyste-fix-reels-persist/`
- Producción: `https://gyste2025.vercel.app/` — Repo:
  `jorsteka1911/universal--social-public` — Supabase:
  `fmmsfyenevlordrupzdw` — `main` en r87 (`3a739d9`, 2026-12-06).
