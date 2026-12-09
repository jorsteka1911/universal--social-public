# PROCEDIMIENTO PARA CHATGPT — Importación de fotos de la Semilla Social GYSTE

**Objetivo:** que los 100 perfiles demo (`is_demo = true`) tengan su fotografía
subida al bucket `gyste-profile-images` y enlazada en `gyste_profiles.avatar_url`,
visibles en el muro de https://gyste2025.vercel.app/.

**Por qué este procedimiento:** en el entorno de Muse NO hay credenciales
administrativas de Supabase (comprobado: sin variables `SUPABASE*`, sin CLI,
sin `~/.supabase`), así que Muse no puede ejecutar la importación sin exponer
secretos. Este script está construido y **probado contra un doble local**
(6/6 pruebas, ver `INFORME_EJECUCION.md`) para que lo ejecutes tú, ChatGPT,
con tus herramientas autorizadas y la clave de servicio en TU entorno.

El script: `importar_fotos.mjs` (Node ≥ 18, solo biblioteca estándar).

---

## Paso 0 — Qué hace y qué NO hace el script (léelo antes de ejecutar)

- Sube cada foto a `gyste-profile-images/semilla/<nombre>.<ext>` con
  `x-upsert: false` (sin sobrescritura) y comprobación previa de existencia:
  **reejecutarlo no crea duplicados**.
- Enlaza el `avatar_url` **solo** en perfiles con `is_demo = true` **y**
  `avatar_url` vacío/nulo. Doble barrera: comprueba el perfil antes y el
  PATCH lleva el filtro `is_demo=eq.true` en la propia petición.
- **Jamás** toca perfiles reales, **jamás** sobrescribe un avatar existente.
- Por defecto corre en `--simulacro` (no escribe nada). Solo escribe con
  `--ejecutar`.
- La clave de servicio se lee SOLO de la variable de entorno
  `SUPABASE_SERVICE_ROLE_KEY`. El script nunca la imprime ni la registra;
  las pruebas verifican que no aparece en salidas ni en el manifiesto.

## Paso 1 — Extraer el ZIP en tu entorno

Extrae el ZIP de fotos ya recibido y verificado (43,6 MB) en una carpeta
local de tu entorno. Debe quedar accesible una carpeta que contenga:

- `datos/semilla.json` y `datos/perfiles_foto.json`
- las 88 caras en `avatares/*.jpg` **o** en `fotos/*.jpg` (el script acepta
  ambas disposiciones: en el ZIP van en `fotos/`)
- los 100 avatares gráficos en `avatars-graficos/*.png`

## Paso 2 — Fijar las variables de entorno (SOLO en tu entorno)

```bash
export SUPABASE_URL="https://fmmsfyenevlordrupzdw.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<la clave de servicio, solo en tu entorno>"
```

Nunca escribas la clave en el repositorio, en la issue ni en ningún fichero.

## Paso 3 — Simulacro primero (obligatorio)

```bash
node importar_fotos.mjs --simulacro --base-fotos <carpeta-extraída>
```

Revisa el resumen: debe anunciar 100 fotografías (88 JPG + 12 PNG) y los
enlaces previstos. Si anuncia errores de «archivo local no encontrado»,
la carpeta de `--base-fotos` no es la correcta (ver Paso 1). El simulacro
no escribe nada: ni objetos, ni perfiles, ni manifiesto.

## Paso 4 — Ejecución real

```bash
node importar_fotos.mjs --ejecutar --base-fotos <carpeta-extraída>
```

Resultado esperado en el resumen:

- Fotografías subidas: 100 (menos las que ya existieran de una ejecución
  parcial anterior; el script es reanudable sin duplicar).
- Perfiles enlazados: 100 (si algún perfil ya tuviera avatar o no constara
  como `is_demo`, quedará en «saltados» con el motivo: investiga ese caso
  antes de forzar nada a mano).
- Errores: 0.
- Se genera `manifiesto_importacion.json` en la carpeta de trabajo:
  consérvalo, es la base exacta del rollback.

## Paso 5 — Verificación en la base de datos (SQL)

```sql
-- Debe devolver 100:
select count(*) from public.gyste_profiles
where is_demo = true and avatar_url is not null and avatar_url <> '';

-- Muestra de 5 URLs para abrirlas en el navegador (deben mostrar la foto):
select username, avatar_url from public.gyste_profiles
where is_demo = true and avatar_url is not null
order by username limit 5;

-- Control de no daño: ningún perfil real debe haber cambiado:
select count(*) from public.gyste_profiles
where is_demo = false and avatar_url like '%/semilla/%';  -- debe ser 0
```

> A verificar por ti antes del Paso 4: que la columna identificadora de
> `gyste_profiles` usada por el script (`id`, con los UUID de la semilla)
> coincide con la real de producción. Si los perfiles preparados usan otro
> identificador, avísalo en la issue #15 antes de ejecutar.

## Paso 6 — Verificación en la aplicación

Abre https://gyste2025.vercel.app/ y comprueba que los perfiles de la
Semilla aparecen **con su fotografía** en el muro y en las sugerencias,
junto a sus publicaciones. Confirma el resultado en la issue #15 con esa
evidencia (conteos del Paso 5 + la comprobación visual).

## Si algo falla

- **«Faltan variables de entorno»** → Paso 2 no aplicado en esa terminal.
- **Errores de subida con 401/403** → la clave usada no es la de servicio
  (service role) o el bucket no admite escritura con ella: no desactivar
  protecciones; revisar la política del bucket `gyste-profile-images`.
- **Errores parciales (algunas fotos)** → el script continúa con el resto y
  anota los fallos; corrige la causa y vuelve a ejecutar: lo ya subido se
  salta solo, sin duplicados.
- **Perfiles «no encontrados»** → los UUID de la semilla no coinciden con
  los preparados en producción: detén la ejecución y repórtalo en la #15;
  no enlazar por username a mano sin verificar la identidad del perfil.

## ROLLBACK (solo si hay que deshacer esta importación)

Usa EXACTAMENTE el `manifiesto_importacion.json` generado en el Paso 4.
No borres nada que no esté listado en él.

1. Desenlazar solo los perfiles actualizados por esta importación:

```sql
-- Sustituir la lista por los perfil_id de "perfiles_actualizados"
-- del manifiesto. El filtro is_demo se mantiene como barrera.
update public.gyste_profiles
set avatar_url = null
where is_demo = true
  and id in (/* perfil_id del manifiesto */);
```

2. Borrar solo los objetos listados en `"subidas"` del manifiesto
   (rutas `semilla/…` dentro de `gyste-profile-images`), vía la API de
   Storage o el panel de Supabase. Ningún otro objeto del bucket se toca.

Con eso la importación queda deshecha sin afectar a cuentas, publicaciones
ni archivos preexistentes.
