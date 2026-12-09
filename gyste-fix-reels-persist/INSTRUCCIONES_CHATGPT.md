# GYSTE — Persistencia de Reels: instrucciones para ChatGPT

Fecha: 2026-12-09 (v1.1). Base: `main` r87 (commit `3a739d9`).
Prioridad de Jorge: que el segundo Reel no borre el primero.

Archivos de este paquete:
- `PROTOCOLO_DIAGNOSTICO.md` — investigación del síntoma en Supabase.
- `gyste-reels-upload-queue-v01.mjs` — cola robusta de subida (nuevo módulo, v1.1).
- `tests/reels-upload-queue.test.mjs` — pruebas del módulo (18 pruebas, estilo
  node:test del repo; se ejecutan sin el repositorio, con almacenamiento simulado).

## 1. Primero el diagnóstico, después el módulo

**No apliques el módulo antes de hacer el diagnóstico.** El módulo endurece
la publicación, pero la causa concreta del síntoma solo se conoce con la
evidencia del protocolo.

1. Sigue `PROTOCOLO_DIAGNOSTICO.md` pasos 0, 1 y 2 con dos cuentas
   (A publica, B solo mira). Rellena la tabla de registro.
2. Anota en qué fila de la tabla de interpretación (§7 del protocolo) encaja
   lo observado y compártela en la incidencia #15.

**Esquema verificado (v1.1):** las columnas de `posts` son id, content,
user_id, likes, created_at, media_url, media_type, media_path, repost_of,
audience. **NO existe columna `caption`.** Buckets: gyste-media (público)
y gyste-private-media (privado); la audiencia decide el bucket y el
privado usa URL firmada de 300 s. El módulo v1.1 ya usa este esquema por
defecto; no hay que ajustar el rowMapper salvo que el esquema real difiera
de lo verificado (entonces, anotarlo en la #15).

## 2. Aplicar el módulo

1. Copiar `gyste-reels-upload-queue-v01.mjs` junto a los demás módulos `.mjs`
   del repositorio (misma carpeta que `gyste-calls-v02.mjs` o la que use el
   proyecto para sus módulos).
2. Copiar `tests/reels-upload-queue.test.mjs` a `tests/` del repositorio.
3. Cablear la cola en el flujo de publicación de Reels, en el punto donde hoy
   se sube el vídeo y se inserta la fila en `posts`:

```js
import { createReelUploadQueue, createSupabaseAdapters } from './gyste-reels-upload-queue-v01.mjs';

// Una sola vez al arrancar la app (supabase es el cliente ya inicializado).
// Los buckets son los reales de GYSTE: gyste-media (público) y
// gyste-private-media (privado); la audiencia decide cuál se usa.
const { storage, db } = createSupabaseAdapters(supabase);

// En el flujo de publicación (sustituye la subida directa + el insert):
const queue = createReelUploadQueue({
  storage,
  db,
  outbox, // LA BANDEJA EXISTENTE de la app («Archivos pendientes»,
          // IndexedDB: pendingGet / pendingRemove / pendingLock),
          // adaptada a { load, save, remove }. NO crear una segunda
          // bandeja: createLocalStorageOutbox() es solo para pruebas.
  userId: uid,
  // El rowMapper por defecto ya usa las columnas reales (content,
  // audience, media_path, media_url, media_type). Solo sobrescribirlo
  // si el esquema real difiere de lo verificado (anotarlo en la #15).
});

const r = await queue.publish({ file: videoFile, content: text, audience });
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
