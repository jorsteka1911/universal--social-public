# GYSTE r91 — Buscador de personas: columna `display_name_plain` inexistente

## Diagnóstico (confirmado en código)

El buscador de personas de Explorar y otros tres buscadores de personas
consultaban la columna `display_name_plain` de `gyste_profiles` con
`.ilike("display_name_plain", ...)`. Esa columna **no existe**: nada en el
repositorio la crea ni la escribe (el alta de perfil solo guarda
`user_id`, `display_name` y `username`; no hay migración que la cree).
PostgREST devuelve error y la búsqueda muestra «No se pudo buscar».

Ese es también el motivo de los 2 fallos preexistentes de la suite del repo
(`tests/people-search.test.mjs`): el test espera `display_name.ilike...` y
el código pedía `display_name_plain.ilike...`. Los dos errores son el mismo
defecto en dos casos: fragmentos de nombre completo y guion bajo literal.

## Parche

`gyste-people-search-r91.patch` — solo `index.html`, 4 sustituciones
`display_name_plain` → `display_name` (búsqueda de Explorar, dos selectores
de audiencia y otro buscador de personas) y versión
`2026-12-08-people-search-r91`.

## Aplicar

Desde `main` **después de r88–r90** (el hunk de la versión espera la meta
de r90; si se aplica sobre r87 sin r88–r90, hay que ajustar primero esa
línea a `2026-12-07-home-stories-r87`):

```sh
git apply --check gyste-people-search-r91.patch
git apply gyste-people-search-r91.patch
node --test tests/people-search.test.mjs
```

Resultado esperado: **3/3** (antes: 1/3). La lógica de los filtros se
verificó de forma aislada contra las expectativas del test.

## Verificación en vivo (con dos cuentas)

1. Buscar `Roberto González`: debe encontrar a la persona por cualquiera
   de los dos fragmentos y ordenarla primera.
2. Buscar `@roberto_23`: el guion bajo es literal, no comodín.
3. Buscar una sola letra: no se lanza la consulta.

## Nota para el futuro

Si se quiere búsqueda sin tildes, primero hay que crear la columna
`display_name_plain` en Supabase con una migración y rellenarla para los
perfiles existentes; solo entonces se puede volver a usar en los filtros.
Sin esa migración, `display_name` es la única opción que funciona.
