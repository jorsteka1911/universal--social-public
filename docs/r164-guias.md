# GYSTE · Guías r164 (19/12/2026)

## 1. Cómo configurar PUSH_RECEIPT_SECRET desde el móvil Android (sin compartir la clave)

Para qué sirve: permite que el teléfono confirme que una notificación **llegó**.
Hoy las notificaciones se envían (74 entregadas al proveedor), pero hay 0 confirmaciones
de recepción porque la función no tiene este secreto y no incluye el código de confirmación.
Sin él todo sigue funcionando; solo falta la confirmación.

Pasos (Chrome en Android):
1. Genera un valor aleatorio largo **en tu teléfono**: abre Chrome → `https://gyste2025.vercel.app/secreto.html`
   (página local: el valor se crea con el generador seguro del propio teléfono y no se envía a ningún servidor).
   Pulsa «Copiar». No lo pegues en ningún chat.
2. Abre `https://supabase.com/dashboard` e inicia sesión.
3. Entra en el proyecto de GYSTE.
4. Menú (☰) → **Edge Functions** → **Secrets** (o «Manage secrets»).
5. **Add new secret** → Name: `PUSH_RECEIPT_SECRET` → Value: pega el valor copiado → **Save**.
6. No hace falta volver a desplegar la función: lee el secreto en la siguiente petición.
7. Comprobación: recibe una notificación de GYSTE en el teléfono. Después dime «hecho» y yo
   compruebo en la base de datos (tabla `gyste_push_receipts`) que aparece la confirmación, sin ver el secreto.

Notas: si algún día lo cambias, los códigos vivos dejan de valer (caducan solos en 24 h); no se pierde nada.

## 2. TURN gratuito y seguro (España ↔ Cuba)

Situación: las llamadas usan solo STUN (Google y, desde r164, Cloudflare). Sin TURN, las llamadas
fallan cuando alguno de los dos está detrás de NAT estricta (muy habitual en datos móviles y en la red de ETECSA).

| Opción | Coste | Riesgo de cargos | Cuba | Recomendación |
|---|---|---|---|---|
| Metered «Open Relay» (gratis) | 0 € · 20 GB/mes | Ninguno: límite duro, sin tarjeta | Proveedor canadiense; puertos 80/443 y TLS ayudan con redes restrictivas. Hay que probarlo desde Cuba | **1ª opción** |
| Cloudflare Realtime TURN | 1.000 GB/mes gratis, luego 0,05 $/GB | Puede generar cargos si se supera | Empresa de EE. UU. sujeta a sanciones; acceso desde Cuba no garantizado | Solo con tu autorización y límite de gasto |
| coturn propio en VM gratuita | 0 € en teoría | Requiere tarjeta y mantenimiento | Depende del proveedor | No recomendado ahora |

Cómo activarlo (Metered, gratis, cuando lo autorices):
1. Crea una cuenta gratuita en metered.ca → «Open Relay» / TURN Server (plan gratis, sin tarjeta).
2. En Vercel → proyecto → Settings → Environment Variables añade:
   - `METERED_TURN_DOMAIN` = tu subdominio (p. ej. `gyste.metered.live`)
   - `METERED_TURN_API_KEY` = la clave que te da Metered (no la pegues en el chat).
3. Redeploy. Comprobación: `https://gyste2025.vercel.app/api/turn` debe mostrar `"turn":true`.
   Desde ese momento GYSTE usa TURN solo cuando la conexión directa falla.

Pruebas que necesitan dos teléfonos físicos: España (wifi) ↔ Cuba (datos ETECSA), España (datos) ↔ Cuba (wifi Nauta),
llamada de voz y vídeo, colgar/reconectar al cambiar wifi↔datos, timbre con la app cerrada.

## 3. Play Store (Android)

Ruta recomendada para quien solo tiene un teléfono: **PWABuilder** (gratis, desde el navegador).
1. Requisitos ya preparados en r164: iconos PNG 192/512 y maskable 512, manifiesto con `id`, `start_url`, `scope`, categoría social, service worker, política de privacidad en `/privacidad.html`.
2. Abre `https://www.pwabuilder.com` → escribe `https://gyste2025.vercel.app` → «Package for stores» → Android → Google Play.
   Package ID sugerido: `app.vercel.gyste2025.twa` (o el que prefieras; no se puede cambiar después).
3. PWABuilder genera un ZIP con el **AAB**, la **clave de firma** (guárdala en un lugar seguro, sin ella no se puede actualizar la app) y `assetlinks.json`.
4. Envíame **solo** el contenido de `assetlinks.json` (es público, no es secreto) para publicarlo en `/.well-known/assetlinks.json`; así la app se abre sin barra de navegador.
5. Google Play Console: cuenta de desarrollador **25 USD (pago único) → necesita tu autorización; no lo he activado**.
6. Cuentas personales nuevas: prueba cerrada con **al menos 12 testers durante 14 días seguidos** antes de producción.
7. Formularios obligatorios: seguridad de datos, clasificación de contenido, público objetivo (mayores de 18 en la beta), anuncios: no, política de privacidad: `https://gyste2025.vercel.app/privacidad.html`.
8. Permisos que usa la web: notificaciones, micrófono y cámara (solo al llamar o publicar). No usa ubicación.

## 4. Requisitos para la beta
- Mayores de 18 años; invitación y aceptación de condiciones y privacidad.
- 12+ testers con cuenta de Google (Play) activos 14 días; idealmente 3+ desde Cuba y 3+ desde España.
- Cada tester: instalar, iniciar sesión, publicar, comentar un reel, enviar un mensaje, una llamada de voz y una de vídeo, activar notificaciones, cambiar moneda EUR/USD.
- Canal de incidencias: «Sugerencias y ayuda» dentro de GYSTE.
- Perfiles demo claramente marcados como demo.
