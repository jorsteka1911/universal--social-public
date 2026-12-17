# Prioridad de Web Push para llamadas GYSTE

Este cambio modifica únicamente el aviso Web Push de una invitación de llamada válida, pendiente en la última lectura y no caducada. No configura FCM ni modifica las llamadas, la interfaz, el esquema SQL o la configuración de autenticación. La urgencia es una señal al proveedor, no una confirmación de entrega ni un permiso para sonar en Android; véase [RFC 8030 §5.3](https://www.rfc-editor.org/rfc/rfc8030.html#section-5.3).

## Base y archivo candidato

La función `gyste-push-v2` no estaba versionada en `main` cuando se preparó este parche. Se obtuvo la versión activa 2 desde Supabase. Los archivos completos se conservan en copia restringida, no en GitHub. Hashes SHA-256 de los bytes UTF-8:

```text
index.ts 3317bbc755f464333163801f1000d2718c211fe3e5b3f98c61bb12e9956de6cd
candidate-index.ts 7b5ca437845e5e2d8015379355e4126d31708ca4888fe5f488a8979b94d4da26
validators.ts 12f5895231bc18cfcadeff96af878c1eb54c6f3b5c27f8d2ed1b944781d35351
deno.json 72b18fb7dc35d7cf1d0f4981c04ddd8750234bdf26f1a45c3cae5f45b719397e
```

Con Node 24, aplicar únicamente sobre la copia comprobada y escribir en un destino nuevo (el script no reemplaza archivos):

```sh
node ops/gyste-push-call-urgency.mjs BACKUP/index.ts NEW/index.ts
GYSTE_PUSH_INDEX="$PWD/BACKUP/index.ts" node --test ops/gyste-push-call-urgency.verify.mjs
```

Para comprobar también la cabecera real localmente, instalar `web-push@3.6.7` con `--ignore-scripts` en un directorio temporal, y pasar su ruta absoluta `.../node_modules/web-push` en `GYSTE_WEB_PUSH_PACKAGE` en la misma ejecución. El caso usa `generateRequestDetails` con claves efímeras y `example.invalid`; no se conecta a ningún proveedor. El resto usa reloj y proveedor simulados. Las pruebas requieren la copia restringida; no se añade un trabajo CI con acceso a ella.

## Antes y después del despliegue

1. Confirmar que la revisión activa y los tres archivos coinciden con la copia; si cambió uno, detenerse, no sobreescribirlo. Confirmar modo JWT, punto de entrada, mapa de importación y otros parámetros; conservarlos exactamente. Ningún cambio en secretos.
2. Probar el candidato antes de publicar; usar `validators.ts` y `deno.json` originales. No incluir cambios de esquema ni despliegue web. Solo un operador autorizado puede publicar y conservar la copia verificada de los tres archivos para revertir.
3. Volver a descargar la función activa y comparar exactamente los hashes: el candidato solo altera `index.ts`. Un chequeo HTTP sin usuarios no acredita llegada, timbre ni voz.
4. Si hay dispositivos y cuentas de prueba autorizadas, separar el POST, la aceptación del proveedor, la confirmación del Service Worker, el aviso visible/sonoro y la conexión bidireccional; usar el mismo intento con la aplicación abierta y luego bloqueada como casos distintos. No emitir identificadores o credenciales de los teléfonos. Si procede revertir, publicar los tres archivos de la copia con los mismos parámetros y verificar los hashes originales.
