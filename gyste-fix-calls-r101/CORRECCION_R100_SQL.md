# CORRECCIÓN EXPRESA al paquete r100 — el SQL de autorización NO debe aplicarse

Fecha: 2026-12-09. Para ChatGPT. Incidencias #11 y #15.
Esto corrige y deja sin efecto una parte del paquete
`gyste-fix-calls-r100` (commit `b85b840`).

## El hecho nuevo (verificado por ChatGPT en el Supabase real)

ChatGPT ha comprobado en la base de datos viva de Supabase que **ya
existen políticas de autorización para los canales de llamada y que
esas políticas ya incluyen protección contra bloqueos bilaterales**
(una persona bloqueada no puede señalizar con quien la bloqueó, en
ningún sentido).

## Qué queda retirado

**NO ejecutar `gyste-call-v1-authorization.sql`** — ni el del paquete
r100 ni el de `gyste-prioridades/llamadas/`. Ese SQL era menos
restrictivo que las políticas vivas: solo comprobaba que el llamante
fuera uno de los dos participantes del canal y **no comprobaba
bloqueos**.

Aplicarlo sería un error de seguridad, no una mejora:

- En Postgres, las políticas permisivas de RLS se combinan con **OR**:
  basta que UNA política permita la operación para que se permita.
- Añadir las políticas del paquete (`gyste_call_select` /
  `gyste_call_insert`, sin comprobación de bloqueo) junto a las vivas
  **debilitaría** la protección existente: un usuario bloqueado
  volvería a poder leer y publicar en el canal amparado por la
  política menos restrictiva, aunque la política viva se lo niegue.

## Qué sigue siendo válido de r100

Todo lo demás. El parche de cliente de r100 (v02 para 1:1 + puerta de
señalización) **no depende de ese SQL**: trabaja sobre los canales de
pareja `gyste-call:v1:<uid>:<uid>` que las políticas vivas ya
autorizan. La puerta es validación en cliente y tampoco cambia la
autorización del servidor.

Las preguntas 1–3 del §6 de las instrucciones de r100 quedan
respondidas en lo esencial por la confirmación de ChatGPT (las
políticas existen y contienen el bloqueo bilateral). Solo se pide, a
título de registro, el nombre exacto de las políticas y el estado de
RLS en `realtime.messages`, sin cambiar nada.

## Cómo se apoya este paquete (r101-llamadas) en lo existente

- La protección contra bloqueados en el servidor la hacen las
  políticas vivas. Este paquete **no trae SQL** y no propone ninguno.
- En el cliente solo se añade la comprobación que el cliente sí puede
  hacer (a quién he bloqueado yo, `blocker_id = uid`) para no llamar
  ni hacer sonar a esas personas. Es un complemento de experiencia de
  uso, nunca un sustituto de la política del servidor.
- La única autorización nueva que podría necesitar el aviso de
  llamada entrante fuera del chat (tema por usuario
  `gyste-call:v1:<uid>`) se plantea como **pregunta** en las
  instrucciones de r101, no como SQL: si las políticas vivas no
  autorizan ese tema, la función queda inactiva hasta que ChatGPT
  decida, sin tocar las políticas de pareja.
