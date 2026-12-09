# GYSTE — Orden exacto de despliegue de la función push v2.5 completa (+ parche v2.4.2)

Fecha: 2026-12-09. Para ChatGPT. Incidencias #14 y #15.
Documento de la MISIÓN 3: **no despliega nada**; deja la secuencia exacta,
etapa por etapa, para ejecutarla en Supabase/Vercel cuando se decida.
Guía de comprobación posterior: `GUIA_COMPROBACION_V25.md` (misma carpeta).

## Estado de partida (verificado por ChatGPT en el Supabase real)

- La función desplegada `gyste-push-v2` sigue en la **revisión 1** (la v1 viva).
- Los RPC `gyste_push_claim_retry_v1` y `gyste_push_claim_due_retries_v1`
  **no están instalados**.
- No consta que se haya ejecutado ninguna migración de la v2.4/v2.4.1
  (pregunta abierta desde la v2.4). Todos los SQL del paquete son
  **idempotentes**: la secuencia de abajo sirve tanto si no se ejecutó
  ninguno como si se ejecutaron algunos de la v2.4 (los corregidos fijan
  los tipos `uuid` sin perder datos). En ningún caso hay que borrar tablas.

## Qué se despliega exactamente (y desde dónde)

| Pieza | Origen EXACTO | Nota |
|---|---|---|
| Función v2.5 + parche v2.4.2 (fusionados, commit `111280f`) | `~/workspace/gyste-prioridades/push/gyste-push-v2/` (`index.ts`, `validators.ts`, `validators.test.ts`, `deno.json`) | **Única fuente válida.** Verificado: su `index.ts` contiene los vales HMAC de la v2.5 **y** los RPC de reclamación de la v2.4.2. |
| SQL del paquete push | `~/workspace/gyste-prioridades/push/*.sql` | Orden en la Etapa 2. |
| SQL de la Misión 1 | `~/workspace/gyste-mision1-push-llamadas/push-receipts-v02.sql`, `push-subscriptions-device-key-v01.sql`, `push-call-invites-v01.sql` | Orden en la Etapa 2. |
| `sw.js` nuevo | `~/workspace/gyste-mision1-push-llamadas/sw.js` | Sustitución completa (Etapa 4). |
| Parche de cliente Misión 1 | `~/workspace/gyste-mision1-push-llamadas/gyste-mision1-cliente.patch` | Sobre la base `a94d20e` (Etapa 4). |
| Parche de llamadas r106 | `~/workspace/gyste-audit-chatgpt-r105/gyste-calls-audit-r106.patch` (+ `gyste-call-blockwatch-v01.mjs`) | Sobre la base `a94d20e` (Etapa 4, antes que el de la Misión 1). |

⚠️ **NO desplegar la copia de la función que hay dentro de
`gyste-mision1-push-llamadas/gyste-push-v2/`**: es la v2.5 **anterior** a
la fusión con la v2.4.2 (verificado: 0 referencias a los RPC de
reclamación). Si se desplegara esa copia, `retry`/`retry_due` volverían
al camino sin reclamación de la v2.4.1 —es decir, reaparecería la
carrera del ERROR 002— aunque el SQL de reclamación estuviera instalado.

---

## ETAPA 0 — Respaldo de la función viva v1 y plan de restauración (ANTES de tocar nada)

Sin este paso **no existe rollback**: el código de la v1 no está en el
repositorio y se pierde en el momento en que se despliegue encima.

1. Descargar la v1 viva (una de las dos vías):
   ```bash
   supabase link --project-ref fmmsfyenevlordrupzdw
   supabase functions download gyste-push-v2
   ```
   o en el panel de Supabase → Edge Functions → `gyste-push-v2` → **Download**.
2. Guardar esa copia en el repositorio, en una **rama independiente**
   (p. ej. `respaldo/gyste-push-v1-viva-20261209`), y anotar en la #15
   que el respaldo existe, con fecha y commit.
3. **Verificación inmediata:** el archivo descargado existe, pesa > 0,
   contiene el código de la función (no una página de error) y el commit
   del respaldo es visible en la rama.
