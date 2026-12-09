# GYSTE — Paquete de integración de llamadas (voz y vídeo)

Fecha: 2026-12-09. Para ChatGPT. Incidencia #11 (y #15).
Estado: en `main` r87 **no hay llamadas** (no hay `RTCPeerConnection` ni
interfaz de llamada). Existe una implementación real y sustancial, pero
**experimental y sin consolidar**, en la rama
`fix/gyste-auth-recovery-20261208` (commit `c96fad6`). Este paquete dice
exactamente qué extraer de esa rama, qué ejecutar y cómo cablearlo.
**No fusionar la rama completa**: tiene 32 commits por delante de `main`
con trabajo no relacionado (autenticación experimental, `gyste-ai-script`,
etc.). Solo se extraen los archivos de llamadas.

## 1. Archivos a extraer de la rama experimental

Desde la rama `fix/gyste-auth-recovery-20261208`, extraer **solo** estos:

| Archivo | Qué es | Tamaño aprox. |
|---|---|---|
| `gyste-calls-v02.mjs` | Módulo principal de llamadas (malla WebRTC, máx. 3 participantes) | 16 KB |
| `gyste-group-roster-v01.mjs` | Lista de miembros del grupo | — |
| `gyste-call-signal-gate.mjs` | Puerta de autorización de la señalización | — |
| `docs/gyste-call-v1-authorization.sql` | SQL de autorización de los canales Realtime (**autorizado: usar este, no el de Muse**) | — |

**No extraer** `gyste-calls-v01.js` (8 KB): es la versión anterior; se usa
v02. Guardarla solo como referencia si hace falta, sin cablearla.

Cómo extraerlos sin fusionar la rama (desde la raíz del repositorio):

```bash
git checkout main
git pull
git checkout fix/gyste-auth-recovery-20261208 -- gyste-calls-v02.mjs gyste-group-roster-v01.mjs gyste-call-signal-gate.mjs docs/gyste-call-v1-authorization.sql
git status
```

Comprobar que solo aparecen esos 4 archivos en el cambio. Si aparece
cualquier otro archivo, deshacerlo (`git restore --staged <archivo>` y
`git restore <archivo>`) y volver a extraer solo los 4.

## 2. Qué hace cada archivo (resumen de la auditoría)

- **`gyste-calls-v02.mjs`**: malla WebRTC directa, máximo 3 participantes.
  Cada pareja usa un canal privado autorizado de Supabase Realtime
  (`gyste-call:v1:<uid-a>:<uid-b>`). Invitación, aceptación, fin,
  incorporación de un tercer participante con aprobación del propietario
  y del otro participante, silenciar, apagar cámara, temporizador de 45 s
  y reintentos. Su propia cabecera advierte: «Experimental direct mesh,
  at most three participants. Each pair uses a private authorized
  Realtime topic. No TURN or background ring.»
- **`gyste-call-signal-gate.mjs`**: puerta de autorización de la
  señalización (solo los dos participantes pueden señalizar).
- **`gyste-group-roster-v01.mjs`**: lista de miembros del grupo.
- **`docs/gyste-call-v1-authorization.sql`**: autorización SQL de los
  canales Realtime en Supabase.

## 3. Límites que hay que asumir (no prometer lo que no existe)

1. **Solo STUN de Google** (`stun:stun.l.google.com:19302`), **sin TURN**.
   En redes móviles restrictivas o con NAT simétrico (habitual en Cuba)
   muchas llamadas no conectarán. Un TURN exige un servidor (p. ej.
   coturn) con coste y mantenimiento: **no activar servicios de pago sin
   autorización expresa de Jorge**. Primero probar y registrar qué redes
   fallan; la decisión sobre TURN se toma con esos datos.
2. **Sin timbre en segundo plano**: el destinatario debe tener el chat
   abierto («Llamadas de prueba: abre el chat en ambos teléfonos»).
