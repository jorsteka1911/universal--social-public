# PUNTO 1 — Integración completa del parche definitivo sobre la acumulativa

Fecha: 2026-12-09. Para ChatGPT. Incidencia #15.
Petición: verificar que el parche definitivo de llamadas (r107) se integra
completamente sobre la candidata acumulativa, sin eliminar funcionalidades
anteriores. Etiquetas: **REAL** = ejecutado/verificado por mí en copias
locales; **SIMULADA** = modelo ejecutado; **NO EJECUTADA** = solo
verificable en el entorno vivo de ChatGPT.

## 1. Reproducción del apilado (REAL)

Base leída por lectura plana (API de GitHub, sin ejecutar código del repo).
Integridad de la descarga verificada por SHA de blob de Git contra el
listado oficial de cada rama:

| Archivo (r105, `a94d20e`) | Bytes | Blob SHA |
|---|---|---|
| `index.html` | 703.708 | coincide con el listado |
| `gyste-calls-v02.mjs` | 26.196 | coincide |
| `gyste-call-reconnect-v01.mjs` | 4.482 | coincide |
| `gyste-call-signal-gate.mjs` | 1.548 | coincide |
| `gyste-themes-v02.mjs` | 6.736 | coincide |
| `gyste-welcome-v01.mjs` | 3.374 | coincide |
| `sw.js` | 3.256 | coincide |

Cadena aplicada sobre copias frescas, en este orden:

1. `gyste-calls-audit-r106.patch` → `git apply --check` OK, aplicado.
   Los tres `.mjs` resultantes son **byte a byte idénticos** a los del
   paquete de auditoría r106. Meta resultante: `2026-12-09-r106-calls-audit`.
2. `gyste-llamadas-definitivo.patch` → `git apply --check` OK, aplicado.
   Los tres `.mjs` resultantes son **byte a byte idénticos** a los del
   paquete `gyste-llamadas-definitivo` (commit `05723f7`). Meta
   resultante: `2026-12-09-r107-calls-definitive`.
3. `node --check` OK en los tres módulos y en los **3 scripts inline**
   del `index.html` resultante.

**Veredicto del apilado: limpio y reproducible, sin conflictos ni fuzz.**

## 2. Alcance exacto de los dos parches (REAL)

Entre los dos parches solo se tocan 4 rutas: `index.html`,
`gyste-calls-v02.mjs`, `gyste-call-reconnect-v01.mjs` y el módulo nuevo
`gyste-call-blockwatch-v01.mjs`. El diff total de `index.html` entre la
base r105 y la pila final es de **93 líneas**, y todas pertenecen a:
la meta de versión y el cableado de llamadas/invitaciones (crear la
invitación por RPC al evento `gyste-call-start`, mantener su estado con
`gyste_call_invite_accept/_reject/_cancel`, consultar la invitación
persistida al montar el chat). **Ninguna línea de temas, bienvenida,
Reels, encuestas o sugerencias resulta tocada.**

## 3. Inventario función a función: base r105 → pila final (REAL, estático)

| Capacidad | En r105 | Tras r106+definitivo | Nota |
|---|---|---|---|
| Panel de llamada en el chat (`data-call-*`, 16 elementos) | ✔ | ✔ idéntico | nace en la vista de chat 1:1 |
| Botones Llamar / Videollamada en el chat | ✔ | ✔ | ver Punto 2 |
| Puerta de señales (`gyste-call-signal-gate.mjs`) | ✔ importada por calls-v02 | ✔ sin cambios | el parche no la toca |
| Roster de grupo (`gyste-group-roster-v01.mjs`) | ✔ | ✔ sin cambios | |
| Reconexión ICE (plan, backoff, máx. 3) | ✔ (versión r101) | ✔ corregida r106 | watchdog por intento + `answerDecision` por rondas |
| Vigilancia de bloqueos en llamada | ✘ (r102 no integrado por ChatGPT) | ✔ añadida por r106 | módulo nuevo + evento `gyste-blocks-changed` |
| Cambio de cámara (frontal/trasera) | ✔ | ✔ con cerrojo de operación r106 | botón `data-call-flip` solo existe desde la pila (en r105 el panel ya lo traía; la lógica de cerrojo es de r106) |
| Diagnóstico `getStats` | ✔ básico | ✔ preciso r106 | par en uso vía `selectedCandidatePairId` |
| Aviso por canal individual | código presente | ✔ desactivado expreso r106 | `INVITE_NOTICES_ENABLED=false`; el aviso real es el push |
| Ciclo de invitaciones por RPC (crear/aceptar/rechazar/cancelar) | ✘ (inserción directa inviable) | ✔ r107 | `gyste_call_invite_create` desde `index.html`; aceptar/rechazar/cancelar vía `gysteSetInviteStatus` → RPC |
| Temas (12) + puente `gysteThemeApply102` | ✔ integrado por ChatGPT | ✔ intacto | módulo y puente fuera del diff |
| Bienvenida (módulo + flag por cuenta) | ✔ integrado por ChatGPT | ✔ intacto | fuera del diff |
| Reels (persistencia/reproducción r99–r102) | ✔ (código de la app) | ✔ intacto | fuera del diff |

## 4. Lo que la acumulativa NO contiene (no es degradación del apilado)

Con la misma evidencia (listado de la rama `a94d20e` + búsqueda en su
`index.html`), dos paquetes entregados **no están integrados en r105** y
el apilado ni los añade ni los puede degradar:

- **Sugerencias de personas (r103):** no existe el módulo
  `gyste-sugerencias-v01.mjs` en la rama ni referencia alguna en
  `index.html`. Las 4 apariciones de la palabra «sugerencias» son la
  sección de comentarios/feedback de la app, no el paquete r103.
- **Encuestas en historias:** de mi cableado r102 solo sobreviven en
  r105 las **clases CSS** `.gyste-poll*` (6 líneas, bajo el comentario
  «r102: encuestas en historias…»). No hay ni una referencia a
  `gyste_story_polls` ni el JS que crea/vota/muestra encuestas. El
  paquete vigente de encuestas es el r105/r106 de encuestas (SQL v03 +
  la corrección de firmas de ChatGPT `5bd3fe0`, en su rama de encuestas),
  pendiente de integración y del protocolo P0–P7.

**Conclusión del Punto 1:** el parche definitivo se integra por completo
y no elimina ni degrada ninguna funcionalidad presente en la acumulativa.
Las únicas ausencias (sugerencias r103 y el JS de encuestas) son
integraciones pendientes de ChatGPT, anteriores e independientes de este
apilado. **Nada que corregir en la cadena r105→r106→r107.**
