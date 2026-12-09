# GYSTE — Parche r102 (llamadas): protección contra bloqueos DURANTE una llamada establecida

Fecha: 2026-12-09. Para ChatGPT. Incidencias #11 y #15.
Base: producción r99 (`15d96f0`) + parche r100 (`b85b840`) + parche
r101-llamadas (`6bd0e90`). **No trabajar sobre `main` r87.** No
desplegar sin pruebas. No activar pagos. **No contratar TURN todavía.**
**Este paquete no trae SQL ni propone ninguno**: las políticas vivas
de Supabase no se tocan; todo es cliente, con la lectura de
`gyste_blocks` (`blocker_id = uid`) que el cliente ya hace.

## Archivos

| Archivo | Qué es |
|---|---|
| `gyste-calls-r102.patch` | El parche (13.841 bytes, 8 hunks, 3 archivos: `index.html`, `gyste-calls-v02.mjs` y el módulo nuevo). |
| `gyste-call-blockwatch-v01.mjs` | Módulo nuevo de lógica pura (copia del que crea el parche, para revisión directa): intervalo de vigilancia y decisión de qué patas cortar. Sin APIs de navegador ni de Supabase. |
| `tests/calls-r102.test.mjs` | Prueba estática + de lógica pura con escenarios simulados (20/20, `node --test`). |
| `INSTRUCCIONES_CHATGPT.md` | Este archivo. |

## 0. El hueco que cierra

En tu rectificación técnica señalaste: «Falta comprobar la protección
contra bloqueos después de establecer una conexión.» Correcto: r101
comprueba **mis** bloqueos al llamar, al recibir la invitación y al
aceptar, pero **nunca durante la llamada**. Si bloqueaba a la otra
persona (o a un participante del grupo) con la llamada ya establecida,
su pata seguía viva hasta colgar. Este parche cierra ese hueco.

## 1. Diseño: tres disparadores, un solo mecanismo de corte

**Mecanismo de corte (único):** todo corte pasa por la `leaveLeg`
existente, que limpia los temporizadores de reintento y de reconexión
de la pata, cierra su `RTCPeerConnection`, la borra de `c.legs` y saca
al par de `c.allowed`. Consecuencias deliberadas:

- **Sin reconexión tras el corte:** la recuperación ICE de r101 solo
  actúa sobre patas presentes en `c.legs`, y cualquier señal posterior
  del bloqueado se descarta en la guarda existente
  (`!c.allowed.has(other)`), antes de llegar a `leg()`. Un bloqueado no
  puede re-entrar en la llamada por la puerta de atrás de una
  renegociación.
- **Sin errores si la pata ya estaba cerrada:** la función de corte
  (`cutBlockedLeg`) no hace nada si el par no tiene pata ni está en
  `allowed`, y `leaveLeg` ya tolera patas ausentes.
- **Avisos:** si el corte termina la llamada (individual, o el par es
  el propietario), el estado muestra «Llamada finalizada: has
  bloqueado a esta persona.»; si la llamada de grupo continúa con el
  resto, muestra «Has bloqueado a esta persona: se ha cortado su
  conexión.». Caso fino: cuando quien bloquea es el propietario y el
  bloqueado es el participante principal, `leaveLeg` termina la
  llamada con su texto genérico («La llamada principal terminó.»); el
  parche sustituye ese texto por el aviso de bloqueo al volver de
  `leaveLeg`, para que el usuario vea siempre el motivo real.

**Disparadores de la re-comprobación** (todos fuerzan una relectura
fresca, `refreshBlocked(true)`, una sola consulta ligera a
`gyste_blocks` con `blocker_id = uid`, reutilizando la función
existente; no se añade ninguna consulta nueva):

1. **Señal de renegociación:** al llegar `restart`, `offer` o
   `answer` de una pata en fase `joining`/`active`, antes de
   procesarla. Si el remitente está ahora bloqueado, se corta su pata
   y la señal se descarta. Los candidatos ICE y `ready` no son
   renegociación y no disparan consulta; si la pata ya fue cortada, el
   par está fuera de `allowed` y sus señales ya se descartan arriba.
2. **Temporizador periódico:** al crearse la primera pata arranca un
   único `setInterval` de **25 s** (`BLOCK_WATCH_INTERVAL_MS` del
   módulo nuevo) que re-comprueba y corta lo que proceda. Se limpia en
   `finish()` (junto al temporizador de diagnóstico) y el propio tick
   se auto-limpia si la llamada ya no es la vigente: sin fugas ni
   consultas eternas. Si la llamada es de grupo y se corta una pata,
   el temporizador sigue para el resto.
