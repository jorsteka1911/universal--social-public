# r222 · Activar los avisos del teléfono desde Inicio (23/12/2026)
Pedido de Jorge: que salgan en el teléfono como WhatsApp o Facebook.
- **Ya existía** (r178–r180): aviso con nombre para mensajes, llamadas, solicitudes, amistades aceptadas, comentarios, menciones, reacciones y publicaciones de amistades.
- **Problema medido**: solo 3 de 11 cuentas los tenían activados; el botón estaba dentro de Notificaciones.
- **Cambio**: tarjeta «Entérate al momento» en Inicio, con un toque, solo si ese teléfono no los tiene. «Ahora no» la esconde 3 días. Si Chrome los bloqueó, explica cómo permitirlos. No cambia el servidor ni la base de datos.
- **Pendiente**: Cuba (los avisos de Google no llegaron en la prueba anterior; ver `r180-cuba-avisos-sin-google.md`) y aviso de noticias: `gyste-push-v2` titula «{nombre} {texto}», así que necesita un remitente (cuenta de GYSTE o la del fundador) y una tarea diaria.
- Pruebas: 482/482, `avisos-inicio-browser.py`, `ring-hint`, `home-feed-layout`, `avisos-r179`.
