# r238 · Cámara con filtros
- Menú «Más secciones» → Cámara con filtros, y botón «Filtros» en Crear. Código: `gyste-camara-v01.mjs` (se descarga solo al abrir).
- 20 opciones: dibujos que siguen la cara (perrito, gatito, 2027, corona, guajiro, reno…), colores y juegos (ruletas «Mi 2027», «¿Qué comida soy?», «¿Qué animal soy?» y «¿Cuál eliges?» inclinando la cabeza).
- Foto o vídeo de hasta 15 s, vista previa y publicar, compartir o guardar.
- Todo en el teléfono: usa el detector propio de `/vendor/caretas`; no reconoce personas ni guarda datos de la cara. El micrófono solo se pide al grabar; la cámara se apaga al cerrar u ocultar la app.
- Pruebas: `tests/camara.test.mjs` y `tests/camara-browser.py` (360 y 390 px, cámara simulada). Falta probarlo en teléfonos reales.