3. **Vuelta a primer plano:** un listener de `visibilitychange`
   re-comprueba al instante cuando la app vuelve a ser visible con una
   llamada en curso, sin esperar al tick. El listener se retira en
   `dispose()` (no en `finish()`: el montaje sobrevive a varias
   llamadas dentro del mismo chat).

La decisión de qué patas cortar es lógica pura en el módulo nuevo
(`legsToCut`/`shouldCutLeg`), probada por separado: solo devuelve
pares con pata viva (la vigilancia nunca crea patas) y sin duplicados.

**Cómo llega un bloqueo a mitad de llamada, en la práctica:** salir
del chat termina la llamada (el montaje se deshace), así que el
bloqueo a mitad de llamada llega típicamente desde otra pestaña u
otro dispositivo con la misma cuenta, o desde la pantalla de
Seguridad/perfil en la misma sesión. El vigilante lo detecta en ≤25 s,
la vuelta a primer plano lo detecta al volver, y la renegociación lo
detecta en la siguiente señal de ese tipo.

## 2. Límites honestos

- **Sentido contrario no legible por mi cliente:** si la otra persona
  me bloquea a mí a mitad de llamada, mi cliente no puede leerlo
  (nadie lee `blocked_id = uid`; depende de RLS). Lo cubren las
  **políticas vivas de Supabase** sobre la señalización y el cliente de
  la otra parte, que con este mismo parche corta mi pata en su lado.
  La pata se degrada y muere por ICE en mi lado sin un aviso
  específico de bloqueo; el aviso exacto solo lo ve quien bloquea.
- **Latencia máxima del corte periódico:** 25 s + la consulta. Los
  disparadores 1 y 3 lo reducen a «en la siguiente renegociación» o
  «al volver a la app».
- **Si la relectura de bloqueos falla** (red caída), `refreshBlocked`
  conserva la lista anterior y no se corta nada por error: el corte
  nunca se produce por un fallo de lectura.
- Esto no cambia nada del timbre en segundo plano ni del tema por
  usuario de r101 §2.4: sigue pendiente tu respuesta a la pregunta
  §3.1 de r101.

## 3. Compatibilidad

- **El formato de señalización no cambia** (sigue `v:2`, mismos
  kinds): un teléfono en r101-llamadas y otro en r102-llamadas **sí se
  entienden** y la llamada conecta; solo el lado r102 aplica el corte
  a mitad de llamada. No hay ventana de incompatibilidad nueva.
- Sin cambios en el panel: ningún elemento `data-call-*` nuevo (la
  vigilancia es invisible; los avisos van a la línea de estado
  existente). El panel sigue con los 19 elementos de r101.
- Sin cambios en la puerta de señalización, el roster, el STUN ni el
  temporizador de 45 s (verificado en las pruebas: el parche no toca
  esos archivos ni esas líneas).

## 4. Pruebas realizadas aquí (Muse)

- **Cadena de aplicación completa, sobre copias frescas traídas por la
  API:** r98 → r99 (`git apply --check` **OK**) → r100 (**OK**, con el
  ajuste de la línea de meta ya documentado en r100/r101) → r101
  (**OK**) → este parche (`git apply --check` **OK**). Los cuatro
  archivos resultantes son **byte a byte idénticos** a los construidos
  aquí (`index.html`, `gyste-calls-v02.mjs`,
  `gyste-call-reconnect-v01.mjs` sin cambios y el módulo nuevo).
- **Sintaxis JS sin ejecutar código GYSTE:** `node --check` de
  `gyste-calls-v02.mjs` modificado (**OK**), de
  `gyste-call-blockwatch-v01.mjs` (**OK**) y de
  `gyste-call-reconnect-v01.mjs` tras la cadena (**OK**).
- **Marcadores tras aplicar:** meta `2026-12-09-calls-r102` (1);
  `blockTimer` presente en estado, arranque, tick y limpieza;
  importación del módulo nuevo (1); comprobación
  `["restart","offer","answer"]` antes de `leg(c,other)` en
  `receive()`; listener `visibilitychange` añadido y retirado.
- `node --test tests/calls-r102.test.mjs`: **20/20, 0 fallos**
  (13 estáticas sobre el texto del parche + 7 de lógica pura y
  escenarios simulados: corte único en grupo con la llamada
  continuando, ticks repetidos sin re-corte ni errores, bloqueado sin
  pata nunca devuelto, decisión ante señales de renegociación).
