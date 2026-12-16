# Dirección de producto de GYSTE

**Promesa de producto:** ponerse al día, compartir y mantener el contacto incluso cuando la conexión flaquea. Una red visual y ligera; no una copia de marcas ajenas. El producto no añadirá pantallas nuevas solo para alcanzar una lista de funciones.

**Base:** [r122 en producción](https://gyste2025.vercel.app/), `e560cfb`. [Smart Connection #19](https://github.com/jorsteka1911/universal--social-public/pull/19) está en preview; [preferencia de Inicio #20](https://github.com/jorsteka1911/universal--social-public/pull/20) sigue en revisión. La presencia de código no demuestra funcionamiento con cuentas reales.

## Qué adaptar, con identidad propia

| Referencia oficial | Idea útil | Decisión GYSTE |
|---|---|---|
| [Facebook: Friends](https://about.fb.com/news/2025/03/bringing-magic-of-friends-back-to-facebook/) y [comunidades, eventos y descubrimiento](https://about.fb.com/news/2024/10/facebook-local-tab-messenger-communities-ai/) | Personas y comunidades antes que ruido | Sugerencias solo por señales autorizadas, bloqueo y opción de ocultar; publicar texto, foto y vídeo. Un botón de reacción compacto, reacciones independientes por foto y lista de quién reaccionó si puede ver ese contenido. Grupos y encuestas antes de eventos. |
| [Instagram: Feed, Stories, Explore y Reels](https://about.fb.com/news/2026/12/introducing-reeltalk-jimmy-rees-asks-what-shapes-your-instagram-algorithms/) | Formatos diferentes con controles claros | Historias arriba; perfiles y carruseles rápidos; Reels verticales dentro de Explorar. Destacadas y edición después de validar cargas y privacidad. |
| [TikTok: recomendaciones For You](https://newsroom.tiktok.com/how-tiktok-recommends-videos-for-you?lang=en) | Descubrir por interés y no solo por popularidad previa | Smart Feed con «No me interesa» y control de temas. Creator Boost da una oportunidad limitada a publicaciones públicas elegibles de creadores nuevos, sin reacciones, usuarios ni seguidores simulados. Subtítulos editables y reproducción que no obligue a gastar datos. |
| [X: Para ti y Siguiendo](https://help.x.com/en/using-x/x-timeline) y [tendencias](https://help.x.com/en/rules-and-policies/recommendations) | Seguir personas y descubrir conversaciones por separado | Mantener ambos feeds y recordar la elección por cuenta. Buscar por nombre y tema; luego hilos, cita con comentario y tendencias solo cuando haya actividad auténtica y moderación. |
| [WhatsApp: llamadas](https://blog.whatsapp.com/better-calling-across-desktop-and-mobile) y [notas de voz](https://blog.whatsapp.com/voice-messages-just-got-more-private) | Mensajes, voz y llamadas comprensibles | Priorizar voz sobre vídeo y recuperar conexión. No prometer sonido con pantalla bloqueada, última vez visible ni el mismo cifrado de otro servicio sin pruebas y garantías propias. Presencia y última vez solo optativas, con controles de audiencia. |

## Etapas y condición de salida

### 0. Estabilidad y privacidad, antes de añadir superficie

- **Cuentas:** dos cuentas de prueba; registro, entrada, recuperación con correo realmente recibido, enlace caducado comprensible y vuelta a la misma cuenta. Verificar los dominios públicos sin cambiar los datos de nadie.
- **Autorización:** medir con perfiles de prueba, no con cuentas reales. Usuarios sin rol no ven administración, estadísticas privadas, mensajes ni contenido ajeno fuera de audiencia. Bloqueo y denuncia por ambos lados; cambios de sesión no arrastran datos del perfil anterior. El panel del fundador usa una autorización del servidor, no una ocultación visual. No presumir que las políticas (RLS) desplegadas coinciden con el SQL del repositorio.
- **Comunicación:** texto y voz, llamada 1:1, colgar desde chat o panel, cambio de cámara, corte y reconexión. Medir audio recibido, pérdidas, fotogramas y tiempo de recuperación. Separar pruebas con paquetes limitados, prueba de teléfono al pasar de Wi-Fi a datos, entrega/timbre en segundo plano y España–Cuba. Smart Connection adapta el vídeo sin apagar el micrófono. No contratar TURN ni ampliar garantías de Android sin evidencia.
- **Contenido existente:** dos identidades de prueba, crear/ver/recargar álbum, reacción individual por foto, lista visible bajo la audiencia correcta, eliminación de la reacción propia y repost sin filtrar contenido privado. Comprobar publicación, historias/encuestas, carga de Reels y reintentos sin duplicados. No hacer cambios destructivos en usuarios o datos.
- **Semillas:** no poblar el producto con personas, likes o seguidores ficticios. El contenido de lanzamiento sale de cuentas editoriales identificadas o creadores reales. Si quedan muestras de demostración, se auditan aparte; no cuentan como actividad real ni se eliminan cuentas sin autorización.

### 1. Beta visual y ligera

- Barra: **Inicio · Explorar · Crear · Mensajes · Perfil**. r122 todavía usa Reels en la segunda posición; al moverlo a Explorar, conservar un acceso directo visible y los enlaces existentes. Verificar 320/390 px, teclado, lector de pantalla, gestos y zonas táctiles accesibles, sin iconos visualmente desproporcionados.
- Un control de reacción discreto; carrusel vertical u horizontal según superficie sin arrastrar la reacción a otra foto. Historias arriba, Reels verticales y perfiles compactos. Evitar rediseñar a la vez publicación, llamadas y navegación.
- **Modo Linterna:** extender el Modo ligero que ya existe, no otro modo paralelo. Ahorro manual, sin precargar vídeo, miniaturas ligeras y carga explícita. Comparar solicitudes y bytes descargados en el mismo feed antes/después más tiempo hasta contenido utilizable. Publicar métricas medidas, no porcentajes prometidos.

### 2. Descubrimiento sano y comunidades

- **Smart Feed:** Para ti, Siguiendo cronológico y controles visibles. Primero sin usar mensajes privados, directorio de contactos ni datos sensibles; prueba de que «No me interesa» se respeta y se puede revertir.
- **Creator Boost:** muestra acotada y auditable de contenido público original elegible, con límites por creador, moderación y «por qué lo veo». Medir impresiones reales por cohorte y denuncias; no inferir que un creador es falso por tener pocos seguidores.
- Búsqueda rápida, hilos y cita con comentario; comunidades, encuestas y eventos después de activar moderación verificable. Estadísticas del fundador: agregadas y honestas, distinguiendo cuenta activa, evento y métrica; no vender presencia en tiempo real antes de construirla de forma voluntaria.

### 3. Creación y asistencia

- **Studio:** guion, subtítulos editables y exportación reproducible donde haya tecnología viable. No llamar «vídeo creado» a texto o storyboard. Edición y destacadas por etapas.
- **GYSTE AI / JORDAYKAT:** primer piloto optativo sobre texto que la persona elija, con revisión antes de publicar. Sin leer chats privados, sin publicar por el usuario y sin depender de un servicio de pago. Solo después de comprobar el motor y sus límites. Traducción si hay una opción viable sin cargos nuevos. Accesibilidad desde la beta: etiquetas, contraste, foco, subtítulos y lectura en voz alta donde funcione.

## Control de cada entrega

Una rama por cambio, base exacta, regresión antes y después, datos ficticios en las pruebas, PR enlazado, revisión y preview. En producción, comprobar que el dominio sirve el código del commit y, si es posible, repetir el caso en la aplicación. Registrar el mecanismo para revertir. No activar pagos ni publicar cambios de riesgo para «dar por terminada» una etapa. La evidencia va en el PR y el resultado en la mesa compartida de GitHub.
