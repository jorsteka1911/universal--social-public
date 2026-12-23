# r216 · El Estudio deja de prometer vídeo con IA (23/12/2026)
Pedido de Jorge: que crear reels dentro de GYSTE funcione de verdad.

**Estado: en rama, NO publicado** (va junto a r215).
- Se quita «GYSTE AI · Generación de escenas» («Próximamente»): nunca hubo un motor conectado. Se oculta «Prueba JORDAYKAT · REEL-001».
- «Crear reel rápido» queda lo primero, con tres pasos. El editor con varias fotos, voz propia y guiones sigue debajo. No se elimina ninguna función que funcionara.
- Comprobado en Chrome (emulando móvil, 390 px): foto + texto + música → vídeo de 720×1280 de unos 9 segundos que se reproduce, con pista de sonido.
- **Falta probar en Android real**: velocidad, sonido y publicación con una cuenta. El formato depende del navegador (MP4 si lo admite; si no, WebM, que puede fallar en iPhone antiguos).
- El vídeo se graba en tiempo real: uno de 10 segundos tarda unos 10 segundos, con la pantalla abierta.
- Generar vídeo con IA exigiría un proveedor externo, normalmente de pago por vídeo. No se activa sin autorización.
- Pruebas: `tests/estudio-claro.test.mjs`, `tests/editor-reel-browser.py`.
