# r210 · Etiqueta «Contenido de IA» y visualizaciones de Reels (22/12/2026)
Autorizado por Jorge («Sí» a la parte 2).
- **Casilla «🤖 Hecho con IA»** en el editor de publicaciones. Si se marca, la tarjeta y el Reel muestran «🤖 Contenido de IA». Solo cuenta si la etiqueta la puso el autor.
- **Visualizaciones en Reels**: «👁 N visualizaciones» sobre el vídeo. Cuenta una vez por persona, tras 2 s de reproducción, sin contar las propias. Solo se muestran totales; nadie puede ver quién vio qué, y no se ven totales de publicaciones que no puedes ver.
- **Base de datos (solo añade, aplicada en producción el 22/12/2026, migración `r210_ia_y_visualizaciones`)**: tablas `gyste_post_labels` y `gyste_post_views`, funciones `gyste_register_view_v1` y `gyste_post_view_counts_v1` (+ dos internas en `gyste_private`). Sin DROP/DELETE/UPDATE. Reversión: `.down.sql` (retira permisos, conserva datos).
- Comprobado en producción: tablas creadas; anónimos y usuarios no pueden leer `gyste_post_views`; anónimos no registran vistas; 26 publicaciones intactas.
- Pruebas: base aislada `tests/db/r210-escenario.sql` 8/8 OK; `node --test` 441/441; navegador reel-rail, reel-comments, reel-comment-media, home-feed-layout, r167, admin, eclipse PASS.
