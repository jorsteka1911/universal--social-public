# r223 · GYSTE Eclipse, el mensajero suelto (23/12/2026)
Pedido de Jorge: un Messenger dentro de la red y también aparte.
- **Antes**: `/?app=eclipse` tenía icono propio, pero al abrirse era GYSTE entero.
- **Ahora**: en Eclipse solo hay Chats, Personas, Avisos y Perfil; los chats van primero y tocar a una persona abre la conversación. Misma cuenta, mismos mensajes y llamadas. GYSTE no cambia.
- **Página para compartir e instalar**: `/eclipse.html` (botón «Instalar» cuando el navegador lo permite, e instrucciones). Dice que los mensajes no tienen cifrado de extremo a extremo.
- Sin cambios en la base de datos.
- **Límites**: aún hace falta cuenta de GYSTE (18+). Los avisos con la app cerrada pueden abrir GYSTE en vez de Eclipse. No está en Google Play (25 $, sin autorizar). Instalación sin probar en un teléfono real, sobre todo si GYSTE ya está instalada.
- **Aviso diario de noticias: aplazado** a propósito: exige una tarea diaria nueva en la base de datos y hoy solo 3 cuentas tienen avisos.
- Pruebas: `node --test` 482/482, `tests/eclipse-app-browser.py` (320/390/1280).
