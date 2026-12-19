# r169 · Tu algoritmo, «Me interesa / No me interesa» y Mi Círculo por fecha

Fecha: 19-12-2026 · Build `2026-12-19-r169-algoritmo`
Primera de las tres mejoras MVP aprobadas por el fundador (r169 algoritmo, r170 primeros pasos, r171 publicación rápida).

## Qué cambia para la persona usuaria
1. **Menú «⋯» de cada publicación de otra persona**: dos opciones nuevas.
   - 👍 **Me interesa** → esa persona y ese tema suben en «Para ti».
   - 🙈 **No me interesa** → la publicación se oculta al momento (con botón **Deshacer**), y esa persona y ese tema bajan.
   No hay botones nuevos a la vista: van dentro del menú «⋯» para que Inicio siga limpio.
2. **«🧭 Tu algoritmo»** (Inicio → Para ti) sustituye a «Personaliza tus recomendaciones»:
   - muestra las personas y temas que más pesan, cada uno con «✕ Quitar»;
   - lista lo marcado como «No me interesa» (se puede quitar);
   - conserva los ajustes anteriores (tema, equilibrio, descubrir, Aplicar, Borrar preferencias);
   - botón nuevo **Empezar de cero** (pide confirmación).
3. **Mi Círculo**: ya no pasaba por el ranking; ahora lo dice claramente: «🕒 Mi Círculo: orden por fecha, lo más nuevo primero, sin algoritmo».

## Cómo ordena ahora «Para ti»
Señales por peso (de más a menos): enviar a una persona y republicar (3) · guardar (2,5) · comentar (2) · ver un vídeo de otra persona ≥ 3 s (hasta 3 por vez, 1 punto cada 10 s) · tiempo detenido en la publicación (r156) · comentarios de la comunidad · «me gusta» (ahora pesa menos: 25 % del compromiso en vez de 35 %).
«Me interesa» suma; «No me interesa» resta mucho a la persona y algo al tema. Las señales antiguas pierden peso poco a poco.
Tus propias publicaciones nunca cuentan como señal.

## Privacidad y coste
- Todo se guarda **solo en el teléfono** (`localStorage`, clave `gyste-tu-algoritmo-v1:<id>`), junto a la de r156 (`gyste-para-ti-v1:<id>`).
- **Sin cambios en Supabase**, sin API nueva, sin servicios de pago, sin gasto.
- `privacidad.html` añade la sección 15.

## Archivos
- `gyste-para-ti-v01.mjs`: `tasteKey`, `cleanTaste`, `addSignal`, `markInterest`, `undoNotInterested`, `isHidden`, `forget`, `forgetEverywhere`, `tasteSummary`, `postFromCard`, `trackVideoWatch`; `scorePage` acepta `taste`.
- `index.html`: import `?v=r169`, ayudantes `gysteTaste*`, `gysteInterest`, `gysteBindTaste`, `gysteMountTaste`; menú «⋯»; panel «Tu algoritmo»; aviso de Mi Círculo; CSS móvil.
- `privacidad.html`, `version.json`.
- Pruebas: `tests/tu-algoritmo.test.mjs` (6), `tests/tu-algoritmo-browser.py` (360/390/1280), `tests/para-ti.test.mjs` (versión del import).

## Reversión
Revertir el merge de este PR en GitHub. Los datos locales antiguos siguen siendo válidos; la clave nueva simplemente deja de leerse.

## Límites conocidos
- El orden es por página (como en r156), no de toda la red.
- Si cambias de teléfono o borras los datos del navegador, el algoritmo empieza de cero (no hay copia en servidor, a propósito).
- Las veces que otras personas guardan o comparten una publicación no se cuentan todavía: eso necesitaría una tabla nueva (`gyste_post_signals`) y requiere autorización.
