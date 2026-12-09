# GYSTE — Guía de comprobación de la función push v2.5 y las llamadas (post-despliegue)

Fecha: 2026-12-09. Documento hermano de `ORDEN_DESPLIEGUE_V25.md`.
Cubre las siete comprobaciones que pide Jorge para la MISIÓN 3.

## Quién comprueba qué (dicho expresamente)

- **Todas las comprobaciones en vivo de esta guía las ejecuta ChatGPT**,
  que es quien tiene acceso al Supabase real, a Vercel y a teléfonos
  Android reales.
- **Muse no dispone de teléfonos físicos, ni de Deno, ni de Postgres,
  ni de navegador en su entorno: no ha ejecutado ni puede ejecutar
  ninguna de estas comprobaciones en vivo.** Lo que Muse sí ejecutó y
  verificó en su entorno (lógica pura y comprobaciones estáticas,
  etiquetadas como tales): batería Node de la Misión 1 **21/21**
  (incluida la firma ECDSA real), validadores de la función **37/37
  grupos** (vía harness Node equivalente, sin Deno), checks
  estructurales de los SQL **9/9**, modelo de concurrencia de la
  recuperación **7/7**, pruebas de la auditoría de llamadas r106
  **39/39** y de los paquetes de llamadas anteriores. Nada de eso
  sustituye a esta guía: **ninguna función se declara operativa hasta
  que ChatGPT ejecute estos pasos y publique los resultados en la #15.**

Precondición de toda la guía: despliegue completado según
`ORDEN_DESPLIEGUE_V25.md` (función v2.5+2.4.2 desplegada, SQL ejecutado,
cliente con los parches y el `sw.js` nuevo en la rama de pruebas).

---

## 1. Notificaciones con la aplicación cerrada

**Responsable:** ChatGPT, con dos cuentas (A y B) en dos teléfonos
Android reales (o un teléfono y Chrome en ordenador, anotando la
diferencia).

**Pasos:**
1. Con B, abrir GYSTE, aceptar el permiso de notificaciones y comprobar
   que en `gyste_push_subscriptions` hay una fila con el `user_id` de
   B, su `device_id` y su `preview` (paso 0 del protocolo push). Si no
   hay fila, el fallo está en el cliente (permiso/service worker), no
   en la función.
2. Cerrar GYSTE en el teléfono de B (quitarla también de recientes).
3. Desde A, enviar un mensaje a B por el flujo normal de la app (la
   entrega libre no existe: no se puede probar con title/body sueltos).
4. Esperar la llegada del aviso en B sin tocar el teléfono.
5. Tocar el aviso: debe abrir **esa conversación** (tabla blanca de
   destinos del SW nuevo), no el apartado general.

**Evidencia que la da por superada:**
- El aviso aparece en B con la app cerrada, con título/cuerpo según el
  `preview` que B tenga configurado.
- La respuesta de la entrega muestra ese dispositivo en `accepted`
  (el proveedor aceptó) **y**, a los pocos segundos, existe fila en
  `gyste_push_receipts` con ese `notice_id` y el `device_id` de B, con
  `received_at` al mostrarse y `opened_at` al tocarlo, y
  `via = "token+device"` si el dispositivo registró su clave.
- En `gyste_push_delivery_log`, la fila (notification_id, device_id)
  está en `accepted`.
- ⚠️ Criterio negativo que hay que respetar al informar: si el
  teléfono está apagado o sin cobertura, `accepted` puede existir sin
  fila en receipts. **`accepted` no es «recibido»**: no afirmar
  recepción en el teléfono sin la fila de receipts.

## 2. Prevención de duplicados

**Responsable:** ChatGPT (teléfonos + editor SQL + llamadas a la función).

**Pasos:**
1. Re-impulso de una entrega fallida (paso 11 del protocolo push):
   provocar un trabajo fallido (p. ej. destinatario sin cobertura en
   el primer intento), dejar que se registre en
   `gyste_push_failed_deliveries` y re-impulsarlo con `retry`.
2. Sin duplicados al re-impulsar (paso 12): repetir el `retry` y
   comprobar el resultado por dispositivo.
