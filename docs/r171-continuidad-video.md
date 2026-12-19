# r171 · B1 Continuidad de vídeo (memoria de posición) + aviso de actualización cada 10 min

Fecha: 19-12-2026 · Build `2026-12-19-r171-video`. Subpaso B1 aprobado por el fundador. B2 (mini-reproductor arriba al abrir Mensajes) queda para después de que el fundador pruebe B1.

## Qué hace
- Al salir de una pantalla (Mensajes, Mi Círculo, Reels, Perfil…) GYSTE guarda el segundo de cada vídeo empezado, si sonaba y si tenía sonido. También al minimizar o cerrar la app.
- Al volver a Inicio: cada vídeo queda en su segundo con el texto «▶ Sigue donde lo dejaste (0:42)». El último que estaba sonando vuelve a verse en pantalla y sigue sonando; si el navegador bloquea el sonido, sigue sin sonido.
- Un vídeo pausado se queda pausado. Si lo pausas justo cuando vuelve a arrancar, se respeta la pausa (fallo encontrado y corregido en las pruebas).
- Reels y vídeos verticales: vuelven al mismo segundo; ahí no arrancan solos (pulsas ▶).
- Un vídeo visto hasta el final empieza desde 0 la próxima vez.
- El mismo vídeo comparte posición entre Inicio, Reels y Vídeos (clave `post:<id>:<n.º de archivo>`).
- Aviso de actualización: además de al abrir/volver, comprueba `/version.json` cada 10 min con la app a la vista.

## Datos y coste
`sessionStorage` (`gyste-video-pos-v1:<id de cuenta>`), máx. 50 vídeos, 30 min. Sin Supabase, sin API, sin gasto. No descarga el vídeo otra vez entero: usa la misma dirección y salta al segundo (descarga parcial).

## Archivos
`gyste-continuidad-v01.mjs` (nuevo), `index.html`, `privacidad.html` (sección 16), `version.json`, `tests/continuidad.test.mjs`, `tests/continuidad-browser.py`.

## Reversión
Revertir el merge del PR.
