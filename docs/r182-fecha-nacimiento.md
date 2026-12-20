# r182 · Fecha de nacimiento privada y comprobación de edad en el servidor

Autorizado por el fundador el 2026-12-20, con 9 condiciones. Cómo se cumple cada una:

| # | Condición | Cómo se cumple |
|---|-----------|----------------|
| 1 | Tabla privada con permisos estrictos | `gyste_private.birth_dates`, fuera de la API pública, RLS activado sin políticas y `revoke all` a public/anon/authenticated. |
| 2 | Nadie más puede consultarla | No hay columna en perfiles ni en búsquedas. Lectura directa rechazada (R14, R31). Solo `gyste_my_birth_date()` devuelve **la fecha propia** (R29). El anónimo no puede usar las funciones (R30). |
| 3 | Comprobar 18+ en el servidor antes del registro | Disparador `BEFORE INSERT` en `auth.users`: rechaza el registro de menores (R5, R6) y fechas imposibles (R8, R9). La fecha se quita de los datos de la cuenta, así que no viaja en el token (R3). |
| 4 | No inventar fechas | Quien se registró sin fecha se queda sin fecha (R10). La app la pide una vez por sesión, con «Ahora no». |
| 5 | Corregir con un procedimiento seguro | `gyste_correct_birth_date()`: contraseña escrita hace menos de 10 minutos (R23, R24), la nueva fecha también debe ser 18+ (R25), máximo 1 vez cada 30 días (R28). No se guarda la fecha antigua. |
| 6 | No publicar la edad ni el cumpleaños | No hay columna pública de edad o cumpleaños (R32). No hay felicitaciones automáticas. |
| 7 | Incluirlo en la eliminación definitiva | `ON DELETE CASCADE`: cuando la Fase 2 borre la cuenta de `auth.users`, la fecha se borra sola (R33). La Fase 2 sigue apagada. |
| 8 | RGPD: privacidad y minimización | Solo la fecha (sin documento ni foto), con una sola finalidad: comprobar la edad. Sin historial de fechas antiguas. Explicado en `privacidad.html` §17. |
| 9 | No perjudicar registro, inicio de sesión ni recuperación | Los cambios normales de la cuenta (inicio de sesión, recuperación de contraseña, datos) siguen funcionando (R11). Un registro sin fecha sigue permitido. Las pruebas automáticas de inicio de sesión y registro pasan. |

## Archivos
- `supabase/propuestas/20261220_fecha_nacimiento_privada.sql` (+ `.down.sql` con candado; la reversión conserva la tabla y las fechas).
- `tests/db/r182-fecha-nacimiento-escenario.sql`: 33 comprobaciones con cuentas ficticias dentro de un bloque que se deshace.
- `gyste-fecha-nacimiento-v01.mjs`: pregunta una vez por sesión y panel «🎂 Mi fecha de nacimiento (privada)» en el perfil.
- `index.html`: el registro envía la fecha; texto de privacidad; mensaje claro si el servidor rechaza el registro.
- `privacidad.html` §17.
- Pruebas: `tests/fecha-nacimiento.test.mjs`, `tests/fecha-nacimiento-browser.mjs` (360 y 390 px).

## Estado
- **Aplicado en Supabase** el 2026-12-20 (migración `20261220085126`). Definiciones idénticas a las probadas.
  Datos existentes intactos (10 usuarios, misma huella). Prueba en producción con cuentas ficticias: 34/34; todo deshecho.

## Límites conocidos
- Una versión antigua de la app (guardada en el teléfono) puede registrar una cuenta **sin** fecha. Se permite para no romper
  el registro; la app pedirá la fecha al entrar. Más adelante, con tu autorización, se puede exigir la fecha en el servidor.
- La fecha es la que declara la persona: no es una verificación con documento.
- Para un margen de zonas horarias (Cuba y España), el servidor acepta un día antes: quien cumple 18 mañana en UTC puede
  registrarse hoy si en su país ya es su cumpleaños.
- La reversión no borra la tabla. Para volver a aplicar después de una reversión hay que revisarlo a mano.
