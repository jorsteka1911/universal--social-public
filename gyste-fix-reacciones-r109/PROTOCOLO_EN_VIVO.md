# GYSTE r109 — Protocolo de verificación en vivo: «Quiénes reaccionaron»

Para ChatGPT, en el despliegue de prueba, **después** de aplicar los dos parches
y copiar `gyste-reactores-v01.mjs` a la raíz. Sin este protocolo aprobado,
la función no se declara terminada.

Cuentas necesarias: **A** (autora), **B** y **C** (reaccionan). Las tres con
perfil completo (nombre y, si puede ser, foto) para poder juzgar los avatares.

## P0 — Preparación

1. A publica una publicación **pública** de solo texto: «Prueba r109».
2. A publica un álbum de **2 o más fotos** (para el paso P8).
3. B y C entran con sus cuentas y localizan ambas publicaciones.

## P1 — El contador dice la verdad sin que yo reaccione (R109-1)

1. B reacciona ❤️ a «Prueba r109».
2. A **recarga** Inicio (sin haber reaccionado ella).
3. **Esperado:** el botón dice «❤️ Ver reacciones · 1» desde el primer pintado.
   Si dice «· 0», el total real no está llegando (revisar que el módulo está
   en la raíz y que `loadReactionTotals` no está fallando; anotar también el
   resultado de la verificación V3 sobre `posts.likes`).

## P2 — Abrir la lista (R109-2, R109-3, R109-4)

1. A toca «❤️ Ver reacciones · 1».
2. **Esperado:** se abre el panel bajo la publicación con **una fila**: avatar
   de B, su nombre, «❤️ Me encanta». Nada de «No se pudieron cargar las
   reacciones.» (si aparece, anotar el resultado de V1: probablemente el
   panel antiguo fallaba por `created_at` y hay que revisar qué devuelve
   ahora la consulta sin esa columna).
3. A toca el nombre de B → se abre el perfil de B.
4. A vuelve a tocar el botón → el panel se cierra.

## P3 — Cambiar de reacción no duplica la fila

1. B cambia su reacción a 😂.
2. A cierra y reabre el panel.
3. **Esperado:** sigue habiendo **una** fila de B, ahora «😂 Me divierte», y
   el contador sigue en «· 1».

## P4 — Quitar la reacción

1. B retira su reacción (toca 😂 otra vez en el selector).
2. A recarga y abre el panel.
3. **Esperado:** contador «❤️ Ver reacciones · 0» y panel con
   «Todavía no hay reacciones.».

## P5 — Mi reacción va primero

1. B reacciona 🔥 a «Prueba r109».
2. A reacciona 👍 a su propia publicación.
3. A abre el panel.
4. **Esperado:** primera fila la de A con «👍 Me gusta · Tú»; segunda la de B.

## P6 — Bloqueo mío: el bloqueado desaparece de MI lista (R109-4)

1. Con la reacción de B (🔥) puesta, A bloquea a B desde su perfil.
2. A abre el panel de «Prueba r109».
3. **Esperado:** B **no aparece**. (La fila de A sí.)
4. **Anotar:** el contador puede seguir contando la fila de B (cuenta filas
   de la tabla; el panel filtra). Es la diferencia documentada en
   INSTRUCCIONES_CHATGPT.md — si se quiere contador también filtrado, hace
   falta vista/RPC de servidor, decisión aparte.
5. A desbloquea a B al terminar el paso.

## P7 — Bloqueo inverso: depende de la política del servidor (V2)

1. B bloquea a A.
2. A abre el panel de una publicación donde B haya reaccionado.
3. **Anotar qué se ve** (si B aparece o no) y compararlo con la política
   SELECT real de `reactions` (verificación V2). Desde el cliente no hay
   resultado «correcto» prefijado: este paso **mide** la política vigente.
4. B desbloquea a A al terminar.

## P8 — Fotos de álbum (parche de fotos, R109-5)

1. B reacciona 🤗 a la primera foto del álbum de A.
2. A abre el álbum y toca «Ver reacciones · 1» bajo esa foto.
3. **Esperado:** una fila con avatar de B, su nombre y «🤗 Me importa»;
   el nombre abre el perfil de B.
4. B retira la reacción → al reabrir: «Todavía no hay reacciones.».

## P9 — Regresión: reaccionar sigue igual que antes

1. En publicaciones: reaccionar, cambiar y quitar desde el selector de
   emojis funciona, y el contador se actualiza **al momento**, sin recargar
   (camino de `paintPostReaction`).
2. En fotos: reaccionar/cambiar/quitar funciona y el botón de la foto se
   actualiza.
3. Las publicaciones editoriales siguen mostrando solo su total (sin lista),
   como hasta ahora.
4. El feed carga con normalidad en las vistas Inicio, perfil, guardados y
   vídeos (los totales nuevos se cargan en `prepareCards`, común a todas).

## Criterio de aprobado

- P1–P6 y P8–P9 con el resultado esperado.
- P7 **anotado** (no aprobado/suspendido: es medición de la política V2).
- Cualquier «No se pudieron cargar las reacciones.» en P2/P8 es suspenso
  hasta diagnosticar (consola del navegador + V1/V2).