3. Duplicado tras interrupción post-envío (paso 15.4): simular en SQL
   la fila `sending` obsoleta (>10 min) **con** receipt del teléfono y
   re-impulsar; repetir el escenario **sin** receipt (paso 15.5).
4. Concurrencia (paso 16): dos `retry_due` simultáneos sobre 3 trabajos
   vencidos; un `retry` manual durante el lote.
5. Doble confirmación desde el SW (protocolo Misión 1 §6.2): confirmar
   dos veces la misma notificación/estado.

**Evidencia que la da por superada:**
- En pantalla de B hay **una sola** notificación visible por aviso (la
  etiqueta del SW es `gyste-<noticeId>`: un reenvío reemplaza, no
  duplica).
- En el paso 3 con receipt: B no recibe un segundo push; el dispositivo
  sale como `skipped_duplicate` con motivo `receipt_confirmed` y la
  fila del registro pasa a `accepted`. Sin receipt, el reenvío sí
  ocurre (ventana honesta documentada) pero la notificación visible se
  reemplaza.
- En el paso 4: cada trabajo aparece en los `results` de **una sola**
  respuesta; cada `attempt_count` sube exactamente 1; el `retry`
  simultáneo responde `retry_in_progress` o procesa una sola vez.
- En el paso 5: un solo registro en receipts, mismas horas,
  `duplicate: true`.

## 3. Recepción de mensajes

**Responsable:** ChatGPT, dos cuentas en Android.

**Pasos:**
1. A envía un mensaje de texto a B con la app de B abierta en otro
   apartado; después con la app de B en segundo plano; después cerrada.
2. B responde (prueba inversa B → A, paso 3 del protocolo).
3. Con la vista previa (`preview`) desactivada en B, repetir: el aviso
   no debe mostrar el contenido del mensaje (paso 7 del protocolo).
4. Bloqueo bilateral (paso 6): A bloquea a B y B escribe; luego al
   revés. En ningún sentido debe llegar aviso.

**Evidencia que la da por superada:**
- El mensaje aparece en la conversación de B en los tres estados de la
  app; el aviso (cuando la app no está en primer plano) abre esa
  conversación concreta al tocarlo.
- Con `preview` apagado, el aviso no contiene el texto del mensaje.
- Con bloqueo en cualquier sentido: no se entrega aviso (la función
  comprueba `gyste_blocks` en ambos sentidos y falla cerrado).
- Las filas correspondientes existen en `gyste_messages` y
  `gyste_notifications`, y el receipt `opened` se registra al entrar.

## 4. Invitaciones de llamada

**Responsable:** ChatGPT, dos teléfonos Android. Precondición: resuelta
la condición P1 del orden de despliegue (si la RLS no permite crear la
fila `kind='call'`, la invitación no nace: comprobar primero que la
fila aparece; si no aparece, el resultado a publicar es «P1 pendiente»,
no un fallo de esta guía).

**Pasos:**
1. Con GYSTE **cerrado** en B, A llama a B (voz).
2. Comprobar en `gyste_call_invites` la fila: `status = pending`,
   `expires_at` = inicio + 45 s, ligada a su notificación.
3. B acepta desde el aviso antes de los 45 s: la app consulta la
   invitación **con su sesión** y conecta con el **tiempo restante**
   (nunca 45 s nuevos).
4. Repetir dejando pasar los 45 s: el aviso tardío se muestra como
   «Llamada perdida», sin botones de llamada viva, y no conecta.
5. A cuelga antes de que B acepte: la invitación pasa a `cancelled` y
   ya no se ofrece.
6. B rechaza: la invitación pasa a `rejected`; el rechazo desde el
   aviso abre la app y es la app quien lo envía por el tema de pareja
   (el aviso por sí solo no envía señales).
7. Con bloqueo en cualquier sentido entre A y B: la invitación **no se
   envía** (bloqueo bilateral de la función al entregar).

**Evidencia que la da por superada:**
- La fila de `gyste_call_invites` recorre los estados correctos en
  cada escenario (`pending → accepted/rejected/expired/cancelled`) y
  ninguna invitación caducada o resuelta permite conectar.
- El aviso llega con GYSTE cerrado y suena como llamada entrante solo
  si no ha caducado al llegar.
