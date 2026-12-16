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

## Recuperación en r131
El catálogo anterior no era una colección de archivos perdidos: `index.html` ya guardaba 28 lecciones escritas, 11 itinerarios profesionales escritos, 55 módulos y 4 clases magistrales de texto (con temas solapados) y 13 referencias de vídeo externas de YouTube. No sumarlas como cursos completos ni como archivos alojados por GYSTE.
Semilla: 100 escenas nuevas y 278 entradas de ficción recuperadas ordenadas por personaje, con retrato propio; buscador optativo. 88 retratos generados, 12 avatares gráficos. Tres presentaciones animadas previas quedan archivadas y claramente etiquetadas; no se añadieron grabaciones a los demás personajes ni se crean cuentas o interacciones reales.
Historia: las tarjetas existentes del [Paseo del Prado, ca. 1900](https://commons.wikimedia.org/wiki/File:Habana_-_El_Prado_(1900).jpg) y [Malecón, ca. 1905](https://commons.wikimedia.org/wiki/File:Habana_-_El_Malecon.jpg) sustituyen descargas de Commons por WebP locales. Son escaneos de postales fotomecánicas, no escenas generadas; ficha y procedencia enlazadas. Las fichas marcan expiración de derechos en Cuba y EE. UU.; para la edición en España se contrastó también el plazo de divulgación de obras anónimas en el [artículo 27 del texto refundido de la Ley de Propiedad Intelectual](https://www.boe.es/eli/es/rdlg/1996/04/12/1). No atribuir a los impresores o vendedores la toma fotográfica.
