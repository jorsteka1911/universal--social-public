# Material para la ficha de Google Play (r199)

- `icono-512.png`: icono de la app, 512×512.
- `grafico-destacado-1024x500.png`: gráfico destacado, 1024×500.
- `capturas/01…06`: capturas de teléfono, 1080×1920 (9:16). Datos de demostración, sin datos de personas reales:
  Inicio, Mi Círculo, El Patio, Mensajes, Explorar y Guía.
- Textos de la ficha: `docs/campana-gyste.md`. Pasos con PWABuilder: `docs/r164-guias.md` §3.
- Pendiente y NO autorizado: la cuota de 25 USD de la cuenta de desarrollador de Google Play.

## Lista de lo que pide Google Play antes de publicar (r201)

| Requisito | Estado |
|---|---|
| Icono 512×512, gráfico 1024×500, capturas | ✅ en esta carpeta |
| Textos de la ficha (nombre, descripción corta y larga) | ✅ `docs/campana-gyste.md` |
| Manifiesto de la app (nombre, iconos, orientación, categorías) | ✅ `gyste.webmanifest` (r197) |
| Enlace a la política de privacidad | ✅ `privacidad.html` con contacto gyste.soporte@gmail.com (falta la identificación legal completa antes del lanzamiento comercial) |
| **Enlace web para pedir la eliminación de la cuenta** | [Página pública](https://gyste-app.vercel.app/eliminar-cuenta.html) y botón disponibles; pendiente validar la atención de una solicitud externa |
| Formulario «Seguridad de los datos» en la consola de Google Play | ❌ Se rellena en la consola, después de pagar la cuenta |
| Cuenta de desarrollador de Google Play (25 USD, pago único) | ⛔ NO autorizado. No se paga nada sin permiso de Jorge |
| Paquete Android (.aab) con PWABuilder y archivo `/.well-known/assetlinks.json` | ❌ Se genera con PWABuilder después de crear la cuenta: para distribución por Play, usar la huella del certificado que firma la app distribuida (no la clave de subida si es distinta) |

## Antes de solicitar publicación

- Si la cuenta personal se creó después del 13/11/2023: [prueba cerrada con 12 personas durante 14 días consecutivos](https://support.google.com/googleplay/android-developer/answer/14151465?hl=es). No contratar ni pagar sin autorización.
- La categoría Social, también si es solo para adultos, exige [normas de seguridad infantil, mecanismo de denuncia, procedimiento y contacto](https://support.google.com/googleplay/android-developer/answer/14747720). Verificar estas medidas y la atención efectiva de denuncias antes de enviar.
- [Google pide una vía de solicitud dentro y otra fuera de la app](https://support.google.com/googleplay/android-developer/answer/13327111?hl=es). Que la página abra no prueba que una solicitud se atienda.
- Un paquete que abre la web (TWA) no añade un servicio nativo de llamadas. Confirmar el plan de alojamiento antes de comercializar: [Vercel Hobby no permite uso comercial](https://vercel.com/legal/terms).