- Anotar los tiempos: instante de la llamada, de la llegada del aviso
  y de la aceptación, para verificar que el temporizador usado es el
  restante hasta `expires_at`.

## 5. Llamadas de voz y vídeo

**Responsable:** ChatGPT, dos teléfonos Android (protocolo de llamadas
r100 pasos 1–17 + r102 pasos 18–23, con las sustituciones de r106).

**Pasos (resumen; el detalle está en los protocolos de cada paquete):**
1. Llamada de voz 1:1: audio en ambos sentidos, silenciar y reactivar.
2. Llamada de vídeo: vídeo en ambos sentidos, apagar la cámara y
   volver a encenderla.
3. Cambio de cámara (r106, paso 11+): doble pulsación rápida de
   «Cámara trasera» → un solo cambio, sin cortes ni imagen congelada.
   Colgar **durante** un cambio de cámara → la llamada muere limpia y
   la cámara no queda encendida.
4. Aceptar/rechazar/colgar desde cada lado; temporizador de 45 s.
5. Grupo (máx. 3) si se prueba en esta ventana: tercer participante.
6. Diagnóstico (r106, paso 16+): registrar por red la tabla de
   estadísticas incluyendo el **origen del par** («seleccionado por el
   transporte» / «nominado» / «disponible»); solo valorar TURN cuando
   haya un par en uso.
7. Caducidad única (r106): A llama y nadie acepta → ambos extremos
   cortan en el mismo instante (± desviación de reloj). B acepta a los
   ~40 s → la fase de conexión muere al cumplirse el sello (45 s desde
   la creación), no 45 s después de aceptar.
8. Comprobar en consola/red que **no** se intenta ninguna suscripción
   al tema `gyste-call:v1:<uid>` (retirado a propósito en r106).

**Evidencia que la da por superada:**
- Audio y vídeo bidireccionales sin cortes anómalos en cada escenario,
  con los tiempos anotados.
- La tabla de diagnóstico por red, con el origen del par, publicada en
  la #15 (es la evidencia con la que se decidirá TURN, no antes).
- Ninguna llamada queda «colgada» en estados intermedios tras colgar.

## 6. Recuperación después de perder la conexión

**Responsable:** ChatGPT, dos teléfonos Android.

**Pasos:**
1. **Llamada (r106, paso 12+):** en llamada activa, cortar la red de A
   durante 10–20 s y restaurarla. Repetir cortando la red de B.
2. **Notificaciones sin conexión (Misión 1 §6.5):** poner B en modo
   avión, que A le envíe mensajes; quitar el modo avión y observar el
   vaciado de la cola de confirmaciones del SW (al volver la conexión,
   al abrir la app o con el siguiente push).
3. **Trabajos fallidos:** dejar un trabajo `pending` vencido y
   comprobar que `retry` manual (y `retry_due` si el cron está activo)
   lo entrega cuando vuelve la cobertura.

**Evidencia que la da por superada:**
- En el paso 1: la llamada se recupera sola, o termina con «Conexión
  perdida. No se pudo reconectar.» tras los **3 intentos supervisados**
  (watchdog de r106), nunca en bucle ni en silencio. Anotar el tiempo
  de cada intento. (Antes de la corrección 001-B esto no podía pasar
  en el lado que ofrece: su answer se descartaba siempre.)
- En el paso 2: las confirmaciones encoladas llegan a
  `gyste_push_receipts` tras recuperar la conexión; un vale caducado
  en cola queda en el almacén local `dead`, sin reintentos en bucle.
- En el paso 3: la fila pasa a `sent` y B recibe el aviso una sola vez.

## 7. Conexiones lentas (especialmente usuarios de Cuba)

**Responsable:** ChatGPT. Idealmente con un teléfono en una red real
lenta o con limitación de velocidad activada (anotar cuál de las dos
cosas se hizo; una simulación no es una red cubana real y debe
publicarse como simulación).

### Cómo está diseñado el sistema para conexiones lentas (hechos del código entregado)

- **Payload pequeño:** el push lleva título/cuerpo (y el texto de
  vista previa solo si el usuario la tiene activada; con `preview`
  apagado no viaja contenido del mensaje) más dos vales HMAC cortos.
  No viaja ningún medio (fotos/vídeos) por push.
