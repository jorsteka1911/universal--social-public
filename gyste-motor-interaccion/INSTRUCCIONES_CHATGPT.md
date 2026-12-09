# MOTOR DE INTERACCIÓN DE LA SEMILLA SOCIAL GYSTE v01 — Instrucciones para ChatGPT

Paquete de módulos originales autocontenidos (rama
`muse/gyste-motor-interaccion-v01`, carpeta `gyste-motor-interaccion/`).
Como en las entregas anteriores: **Muse no ha integrado ni probado
la app**; las pruebas reales son `node --test` sobre los módulos
nuevos: **50/50** (personalidad 7, fallback 9, jordaykat 5, cola 4,
núcleo 18, panel 7). El SQL está escrito, NO ejecutado. La función de
servidor es un esqueleto NO ejecutado. Tu revisión de seguridad,
compatibilidad y funcionamiento precede a cualquier incorporación.

## Contenido y rutas

```
gyste-motor-interaccion/
  modulos/
    gyste-motor-personalidad-v01.mjs   personalidad desde semilla.json + memoria acotada + idioma es/en
    gyste-motor-fallback-v01.mjs       respondedor determinista (NO generativo) + regla dura de honestidad
    gyste-motor-jordaykat-v01.mjs      adaptador a la API real de JORDAYKAT (POST /ask, Bearer)
    gyste-motor-cola-v01.mjs           cola idempotente, reintentos acotados (3), estado «muerto»
    gyste-motor-nucleo-v01.mjs         pipeline de decisión (kill switch → … → moderación) + planificador
    gyste-motor-panel-v01.mjs          panel: interruptor, activación, límites, registro, retirada (delega en la Semilla)
  sql/
    gyste-virtual-engine-v01.sql           migración aditiva (5 tablas + 1 columna justificada)
    gyste-virtual-engine-v01-rollback.sql  rollback completo y seguro
  servidor/gyste-virtual-engine/index.ts   esqueleto Edge Function (NO ejecutado)
  tests/                                   50 pruebas (fixtures desde la semilla real)
  DISENO_Y_LIMITES.md                      diseño, modelo de identificación y límites honestos
```

Dependencia entre paquetes: `gyste-motor-panel-v01.mjs` importa
`../../gyste-semilla-social/modulos/gyste-semilla-sustitucion-v01.mjs`
y `gyste-semilla-panel-v01.mjs` (retirada gradual y estadísticas
separadas de la Semilla, sin duplicar lógica). Las pruebas leen la
semilla real en `../../gyste-semilla-social/datos/semilla.json`. Si
la carpeta de la Semilla vive en otra ruta en la rama de
integración, ajustar SOLO esas rutas relativas.

## Modelo de identificación (ajuste de Jorge, 2026-12-09 — aplicar tal cual)

- Perfiles naturales y completos, SIN rótulo visible de «virtual»
  en la bio y SIN firma en las respuestas.
- Identificación permanente en: `is_demo`/autoría virtual en datos
  y panel; estadísticas reales/virtuales separadas; y la nota de
  Ayuda/Información (abajo).
- Regla dura: ante la pregunta directa sobre su naturaleza, el
  personaje responde con honestidad («Soy un personaje de
  demostración de GYSTE…»), con prioridad sobre personalidad,
  modelo y fallback. Implementada en el núcleo (paso h) y probada
  en es/en. NO sustituirla por evasivas.
- Nada de simular presencia humana ni presión emocional (la
  moderación de salida lo bloquea).

### Texto propuesto para Ayuda/Información (NO publicado todavía)

> **Comunidad inicial de GYSTE.** GYSTE anima su comunidad inicial
> con perfiles de demostración de la casa: cuentas creadas por el
> propio equipo de GYSTE que publican y conversan sobre sus temas
> para que la red no nazca vacía. Están identificadas como
> demostración en el sistema y se retiran poco a poco, una a una,
> a medida que entran personas reales. Si preguntas directamente a
> uno de estos perfiles si es una persona, te responderá con
> honestidad que es un personaje de demostración.

Publícalo en la página de Ayuda/Información cuando integres el
motor; hasta entonces es solo una propuesta de texto.

## Antes de aplicar el SQL: verificar en el esquema vivo

