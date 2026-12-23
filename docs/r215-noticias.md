# r215 · Noticias que se actualizan solas (23/12/2026)
Pedido de Jorge: noticias automáticas para quien abra la red (también OVNI y deportes), sin gastos y reduciendo al mínimo el riesgo legal.

**Estado: en rama, NO publicado.** Falta comprobar las fuentes desde Vercel (ver «Antes de publicar»).

## Qué hace
- Sección «📰 Noticias» en Inicio, debajo de las historias, y en «Mirar sin cuenta». Temas: Todo, OVNI, Deportes, Mundo, Caribe, Ciencia y Espacio.
- `/api/noticias` consulta las fuentes como mucho cada 30 minutos para todos (5 si alguna falla). Sin claves, sin base de datos y sin servicios de pago nuevos.
- Muestra **solo** titular, fuente, autor, fecha, licencia y enlace al original. Nunca el artículo, el resumen ni las fotos.
- **OVNI y Deportes**: se llenan con los titulares de estas fuentes que traten del tema (puede haber pocos o ninguno) y llevan enlaces a páginas oficiales. No hay resultados deportivos en directo: no se ha encontrado una fuente gratuita con permiso comprobado.

## Fuentes y permiso (leídas el 23/12/2026)
| Fuente | Permiso | Condiciones |
|---|---|---|
| Global Voices en español | CC BY 3.0 · https://es.globalvoices.org/about/pautas-de-republicacion/ | Citar autor y enlazar. Fotos: permiso aparte (no se usan). Piden contactar si se republican artículos con regularidad (aquí no se republican) |
| Agencia SINC | CC BY 4.0, uso comercial incluido · https://www.agenciasinc.es/en/About-SINC/FAQ | Citar a SINC |
| NASA Ciencia en español | Uso informativo · https://www.nasa.gov/nasa-brand-center/images-and-media/ | Citar, no usar su logotipo, no sugerir aval |

Además, el art. 129 bis de la Ley de Propiedad Intelectual española excluye los hiperenlaces y los extractos muy breves del derecho de los editores de prensa.
**No es asesoramiento jurídico ni garantiza que nunca haya una reclamación.** Si una fuente pide retirarse, se borra su línea en `SOURCES`.

## Descartadas por ahora
- Periódicos comerciales y prensa deportiva: sin permiso comprobado.
- Noticias ONU: exige informar a la ONU. The Conversation: no permite la republicación sistemática.
- BOE: permite reutilizar, pero no se pudo comprobar su canal RSS.

## Antes de publicar
1. En la vista previa de Vercel, abrir `/api/noticias`: las cuatro fuentes deben salir con `"ok":true`. Desde el entorno de desarrollo no se pudo probar la descarga real (red restringida); los canales se leyeron con otra herramienta.
2. Mirar Inicio en un Android real.
3. Fusionar solo con la autorización de Jorge.

Reversión: revertir la fusión. No toca la base de datos.

## Pruebas
`node --test tests/*.test.mjs` 464/464 · `tests/noticias-browser.py` (320/390/1280 y vista sin cuenta) y `tests/home-feed-layout-browser.py` PASS, con respuestas de muestra.

## r217 · Primera prueba en el Android de Jorge (23/12/2026)
- Resultado: «No se pudieron cargar las noticias» en la vista previa.
- Causa probable: la app pedía `/api/noticias` sin cookies (`credentials:"omit"`); una vista previa protegida de Vercel rechaza esas peticiones. Ahora usa `same-origin`. **Pendiente de confirmar en el teléfono.**
- Si vuelve a fallar: se muestran los últimos titulares guardados (hasta 7 días) o enlaces a las fuentes, y un código (N401, N503 · fuente y motivo, N-RED, N-TIEMPO) para saber qué pasa.
- Estudio: «Música de fondo» empieza en «Melodía suave» (antes el vídeo del guion salía mudo). Prueba nueva: `tests/estudio-guion-browser.py`.
