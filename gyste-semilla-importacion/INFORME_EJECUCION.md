# INFORME DE EJECUCIÓN — Importación de fotos de la Semilla Social GYSTE

Fecha: 2026-12-09. Misión: completar la carga de fotografías de la Semilla
Social en producción, conjuntamente con ChatGPT (punto 9 de la misión:
procedimiento funcional, seguro y probado, al no ser posible la ejecución
directa desde el entorno de Muse).

## Ejecutado en el entorno de Muse (verificado)

1. **Comprobación de acceso administrativo a Supabase — resultado NEGATIVO.**
   El entorno de Muse no dispone de credenciales administrativas de
   Supabase: no hay variables de entorno `SUPABASE*`, no hay CLI de
   Supabase y no hay `~/.supabase`. Conclusión: la importación directa
   desde Muse es imposible sin exponer credenciales, y eso no se hace.
   La vía de la misión es el procedimiento probado para ChatGPT.

2. **Mapeo foto ↔ personaje verificado contra los datos locales.**
   Fuente de verdad: `~/workspace/gyste-semilla-social/datos/semilla.json`
   (100 perfiles con `id`, `username`, `tipo` y campo `avatar`), cruzado
   con `datos/perfiles_foto.json` (88 personales). Resultado: 88 perfiles
   personales → su JPG de `avatares/`; 12 cuentas oficiales → su PNG
   `gyste_*.png` de `avatars-graficos/`; 100 IDs únicos; todos los
   archivos existen en disco; todos los perfiles con `is_demo = true`.

3. **Script de importación construido** — `importar_fotos.mjs`
   (Node, solo biblioteca estándar):
   - Credenciales solo por variables de entorno; negativa clara si faltan;
     la clave nunca se imprime ni se registra.
   - `--simulacro` por defecto (no escribe nada); `--ejecutar` explícito.
   - Destino determinista `gyste-profile-images/semilla/<nombre>.<ext>`;
     comprobación previa de existencia y subida con `x-upsert: false`:
     sin duplicados ni sobrescrituras.
   - Enlace de `avatar_url` solo en perfiles `is_demo = true` con
     `avatar_url` vacío/nulo (doble barrera: comprobación previa + filtro
     `is_demo=eq.true` en el PATCH). Perfiles reales intocables.
   - Reintentos acotados (3 por archivo, espera creciente), continúa ante
     fallos parciales y los anota; genera `manifiesto_importacion.json`
     como base exacta del rollback.

4. **Pruebas REALES contra un DOBLE LOCAL de Supabase** (servidor HTTP en
   memoria que simula Storage y PostgREST; `node --test`):
   **6/6 pruebas superadas** —
   - mapeo correcto de los 100 perfiles (88 JPG + 12 PNG, cruce con
     `perfiles_foto.json` coherente);
   - sin variables de entorno → negativa clara, sin filtrar la clave;
   - simulacro → 0 objetos, 0 parches, 0 manifiesto (no escribe nada);
   - primera ejecución → 100 objetos subidos, 98 perfiles enlazados
     (los 2 casos trampa del doble —uno con avatar previo y uno marcado
     no-demo en la BD— quedaron intactos, como debe ser);
   - manifiesto → refleja exactamente lo hecho (100 subidas, 98 enlaces,
     2 saltados, 0 errores, sin destinos duplicados, sin la clave);
   - segunda ejecución → 0 subidas nuevas, 0 enlaces nuevos
     (idempotencia total, 100 objetos ya existentes).
   
   Etiqueta honesta: el doble local es un **entorno simulado**. Estas
   pruebas validan la lógica del script (mapeo, idempotencia,
   salvaguardas), no el comportamiento del Supabase de producción.

## Pendiente de ejecutar en producción (ChatGPT)

1. Extraer el ZIP en su entorno y ejecutar el procedimiento de
   `PROCEDIMIENTO_CHATGPT.md`: simulacro → ejecución real → verificación.
2. Verificación SQL: 100 perfiles `is_demo` con `avatar_url` no nulo;
   0 perfiles reales con URL `semilla/…`; apertura de 5 URLs de muestra.
3. Verificación en la app: perfiles con fotografía visibles en el muro
   de https://gyste2025.vercel.app/.
4. Confirmación de todo ello en la issue #15.

## Sin tocar

No se ha modificado `main`, no se ha desplegado nada, no se han activado
servicios de pago, no se ha ejecutado código del repositorio GYSTE y
ninguna credencial aparece en código, documentos ni comentarios.