3. **Máximo 3 participantes**, malla directa (no SFU). No anunciar
   llamadas grupales de más de 3 ni timbre en segundo plano hasta que
   existan y estén probadas.

## 4. SQL de autorización

Archivo: `gyste-call-v1-authorization.sql` (en este mismo paquete).

1. Extraer el SQL de la rama (`docs/gyste-call-v1-authorization.sql`) y
   compararlo con el de este paquete. Si difieren, **usar el de la rama**
   y anotar la diferencia en la incidencia #15.
2. Ejecutar el SQL elegido en el editor SQL de Supabase
   (proyecto `fmmsfyenevlordrupzdw`).
3. Verificar que las políticas existen:
   ```sql
   select policyname, cmd from pg_policies
     where schemaname = 'realtime' and tablename = 'messages'
     and policyname like 'gyste_call%';
   ```
   Deben aparecer `gyste_call_select` y `gyste_call_insert`.
4. **Aviso**: activar RLS en `realtime.messages` afecta a todo Realtime
   del proyecto. Antes de ejecutar, listar qué canales Realtime usa hoy
   la app; si hay otros canales en uso, necesitan sus propias políticas
   (ver el aviso del propio archivo SQL).

## 5. Cableado del panel (pasos exactos)

1. Obtener la referencia exacta de cableado de la rama (el `index.html`
   de la rama ya tiene el panel montado):
   ```bash
   git show fix/gyste-auth-recovery-20261208:index.html | grep -n "data-call-"
   ```
   Anotar las líneas y copiar el marcado del panel de llamada desde ahí.
2. Añadir el panel de llamada en la vista de chat con los elementos que
   espera `mountGroupCalls`:
   `data-call-audio`, `data-call-video`, `data-call-accept`,
   `data-call-reject`, `data-call-end`, `data-call-mute`, `data-call-cam`,
   `data-call-local`, `data-call-remote`, `data-call-add`,
   `data-call-pick`, `data-call-approve`, `data-call-deny`,
   `data-call-extra`, `data-call-note`, `data-call-status`.
3. Añadir los botones de llamada (voz y vídeo) en la cabecera del chat.
4. Montar el módulo con:
   ```js
   mountGroupCalls({ db, uid, peer, host, valid, createGroupRoster })
   ```
   con los mismos argumentos que usa la rama.
5. No cambiar el comportamiento de STUN: no añadir TURN ni servidores
   de pago.

## 6. Prueba de regresión y CI

1. Añadir una prueba de regresión (puerta de señalización + montaje con
   `RTCPeerConnection` simulado) en `tests/` del repositorio.
2. Añadir el paso correspondiente en `.github/workflows/gyste-regression.yml`
   (la CI solo ejecuta los archivos listados).
3. Ejecutar `node --test tests/` en local: todo debe pasar antes del commit.
4. Commit propio en rama, por ejemplo:
   `Integrate voice/video calls from experimental branch r91` (ajustar la
   versión según el meta vigente).

## 7. Despliegue

1. Subir el commit a `main` y dejar que Vercel despliegue producción.
2. Confirmar la versión desplegada (meta `gyste-build` o Ayuda →
   «Comprobar versión publicada»).
3. No anunciar las llamadas como disponibles hasta completar el protocolo
   de la sección 8.

## 8. Protocolo de prueba con dos teléfonos (voz y vídeo)

Pre-requisitos: la versión con llamadas desplegada, el SQL de autorización
ejecutado, y dos cuentas (A y B) con sesión iniciada en dos teléfonos
Android. **Los dos teléfonos deben tener el chat entre A y B abierto**
(no hay timbre en segundo plano). Anotar fecha, versión y cuentas.

### Paso 1 — Llamada de voz
1. Con A, pulsar el botón de llamada de voz en el chat con B.
2. **Qué debe verse en B:** pantalla de llamada entrante con el nombre de
   A y los botones Aceptar y Rechazar. **En A:** estado «Llamando…» y el
   temporizador.
