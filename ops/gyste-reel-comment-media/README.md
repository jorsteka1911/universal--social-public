# Operación manual: adjuntos privados de Reels

No se aplica mediante Vercel o el despliegue web. Revisar la copia de seguridad y probar primero en un proyecto de QA sin activar facturación. En producción, aplicar únicamente por decisión explícita del responsable cuando pase la prueba con cuentas autorizadas.

1. Verificar `storage.allow_only_operation(text)`, `storage.objects.owner_id`, las políticas vigentes de `gyste_comments`/ `posts` y la cuota actual de Storage. No abrir el bucket al público.
2. Ejecutar SQL de esta carpeta y comprobar que el bucket sea privado y acepte máximo 4 MiB por archivo. El navegador limita a 4096 px por lado y 12 MP, rechaza SVG y comprueba la firma y las dimensiones.
3. Probar con dos cuentas permitidas y una sesión ajena/anon: cargar JPG/PNG/WebP/GIF; comentario sin texto, respuesta con adjunto, lectura dentro y fuera de Reels, recarga y recuperación; denegar uso anónimo, enlaces firmados, listados y pérdida de visibilidad del comentario o publicación. Verificar retirada de borrador.
4. Si se supera QA, publicar la revisión exacta y probar en Android. Sin migración, la web conserva los comentarios previos y no presenta el control de adjuntos.
5. Reversión sin pérdida: revertir primero el cambio web y, si se requiere cerrar el acceso, aplicar una política restrictiva adicional del bucket que deniegue todos los accesos de usuario. No borrar el bucket ni los adjuntos. Conservar los comentarios y la copia de seguridad.

La web solo realiza lecturas autenticadas y crea URLs temporales locales de memoria. Una persona legítimamente autorizada siempre podría guardar una copia privada o capturar la pantalla; la aplicación no genera enlaces compartibles y los rechaza en Storage.

El CHECK original que exige texto no se modifica. Cuando el comentario consiste únicamente en un adjunto, se guarda el marcador reservado `[Adjunto de GYSTE]`, permitido solo con una ruta de adjunto. La web nueva muestra el control accesible del adjunto; una versión anterior muestra el texto del marcador, no un comentario vacío.

La validación de firma y dimensiones es del cliente; Storage limita MIME/bytes, no sustituye un análisis de archivos en servidor. La cuota general y la limpieza administrativa de archivos abandonados son operaciones separadas. Un error confirmado de envío conserva un borrador para reintento; una desconexión prolongada puede dejar un archivo sin vincular y privado, que requiere limpieza autorizada posterior.
