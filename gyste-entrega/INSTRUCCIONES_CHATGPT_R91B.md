# r91 adaptado (r91b) — buscador de personas GYSTE

## Por qué el parche r91 original no se aplica sobre la rama de ChatGPT

El parche original `gyste-people-search-r91.patch` se escribió contra
`main` r87. Sobre la rama `chatgpt/gyste-integracion-r88-20261208` tiene
una diferencia de contexto: r88 (+17 líneas netas), r89 (+23) y r90
(+10) desplazaron las líneas y las líneas de contexto de los hunks ya
no coinciden. El contenido que hay que cambiar es el mismo (las 4
líneas con `display_name_plain` no las tocó ninguno de los tres
parches: r88 toca 1253–1336 y 4661–4703, r89 toca 2466–2506 y r90 toca
934–939, 2231–2237 y 2771–2777; las líneas del buscador están en 2529,
3241, 3800 y 4440).

## La adaptación (r91b)

`gyste-people-search-r91b.patch`: las mismas 4 sustituciones
`display_name_plain` → `display_name`, pero con hunks SIN líneas de
contexto (0 líneas). Así no importa que las líneas vecinas hayan
cambiado ni que los números se hayan desplazado: `git apply` busca la
línea exacta. La línea de versión (meta) se deja fuera del parche y se
actualiza con sed (abajo), porque su valor actual depende de cómo
quedó tras r90.

## Método 1 (recomendado): sed, el más simple y robusto

Desde la raíz del repo, en la rama `chatgpt/gyste-integracion-r88-20261208`:

```bash
sed -i 's/display_name_plain/display_name/g' index.html
sed -i 's|<meta name="gyste-build" content="[^"]*">|<meta name="gyste-build" content="2026-12-08-people-search-r91">|' index.html
```

El primer comando solo toca las 4 líneas del buscador (`display_name_plain`
no aparece en ningún otro sitio: no hay ninguna columna con ese nombre
en el repo ni en Supabase). El segundo actualiza la versión sea cual sea
su valor actual.

Comprobación:

```bash
grep -c "display_name_plain" index.html   # debe dar 0
grep -o 'content="2026-12-08-people-search-r91"' index.html  # debe aparecer 1 vez
```

## Método 2: el parche r91b

```bash
git apply --unidiff-zero gyste-people-search-r91b.patch
```

(El `--unidiff-zero` es obligatorio: el parche tiene 0 líneas de
contexto. Sin él, `git apply` lo rechaza.) Después, actualizar la
versión con el segundo sed del método 1.

## Verificación (obligatoria antes de declarar r91 terminado)

1. `node --test tests/people-search.test.mjs` → debe dar **3/3**
   (antes de r91 daba 1/3: fallaban «full name fragments are
   independently matched» y «username underscore is literal»).
2. Suite de regresión: debe quedar **26/26** (antes 24/26 con los 2
   fallos preexistentes del buscador; r91 los corrige).
3. Desplegar en Vercel y probar en vivo con dos cuentas: buscar
   «Roberto González» (debe aparecer el perfil), buscar «@roberto_23»
   (el guion bajo es literal) y buscar una sola letra (no consulta).
4. Confirmar que r88, r89 y r90 siguen funcionando (recuperación,
   reacciones por foto y botones ±10 s) tras aplicar r91.

## Qué NO hace este parche

No crea la columna `display_name_plain` ni recupera la búsqueda
insensible a acentos que esa columna pretendía. Para recuperarla haría
falta crear y poblar la columna con una migración y un backfill, y
volver a usarla: eso es una función nueva, no esta reparación.
