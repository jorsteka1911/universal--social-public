# r181 · «Eliminar mi cuenta»: cumplimiento de Google Play y del RGPD

Estado: **propuesta**. No se ha aplicado nada en producción. Este documento lo revisa el fundador antes de autorizar.

## Google Play (política de datos de usuario: eliminación de cuentas)

| Requisito | Qué hace GYSTE (r181) |
|---|---|
| Si la app permite crear cuenta, debe permitir **pedir la eliminación de la cuenta** desde la app | Perfil → «Desactivar o eliminar mi cuenta» |
| Enlace web para pedir la eliminación **sin tener que volver a la app ni reinstalarla**, que funcione y nombre la app | `https://gyste2025.vercel.app/eliminar-cuenta.html` (entrar con contraseña o con un enlace al correo) |
| Al eliminar la cuenta se eliminan también **sus datos asociados** | Fase 2: a los 30 días se borran filas, archivos y el usuario (tabla por tipo de dato en `r181-eliminar-cuenta-plan.md`) |
| La desactivación temporal **no cuenta** como eliminación | Se ofrece como opción aparte; la eliminación real también existe |
| Si se conserva algún dato (seguridad, fraude, ley), decirlo claramente | Se conserva: registro anónimo (huella irreversible, sin id ni correo); mensajes que **otros** le enviaron (de quien los escribió); republicaciones de otros. Debe figurar en `privacidad.html` §7 |
| Formulario «Seguridad de los datos» (Data safety) | Marcar «los usuarios pueden pedir que se eliminen sus datos» y poner el enlace web de arriba |

## RGPD (Unión Europea)

- **Art. 17** (derecho de supresión): borrar «sin dilación indebida».
- **Art. 12.3**: responder a la petición **en un mes como máximo** (prorrogable 2 meses avisando).

Cómo lo cumple GYSTE:
- La respuesta es **inmediata**: se confirma con la fecha, la cuenta deja de verse y se cierran sus sesiones.
- El borrado definitivo llega a los 30 días de forma **automática y gratuita**, con una tarea diaria (Fase 2).
- Los 30 días son para que la persona pueda arrepentirse. Ella puede recuperar la cuenta, pero GYSTE no puede retrasar el borrado.

**Riesgo honesto:** en un mes corto (febrero), 30 días es algo más que «un mes». Si se quiere el máximo margen legal, se puede bajar el plazo a **28 días**. Es un cambio de una sola línea: `interval '30 days'`.

Copias de seguridad: el plan gratuito de Supabase no guarda copias automáticas descargables. Las copias manuales `gyste_backup_*` no contienen datos de cuentas eliminadas después.

## Fuentes consultadas
- Google Play Console Help, «Understanding Google Play's app account deletion requirements»: https://support.google.com/googleplay/android-developer/answer/13327111
- Android Developers Blog (abril de 2023), «giving people more control over their data»: https://android-developers.googleblog.com/2023/04/giving-people-more-control-over-their-data.html
- 9to5Google sobre la desactivación (fuente secundaria): https://9to5google.com/2023/04/05/google-play-delete-account-data/
- Comisión Europea, «Dealing with individuals' requests»: https://commission.europa.eu/law/law-topic/data-protection/rules-business-and-organisations/dealing-individuals-requests_en
- EDPB, guía para pymes, «How do I respond to a request for erasure?»: https://www.edpb.europa.eu/sme-data-protection-guide/faq-frequently-asked-questions/answer/how-do-i-respond-request-erasure_en
- ICO, «Right to erasure»: https://ico.org.uk/for-organisations/guide-to-dp/guide-to-the-uk-gdpr/individual-rights/right-to-erasure

Nota: desde este entorno no se pudieron abrir directamente las páginas de Google ni de EUR-Lex (red bloqueada). Los puntos salen de los resúmenes del buscador de esas mismas páginas. Antes de enviar a Google Play conviene releer la página oficial.
