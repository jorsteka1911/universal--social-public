# GYSTE Academy, Memoria del Mundo y Documentales
Inventario de partida, 16 de diciembre de 2026. Un tema en este inventario no es un curso publicado. No renderizar contenedores vacíos.

## Recuperación y estado
- GitHub GYSTE: 68 ramas inspeccionadas. En `muse/gyste-semilla-importacion-v01` (`5c011f3`) se localizaron textos, encuestas demo y el manifiesto de retratos. Ningún vídeo didáctico anterior a r125 localizado en el repositorio. Revisión de Muse/otros almacenes pendiente.
- Producción r125 (`715b627`): 0 cursos que cumplan todos los criterios, 4 talleres, 8 lecciones escritas con ejercicios, 1 demostración ilustrada de 16 s y 4 láminas de cuero, 0 grabaciones didácticas reales confirmadas; 2 imágenes editoriales IA, sin contarlas como fotos de archivo. Tres clips de ficción no didácticos.
- Memoria del Mundo, primer candidato: plaza de Albear, La Habana, 1903; foto auténtica de archivo. Library of Congress, LCCN 90711079; .webp local optimizado, no restaurado con IA. Producción a verificar por separado.
- Documentales: 0 verificados.

## Cobertura a desarrollar (no publicada como catálogo vacío)
| Área | Temas | Material esperado |
|---|---|---|
| Arte | Dibujo desde cero, lápiz, carboncillo, realismo, retrato, anatomía artística, perspectiva, luz y sombra; óleo, acrílico, acuarela; escultura, fotografía, diseño | Tomas del proceso, imágenes por etapa, práctica y rúbrica. |
| Oficios | Cuero, bolsos, carteras, cinturones, costura, carpintería, cerámica, bisutería, crochet, tejido, restauración, manualidades, reciclaje, electricidad básica y seguridad, jardinería | Una pieza verificable por serie. Electricidad: seguridad y prácticas sin tensión de red. |
| Cuero, serie de técnicas documentadas en Rusia | Repaso de documentación museística y artesanos que permitan redistribución, antes de atribuir origen; investigar ejemplos regionales de corte, costura, perforado, estampado, teñido y acabados | Tomas autorizadas por técnica y ángulo; no atribuir a toda Rusia ni prometer exhaustividad sin fuentes. |
| Movimiento | Calistenia por nivel, fuerza, movilidad, flexibilidad, equilibrio, coordinación, taekwondo, taichí, peso corporal, funcional, postura, respiración | Demostración autorizada frontal y lateral, alternativas y progresiones seguras. |
| Educación | Inglés, otros idiomas, matemáticas, física, informática, IA, emprendimiento, cocina, música, canto | Lección, demostración, práctica y autocomprobación. |
| Bienestar y espiritualidad | Meditación, relajación, espiritismo, ángeles y arcángeles, yo superior, doble cuántico | Material original/licenciado, subtítulos. Presentar creencias como creencias, no como ciencia ni tratamiento. |
| Cultura visual | Modelaje y técnicas de pose/iluminación | Diferenciar fotos originales autorizadas, imágenes generadas y vídeos. |
| Memoria del Mundo | La Habana antigua (Vedado, Centro Habana, La Habana Vieja, Malecón), Cuba, España y Galicia, México, Colombia, Argentina y resto de Latinoamérica, París, Londres, Roma, Nueva York; Egipto, Grecia, Roma, mayas e incas; monumentos, inventos, moda, costumbres, arquitectura, automóviles, trenes, barcos, aviones, naturaleza | Fotos con fecha/lugar/contexto, autor o archivo, identificador y derechos. Señalar reconstrucciones. |
| Documentales | Naturaleza, universo, ciencia, historia, culturas, animales, plantas, océanos, arqueología, tecnología e inventos | Piezas reproducibles internamente, transcripción y subtítulos, fuentes y procedencia por recurso. |