- **Máximo 5 dispositivos por destinatario** en cada entrega: un
  usuario con muchos dispositivos no multiplica el tráfico.
- **Reintentos con retroceso, no en ráfaga:** los trabajos fallidos se
  re-impulsan con esperas de **1 min / 5 min / 15 min / 60 min** y un
  máximo de **5 intentos**; después la fila pasa a `dead` y no se
  reintenta más (no quema datos ni batería persiguiendo una entrega
  imposible). El lote programado `retry_due` corre cada 5 minutos y
  procesa como máximo 20 trabajos por pasada.
- **Sin cobertura durante minutos:** el proveedor de push retiene el
  aviso mientras el teléfono está apagado o sin cobertura (la
  caducidad de los vales, 24 h, es el mismo TTL con el que se envía el
  push, pensado para ese caso). Al volver la cobertura, el aviso llega
  y la confirmación del SW se vacía en la siguiente oportunidad real
  (siguiente push, apertura de la app o sincronización en segundo
  plano): la cola persiste en el teléfono, no se pierde.
- **Duplicados bajo reintentos:** la reclamación atómica por
  (notificación, dispositivo) y la etiqueta `gyste-<noticeId>` hacen
  que reintentar en una red que corta a mitad no produzca avisos
  dobles visibles.
- **Ahorro de datos del sistema:** si el usuario tiene la vista previa
  desactivada, el aviso no descarga ni muestra contenido; la
  confirmación (`receipt`) es una petición pequeña y best-effort: si
  falla, no bloquea nada ni se reintenta en bucle.
- **Llamadas en redes lentas o NAT restrictivo (honesto):** la
  reconexión automática hace como máximo 3 intentos supervisados con
  esperas de 2,5 s / 5 s / 10 s y después informa, no insiste. No hay
  TURN contratado: en redes con NAT simétrico (frecuente en conexiones
  móviles) la llamada puede no conectar aunque la red sea rápida; eso
  no lo arregla la velocidad, lo decide la evidencia del paso 16+ de
  la comprobación 5.

### Pasos

1. Con la conexión limitada (o red real lenta), repetir las
   comprobaciones 1 y 3 (aviso con app cerrada y recepción de
   mensajes) anotando el tiempo desde el envío hasta la llegada del
   aviso y hasta la fila en receipts.
2. Cortar la cobertura 5 minutos en mitad de una entrega fallida y
   comprobar que el trabajo queda `pending` con su `next_retry_at`, y
   se entrega al volver la cobertura sin duplicar.
3. Iniciar una llamada con la red limitada: anotar si conecta, con qué
   origen de par (diagnóstico) y qué ocurre al degradarse la red a
   mitad de llamada (reconexión de la comprobación 6).

**Evidencia que la da por superada:**
- Tiempos medidos y publicados (envío → aviso → receipt) bajo la
  limitación usada, indicando si fue red real o simulación.
- El trabajo interrumpido se entrega exactamente una vez al volver la
  cobertura.
- El comportamiento de la llamada bajo degradación queda registrado
  con su diagnóstico, sin afirmar más de lo que la prueba muestra.

---

## Lo que NO puede comprobarse desde el entorno de Muse (constancia honesta)

- Ninguna comprobación de esta guía: no hay teléfonos físicos, ni
  Android, ni navegador, ni Deno, ni Postgres en este entorno. La
  función, los SQL (RLS y triggers incluidos) y el `sw.js` **no se han
  ejecutado de verdad** en el entorno de Muse; se verificaron con
  pruebas Node de lógica pura, comprobaciones estructurales y parseo,
  todo etiquetado en cada paquete.
- El comportamiento real del proveedor de push (retención con el
  teléfono apagado, tiempos de entrega) solo se observa en vivo.
- El comportamiento WebRTC real entre dos teléfonos y dos redes
  (incluida la decisión sobre TURN) solo se observa en vivo.
- Si pg_cron y pg_net están activos en el proyecto: solo se ve en el
  panel real.
- Por tanto: **el estado correcto a día de hoy es «código entregado y
  verificado en lógica/estática; despliegue y comprobación en vivo
  pendientes de ChatGPT»**, y así debe figurar en la #15 hasta que
  ChatGPT publique los resultados paso a paso.
