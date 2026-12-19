# r178 — Inicio y avisos como una red social (19/12/2026)

El propietario mostró en vídeo cómo lo hace una red social conocida: «Personas que quizá conozcas» entre las
publicaciones, con «Agregar amigo»; avisos del teléfono con quién escribió; y avisos emergentes sobre otras apps.
Se hace con diseño propio de GYSTE (sin copiar colores, logotipos ni textos de otras redes). Sin cambios en la base de datos.

## Cambios
1. **Personas que quizá conozcas, a la vista**: sale en Inicio entre las publicaciones (después de la primera), fuera de
   la carpeta cerrada «✨ Descubre más». Cada persona tiene «👋 Agregar amigo» (envía la solicitud de r177) y «Quitar»
   (la oculta en este teléfono). «Ver todas ›» lleva a Explorar.
2. **Avisos del teléfono con quién escribe**: la casilla «Mostrar quién me escribe…» viene marcada en los teléfonos nuevos
   (el servidor ya envía «Nombre + qué hizo» cuando está marcada). Quien ya activó los avisos con la casilla sin marcar
   debe marcarla y pulsar «Activar avisos del teléfono / Probar».
3. **Avisos emergentes**: logo de GYSTE, vibración, `silent:false` y, en mensajes, una notificación por persona que vuelve a
   avisar con cada mensaje nuevo (`renotify`). Si Android no lo muestra emergente, se activa en Ajustes del teléfono →
   Notificaciones de GYSTE/Chrome → «Mostrar como emergente».

## Pruebas
- `tests/home-discovery-browser.py` (320 y 390 px): sugerencias fuera de la carpeta, «Agregar amigo» ≥ 44 px, «Quitar».
- `tests/home-suggestions.test.mjs`, `tests/r167-sencillo.test.mjs`: nueva colocación y botones.

## No verificado
- En teléfonos reales: aspecto del aviso emergente (depende de Android) y avisos en Cuba (Google no los entrega allí).
- Foto de la persona en el aviso: requiere cambiar la función del servidor `gyste-push-v2` (pendiente de autorización).
- Avisos de solicitud de amistad, menciones y publicaciones: requieren avisos nuevos en la base de datos (pendiente de autorización).
- Resultados: unitarias 337/337; navegador 39/39; workflows regression, offline-privacy y pwa OK.
