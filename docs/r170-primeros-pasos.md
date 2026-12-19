# r170 · Primeros pasos: «Elige 3 temas o personas»

Fecha: 19-12-2026 · Build `2026-12-19-r170-primeros`. Segunda mejora MVP aprobada.

## Qué ve la persona
- En Inicio → Para ti, una tarjeta «👋 Empieza en 1 minuto» con 12 temas (botones grandes) y hasta 6 «Personas activas» con botón Seguir.
- Contador «X de 3 elegidos». «Listo, ver mi Inicio» solo se activa con 3 (temas + personas seguidas). «Saltar por ahora» siempre está.
- Al terminar, los temas se guardan como «Me interesa» en «🧭 Tu algoritmo» y el Inicio se recarga ya ordenado.
- No vuelve a salir sola (ni tras saltar). Se puede reabrir con «Elegir mis temas» dentro de «🧭 Tu algoritmo».

## Cuándo aparece
Personas nuevas (marca de bienvenida pendiente) o cuentas que todavía no siguen a nadie, y que no la hayan completado ni saltado.

## Datos y coste
- Temas: solo en el teléfono (`gyste-primeros-pasos-v1:<id>` y `gyste-tu-algoritmo-v1:<id>`).
- Personas activas: lectura de las 200 publicaciones públicas más recientes (`posts.user_id,created_at`), bloqueos propios y nombres de perfil. Sin mí, sin seguidos, sin bloqueados.
- Seguir usa la función `follow()` existente (misma tabla y comprobación que siempre).
- Sin cambios en Supabase, sin API nueva, sin gasto.

## Archivos
`gyste-primeros-pasos-v01.mjs` (nuevo), `index.html` (montaje, botón en Tu algoritmo, CSS móvil), `privacidad.html` (sección 15), `version.json`, `tests/primeros-pasos.test.mjs`, `tests/primeros-pasos-browser.py`, `tests/tu-algoritmo.test.mjs` (ajuste de recorte).

## Reversión
Revertir el merge del PR.
