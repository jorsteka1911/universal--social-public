# r180 · Avisos para Cuba sin Google (investigación, 19/12/2026)

## El problema, comprobado
- Las notificaciones de GYSTE con la app cerrada usan **Web Push**. En Android, Chrome entrega Web Push a través de
  **Firebase Cloud Messaging (FCM) de Google**. En el teléfono de Cuba no llegó ninguna (0 confirmaciones de recepción).
- FCM necesita conexión **directa** con los servidores de Google (puerto 5228) y **no funciona a través de proxies**
  ([Firebase, configuración de red](https://firebase.google.com/docs/cloud-messaging/network-configuration?hl=en-us),
  [Firebase, solución de problemas](https://firebase.google.com/docs/cloud-messaging/troubleshooting.md.txt)).
  No encontré una fuente oficial que diga «Google bloquea FCM en Cuba»; lo que sí está medido es que en este teléfono no llega.
- **La app nativa con FCM que prepara Dot (PR #46–#97) tampoco lo resolvería en Cuba**: sigue usando FCM.
- Firefox para Android tampoco: su push pasa también por FCM para despertar el teléfono.

## Alternativas gratuitas, ordenadas
| # | Opción | Coste | ¿Sin Google? | Qué hace falta | Riesgos |
|---|---|---|---|---|---|
| 1 | **ntfy (versión F-Droid)** como segundo canal de aviso | 0 € (servidor público ntfy.sh, con límites de uso) | **Sí**: la versión F-Droid no usa Firebase y mantiene su propia conexión («entrega instantánea», con un aviso fijo en la barra) ([docs ntfy](https://docs.ntfy.sh/subscribe/phone)) | Prueba de alcance (abajo, sin código). Si funciona: cambio en `gyste-push-v2` + un tema privado por persona (cambio de base de datos → necesita tu autorización) | El servidor ntfy.sh ve el texto del aviso: se mandaría texto mínimo («📞 Te llaman en GYSTE»). Gasta algo de batería |
| 2 | **UnifiedPush** dentro de la app nativa (ntfy, Sunup o NextPush como distribuidor) ([F-Droid](https://f-droid.org/cs/2022/12/18/unifiedpush.html), [Nextcloud](https://nextcloud.com/blog/unifiedpush-android-nextcloud-talk/)) | 0 € | Sí | La app Android nativa de Dot debe añadir UnifiedPush además de FCM | Más trabajo; depende de que la opción 1 funcione en Cuba |
| 3 | App nativa con servicio en primer plano conectado a Supabase Realtime | 0 € (plan gratis, con límite de conexiones) | Sí | Desarrollo nativo (Dot) | Batería; Android puede cerrarla en algunos fabricantes |
| 4 | Bot de Telegram que reenvía «te están llamando» | 0 € | Telegram tiene su propia conexión si no hay Google, pero hay que comprobarlo en Cuba | Bot + vincular cuenta (cambio de base de datos) | Telegram ve el aviso; depende de un tercero |
| — | SMS | **De pago** | — | — | **Descartado**: no autorizado |

## Recomendación
**Primero, una prueba de 5 minutos sin código y sin gastos** para saber si la opción 1 llega a Cuba:
1. Tu hija, en Cuba, instala **ntfy** desde F-Droid (https://f-droid.org/packages/io.heckel.ntfy/), no desde Google Play.
2. Abre ntfy → «+» → tema: una palabra rara que solo sepáis vosotros (p. ej. `gyste-prueba-` y 6 letras al azar). Acepta quitar la optimización de batería.
3. Tú, en España, abres https://ntfy.sh/app en el navegador, entras en ese mismo tema y escribes «Prueba GYSTE».
4. Repetid con su teléfono **bloqueado** y con ntfy cerrada (deslizada).
5. Dime: ¿le llegó? ¿cuánto tardó? ¿con datos ETECSA o wifi?

Si llega: preparo el SQL (tema privado por persona, sin borrar nada) y el cambio de `gyste-push-v2` para enviar una
copia mínima a ntfy **solo de llamadas y mensajes**, y te lo enseño antes de aplicarlo.
Si no llega: la única vía real es la app nativa con conexión propia (opción 3), coordinada con Dot.

## Prioridad 3 · Llamadas y mensajes con GYSTE cerrada y el teléfono bloqueado
- **España** (con Google): ya funciona por Web Push con prioridad alta; falta tu prueba real con el teléfono bloqueado.
- **Cuba**: no puede funcionar con Web Push (arriba). Con la app **abierta** sí funciona (comprobado el 19/12: la llamada conectó).
- No se declara resuelta la comunicación España ↔ Cuba hasta tener pruebas reales en los dos sentidos.

## Android nativo (prioridad 7) · Coordinación con Dot
- Dot tiene ~20 PR abiertos de Android nativo (#46–#97), encadenados entre sí, sin integrar en `main`, todos basados en FCM.
- Para no duplicar: **yo no abro otro proyecto nativo**. Propongo a Dot, en la mesa compartida:
  1. Integrar su cadena en una sola rama base y una APK de prueba (sin Play Store, sin 25 USD).
  2. Añadir un canal sin Google (UnifiedPush / ntfy, opción 2) si la prueba de ntfy en Cuba sale bien.
