# GYSTE y JORDAYKAT como servicios independientes

- Catálogo GYSTE: `/proyectos.html#jordaykat` → `/jordaykat.html`.
- JORDAYKAT independiente: `https://jordaykat-memory-lab.vercel.app/`.
- El Estudio local (`/jordaykat-studio.html`) sigue creando escenas y subtítulos sin red ni generación por IA. La aplicación social principal no requiere cambios ni la disponibilidad de JORDAYKAT.

## Activación y reversión del panel

La página GYSTE conserva siempre el enlace independiente y los enlaces de vuelta. No consulta el servidor de JORDAYKAT en segundo plano. Lee solo la configuración del mismo GYSTE, sin credenciales ni redirecciones, con un límite de espera de 2,5 s. Para abrir el panel se requiere el valor explícito de activación y un toque adicional; si la comprobación falla o el asistente no carga, las demás funciones no se bloquean.

**El panel solo se puede habilitar en una vista previa:** exige `VERCEL_ENV=preview` y `GYSTE_JORDAYKAT_EMBED=1` en el servidor. Esta versión no puede incrustar el asistente en producción, aunque el interruptor esté activado, ni cuando falte la variable del entorno. Cualquier futura publicación requiere un cambio revisado del control. Antes de probarlo en una vista previa protegida y decidir su publicación:

1. Verificar el entorno de JORDAYKAT con memoria persistente y una copia de seguridad con restauración probada. No sustituir la aplicación pública ni sus datos temporales por una base vacía.
2. En la aplicación JORDAYKAT, limitar con una cabecera HTTP `Content-Security-Policy: frame-ancestors` a los orígenes GYSTE exactos autorizados que realmente necesiten incrustarla, no a comodines. Probar también el acceso directo. Los navegadores pueden aislar el almacenamiento y requerir otra sesión que en la pestaña independiente.
3. Probar el panel real con cuentas sintéticas, incluyendo cierre de sesión, recarga, bloqueo de almacenamiento de terceros y caída de JORDAYKAT. Ambos productos deben poder abrirse por separado. Desactivar retirando el interruptor y volviendo a desplegar la configuración de GYSTE; esto no modifica el backend de JORDAYKAT.

No existe inicio de sesión único: el frame vive en el **origen JORDAYKAT**, la cuenta se introduce allí, y el documento GYSTE no lee el contenido ni intercambia mensajes, tokens, contraseñas, publicaciones o conversaciones. El frame tiene sandbox sin permiso de navegación superior, ventanas emergentes o acceso a almacenamiento no particionado; también niega cámara, micrófono, geolocalización y pagos. No se activa facturación.

## Verificación local

`node --test tests/*.test.mjs tests/*.test.cjs` prueba también que el interruptor no habilita los otros servicios de creación ni facturación.

`CHROMIUM_BIN=/ruta/chromium node tests/browser/jordaykat-integration.cjs` con Playwright disponible verifica catálogo, panel y Estudio. Ejecuta a 320/390 px: caída y demora del estado, señal de disponibilidad inválida, interruptor activo en producción o sin entorno, y simulación de caída del asistente dentro del marco. Comprueba que no hay conexión al asistente antes del toque, que no se envía la sesión sintética GYSTE y que la caída no bloquea la navegación. El origen externo se intercepta en el navegador; no se usa un usuario, sistema de pagos ni backend real.
