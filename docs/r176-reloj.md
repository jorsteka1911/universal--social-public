# r176 — Llamadas que no aparecían por la hora del teléfono (19/12/2026)

## Prueba real del propietario (r175)
«De aquí para allá no le entra la llamada; de allá para acá sí. Al abrir el aviso la llevaba a un mensaje.»

## Datos (consulta de solo lectura autorizada, anonimizada, últimas 4 horas)
- Llamadas hija → padre: el teléfono del padre recibe el aviso push (2 recibos) y las acepta en 3–9 s.
- Llamadas padre → hija: Google acepta el envío push, pero **0 recibos** en el teléfono de la hija, siempre;
  y la tarjeta de llamada dentro de la app tampoco aparecía, aunque sí el aviso «te está llamando».

## Causa más probable (no confirmada en el teléfono real)
La app comprobaba la caducidad de la llamada (45 s, fijada por el servidor) con **la hora del teléfono**, incluso dentro
de la propia consulta al servidor (`expires_at > hora del teléfono`). Si un teléfono tiene la hora adelantada más de
45 s (o atrasada más de 45 s), toda llamada entrante parece caducada: no aparece la tarjeta, no suena, y el aviso lleva
a un chat vacío. Es asimétrico, como en la prueba real: el teléfono con la hora bien sí recibe.
Pasa en cualquier país donde alguien ponga la hora a mano.

## Cambio
- `index.html`: la diferencia de hora se mide con la cabecera `Date` de la comprobación de versión que GYSTE ya hace al
  abrir (`/version.json`), sin peticiones nuevas. Solo si falta esa medida y llega una llamada que comprobar, se pide
  una vez `/version.json` (HEAD, 4 s máx.; si falla, se reintenta como pronto al minuto). Diferencias < 3 s se ignoran.
- La consulta de llamadas pendientes deja 10 min de margen; la caducidad exacta se comprueba después con la hora del servidor.
- Todas las comprobaciones de caducidad de llamadas (tarjeta en primer plano, avisos, intención guardada, mensajes del
  service worker) y el filtro de la consulta usan la hora del servidor.
- `gyste-calls-v02.mjs`: el plazo de la invitación (`exp`) que se envía y se comprueba usa la hora del servidor, así los
  dos teléfonos cuentan igual.
- Si la diferencia es de 1 minuto o más, aviso una vez: «La hora de este teléfono está adelantada/atrasada unos N min…
  conviene poner la fecha y hora en automática».
- Sin cambios en la base de datos ni gastos. Si no hay red para medir, se usa la hora del teléfono como antes.

## Pruebas
- `tests/gyste-server-clock.test.mjs`: teléfono 2 min adelantado o 3 min atrasado corregido; < 3 s sin cambio; sin red
  o cabecera rota → hora del teléfono.
- `tests/gyste-foreground-invite-budget.test.mjs`: la llamada aparece con el teléfono ±2 min desajustado; una llamada
  caducada según el servidor sigue oculta.
- `tests/actualizar.test.mjs`: la comprobación de versión sigue sin caché ni cookies.
- `tests/foreground-calls-browser.py`, escenario `skew`: navegador con la hora 2 min adelantada → suena y se contesta.

## No verificado
- Que la hora de la hija esté de verdad desajustada: el aviso nuevo lo dirá en su teléfono.
- La conexión de audio/vídeo tras contestar sigue dependiendo de las redes (sin servidor TURN, de pago, no autorizado).
- Con la app cerrada sigue sin sonar en Cuba (los avisos push de Google no llegan a su teléfono: 0 recibos).

Resultados: unitarias 337/337; navegador 38/38; workflows regression, offline-privacy y pwa OK.