## Criterios de publicación
1. Lección utilizable: texto organizado, material visual con procedencia, ejercicio y criterio de evaluación. Un curso se marca completo al estar cubiertas todas sus lecciones, tener vídeo integrado, imágenes, ejercicios y progreso verificable.
2. Fotos y vídeos servidos dentro de GYSTE. Enlaces externos son créditos, no la única forma de ver el material. Usar material original o licencias que permitan alojamiento y redistribución.
3. Imágenes comprimidas con texto alternativo; vídeo sin carga hasta que se solicite, opción de calidad ligera cuando haya variantes y subtítulos. Verificar a 320/390 px.
4. Separar recuentos: fotografías históricas, reconstrucciones, fotografías autorizadas, ilustraciones, demostraciones animadas, grabaciones y publicaciones de miembros reales.
5. Favoritos, comentarios y reacciones, búsquedas, categorías, niveles, recomendaciones y progreso se incorporan por etapas. No contabilizar como implementados antes de verificar.

## r127 · Demostraciones del Taller Abierto
Ocho lecciones de cuatro talleres iniciales: ocho demostraciones ilustradas alojadas en GYSTE, siete nuevas y una existente. Subtítulos/rótulos en español; sin grabaciones de personas ni audio. Dibujo añade dos láminas SVG. La tarjeta de Inicio abre el dibujo de la taza, no el retrato de ficción. Los ejemplos de ficción siguen bajo apertura voluntaria. No cambia el recuento de cursos completos; aún faltan seguimiento del aprendizaje y ampliación del temario.

Verificación de regresión: `node --test tests/*.test.mjs`. Prueba de interfaz desde la raíz, en Linux con Playwright y Chromium instalado: `VW=390 node tests/browser/workshop-smoke.cjs` y `VW=320 node tests/browser/workshop-smoke.cjs`. El arnés utiliza Playwright y @sparticuz/chromium, a instalar solo en una copia de pruebas, no en producción. Usa cuentas y respuestas simuladas, comprueba cambio real de píxeles entre dos momentos de cada vídeo y que el MP4 no se solicite antes de abrirlo.

## Dibujo real: del boceto a la sombra (r129)
Un taller inicial acotado: dos lecciones progresivas con manos y lápiz filmados, 20 s y 22 s de demostración más teoría, ejercicio y validación visual. No equivale al curso completo de dibujo artístico ni promete certificación. Cada lección incluye texto de la narración y fotograma de la propia filmación. Progreso local y aislado por cuenta en ese navegador; no se sincroniza con Supabase. Las guías animadas anteriores quedan accesibles pero se identifican como apoyo ilustrado, no como clases filmadas.

| Clase | Filmación | Transformación |
|---|---|---|
| Del boceto al trazo final | [DAV Grup 1, Pexels #1085986](https://www.pexels.com/video/person-drawing-1085986/) | Ajuste de encuadre; voz en español, subtítulos, material práctico y fotograma propio derivado. |
| Del trazo suave a la sombra | [Jay Kixs, Pexels #18551072](https://www.pexels.com/video/a-person-drawing-a-face-with-a-pencil-18551072/) | Ajuste de encuadre; voz en español, subtítulos, material práctico y fotograma propio derivado. |

[Pexels](https://www.pexels.com/license/) permite uso y modificación dentro de un material educativo; no se redistribuyen como stock ni se ofrece el original sin editar. Voz sintética declarada, [DaveFX con dataset CC0](https://huggingface.co/rhasspy/piper-voices/blob/main/es/es_ES/davefx/medium/MODEL_CARD), creada localmente en Piper. Sin música externa. MP4 H.264 + AAC, fast-start, menos de 300 KB por clip; se crean los reproductores al pedirlos, con controles propios y nativos. Se conservan las referencias de maestros del cuero y otros vídeos externos que ya figuran en Academy, pero no se contabilizan como vídeos alojados; reusarlos exige autorización de sus autores o una fuente de licencia verificable.
