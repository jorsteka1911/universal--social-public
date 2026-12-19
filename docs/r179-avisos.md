# r179 · Avisos de red social completos (19/12/2026)

## Base de datos (aplicado en Supabase, autorizado por el fundador)
1. **SQL v2 de avisos** (`supabase/migrations/20261219190000_gyste_avisos_red_social.sql`, reversión en `supabase/rollback/`):
   copia de seguridad `gyste_backup_20261219_avisos` (226 avisos = 226 copiados), nuevos tipos `friend`, `mention`, `post`,
   solicitudes y amistades aceptadas, menciones @ (máx. 5, ni a uno mismo ni a bloqueados), «publicó algo nuevo»
   (solo amistades mutuas, máx. 1 aviso cada 12 h por persona, máx. 50 destinatarios). Un fallo de aviso nunca impide publicar.
2. **Preferencias por persona (opción B)** (`supabase/migrations/20261219193000_gyste_preferencias_avisos.sql`):
   tabla nueva `gyste_notice_prefs` con RLS (cada persona solo lee/crea/cambia su fila; sin borrar; anónimos sin acceso).
   Filtro antes de crear el aviso: lo desactivado no aparece ni en la lista ni en el teléfono. **Mensajes y llamadas nunca se filtran.**
   Comprobado: 226 avisos antes y después, 2 políticas de avisos sin cambios, asesor de seguridad sin avisos nuevos.

## App
- Icono por tipo de aviso (👋 🤝 @ 📝 💬 ❤️ ✉️ 📞).
- Botón **«Ver publicación»** en menciones, publicaciones, comentarios y reacciones: abre esa publicación (respeta la privacidad) y marca el aviso leído.
- Solicitudes: botón «Ver perfil y responder».
- Aviso emergente dentro de la app: «Ver publicación» cuando corresponde.
- **«Qué avisos quiero recibir»** en Notificaciones (5 casillas, se guarda solo; si falla, la casilla vuelve atrás).
- **Menciones @**: al escribir `@` en una publicación o comentario salen hasta 5 personas que sigues o te siguen; al tocar se escribe `@usuario `.

## Pruebas
- Unitarias: 340/340 (nueva `tests/gyste-menciones.test.mjs`).
- Navegador: 40/40 (nueva `tests/avisos-r179-browser.py`, 360 y 390 px, incluye 2 pruebas de romper).
- Base de datos local (PostgreSQL 16): RLS de preferencias, filtro, llamadas/mensajes siempre llegan, reversión.

## No verificado todavía
- Avisos reales en el teléfono con la app abierta, cerrada y bloqueado (lo tiene que probar el fundador).
- En el teléfono, tocar un aviso de mención/publicación abre la lista de avisos (un toque más hasta «Ver publicación»); abrir directo la publicación necesita cambiar la función `gyste-push-v2`.
- En Cuba los avisos de Google no llegan con la app cerrada (sin cambio).
