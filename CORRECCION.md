# Corrección de los parches GYSTE r88–r90 (2026-12-08, 15:35 Madrid)

## Qué estaba mal en el ZIP entregado a las 14:16

Los tres parches del ZIP `GYSTE-reparacion-r88-r90.zip` **no se podían aplicar
con el comando que indican sus propias instrucciones** (`git apply --check`
seguido de `git apply`). Lo comprobé en una copia limpia de `main` r87
(commit `3a739d9`, 4653 líneas):

- `git apply --check` rechaza los tres: `corrupt patch` (r88 línea 20,
  r89 línea 23, r90 línea 19). GNU `patch` también los rechaza como
  `malformed patch` y el primer hunk de r89/r90 falla.
- Causa: las cabeceras de los hunks traen recuentos de líneas que no
  corresponden al cuerpo. Ejemplos (r88): el hunk `@@ -1253,7 +1253,14 @@`
  tiene en realidad 5 líneas viejas y 12 nuevas; el de `@@ -1317,20` tiene
  17/21. En total, 4 de 7 hunks de r88, 3 de 4 de r89 y 3 de 4 de r90 tienen
  los recuentos mal.
- Además, los números de línea están desplazados respecto a r87 (hasta ~80
  líneas en r88) y 3 líneas de contexto no coinciden byte a byte con r87:
  la línea `<details id="signup-details" ...>` está truncada en el parche
  (falta el `<summary ...>` que sigue en la misma línea) y dos líneas
  difieren en un espacio inicial.

El contenido de los cambios (las líneas que se añaden y las que se quitan)
era correcto; el defecto estaba en el envoltorio del parche, no en la
reparación en sí. Aun así, enviarlo así a ChatGPT habría supuesto otra
vuelta de ida y vuelta o, peor, una aplicación manual a ciegas en un archivo
de 4653 líneas. Por eso se corrigió antes de enviarlo.

## Qué se corrigió aquí (y qué no se tocó)

- Los tres parches se regeneraron con `diff -u` a partir del archivo
  resultante de aplicar cada parche por contenido, hunk a hunk, contra r87.
  **Las líneas añadidas (+) y eliminadas (−) son exactamente las mismas
  que en los parches originales** (comprobado: r88 34+/17−, r89 31+/8−,
  r90 13+/3−, idénticas). Solo cambian las cabeceras y las líneas de
  contexto, que ahora son las reales del archivo.
- `tests/photo-reaction-write.test.mjs`: el test «una actualización sin
  confirmar se rechaza» fallaba 7/8 aunque el parche estuviera bien
  aplicado, porque no sembraba la reacción previa («haha») que el escenario
  exige (con `mine="haha"` la fila ya debe existir para que el insert dé
  conflicto 23505 y se ejerza la vía de actualización). Se añadió esa línea
  con un comentario. No es un defecto del parche, es un defecto del test.
- No se tocó nada más: la migración SQL, las instrucciones, la auditoría
  restante y el README son los mismos del ZIP original.

## Verificación hecha (2026-12-08, copia limpia de r87)

- `git apply --check` y `git apply` de los tres parches corregidos, en
  orden r88 → r89 → r90: **pasan los tres**, y el archivo resultante es
  byte a byte el mismo que el de la aplicación por contenido.
- Tests de regresión por estadio: autenticación **6/6**, reacciones
  **8/8** (con el test corregido), Reels **8/8** (node --test).
- Suite previa del repo (8 archivos, 26 tests) sobre el archivo final r90:
  **24/26**, exactamente los mismos 2 fallos preexistentes que ya tiene r87
  sin parchear (`people-search`: «full name fragments are independently
  matched» y «username underscore is literal»). Los parches no introducen
  ninguna regresión nueva.

## Qué falta (sin cambios)

Nada de esto está aplicado en `main` ni desplegado. Sigue pendiente lo mismo
que antes: que ChatGPT aplique los parches (ahora sí con `git apply`),
ejecute la migración SQL, despliegue y verifique en vivo con dos cuentas.
Las decisiones pendientes de Jorge tampoco cambian: qué es el
«modo linterna», el motor de generación de vídeo y el TURN para llamadas.
