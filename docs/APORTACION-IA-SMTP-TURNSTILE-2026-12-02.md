# Aportación externa: SMTP y Turnstile — 2026-12-02
Fuente: tercer informe de registro aportado por el propietario. Propuestas no verificadas en GYSTE.
- Comparar Brevo, Resend, SendGrid: cuotas y condiciones actuales, dominio/remitente autorizado, SPF/DKIM/DMARC, SMTP y entrega real. No asumir control DNS sobre vercel.app ni crear cuentas sin autorización.
- Diagnosticar Auth logs y Postgres logs, configuración de invitaciones, triggers handle_new_user y restricciones profiles antes de concluir causa.
- Turnstile: validar compatibilidad, token captcha enviado a Auth, verificación servidor, expiración, reintentos, accesibilidad y conexiones lentas. Secretos fuera del frontend.
- Rate limits: señales múltiples y revisión; no imponer tres registros por IP/hora sin medir impacto CGNAT. No asumir IP disponible en trigger. Lista de emails desechables no debe ser solo frontend; evitar falsos positivos.
- Edad: declaración 18+ no equivale a verificación robusta ni garantiza cumplimiento legal.
- QA: probar registro, entrega real, confirmación, perfil, sesión, recuperación, captcha y abuso en staging; HTTP 200 no demuestra éxito integral. No asumir API Brevo permite leer correo entrante. No usar credenciales admin en navegador.
- Disponibilidad: no configurar pings artificiales sin verificar términos y efecto; monitorizar fallos legítimamente.
- Transferir a JORDAYKAT AI: identidad verificada, protección de herramientas, señales de riesgo, auditoría y recuperación.
Estado PENDIENTE. No se modifican producción, Auth ni base de datos. Relacionado con APORTACION-IA-REGISTRO-GYSTE-2026-12-02.md.
