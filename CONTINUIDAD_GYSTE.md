# GYSTE — continuidad del proyecto

Actualización: 25 de noviembre de 2026.
Aplicación web: https://gyste2025.vercel.app
Repositorio: jorsteka1911/universal--social-public
Archivo principal: index.html. Despliegue mediante Vercel; datos mediante Supabase.

## Propósito
Red social que reúne comunidad, aprendizaje, creatividad, cultura, entretenimiento y comercio. Mantener acceso básico gratuito y estudiar monetización sostenible cuando haya usuarios activos. Evitar gastos adicionales hasta contar con ingresos.

## Estado técnico
Última revisión publicada confirmada: commit d68eeeea2df417dd08e1e25103fc7ac700af6bf7. La siguiente revisión añade controles de eliminación y tratamiento de fallos de limpieza de medios. Las comprobaciones aisladas no sustituyen una prueba real en Android.

Implementado en código: registro, sesión persistente, recuperación de contraseña, feed, fotos y vídeos, reacciones, comentarios, seguimiento, guardados, republicaciones, envío de publicaciones públicas, privacidad de audiencia, bloqueo, denuncias, mensajes privados con archivos y voz, historias temporales, academia audiovisual con un solo reproductor activo, rutas de aprendizaje, espacios, historia documental, Frutinovelas, directorio comercial moderado, fondos locales personalizados y manifiesto web instalable.
Implementación no equivale a prueba integral. No afirmar seguridad absoluta, cifrado de extremo a extremo, instalación Android comprobada ni aprobación de Google Play.

## Prioridades de lanzamiento
1. Verificar sesión, registro y recuperación en Android; realizar pruebas entre dos cuentas autorizadas.
2. Probar RLS, bloqueos, audiencias privadas, acceso a archivos y caducidad de historias. Automatizar limpieza de archivos caducados.
3. Confirmar la identidad de la cuenta propietaria antes de asignar moderador; probar denuncias, ocultación y restauración. Los archivos públicos antiguos pueden seguir accesibles por URL directa.
4. Reforzar seguridad de adolescentes, controles de contacto, privacidad de imágenes y etiquetas. No promocionar entre menores hasta completar controles y revisión de seguridad.
5. Completar eliminación de cuenta, normas, privacidad, licencias de contenidos y requisitos legales.
6. Validar vídeos educativos y ampliar contenidos sin copiar obras ajenas.
7. Probar instalación web; preparar paquete Android firmado y verificar requisitos vigentes de Google Play.
8. Estudiar publicidad contextual, suscripciones opcionales y promoción comercial. No hay pagos activos ni garantía de ingresos.

## Cómo retomar
Abrir este repositorio con la misma cuenta de GitHub desde cualquier dispositivo. Revisar el historial de commits, descargar una copia y comprobar despliegues en Vercel. Acceder al proyecto correspondiente en Supabase con la cuenta autorizada. No guardar contraseñas, secretos, datos de usuarios ni conversaciones privadas en este repositorio público. Mantener copias de seguridad privadas de la base de datos y archivos conforme a sus permisos. Esta nota es un resumen técnico y no sustituye esas copias.

## Método
Modificar de forma incremental, conservar funciones existentes, validar sintaxis, comprobar despliegue, probar en navegador y documentar limitaciones. No introducir gastos sin autorización.

## Avances recientes y criterios de salida de beta
- Incorporados: estudio creativo con edición local de vídeos, música y voz; catálogo público de proyectos; promociones comerciales orientativas sin cobros; ayuda para instalación antes de iniciar sesión; filtros de perfil y vídeos; notificaciones con lectura manual; defensas contra solicitudes duplicadas y respuestas tardías; optimizaciones de consultas en paralelo.
- Despliegue confirmado para la revisión de notificaciones. Rendimiento real en Android todavía sin medir. El acceso firmado y las políticas de privacidad necesitan pruebas entre cuentas.
- Antes de abrir el lanzamiento público: comprobar registro, recuperación y sesión; publicación privada de texto, foto y vídeo; reacciones, comentarios y guardados; envío de voz y archivos entre dos cuentas autorizadas; bloqueo y denuncias; eliminación de publicación y sus archivos; moderador autorizado; eliminación de cuenta; privacidad definitiva y revisión de licencias. Registrar resultado real y evidencia sin datos personales.
- Sin cobros activos. Las aplicaciones independientes tendrán condiciones y costes propios; el lector de documentos original sigue pendiente de recuperación. JORDAYKAT CODE AI está en su propia rama de desarrollo. No presentar productos en preparación como disponibles en Google Play.


## Estado al 23-12-2026 (build r230)
Publicado y con las comprobaciones de GitHub superadas:
- r224 Videollamada: iconos a la derecha (añadir persona, girar cámara, filtros, ventana pequeña que se arrastra) y mi imagen en grande. Código: `gyste-call-tools-v01.mjs`.
- r225 «Personas que sigues», con el botón de llamar, encima de las historias en Inicio.
- r226 El vídeo ya no se apaga en redes lentas: el nivel más bajo mantiene vídeo mínimo y la recuperación admite 200-400 ms de retraso. Aviso si la imagen recibida se para. Código: `gyste-smart-connection-v01.mjs`.
- r227 Cartel de actualizar: descarga la versión nueva antes de cambiar, reintenta a los 30 s y no sale durante una llamada.
- r228 Deportes en vivo con enlaces de YouTube. Código: `gyste-deportes-v01.mjs`.
- r229 y r230 Empleo, trámites, ayudas y cursos por país. Código: `gyste-empleo-v01.mjs`. Revisión de enlaces cada lunes: `tools/revisar-enlaces-oficiales.mjs`.

Falta probar con personas reales (solo hay pruebas automáticas o simuladas):
1. Videollamada de 5 minutos con las dos personas en r226 o posterior. La llamada anterior conectó, pero la imagen se congeló y la voz siguió.
2. Cartel de actualizar nuevo en un teléfono con mala conexión.
3. Un directo real de YouTube dentro de GYSTE.
4. Los enlaces que la revisión marca «sin confirmar», sobre todo Soberanía desde Cuba.
5. Llamada de tres personas.

Criterios: no llenar Inicio con botones o publicaciones nuevas; solo fuentes oficiales comprobadas; la red es para mayores de 18; subir el número de `version.json` y el de `index.html` a la vez en cada versión, o el cartel de actualizar no saldrá.

## 24-12-2026: avisos y dirección oficial
«No se pudo activar: Failed to fetch» aparecía al entrar por `gyste-app-gyste.vercel.app` (dirección interna de Vercel): `gyste-push-v2` y `api/turn.js` solo admiten `gyste2025.vercel.app` y `gyste-app.vercel.app`. `vercel.json` lleva ahora esa entrada a `gyste2025.vercel.app`, con redirección temporal. Las direcciones de prueba con código (`gyste-xxxx-gyste`) siguen sin poder activar avisos: es lo esperado.
