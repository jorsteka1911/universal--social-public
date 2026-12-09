# GYSTE — Persistencia de Reels: instrucciones para ChatGPT

Fecha: 2026-12-09. Base: `main` r87 (commit `3a739d9`).
Prioridad de Jorge: que el segundo Reel no borre el primero.

Archivos de este paquete:
- `PROTOCOLO_DIAGNOSTICO.md` — investigación del síntoma en Supabase.
- `gyste-reels-upload-queue-v01.mjs` — cola robusta de subida (nuevo módulo).
- `tests/reels-upload-queue.test.mjs` — pruebas del módulo (16 pruebas, estilo
  node:test del repo; se ejecutan sin el repositorio, con almacenamiento simulado).

## 1. Primero el diagnóstico, después el módulo

**No apliques el módulo antes de hacer el diagnóstico.** El módulo endurece
la publicación, pero la causa concreta del síntoma solo se conoce con la
evidencia del protocolo.

1. Sigue `PROTOCOLO_DIAGNOSTICO.md` pasos 0, 1 y 2 con dos cuentas
   (A publica, B solo mira). Rellena la tabla de registro.
2. Anota en qué fila de la tabla de interpretación (§7 del protocolo) encaja
   lo observado y compártela en la incidencia #15.
3. **Ajuste obligatorio:** el paso 4.2 del protocolo muestra la fila completa
   del Reel 1. Anota el nombre real de la columna que guarda el vídeo
   (ruta o URL). El módulo usa `media_path` por defecto; si el nombre real
   es otro, hay que pasarlo con `rowMapper` al crear la cola (paso 2.3).

## 2. Aplicar el módulo

1. Copiar `gyste-reels-upload-queue-v01.mjs` junto a los demás módulos `.mjs`
   del repositorio (misma carpeta que `gyste-calls-v02.mjs` o la que use el
   proyecto para sus módulos).
2. Copiar `tests/reels-upload-queue.test.mjs` a `tests/` del repositorio.
3. Cablear la cola en el flujo de publicación de Reels, en el punto donde hoy
   se sube el vídeo y se inserta la fila en `posts`:

```js
import { createReelUploadQueue, createSupabaseAdapters } from './gyste-reels-upload-queue-v01.mjs';

// Una sola vez al arrancar la app (supabase es el cliente ya inicializado,
// '<bucket>' es el bucket público identificado en el protocolo, paso 0).
const { storage, db } = createSupabaseAdapters(supabase, '<bucket>');

// En el flujo de publicación (sustituye la subida directa + el insert):
const queue = createReelUploadQueue({
  storage,
  db,
  outbox, // La bandeja de IndexedDB de «Archivos pendientes», adaptada a
          // { load, save, remove }. Si no se adapta, usar
          // createLocalStorageOutbox() del propio módulo.
  userId: uid,
  // OBLIGATORIO si la columna del vídeo no se llama `media_path`:
  rowMapper: ({ postId, userId, path, caption, extra }) => ({
    id: postId,
    user_id: userId,
    video_url: path, // <-- nombre real de la columna (ver paso 1.3)
    caption: caption || '',
    ...extra,
  }),
});

const r = await queue.publish({ file: videoFile, caption });
if (!r.ok) {
  // Mostrar el error y dejar el intento en «Archivos pendientes»:
  // NO borrar nada, NO reintentar en bucle. El usuario lo reanuda con
  // queue.resumePending({ resolveFile: (entry) => archivoLocal(entry) }).
}
```

**Qué cambia y qué NO cambia:**
- Cambia: la subida y la inserción pasan por la cola. La fila de `posts`
  solo se inserta después de verificar que el objeto existe en Storage.
- No cambia: el reproductor, los botones ±10 s (r90), la descarga propia,
  la compresión, el diseño ni las políticas RLS. No se toca `main` salvo
  para este cableado. No se borra ninguna publicación ni ningún archivo.

4. Ejecutar las pruebas y añadir el paso de CI:

```bash
node --test tests/reels-upload-queue.test.mjs
node --test tests/
```

En `.github/workflows/gyste-regression.yml`:

```yaml
      - name: Verify Reels upload queue
        run: node --test tests/reels-upload-queue.test.mjs
```

5. Commit propio, por ejemplo:
   `Harden Reels upload: verified insert, idempotent publish, resumable queue`.

## 3. Despliegue

1. Subir el commit a `main` y dejar que Vercel despliegue producción.
2. Confirmar la versión (meta `gyste-build` o Ayuda → «Comprobar versión
   publicada») y anotarla en la incidencia #15.

## 4. Verificación en vivo (dos cuentas, Android y Chrome)

Repetir el protocolo de diagnóstico con la nueva versión:

1. Cuenta A publica el Reel 1 y luego el Reel 2. Deben existir **dos filas**
   en `posts` y **dos objetos** en Storage, y los dos Reels deben verse con
   la cuenta A («Mis Reels») y con la cuenta B («Todos»).
2. Publicar dos veces seguidas el mismo vídeo: debe quedar **una sola**
   publicación (idempotencia), no dos ni cero.
3. Cerrar la app a mitad de la segunda subida: el Reel 1 no debe
   desaparecer y el Reel 2 debe quedar en «Archivos pendientes». Al
   reanudarlo, debe publicarse sin duplicar.
4. Con conexión lenta: lo mismo que en el punto 3.
5. Registrar fecha, cuentas, versión y el resultado de cada paso en la
   incidencia #15. No borrar ninguna publicación durante la prueba.

**Criterio de aceptación:** los 4 puntos anteriores pasan y la evidencia del
diagnóstico (§7 del protocolo) ya no se reproduce. Si alguno falla, anotar
qué fila de la tabla de interpretación encaja y corregirlo con esa evidencia;
no declarar terminado el trabajo.

## 5. Fuera de alcance

- No fusionar la rama experimental de llamadas ni tocar la autenticación.
- No cambiar el diseño del reproductor ni activar autoplay.
- No activar servicios de pago. No borrar cuentas, publicaciones ni archivos.
