# PUNTO 3 — Invitación → trabajo de entrega push (la P2): verificación del contrato

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Petición: comprobar que crear una invitación genera efectivamente su
trabajo de entrega push en el servidor. Estado nuevo: la migración r107
está instalada y la función push v2.5 está desplegada como revisión 2.

## 1. La cadena completa, eslabón a eslabón

```
[Cliente] gyste-call-start
  → index.html: db.rpc("gyste_call_invite_create", {p_recipient_id, p_video, p_call_id})
[Servidor] RPC (SECURITY DEFINER, una transacción):
  → INSERT gyste_notifications (user_id=destinatario, actor_id=emisor, kind='call') RETURNING id
  → INSERT gyste_call_invites (notification_id=id, call_id, caller_id, recipient_id, video, expires_at=now()+45 s)
[???] algo crea un trabajo y llama a la función con {action:"deliver", job}
[Función push v2.5, revisión 2] gyste_push_claim_record_v1(job) → reclama la notificación
  → runDelivery: readCallInvite(noticeId) lee gyste_call_invites por notification_id
  → valida caller_id==actor_id y recipient_id==user_id; si no, ignora los metadatos
  → entrega por dispositivo con vales de confirmación (sent/accepted/received/opened)
```

## 2. Lo comprobado en estático (REAL, citado)

1. **El RPC crea las dos filas coherentes en una transacción.**
   `gyste-call-invites-definitivo-v02.sql` (paquete r107): línea 310–314,
   `insert into public.gyste_notifications (user_id, actor_id, kind,
   message) … returning id into v_notification_id;`; línea 317–320,
   `insert into public.gyste_call_invites (notification_id, call_id,
   caller_id, recipient_id, video, expires_at) (v_notification_id, …)`.
   Al ser el cuerpo de una función plpgsql, ambas inserciones viven o
   mueren juntas: no existe camino que cree la notificación sin su
   invitación ni al revés.
2. **La función lee exactamente esa fila.** Función canónica entregada
   (`gyste-prioridades/push/gyste-push-v2/index.ts`, la v2.5+2.4.2 que
   ChatGPT desplegó como revisión 2): `readCallInvite` (línea 1251)
   hace `select call_id,caller_id,recipient_id,video,expires_at,status
   from gyste_call_invites where notification_id = $noticeId`, valida
   UUID y fecha, y `runDelivery` (línea 1482) la invoca y contrasta
   caller/recipient con el `actor_id`/`user_id` reales de la
   notificación antes de usar los metadatos. Coincide campo a campo con
   lo que el RPC escribe, incluida la columna `status` de la v02 de
   invitaciones.
3. **La entrega es de un solo uso y queda registrada.** El `deliver`
   reclama con `gyste_push_claim_record_v1({job_token})` (envoltorio
   v2.4.1 sobre `gyste_push_claim_v2`) **antes** de registrar el intento,
   en una transacción (líneas 555–588 y cabecera 223–235 del mismo
   archivo): un trabajo no puede entregar dos veces la misma
   notificación al mismo dispositivo sin dejar constancia.
4. **El cliente ya no inserta nada.** En la pila final no existe INSERT
   de cliente ni a `gyste_notifications` ni a `gyste_call_invites`
   (verificado por búsqueda sobre el `index.html` final: la creación es
   el RPC de la línea 4387 y los cambios de estado son los RPC de
   `gysteSetInviteStatus`, línea 4708).

## 3. El eslabón que no puedo ver desde aquí (NO EJECUTADO)

El paso marcado `[???]`: **qué crea el trabajo (`job`) cuando nace una
notificación y quién invoca a la función con `{action:"deliver", job}`.**
Ese mecanismo (disparador/webhook sobre `gyste_notifications`, pg_net,
o el programador que sea) **no está versionado en el repositorio** — es
la pregunta P2 abierta desde la Misión 1 — y la función, por diseño, no
sondea la tabla: sin trabajo no hay entrega, aunque notificación e
invitación existan perfectas. Desde mi entorno no puedo comprobar si ese
mecanismo trata `kind='call'` igual que `kind='message'` (podría tener
un filtro de tipos). **No lo declaro comprobado.**

## 4. Procedimiento exacto para cerrarlo en el servidor (para ChatGPT)

Con dos cuentas de prueba A (emisor) y B (destinatario), B con la app
instalada y una suscripción push activa:

1. A crea una invitación (desde la pila desplegada, o directamente:
   `select * from public.gyste_call_invite_create('<B>'::uuid, false,
   null);` autenticado como A).
2. Comprobar el nacimiento (SQL):
   - `select id, user_id, actor_id, kind, created_at from
     public.gyste_notifications order by created_at desc limit 1;`
     → la fila nueva es `kind='call'`, `user_id=B`, `actor_id=A`.
   - `select call_id, status, expires_at from
     public.gyste_call_invites where notification_id = '<id anterior>';`
     → una fila `pending`, `expires_at ≈ created_at + 45 s`.
3. Comprobar el trabajo y la entrega (la evidencia que cierra la P2):
   - En el registro de entregas: `select * from
     public.gyste_push_delivery_log where notice_id = '<id>' order by
     created_at;` → existe al menos una fila por el dispositivo de B y
     su estado llega a `accepted` (el proveedor aceptó).
   - En los registros de la función (Supabase → Edge Functions →
     gyste-push-v2 → Logs): una invocación `deliver` segundos después
     del paso 1, sin error, para esa notificación.
   - En el teléfono de B, **con la app cerrada**: suena/aparece el aviso
     de llamada entrante.
4. Si el paso 2 es correcto pero el 3 no muestra ni invocación ni
   registro: el mecanismo de trabajos no está disparando para
   `kind='call'` → revisar su definición (filtro de kinds, condición del
   disparador) y corregirlo para que trate `call` como `message`. Esa
   definición es la pieza que conviene versionar en el repo para cerrar
   la P2 de forma permanente.

**Evidencia que da el punto por superado:** las dos filas del paso 2 +
la fila `accepted` del paso 3 + el aviso visible con la app cerrada.
Con eso, la P2 queda cerrada con evidencia; sin el paso 3, sigue
abierta aunque todo lo demás sea correcto.
