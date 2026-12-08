# GYSTE — Reparación de autenticación (Prioridad 1): instrucciones exactas para ChatGPT

Fecha: 2026-12-08. Base: rama `main`, commit `3a739d9` (r87, `2026-12-07-home-stories-r87`).
Parche: `gyste-auth-recovery-r87.patch` (solo `index.html`). Prueba: `tests/auth-recovery.test.mjs`.

## 1. Diagnóstico (verificado en código y en producción)

1. **La pantalla de recuperación desaparecía al arrancar (defecto confirmado).**
   En `main` r87, `start()` decidía mostrar la pantalla de «Crear contraseña nueva»
   solo si el fragmento de la URL contenía `type=recovery`. Supabase procesa ese
   fragmento al crear el cliente, así que el evento `PASSWORD_RECOVERY` mostraba el
   formulario y acto seguido `start()` ejecutaba `boot()` y lo sustituía por el feed.
   El usuario abría el enlace del correo y nunca veía el formulario para elegir la
   contraseña nueva. Después intentaba entrar con la contraseña nueva que nunca se
   guardó y recibía «correo o contraseña incorrectos».
2. **El botón «¿Olvidaste tu contraseña?» no daba ninguna respuesta visible.**
   Reutilizaba el campo de correo sin abrir panel propio. Además, mientras un inicio
   de sesión estaba en curso (`authBusy`), pulsar el botón no hacía nada y no
   mostraba ningún mensaje. En producción, con un navegador rápido, el botón sí
   responde con el mensaje genérico; el fallo se manifiesta en conexiones lentas y
   en el flujo posterior del enlace.
3. **La corrección ya existía y nunca se consolidó.** El commit `c96fad6`
   («Fix visible password recovery flow and preserve recovery screen on startup»,
   2026-12-08 12:51) en la rama `fix/gyste-auth-recovery-20261208` contiene esta
   reparación. Esa rama tiene **32 commits por delante de `main`** e incluye trabajo
   experimental no relacionado (llamadas WebRTC, función `gyste-ai-script`, ranking
   de feed, módulos guardian). **NO fusionar la rama completa.** Este parche es solo
   la reparación de `c96fad6` adaptada a `main` r87, con dos mejoras: mensaje visible
   cuando hay una acción en curso y versión `r88` en el meta `gyste-build`.
4. **El inicio de sesión en sí no tiene un defecto de código visible.** `login()` es
   un `signInWithPassword` directo. El mensaje literal «correo o contraseña
   incorrectos» solo lo devuelve Supabase con `invalid_credentials`. Causas
   probables que hay que comprobar en el panel de Supabase (sección 4): la cuenta no
   existe con ese correo exacto en este proyecto, la contraseña cambió por un flujo
   de recuperación incompleto (punto 1), o la cuenta nunca confirmó el correo (ese
   caso muestra otro mensaje en r87, pero debe verificarse igual).

## 2. Aplicar el parche (en `main`, sin tocar nada más)

```bash
git checkout main
git pull
git apply --check gyste-auth-recovery-r87.patch
git apply gyste-auth-recovery-r87.patch
cp tests/auth-recovery.test.mjs tests/auth-recovery.test.mjs
node --test tests/auth-recovery.test.mjs
node --test tests/
```

- Si `git apply --check` rechaza algún hunk, NO aplicar a ciegas: aplicar a mano los
  bloques antiguos/nuevos de este parche (el contexto es el texto exacto de r87) y
  volver a pasar la prueba.
- No copiar archivos de la rama `fix/gyste-auth-recovery-20261208`. No fusionarla.
- Confirmar el cambio con un commit propio, por ejemplo:
  `Fix password recovery screen lost on startup and visible reset panel r88`.
- La prueba es una comprobación estática de que la reparación está presente en
  `index.html`. No simula correo ni sesión real; el flujo en vivo se verifica en
  la sección 5.

## 3. Comprobaciones en el panel de Supabase (proyecto `fmmsfyenevlordrupzdw`)

