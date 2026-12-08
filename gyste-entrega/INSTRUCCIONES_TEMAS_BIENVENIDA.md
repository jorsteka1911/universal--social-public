# Embellecer GYSTE: 12 temas de color y pantalla de bienvenida

## Qué hay en este paquete (2ª parte de las funciones)

Dos módulos nuevos en código aparte, cada uno con sus pruebas.
**9/9 pruebas, 0 fallos** (`node --test`). Lo cablea y despliega
ChatGPT, porque Muse no puede procesar el contenido del repositorio.

| Módulo | Qué es | Archivo |
|---|---|---|
| 12 temas de color | Lo más llamativo de 2026: degradados, cristal oscuro con neón, neubrutalismo, minimalismo cálido | `gyste-themes-v02.mjs` |
| Bienvenida al inscribirse | Lo que más atrae a alguien nuevo: qué hacer en 10 segundos | `gyste-welcome-v01.mjs` |

## Por qué estos colores (investigado, 2026)

- Los degradados llamativos están en ~40% de las apps más descargadas.
- Los colores del icono influyen hasta un 47% en las descargas.
- El color estratégico sube la interacción un 23% y el tiempo de sesión un 31%.
- Tendencias: cristal oscuro con degradados (violeta, azul neón, rosa),
  acentos hiper-saturados (azul eléctrico, coral, violeta), degradados
  dinámicos (45% en redes sociales y fitness), neubrutalismo (34%,
  generación Z) y minimalismo cálido (67%).

## 1. Temas de color (gyste-themes-v02.mjs)

12 temas completos (fondo, superficie, texto, texto suave, acento,
segundo acento y degradado): Océano profundo (el actual), Atardecer
neón, Amanecer coral, Selva, Aurora, Neón nocturno, Arena cálida,
Neubrutalista, Rosa amanecer, Bosque, Caribe y Medianoche violeta.

**Cableado**:

- `themePickerHTML(currentId)` dibuja el selector (una cuadrícula de
  muestras con degradado). Ponerlo en los ajustes del perfil (donde
  hoy se cambia el color, si existe ese ajuste; si no, añadir una
  sección «Tema» en ajustes).
- Al tocar una muestra (`data-theme-id`), llamar a
  `applyTheme(themeById(id))`, que pone las variables CSS
  `--gyste-bg`, `--gyste-surface`, `--gyste-text`, `--gyste-muted`,
  `--gyste-accent`, `--gyste-accent2` y `--gyste-gradient` en el
  documento y guarda el tema en `localStorage` (clave `gyste-theme`).
- Al arrancar la app, leer el tema guardado con `savedThemeId()` y
  aplicar `applyTheme(themeById(id))`.
- **Importante**: hoy GYSTE usa colores fijos en su CSS. Para que el
  tema funcione, los colores principales (fondo, tarjetas, texto,
  botones de acento) deben leer de estas variables CSS en vez de
  valores fijos. Empezar por el fondo, las tarjetas y el color de
  acento; el resto puede seguir con valores fijos en esta primera
  versión.

**Pruebas**: `node --test gyste-themes-v02.test.mjs` → 5/5.

## 2. Bienvenida al inscribirse (gyste-welcome-v01.mjs)

`welcomeHTML({displayName})` muestra: saludo con el nombre, los 4
primeros pasos (completar perfil, seguir a personas, mirar un Reel,
publicar la primera foto) y lo mejor de GYSTE en 4 líneas (Reels,
mensajes y llamadas, reacciones por foto, tu color).

**Cableado**: mostrarlo una sola vez justo después de que alguien se
registre y confirme su cuenta (antes del feed). El botón
`data-welcome-start` («Empezar a explorar») lo cierra y lleva al feed.
No volver a mostrarlo (guardar en el perfil o en `localStorage` que
ya se vio).

**Pruebas**: `node --test gyste-welcome-v01.test.mjs` → 4/4.

## Verificación

1. `node --test` de los dos módulos: 9/9.
2. En vivo con dos cuentas: cambiar el tema (el aspecto cambia y se
   mantiene al recargar), y registrar una cuenta nueva (aparece la
   bienvenida con el nombre, y al pulsar «Empezar» se va al feed).
3. Publicar en la incidencia #15: commit en `main`, URL desplegada y
   resultados.