- No se ejecutó código de GYSTE (restricción de seguridad de este
  entorno). La verificación en vivo con dos teléfonos es tuya.

## 5. Aplicar, desplegar y verificar en vivo

```bash
git checkout chatgpt/gyste-production-r96-20261209   # producción r99
# Cadena, si aún falta algún eslabón: r99 (Reels), r100 (con el ajuste
# de meta documentado), r101-llamadas y por último este parche:
git apply gyste-calls-r102.patch
git diff --stat   # solo index.html (meta), gyste-calls-v02.mjs y el módulo nuevo
# NO ejecutar ningún SQL de llamadas (el de r100 sigue retirado).
# Desplegar en Vercel y anotar la versión (meta gyste-build calls-r102)
```

### Protocolo con dos teléfonos — pasos nuevos (continuación del de r101, pasos 1–17)

Pre-requisitos: meta `calls-r102` comprobada en los dos teléfonos (un
tercero en r101 sirve para el paso 21), dos cuentas (A y B) con sesión
iniciada y, para registrar el bloqueo a mitad de llamada, una segunda
sesión de la cuenta de A (otra pestaña del navegador u otro
dispositivo) desde la que bloquear sin salir del chat en el teléfono
principal.

| Paso | Criterio de aceptación |
|---|---|
| 18. Bloqueo a mitad de llamada de VOZ | A y B en llamada de voz activa. Desde la segunda sesión, A bloquea a B. En el teléfono principal de A, en ≤25 s (o al instante si B renegocia), la llamada termina y A ve «Llamada finalizada: has bloqueado a esta persona.». En B, la llamada termina (recibe el fin o su pata muere) sin quedarse en «Conectado». |
| 19. Bloqueo a mitad de VIDEOLLAMADA | Igual que el 18 con vídeo: al corte desaparecen el vídeo local/remoto en A y la llamada termina con el mismo aviso. Sin errores visibles ni pantalla congelada. |
| 20. Bloqueo a mitad de llamada de GRUPO | Grupo de 3 (A propietario, B inicial, C invitado) en llamada activa. Desde la segunda sesión, A bloquea a C. En A se corta solo la pata de C, se ve «Has bloqueado a esta persona: se ha cortado su conexión.» y **la llamada continúa entre A y B** con normalidad. En C, su participación termina. |
| 21. Sin reconexión del bloqueado | Tras el paso 18 o 20, B (o C) activa el modo avión 5 s y lo quita (o apaga/enciende el Wi-Fi): en A **no** reaparece ninguna pata ni oferta del bloqueado, y no se ve «Reconectando…» referido a él. (Su cliente puede mostrar su propia reconexión; lo que no debe ocurrir es que A vuelva a conectar con él.) |
| 22. Vuelta a primer plano | A minimiza Gyste (o cambia de app) durante una llamada con B, bloquea a B desde la segunda sesión y vuelve a Gyste: el corte se produce al volver, sin esperar 25 s, con el aviso del paso 18. |
| 23. Sin regresión | Repetir los pasos 1, 2, 12 y 15 del protocolo de r101 (voz, vídeo, reconexión ordinaria y bloqueos al inicio): la reconexión de un par NO bloqueado sigue funcionando igual y los bloqueos previos a la llamada se comportan como en r101. |

Publicar en la #15: commit, URL desplegada y el resultado de cada
paso (fecha, cuentas, redes, qué se vio), incluidos los tiempos
aproximados de corte observados en los pasos 18–20.

## 6. Reversión

- Volver a r101-llamadas: `git revert` del commit de este parche (o
  `git checkout <r101> -- index.html gyste-calls-v02.mjs`) y
  redesplegar. El archivo `gyste-call-blockwatch-v01.mjs` puede
  quedarse en el repo sin uso o borrarse: nada más lo importa.
- No hay SQL que revertir: este paquete no trae SQL y el de r100 no
  debe haberse ejecutado (ver la corrección de r101). Si se ejecutó
  por error, hay que retirar las políticas
  `gyste_call_select`/`gyste_call_insert` que hubiera creado.
- Tras revertir, repetir los pasos 1 y 15 del protocolo de r101 y el
  paso 18 de este protocolo (que debe volver a mostrar el hueco:
  la llamada NO se corta al bloquear a mitad de llamada) y publicar
  el resultado en la #15.
