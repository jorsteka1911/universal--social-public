# Aportación externa: apertura del registro GYSTE — 2026-12-02
Estado: pendiente de validación; no autorización implícita para abrir beta.
La IA externa propone desactivar confirmación email, comprobar registro, evitar pausa por inactividad y revisar logs. No ha inspeccionado configuración ni código autenticado.
## Acciones de revisión
1. Inspeccionar restricciones de invitación, edad, frontend, backend, triggers y configuración Auth. Distinguir texto informativo de bloqueo efectivo.
2. Verificar configuración de confirmación, SMTP, límites y errores reales de Auth en Supabase. Los límites citados requieren comprobación oficial. Logs de Vercel pueden no contener peticiones directas a Supabase.
3. Preferir verificación de propiedad del correo y SMTP autorizado; no desactivar confirmación sin autorización explícita y evaluación de suplantación, recuperación de cuentas, abuso y privacidad.
4. Validar registro con cuenta de prueba autorizada, confirmación, perfil, sesión, feed y recuperación. No pedir al propietario repetir pruebas innecesarias.
5. Revisar estado del proyecto y política de inactividad; no instalar pings artificiales sin verificar condiciones del servicio.
6. Antes de apertura pública, revisar edad, moderación, RLS, Storage, denuncias y condiciones de servicio.
No se cambia producción, Auth ni base de datos. Relacionado con docs/REGISTRO-APORTACIONES-IA-2026-12-02.md.