3. B pulsa Aceptar.
4. **Criterio:** los dos se escuchan (hablar por turnos y confirmar que
   se oye). El temporizador avanza. No hay eco insoportable ni corte en
   los primeros 60 segundos.

### Paso 2 — Videollamada
1. Con A, pulsar el botón de videollamada en el chat con B. B acepta.
2. **Criterio:** cada uno ve su propia imagen (local) y la del otro
   (remota), con vídeo en movimiento (no una imagen congelada). El audio
   funciona a la vez que el vídeo.
3. A pulsa silenciar: B deja de oír a A. A lo quita: B vuelve a oír.
4. A apaga la cámara: B ve la imagen de A en negro o con avatar, y el
   audio sigue. A la enciende: vuelve el vídeo.

### Paso 3 — Rechazo
1. A llama a B. B pulsa Rechazar.
2. **Criterio:** en A aparece que la llamada fue rechazada (no se queda
   en «Llamando…» para siempre). En B no queda ninguna llamada activa.

### Paso 4 — Fin de llamada
1. A llama a B, B acepta, y A pulsa Finalizar.
2. **Criterio:** en los dos teléfonos la llamada termina y se vuelve al
   chat. Ninguno se queda con la pantalla de llamada ni con «Llamando…».

### Paso 5 — Temporizador de 45 segundos
1. A llama a B y B **no** contesta (no pulsa nada).
2. **Criterio:** a los 45 segundos la llamada termina sola y en A aparece
   un mensaje claro (sin respuesta), sin quedarse bloqueada en
   «Llamando…».

### Paso 6 — Redes distintas (la prueba de STUN)
1. A con datos móviles, B con Wi-Fi. Repetir el paso 1 (llamada de voz).
2. **Criterio:** anotar si conecta o no, y en qué red estaba cada uno.
   Si no conecta, es la limitación conocida de STUN sin TURN: **no
   inventar que funciona**. Repetir con los dos en Wi-Fi y con los dos
   en datos móviles, y registrar los tres resultados. Estos datos son
   los que decidirán si hace falta TURN (decisión de Jorge).

### Paso 7 — Tercer participante (grupo de 3)
1. Con A y B en llamada, A añade a C (tercera cuenta, tercer teléfono).
2. **Criterio:** C recibe la invitación; la incorporación exige la
   aprobación del propietario y del otro participante. Los tres se
   escuchan y se ven (en vídeo). Probar que un cuarto no puede entrar.

### Paso 8 — Tercer usuario no puede espiar (autorización)
1. Con A y B en llamada, intentar abrir el canal de esa llamada con la
   cuenta C sin invitación (si la app lo permite intentarlo) o comprobar
   en Supabase que C no recibe los mensajes de ese canal.
2. **Criterio:** C no escucha ni ve nada de la llamada de A y B.

## 9. Qué publicar en la incidencia #15 (y #11)

- Commit de integración en `main` y URL desplegada.
- Confirmación de que el SQL ejecutado fue el de la rama (o la
  diferencia, si se usó el de este paquete).
- Resultado de cada paso del protocolo (fecha, cuentas, redes, qué se
  vio en cada teléfono).
- Tabla de redes que conectan y redes que no (paso 6): es la evidencia
  para decidir sobre TURN.
- Si algún paso falla: qué se vio exactamente y en qué paso, sin
  declarar la llamada terminada.

## 10. Lo que NO incluye este paquete

- TURN (servidor de retransmisión): solo con decisión y autorización de
  Jorge, por su coste.
- Timbre en segundo plano.
- Llamadas grupales de más de 3 participantes.
- Vídeo en directo (Facebook Live): solo cuando las llamadas WebRTC
  funcionen (incidencia #11).
- Reescribir el código de llamadas: este paquete solo extrae, ejecuta el
  SQL, cablea y verifica lo que ya existe en la rama experimental.
