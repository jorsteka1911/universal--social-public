# r177 — Solicitudes de amistad (19/12/2026)

Petición del propietario: «le falta solicitud de amistad; la única opción es seguirla, y ella no es creadora de nada».
Autorizado: «Sí, hazlo así, sin tocar la base de datos».

## Cómo funciona (sin cambios en la base de datos)
- Una solicitud de amistad es un seguimiento (`gyste_follows`). Cuando las dos personas se siguen, son amigos
  (lo mismo que ya usaba «Mi Círculo»). No se borra ni se cambia ningún seguimiento existente.
- Botón en las personas (Explorar, búsqueda, sugerencias y perfil):
  «👋 Solicitud de amistad» → «⏳ Solicitud enviada»; quien la recibe ve «✅ Aceptar solicitud»; luego «🤝 Amigos».
- Cancelar una solicitud o dejar de ser amigos pide confirmación.
- Explorar muestra arriba «👋 Solicitudes de amistad» (quien te sigue y tú aún no). Inicio muestra arriba
  «👋 Tienes N solicitudes de amistad», que lleva a esa lista.
- Las páginas de creadores siguen con «Seguir».

## Pruebas
- `tests/friend-requests-browser.py` (360 y 390 px): aviso en Inicio y salto a la lista; aceptar; enviar y cancelar;
  pulsar «Amigos» y cancelar el diálogo no borra nada; el perfil muestra «Amigos»; botones dentro de la pantalla.

## No verificado
- Con cuentas reales en teléfonos reales.
- Quien recibe una solicitud no recibe notificación push (no existe aviso de seguimiento en la base de datos); la ve
  en Inicio y en Explorar.
- Resultados: unitarias 337/337; navegador 39/39; workflows regression, offline-privacy y pwa OK.
