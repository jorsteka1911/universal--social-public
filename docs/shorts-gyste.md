# Vídeos cortos de GYSTE en Inicio (r149)

Contenido de GYSTE, siempre con su fuente visible en el visor. No se presenta como publicación de ningún miembro y no simula actividad de usuarios.

| Pieza | Tema | Origen | Licencia / condiciones |
|---|---|---|---|
| `shorts-gyste/calistenia-sentadilla.mp4` | Calistenia | Ketut Subiyanto, [Pexels #5034571](https://www.pexels.com/video/man-and-woman-doing-squat-exercise-5034571/), con edición educativa, voz sintética y subtítulos (trabajo de Dot, PR #32) | [Licencia Pexels](https://www.pexels.com/license/) |
| `shorts-gyste/luna-cruza-tierra.mp4` + `.vtt` | Universo | NASA/GSFC, cámara EPIC de DSCOVR, 16-07-2015, [SVS 11971](https://science.nasa.gov/svs/from-a-million-miles-away-nasa-camera-shows-moon-crossing-face-of-earth/); narración sintética Piper (voz CC0) (trabajo de Dot, PR #30) | [Condiciones de medios de NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/); sin logotipos ni aval implícito |
| `shorts-gyste/respiracion-4-6.mp4` | Espiritualidad | Animación original de GYSTE, generada con `tools/make-gyste-shorts.py` | Propiedad de GYSTE |
| `shorts-gyste/cielo-registrar.mp4` | OVNI y cielo | Animación original de GYSTE, generada con `tools/make-gyste-shorts.py`. El punto que cruza el cielo es una animación y lo dice en pantalla | Propiedad de GYSTE |
| `taller-gyste/pintura-paisaje.mp4`, `madera-mosaico.mp4`, `cuero-marcapaginas.mp4`, `dibujo-taza.mp4` | Talleres | Demostraciones ilustradas existentes de GYSTE (r127) | Propiedad de GYSTE |

Las portadas `shorts-gyste/poster-*.webp` son fotogramas de esos mismos vídeos. El texto de las animaciones usa la fuente DejaVu Sans (licencia libre Bitstream Vera).

## Ficha escrita OVNI
`gyste-contenido-inicial-v01.mjs` añade una ficha del equipo GYSTE que resume el informe del equipo independiente de la NASA (septiembre de 2023): no encontró pruebas de origen extraterrestre y pidió mejores datos. Enlaza a la fuente: https://science.nasa.gov/uap/.

## Ahorro de datos
Las tarjetas solo cargan la portada (2-5 KB, `loading="lazy"`). El vídeo se descarga al abrir el visor, empieza sin sonido y se libera al cerrarlo. Cada vídeo pesa menos de 600 KB.

## Regenerar las animaciones
```bash
python3 tools/make-gyste-shorts.py shorts-gyste
```
