# Comprobación local de la reconexión de voz

Desde la raíz del repositorio en Linux x86-64, con Node.js y acceso a paquetes npm gratuitos para preparar el banco:

```sh
deps=$(mktemp -d)
npm install --prefix "$deps" --no-audit --no-fund playwright@1.62.1 @sparticuz/chromium@131.0.1
NODE_PATH="$deps/node_modules" node tests/browser/ice-reconnect.cjs
```

La prueba es optativa: no forma parte del flujo automático de GitHub Actions y no despliega la aplicación. Puede ejecutarse en una máquina Linux de CI con UDP de loopback y Chromium 131. Si ya hay un Chromium compatible, se puede indicar su binario mediante `CHROMIUM_BIN`. El banco exige que Chromium exponga el candidato UDP interno `0.0.0.0` en sus estadísticas; si el entorno lo impide, el diagnóstico de tiempo de espera muestra los candidatos disponibles. No se debe relajar la comprobación de corte de paquetes para hacer pasar la prueba.

Para reproducir además la regresión previa, preparar una copia de la revisión pública anterior al parche (por ejemplo `git worktree add --detach /tmp/gyste-ice-baseline 35e1e1b2`) y usar `GYSTE_ICE_BASELINE=/tmp/gyste-ice-baseline`. El banco espera que la versión de referencia falle al recibir una oferta o respuesta vieja antes del SDP válido; esta variable debe apuntar a una revisión que aún tenga el fallo. Con ella también prueba una pareja mixta en ambos sentidos: la pestaña con el motor nuevo descarta el mensaje atrasado y renegocia con la pestaña anterior sin cambiar el protocolo. Una pestaña que conserva el motor anterior no recibe la protección del parche.

Se inicia una llamada con el motor real de GYSTE y dos instancias nativas de WebRTC en Chromium. La voz y la señalización son sintéticas. Un proxy UDP ligado únicamente a 127.0.0.1 corta la ruta original y se comprueba que cesan los paquetes. Después se dispara de forma simulada el evento de conexión perdida de Chromium y el motor realiza un reinicio ICE real. Se comprueba que una oferta vieja, una respuesta vieja y el caso de control no impiden el establecimiento de un par nuevo ni el avance sostenido de los paquetes y la energía de audio en ambos sentidos.

No se usan cuentas reales, Supabase, TURN ni servidores remotos. No mide la inteligibilidad por altavoz o la detección de una pérdida de cobertura en Android, ni sustituye una llamada real con cambio Wi-Fi↔datos.