Sin borrar cuentas, publicaciones ni datos. Solo lectura y ajustes de configuración:

1. **Authentication → URL Configuration.**
   - Site URL debe ser `https://gyste2025.vercel.app/`.
   - Redirect URLs debe incluir **los dos dominios en uso**:
     `https://gyste2025.vercel.app/` y `https://gyste-app.vercel.app/`
     (la app comparte el enlace `gyste-app.vercel.app` en la pantalla de acceso y
     `resetPasswordForEmail` usa `origin + pathname`, así que el dominio desde el que
     el usuario pide la recuperación debe estar en la lista; si falta, Supabase
     rechaza el enlace).
2. **Authentication → Providers → Email → Confirm email.** Anotar si está activado.
   Si lo está, una cuenta sin confirmar no puede entrar aunque la contraseña sea
   correcta.
3. **Authentication → Users.** Para cada cuenta afectada, comprobar sin modificarla:
   `email` exacto (buscar erratas de registro), `email_confirmed_at` (vacío =
   sin confirmar) y `last_sign_in_at`. Si una cuenta no confirmó el correo,
   reenviar el enlace de confirmación desde el panel; no borrar ni recrear la cuenta.
4. **Authentication → Logs / Email.** Comprobar que los correos de recuperación se
   enviaron realmente y si hubo errores de entrega (SMTP). Pedir al usuario que
   revise Spam.
5. Unificar el dominio canónico en un cambio posterior (no en este parche): la
   pantalla de acceso comparte `https://gyste-app.vercel.app/` mientras la URL de
   producción es `https://gyste2025.vercel.app/`.

## 4. Despliegue

1. Subir el commit a `main` y dejar que Vercel despliegue producción.
2. Confirmar el despliegue: abrir `https://gyste2025.vercel.app/` y comprobar en
   Ayuda → «Comprobar versión publicada» (o en DevTools, el meta
   `gyste-build`) que la versión es `2026-12-08-auth-recovery-r88`.
3. No declarar la reparación terminada hasta completar la sección 5.

## 5. Verificación en vivo (dos cuentas, sin datos personales reales)

1. **Cuenta A (existente, afectada):** pedir recuperación desde
   `https://gyste2025.vercel.app/` en Chrome Android. Debe abrirse el panel
   «Recuperar mi cuenta» con estado visible. El correo debe llegar (revisar Spam).
2. Abrir el enlace **en el mismo navegador** (Chrome, no dentro de WhatsApp ni del
   visor de Gmail). Debe aparecer y **mantenerse** la pantalla «Crear contraseña
   nueva». Anotar si desaparece o cambia al feed: si ocurre, la reparación no llegó
   a producción.
3. Guardar la contraseña nueva, cerrar sesión cuando la app lo pida y entrar con la
   contraseña nueva. Debe funcionar.
4. **Cuenta B (prueba nueva):** registrarse, confirmar el correo, cerrar sesión y
   volver a entrar. Repetir la recuperación con la cuenta B.
5. **Conexión lenta:** repetir el paso 1 con conexión lenta. Mientras «Entrando…»
   está en curso, pulsar «¿Olvidaste tu contraseña?»: ahora debe mostrar el aviso
   «Hay una acción en curso» en lugar de no responder.
6. Registrar el resultado (fecha, cuentas de prueba, versión `r88`, éxito/fallo de
   cada paso) y no borrar las cuentas de prueba hasta terminar la batería de
   regresión de la incidencia #8.

## 6. Fuera de alcance de este parche (no hacer aquí)

- Fusionar `fix/gyste-auth-recovery-20261208` completa (32 commits, incluye
  llamadas experimentales y `gyste-ai-script`).
- Borrar o recrear cuentas, publicaciones o perfiles.
- Activar servicios de pago o cambiar el proveedor de correo.
- Cambiar el dominio canónico ni la configuración de RLS (eso corresponde a las
  prioridades 5 y 6 de la misión, con sus propios parches y pruebas).