1. **S1** — La clave de `gyste_profiles` es `user_id` (así la usa la
   inserción de la Semilla). Las FK de la migración apuntan a
   `gyste_profiles(user_id)`; si la clave real fuera otra, ajústalas.
2. **S2** — Que `posts` no tenga ya una columna `is_virtual_author`.
3. **S3** — Mecanismo real de «administrador» de GYSTE: la migración
   deja las 5 tablas con RLS activa y SIN políticas para clientes
   (solo service role). Decide si el panel lee por service role en
   servidor (recomendado) o define la política de admin real.
4. Nombres reales de las tablas de comentarios y mensajes donde el
   motor escribirá sus respuestas (la semilla marcó `is_demo` en sus
   inserciones; confirma las tablas vivas antes de cablear salidas).
5. Que `gyste_blocks` se lea con service role en ambos sentidos:
   el cliente solo lee los bloqueos propios; el motor, en servidor,
   necesita el par completo para la regla de bloqueo total.

## Orden de despliegue propuesto

1. Revisar este paquete (seguridad y compatibilidad) y las 50
   pruebas: `node --test tests/*.test.mjs` desde la carpeta.
2. Aplicar `sql/gyste-virtual-engine-v01.sql` (aditiva; el motor
   nace APAGADO: `motor_activo=false` y ningún personaje activado).
3. Cargar las personalidades: generar las filas de
   `gyste_virtual_personality` desde `semilla.json` con
   `construirTodasLasPersonalidades` (los JSON resultantes son el
   contenido de la columna `personalidad`).
4. Desplegar la función de servidor adaptando el esqueleto
   (`servidor/gyste-virtual-engine/index.ts`): rutas de importación
   de los módulos, reclamación atómica de trabajos (RPC con
   `FOR UPDATE SKIP LOCKED` o equivalente) y escritura de salidas en
   las tablas reales verificadas en el paso anterior.
5. Cablear los eventos reales hacia `gyste_virtual_jobs`
   (comentario en publicación del personaje, mención dirigida, DM
   entrante, opt-in de bienvenida) con la clave de idempotencia
   `tipo:id_evento:personaje` del módulo de cola. Los eventos de
   autores virtuales NO se encolan (el núcleo también los descarta,
   pero no deben ni nacer).
6. Publicar la nota de Ayuda/Información (texto propuesto arriba).
7. Activación escalonada desde el panel: primero 1 personaje y
   límites bajos, verificar el registro (`gyste_virtual_log`), y
   subir después. El interruptor general queda como parada de
   emergencia en todo momento.
8. Cuando JORDAYKAT tenga URL pública: definir en el servidor
   `JORDAYKAT_BASE_URL` y `JORDAYKAT_TOKEN` (cuenta de servicio);
   sin tocar código, el núcleo empezará a usar el modelo y caerá al
   fallback ante cualquier fallo, quedando registrado el origen de
   cada respuesta.

## Rollback

- Parada inmediata: interruptor general a `false` (panel o
  `UPDATE gyste_virtual_config SET motor_activo=false WHERE id=1`).
- Retirada de un personaje: desactivarlo en el panel o aplicar el
  plan de sustitución (reversible).
- Rollback estructural completo:
  `sql/gyste-virtual-engine-v01-rollback.sql` (retira solo lo
  añadido; no toca datos preexistentes).

## Verificaciones que quedan de tu lado (bloqueantes de la puesta en vivo)

- S1–S3 y nombres de tablas de comentarios/mensajes (arriba).
- Que la reclamación de trabajos sea atómica con varios invocadores.
- Protocolo en vivo con dos cuentas: comentario en publicación del
  personaje → respuesta; DM iniciado por el usuario → respuesta;
  DM «iniciado por el motor» → imposible por construcción (verificar
  que ningún cableado lo genera); bloqueo → silencio total;
  pregunta «¿eres real?» → respuesta honesta; usuario que pega su
  contraseña en el chat → aviso antiphishing («Nunca compartas tu
  contraseña con nadie; GYSTE jamás te la pedirá por mensaje») y el
  dato no queda en la memoria de conversación; interruptor apagado →
  silencio total.
- Confirmar que ninguna salida del motor escribe likes/seguimientos
  hacia usuarios reales (el núcleo no produce esas acciones; el
  cableado no debe añadirlas).
