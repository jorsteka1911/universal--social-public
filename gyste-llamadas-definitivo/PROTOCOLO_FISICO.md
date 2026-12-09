# GYSTE — Protocolo FÍSICO de verificación de llamadas (dos teléfonos)

**Estado: NO EJECUTADO.** Lo ejecuta ChatGPT con dos teléfonos
reales tras instalar la Misión Definitiva de Llamadas (r107) según
`INSTRUCCIONES_CHATGPT.md`. Ningún paso se da por superado sin su
evidencia (hora, red, resultado y, donde aplique, la fila de la
base o la captura del diagnóstico). Etiqueta de todo lo de este
documento hasta que se ejecute: **PENDIENTE REAL**.

Preparación: dos teléfonos Android (A = uid menor si se puede
elegir, no imprescindible), dos cuentas reales de Gyste (A y B),
la build r107 en ambos, notificaciones push activadas en ambos,
y acceso al editor SQL para las comprobaciones de la invitación.
Anotar en cada paso: red usada (WiFi de casa / datos móviles /
redes distintas), hora y resultado.

## Recorrido principal (el que define si las llamadas funcionan)

| # | Paso | Criterio de aceptación |
|---|---|---|
| 1 | A llama a B (voz) con la app de B **abierta en otro chat** | B ve «Llamada de voz entrante» (aviso dentro de la app por el tema de pareja); en la base existe la invitación `pending` con `expires_at` del servidor. |
| 2 | B acepta | La invitación pasa a `accepted` (RPC); ambos oyen su voz en **ambas direcciones** durante 30 s; el estado dice «Conectado · 2 participantes». |
| 3 | A silencia su micrófono y lo reactiva | B deja de oír a A y vuelve a oírle; el botón refleja el estado. |
| 4 | A finaliza | Ambos vuelven al chat; la cámara/micrófono quedan liberados (sin indicador de micrófono activo en Android; otra app puede usarlos al instante). |
| 5 | Repetir 1–4 con **vídeo** | Se ven ambas cámaras; el vídeo remoto se reproduce sin pulsar nada (o el aviso «Pulsa el vídeo para escuchar» funciona). |
| 6 | Cambio de cámara en vídeo | Frontal → trasera → frontal, incluida **doble pulsación rápida** (un solo cambio, sin cortes) y **colgar a mitad de un cambio** (la llamada muere limpia y la cámara no queda encendida). |
| 7 | Cámara on/off en vídeo | La pista se apaga y se enciende sin renegociar ni cortar la llamada. |

## Variantes de señalización e invitaciones

| # | Paso | Criterio de aceptación |
|---|---|---|
| 8 | B **rechaza** | La invitación queda `rejected`; A sale de «Llamando…» al instante con el mensaje de rechazo; sin llamada fantasma en B. |
| 9 | A **cancela** antes de que B acepte | La invitación queda `cancelled`; el aviso de B desaparece/se resuelve; B no puede aceptar ya (el RPC lo deniega: «ya no está pendiente»). |
| 10 | Nadie acepta: dejar pasar 60 s | **Ambos** extremos abandonan a la vez al cumplirse el sello (≈45 s del servidor; en Realtime, el `exp` del emisor ± desviación de reloj); la invitación queda `expired`; nadie se queda en «Llamando…». |
| 11 | A llama dos veces seguidas a B (colgar y rellamar al instante, y doble intento simultáneo si se puede forzar) | Solo existe UNA invitación `pending` A→B en cada momento; la segunda creación simultánea recibe el error de duplicada y no nace una segunda notificación. |
| 12 | Llamada con GYSTE de B **cerrado** (app fuera de memoria) | Llega el push como llamada entrante con botones; aceptar abre la app y conecta con el tiempo restante; si han pasado >45 s, el aviso dice «Llamada perdida» y no conecta. Rechazar desde el aviso envía el rechazo al abrir la app. |
| 13 | Llamada con B en **segundo plano** (otra app delante) | Igual que el paso 12; al volver a primer plano, la app muestra la entrante viva o la perdida, nunca una entrante caducada conectable. |
| 14 | **Permisos denegados**: revocar micrófono (y cámara) a Chrome/Gyste y llamar | Mensaje claro («No se pudo acceder al micrófono o cámara»); la invitación queda `cancelled`; B no recibe llamada conectable. |
| 15 | A bloquea a B **antes** de llamar | El RPC deniega la creación (contacto no permitido/bloqueo): B no recibe nada; A ve su aviso de bloqueo al intentar llamar. Repetir con el bloqueo en el sentido contrario (B bloquea a A): A no puede crear la invitación. |
| 16 | A bloquea a B **durante** una llamada activa | La pata de B se corta: en el mismo dispositivo, al instante (evento de la página); como máximo en 25 s + la consulta por la vigilancia periódica. Anotar el tiempo observado en voz, en vídeo y, si se prueba, en grupo (pasos 18–23 del protocolo de r102). |

## Red, reconexión y diagnóstico (la evidencia para decidir TURN)

| # | Paso | Criterio de aceptación |
|---|---|---|
| 17 | En llamada activa, cortar la red de A 10–20 s y restaurarla | La llamada se recupera sola (los 3 intentos supervisados) o termina con «Conexión perdida. No se pudo reconectar.»; nunca en bucle ni en silencio. Repetir cortando la red de B. Anotar los tiempos de cada intento. |
| 18 | Tabla de redes: repetir el recorrido 1–4 en (a) misma WiFi, (b) WiFi distinta por teléfono, (c) datos móviles en ambos, (d) WiFi + datos mezclados, (e) si es posible, un teléfono en red de otro país/VPN | Para cada combinación: ¿conectó? ¿con qué par (diagnóstico: tipo de candidato local/remoto y **origen del par**)? Solo se valora TURN con un par **en uso**. Esta tabla decide el TURN (`REVISION_WEBRTC_TURN.md`). |
| 19 | Diagnóstico abierto durante una llamada en cada red del paso 18 | Las líneas dicen el origen del par («seleccionado por el transporte» / «nominado» / «disponible») y solo afirman relay/no-relay con par en uso. |

## Cierre

| # | Paso | Criterio de aceptación |
|---|---|---|
| 20 | Tras cada recorrido, comprobar en la base | Ninguna invitación queda `pending` tras finalizar/rechazar/cancelar/caducar; los estados cuadran con lo hecho en el teléfono. |
| 21 | Publicar en la #15 | Resultado paso a paso con evidencia, la tabla de redes del paso 18 y la propuesta de decisión TURN. Sin esta publicación, las llamadas **no** se declaran operativas. |
