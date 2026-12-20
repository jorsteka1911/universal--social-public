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
| **Enlace web para pedir la eliminación de la cuenta** (Google lo exige a las apps con registro) | ❌ Pendiente. La Fase 2 ya está instalada en la base de datos, pero el botón «Eliminar mi cuenta» todavía no se ha publicado (necesita autorización) ; contacto ya disponible: gyste.soporte@gmail.com |
| Formulario «Seguridad de los datos» en la consola de Google Play | ❌ Se rellena en la consola, después de pagar la cuenta |
| Cuenta de desarrollador de Google Play (25 USD, pago único) | ⛔ NO autorizado. No se paga nada sin permiso de Jorge |
| Paquete Android (.aab) con PWABuilder y archivo `/.well-known/assetlinks.json` | ❌ Se genera con PWABuilder después de crear la cuenta: el archivo necesita la huella de la clave de firma que da PWABuilder |