4. **Plan de restauración (rollback general, válido para todas las etapas):**
   - Función: redesplegar la v1 respaldada desde su carpeta:
     `supabase functions deploy gyste-push-v2 --no-verify-jwt`
     (con `--no-verify-jwt`, porque la función está activa con
     `verify_jwt: false`).
   - SQL: **no se revierte**. Todas las migraciones son aditivas
     (tablas, columnas y funciones nuevas; no borran ni modifican datos
     existentes). La v1 simplemente no las usa. No borrar
     `gyste_push_rate_limits`, `gyste_push_subscribe_rate_limits`,
     `gyste_push_failed_deliveries`, `gyste_push_delivery_log` ni
     `gyste_push_receipts`: las filas `pending` quedan sin usar y no
     afectan a la entrega.
   - **Excepción:** si se activó el cron de la Etapa 5, desactivarlo al
     volver a la v1: `select cron.unschedule('gyste-push-retry-due');`
     (la v1 no conoce la acción `retry_due` y generaría llamadas
     rechazadas cada 5 minutos).
   - Suscripciones y claves VAPID: no se tocan en ningún rollback.
   - Tras restaurar: repetir los pasos 0 y 1 del protocolo de prueba
     (§6 de `INSTRUCCIONES_PUSH.md`) y publicar en la #15 la versión a
     la que se volvió y el resultado.
   - Destinos de rollback **prohibidos**: la v2.1 (`d646968`) y la v2.2
     (`c61662a`) nunca se desplegaron; redesplegarlas no es «volver» a
     nada.

## ETAPA 1 — Secretos (antes del despliegue de la función)

En el panel de Supabase → Edge Functions → Secrets, o por CLI:

```bash
supabase secrets set PUSH_RECEIPT_SECRET="<secreto largo y aleatorio, 32+ caracteres>"
```

- `PUSH_RECEIPT_SECRET` (nuevo en la v2.5): firma los vales de
  confirmación por (notificación, dispositivo, estado). Debe existir
  **antes** de desplegar la función para que los vales nazcan desde la
  primera entrega. Si falta, no hay caída: la entrega funciona sin
  vales y la vía por vale responde 503 `receipt_token_not_configured`
  — pero las confirmaciones del SW no existirían hasta configurarlo.
  El valor **nunca** va al repositorio.
- `PUSH_CRON_SECRET`: solo si se va a activar el cron de la Etapa 5.
  Se genera en esta etapa, se configura en la función y debe ser **el
  mismo valor** que se rellene en el marcador del SQL de cron (Etapa 5).
  Sin él, `retry_due` responde 503 `cron_not_configured` y no procesa
  nada (comportamiento seguro por defecto).
- Valores existentes que se **mantienen** (ya documentados en
  `INSTRUCCIONES_PUSH.md` §5): `VAPID_SUBJECT="mailto:soporte@gyste.app"`,
  `PUSH_RATE_LIMIT_PER_HOUR="30"`, `PUSH_SUBSCRIBE_RATE_LIMIT_PER_HOUR="10"`,
  `PUSH_MAX_SUBSCRIPTIONS_PER_USER="10"`.

### ⛔ Lo que NO debe cambiar: las claves VAPID

- **No generar claves VAPID nuevas.** Las suscripciones ya registradas
  se crearon con la clave pública persistente que devuelve el RPC
  `gyste_push_keys_v2`. La función llama a ese RPC con
  `proposed_public`/`proposed_private` en null: conserva las existentes.
- **No** poner `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` en los secretos.
- Si se generaran claves nuevas, **todas** las suscripciones existentes
  quedarían huérfanas y ningún usuario recibiría notificaciones hasta
  volver a suscribirse. Es el error más caro posible de esta ventana.
