# r212 · Mirar sin cuenta y Descubrir en cuadrícula (22/12/2026)
Idea sacada de Pinkleap («seguir usando sin una cuenta» y su mosaico de Descubrir), adaptada a GYSTE, sin copiarla.
- **👀 Mirar sin cuenta** en la pantalla de entrada: muestra en cuadrícula las fotos y vídeos **públicos** (las reglas RLS de la base de datos siguen decidiendo qué se ve) y la biblioteca de r211. Tocar una foto la abre en grande con «❤️ Crear mi cuenta para reaccionar». No muestra el nombre del autor, no escribe nada en la base de datos ni cuenta visualizaciones. Botones «Crear mi cuenta gratis» (abre el registro) y «Ya tengo cuenta: entrar».
- **Descubrir** ahora se ve por defecto en **cuadrícula de 3 columnas de cuadrados**. Con «▥ Notas» se vuelve a las dos columnas de antes; la elección se recuerda en el dispositivo.
- Sin cambios en la base de datos.
- Pruebas: node 450/450; `invitado-browser.py` con la app real y la base de datos real en solo lectura (15 publicaciones públicas, 3 columnas, visor, vuelta al registro, cero escrituras) a 320/390/1280; `descubrir-browser.py` ampliado (cuadrícula por defecto + cambio a notas) PASS; home-discovery, home-feed-layout, biblioteca, admin, eclipse PASS.
