# r209 · Reels con columna de botones a la derecha y «Seguir» sobre el vídeo (22/12/2026)
Pedido por Jorge con un vídeo de Reels de Instagram («tú decides algo que sea diferente»).
- **Columna a la derecha del vídeo**: ❤️ Me gusta (con número), 💬 Comentarios, ✈️ Enviar, 🔖 Guardar, ↗ Compartir. Estilo propio de GYSTE (círculos con brillo dorado de eclipse; el pulsado brilla en verde).
- **Nombre del autor sobre el vídeo** y, si no es tuyo, su botón de amistad («👋 Solicitud de amistad» / «🤝 Amigos»).
- La columna se oculta al abrir los comentarios (que ya se veían en media pantalla con el vídeo arriba y emojis rápidos).
- Sin cambios en la base de datos: cada botón pulsa el botón que ya existía en la tarjeta. No se borra nada.
- Pruebas: `node --test tests/*.test.mjs` 435/435; `tests/reel-rail-browser.py` 320 y 390 px PASS; las pruebas de comentarios de Reels (comments, replies, hearts, media, reto) siguen PASS.
- Pendiente (parte 2, necesita añadir datos en la base): etiqueta «Contenido de IA» al publicar y contador de visualizaciones.