- **Verificación inmediata:** `supabase secrets list` muestra los
  nombres esperados (nunca los valores en claro en la #15), y tras el
  despliegue el GET de la función devuelve el **mismo** `publicKey` de
  siempre (compararlo con el conocido antes de desplegar: anotarlo en
  la Etapa 0).

## ETAPA 2 — Migraciones SQL, en este orden exacto

Editor SQL de Supabase, proyecto `fmmsfyenevlordrupzdw`, un archivo tras
otro, **sin saltarse ninguno y sin cambiar el orden**. Cada archivo
incluye su propia comprobación rápida con UUID de prueba y su limpieza:
ejecutarla y comprobar su resultado antes de pasar al siguiente.

| # | Archivo | Qué crea / cambia | Depende de |
|---|---|---|---|
| 2.1 | `push/push-subscriptions-v02-migracion-compatible.sql` | Migración compatible de `gyste_push_subscriptions`: confirma primero el esquema real con la consulta de su cabecera; añade las columnas que falten (`device_id` **uuid**, `preview`) y el índice único `(user_id, device_id)`; no recrea la tabla ni toca sus políticas. Si `device_id` existiera como `text`, su bloque §1b lo corrige. | La tabla viva de suscripciones. |
| 2.2 | `push/push-rate-limit-v01.sql` | Tabla `gyste_push_rate_limits` + RPC `gyste_push_rate_limit_check` (límite de envíos, atómico, fail closed). | — |
| 2.3 | `push/push-subscribe-rate-limit-v01.sql` | Tabla `gyste_push_subscribe_rate_limits` + RPC `gyste_push_subscribe_rate_limit_check` (10 registros/hora por usuario). | — |
| 2.4 | `push/push-failed-deliveries-v01.sql` | Tabla `gyste_push_failed_deliveries` (trabajos reclamados, para re-impulsarlos). | — |
| 2.5 | `push/push-claim-record-v01.sql` | RPC envoltorio `gyste_push_claim_record_v1`: reclama con `gyste_push_claim_v2` y registra en `gyste_push_failed_deliveries` **en la misma transacción**. | **2.4** (inserta en esa tabla) y el RPC vivo `gyste_push_claim_v2`. |
| 2.6 | `push/push-delivery-log-v01.sql` | Tabla `gyste_push_delivery_log` (`device_id` uuid) + RPC `gyste_push_try_claim_send` (reclamación atómica por notificación+dispositivo: la base anti-duplicados). | — (si la tabla se creó con la v2.4 en `text`, el propio archivo la corrige). |
| 2.7 | `push/push-subscribe-atomic-v01.sql` | RPC `gyste_push_subscribe_upsert` (`p_device_id` uuid): registro atómico de suscripciones con límite. | **2.1** (índice único `(user_id, device_id)` y columna `updated_at`). |
| 2.8 | `push/push-receipts-v01.sql` | Tabla `gyste_push_receipts` (`device_id` uuid): confirmaciones de recepción. | — |
| 2.9 | `gyste-mision1-push-llamadas/push-receipts-v02.sql` | Añade `opened_at` y `via` a `gyste_push_receipts` (cuatro estados distinguibles). | **2.8** (altera esa tabla). |
| 2.10 | `gyste-mision1-push-llamadas/push-subscriptions-device-key-v01.sql` | Añade la columna `device_public_key` a `gyste_push_subscriptions` (prueba de posesión ECDSA). | **2.1** (la tabla ya migrada). |
| 2.11 | `gyste-mision1-push-llamadas/push-call-invites-v01.sql` | Tabla `gyste_call_invites` (invitaciones persistidas: estado + `expires_at` único) + RLS + trigger de transiciones `gyste_call_invites_guard`. | `gyste_notifications` viva. Ver la condición P1 abajo. |
| 2.12 | `push/push-retry-claim-v01.sql` | Columnas de reclamación (`claim_token`, `claim_claimed_at`, `claim_expires_at`) en `gyste_push_failed_deliveries` + RPC `gyste_push_claim_retry_v1` y `gyste_push_claim_due_retries_v1`. | **2.4** (altera esa tabla). |

**No ejecutar** `push/push-subscriptions-v01.sql`: es referencia
histórica (crea la tabla desde cero con otro esquema); la sustituye la
migración compatible 2.1.

**Condición P1 (invitaciones, paso 2.11):** el parche de cliente crea la
invitación insertando la fila `kind='call'` en `gyste_notifications` y
su fila en `gyste_call_invites`. Si la RLS viva no permite esa
inserción al cliente autenticado (pregunta P1 de la Misión 1, sin
respuesta aún), hay que crear antes la política INSERT limitada a
`kind='call'` con `actor_id = auth.uid()` (o un RPC equivalente). Sin
eso, la invitación push **no nace** (en silencio, sin error visible) y
las llamadas siguen funcionando por Realtime como hoy. La tabla 2.11
puede crearse igualmente; lo que queda bloqueado es solo el nacimiento.

**Verificación inmediata de la etapa:** las comprobaciones rápidas de
los 12 archivos pasan, y una consulta de catálogo confirma la
existencia de las tablas y los RPC nuevos, entre ellos los dos que
ChatGPT verificó ausentes:

```sql
select proname from pg_proc
 where proname in ('gyste_push_claim_record_v1','gyste_push_try_claim_send',
                   'gyste_push_subscribe_upsert','gyste_push_claim_retry_v1',
                   'gyste_push_claim_due_retries_v1');
-- deben salir las 5 filas
```

**Restauración si algo falla en esta etapa:** ninguna migración se
revierte (todas son aditivas e idempotentes; un archivo que falle a
mitad se corrige y se vuelve a ejecutar entero). La función viva v1
ignora todos estos objetos: **el servicio no se ve afectado** por esta
etapa aunque quede a medias.

### Qué pasa si se aplica fuera de orden (riesgos reales)

| Desorden | Consecuencia |
|---|---|
| Desplegar el código (Etapa 3) **antes** de 2.5 (envoltorio) | Cada `deliver` responde 500 `deployment_incomplete` y **no se envía ninguna notificación** hasta ejecutar el SQL. Fail closed a propósito: ningún trabajo se consume ni se pierde, pero el servicio queda mudo. Es el riesgo más grave del orden. |
| Desplegar antes de 2.6 (delivery log) | `deliver` falla cerrado: 500 `delivery_log_unavailable`, sin envíos. |
| Desplegar antes de 2.7 (subscribe atómico) | Los registros de suscripción nuevos responden 500 `server_error` (los dispositivos nuevos no pueden registrarse; los ya registrados siguen recibiendo). |
| 2.7 antes de 2.1 | El RPC depende del índice único `(user_id, device_id)` y de `updated_at`: sin ellos, el registro atómico no puede garantizar el límite. |
| 2.9 antes de 2.8 | `ALTER TABLE` sobre una tabla inexistente: el archivo v02 falla (sin daño; ejecutar 2.8 y repetir 2.9). Si la tabla de receipts no existiera en absoluto al desplegar, la acción `receipt` devolvería 500 y la mitigación de duplicados degradaría a reenviar — la entrega no se ve afectada. |
| 2.12 antes de 2.4 | `ALTER TABLE` sobre tabla inexistente: falla sin daño. Y al revés: desplegar el código v2.4.2 **sin** 2.12 → `retry`/`retry_due` responden 500 `deployment_incomplete` y no procesan nada (`deliver` no se ve afectado). |
| 2.5 antes de 2.4 | El envoltorio inserta en `gyste_push_failed_deliveries`: sin la tabla, el archivo falla sin daño. |
| Cron (Etapa 5) antes de desplegar la función nueva | La v1 viva no conoce `retry_due`: llamadas rechazadas cada 5 minutos (ruido en los registros de pg_net, sin envíos indebidos). |
| Generar claves VAPID nuevas en cualquier momento | Todas las suscripciones existentes quedan huérfanas: silencio total de notificaciones hasta que cada usuario se re-suscriba. |

## ETAPA 3 — Despliegue de la función v2.5 + v2.4.2

Precondición: Etapas 0, 1 y 2 completas y verificadas.

1. Copiar la carpeta canónica a `supabase/functions/gyste-push-v2/` del
   repositorio (sustituye el código; no borrar ni mover nada más) y, si
   hay Deno disponible, ejecutar antes la batería de validadores:
   `deno test --allow-none supabase/functions/gyste-push-v2/validators.test.ts`.
2. Desplegar manteniendo la verificación JWT desactivada:
   ```bash
   supabase link --project-ref fmmsfyenevlordrupzdw
   supabase functions deploy gyste-push-v2 --no-verify-jwt
   ```
   **Crítico:** la función está activa con `verify_jwt: false`
   (confirmado por ChatGPT). La entrega por trabajo no lleva JWT: si se
   desplegara con verificación JWT, la puerta de enlace rechazaría las
   entregas y el push quedaría roto.
3. **Verificación inmediata:**
   - El panel (Edge Functions) muestra `gyste-push-v2` con una revisión
     nueva (ya no la 1); anotarla en la #15.
   - El GET de la función devuelve `{publicKey}` y es **la misma clave
     pública** anotada en la Etapa 0.
   - Pasos 0 y 1 del protocolo de `INSTRUCCIONES_PUSH.md` §6 con dos
     cuentas: la suscripción se registra (fila en
     `gyste_push_subscriptions`) y un mensaje con la app del
     destinatario cerrada produce entrega con resultado por dispositivo.
   - Una llamada a `retry`/`retry_due` sin migración ya no es posible
     (la migración está hecha): `retry_due` sin secreto debe responder
     503 `cron_not_configured`, no 500.
4. **Restauración si falla:** redesplegar la v1 respaldada (Etapa 0,
   plan de restauración) y repetir los pasos 0–1. El SQL se queda.

## ETAPA 4 — Cliente: parche de llamadas r106, parche de la Misión 1 y sw.js nuevo

Base de ambos parches: la rama acumulativa de ChatGPT en su cabeza
`a94d20e` (r105). Se aplica sobre esa rama (o su equivalente de
pruebas), **nunca** directamente sobre producción sin pasar el
protocolo de la guía.

Orden dentro de la etapa:

1. **Primero el parche de llamadas r106**
   (`gyste-calls-audit-r106.patch` + el módulo nuevo
   `gyste-call-blockwatch-v01.mjs`): su autor lo verificó con
   `git apply --check` sobre `a94d20e` con resultado byte a byte.
   Aporta el watchdog de reconexión, las rondas de answer (001-B), el
   bloqueo de cambio de cámara, la caducidad única en señalización, la
   desactivación explícita del tema individual y el diagnóstico con
   origen de par.
2. **Después, el parche de cliente de la Misión 1**
   (`gyste-mision1-cliente.patch`, 9 hunks, 3 archivos): también
   verificado por su autor con `git apply --check` sobre `a94d20e`,
   **pero no sobre el resultado de aplicar r106**. Ambos parches tocan
   `index.html` y el entorno del módulo de llamadas, así que:
   - Ejecutar `git apply --check` del parche de la Misión 1 **después**
     de aplicar r106 y **antes** de aplicarlo de verdad.
   - Si el check falla: **detenerse y reportarlo en la #15**; no forzar
     ni aplicar a mano sin avisar. La zona de posible solape es pequeña
     (r106 añade 2 líneas en `index.html` —el evento
     `gyste-blocks-changed`— y reescribe el módulo de llamadas; la
     Misión 1 añade los oyentes del SW, la clave de dispositivo en la
     suscripción y la consulta de la invitación persistida).
3. **Sustituir `sw.js`** por el de la Misión 1 (sustitución completa del
   archivo en la raíz). ⚠️ No aplicar además el antiguo «fragmento para
   sw.js» del paso 14 de `INSTRUCCIONES_PUSH.md` (receipt con JWT):
   quedó **sustituido** por este `sw.js` nuevo (receipt por vale +
   firma del dispositivo, sin JWT). Aplicar ambos duplicaría listeners.
4. **Verificación inmediata:** la app carga sin errores de consola; el
   SW nuevo se activa (herramientas de desarrollo → Service Workers);
   al re-suscribir un dispositivo, su fila en `gyste_push_subscriptions`
   gana `device_public_key` y la respuesta de `subscribe` dice
   `device_key: "stored"`; en consola/red **no** debe intentarse
   ninguna suscripción al tema `gyste-call:v1:<uid>` (error 005 de
   r106: retirado a propósito).
5. **Restauración si falla:** revertir los commits de cliente de esta
   etapa en la rama de pruebas (para r106 vale su propia reversión:
   `git revert` del commit que lo aplique, o restaurar los 3 archivos
   modificados desde `a94d20e` y retirar
   `gyste-call-blockwatch-v01.mjs`), y restaurar el `sw.js` anterior
   desde la rama acumulativa. La función y el SQL desplegados son
   compatibles con el cliente anterior (la v2.5 acepta la suscripción
   de siempre; sin el SW nuevo simplemente no llegan receipts).

## ETAPA 5 — (Opcional, decisión de ChatGPT) Activar el re-impulso programado: pg_cron + pg_net

Solo si se decide activar `retry_due` automático. Sin esta etapa, los
trabajos `pending` solo se re-impulsan con la acción `retry` manual
(alternativa documentada en `INSTRUCCIONES_PUSH.md` §10) y nada se
re-impulsa solo.

1. Confirmar en el panel (Database → Extensions) que **pg_cron** y
   **pg_net** están activados; si no, activarlos. **No se dan por
   activados**: es una de las preguntas abiertas.
2. Tener `PUSH_CRON_SECRET` configurado en la función (Etapa 1) con un
   secreto largo y aleatorio.
3. En `push/push-cron-retry-v01.sql`, **rellenar en el editor SQL**
   (nunca en el archivo del repo) los dos marcadores:
   `<RELLENAR: SUPABASE_ANON_KEY>` con la anon key del proyecto y
   `<RELLENAR: PUSH_CRON_SECRET>` con **el mismo** secreto de la función.
4. Ejecutar el SQL: crea el trabajo `gyste-push-retry-due`, cada
   5 minutos, que llama a la función con `{ action:"retry_due" }` y la
   cabecera `x-cron-secret`. Frecuencia suficiente: el retroceso entre
   intentos es 1 min / 5 min / 15 min / 60 min, con máximo 5 intentos
   por trabajo (después la fila pasa a `dead`); más frecuencia no
   acelera nada.
5. **Verificación inmediata:** `select * from cron.job;` muestra el
   trabajo activo; tras una ejecución, `cron.job_run_details` y los
   registros de la función muestran la llamada `retry_due` con
   respuesta 200. Comprobación completa: paso 15 del protocolo
   (`INSTRUCCIONES_PUSH.md` §6).
6. **Restauración:** `select cron.unschedule('gyste-push-retry-due');`
   (obligatorio si se vuelve a la v1, ver Etapa 0).

## ETAPA 6 — Comprobación completa y publicación de resultados

Ejecutar la `GUIA_COMPROBACION_V25.md` entera (protocolo push pasos
0–16 de `INSTRUCCIONES_PUSH.md` §6, protocolo de la Misión 1 §6 y
protocolo de llamadas actualizado de r106) y publicar en la #15: la
revisión desplegada de la función, el resultado paso a paso con su
evidencia, y cualquier paso que no se haya podido ejecutar. Nada se
declara operativo sin esa publicación.

## Dependencias críticas (resumen de una línea)

Respaldo v1 → secretos → SQL 2.1→2.12 en orden (2.5, 2.7, 2.9, 2.10 y
2.12 tienen dependencias duras de tabla) → función con
`--no-verify-jwt` → cliente (r106 → Misión 1 → sw.js) → cron (opcional,
el último) → comprobación completa.

## Preguntas que siguen abiertas y afectan a esta ventana

1. **P1 (Misión 1):** ¿permite la RLS viva insertar en
   `gyste_notifications` con `kind='call'` y `actor_id = auth.uid()`?
   Sin respuesta, ver la condición del paso 2.11.
2. **P2 (Misión 1):** ¿qué mecanismo crea el trabajo (`job`) de entrega
   al nacer una notificación? No está versionado en el repo; se asume
   que el que sirve a los demás tipos servirá a `call`.
3. ¿Es `gyste_push_claim_v2` invocable desde otra función plpgsql
   dentro de la misma transacción? La atomicidad del envoltorio 2.5
   depende de ello (se asume que sí: función normal, sin transacciones
   autónomas).
4. ¿Están activos pg_cron y pg_net? Solo afecta a la Etapa 5.
5. Firma exacta de `can_contact` para activar el bloque marcado de
   `push-call-invites-v01.sql` (la política activa mientras tanto:
   `caller_id = auth.uid()` + el bloqueo bilateral de la función al
   entregar).
