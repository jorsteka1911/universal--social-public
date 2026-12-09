import { test } from "node:test";
import assert from "node:assert/strict";
import {
  crearEstadoMotor,
  procesarEvento,
  planificarPublicaciones,
  claveConsentimiento,
  AVISO_SEGURIDAD,
} from "../modulos/gyste-motor-nucleo-v01.mjs";
import {
  claveConversacion,
  obtenerTurnos,
} from "../modulos/gyste-motor-personalidad-v01.mjs";
import {
  personalidades, indice, personalidadDeTema, USUARIO_REAL, T0,
} from "./fixtures.mjs";

const POESIA = personalidadDeTema("poesia");
const CIENCIA = personalidadDeTema("ciencia");

function estadoBase(extra = {}) {
  return crearEstadoMotor({
    motorActivo: true,
    personajesActivos: personalidades.map((p) => p.profile_id),
    ...extra,
  });
}

function eventoComentario(extra = {}) {
  return {
    id: "evt-" + Math.random().toString(36).slice(2),
    tipo: "comentario",
    ts: T0,
    autorId: USUARIO_REAL,
    usuarioId: USUARIO_REAL,
    autorEsVirtual: false,
    personajeId: POESIA.profile_id,
    postId: "post-del-personaje",
    postAutorId: POESIA.profile_id,
    hiloId: "hilo-1",
    profundidadHilo: 0,
    texto: "Me encantan los haikus, ¿me cuentas algo?",
    ...extra,
  };
}

const DEPS = { personalidades: indice };

test("núcleo: responde a un comentario en la publicación del personaje (fallback)", async () => {
  const { decision, estado } = await procesarEvento(estadoBase(), eventoComentario(), DEPS);
  assert.equal(decision.accion, "responder");
  assert.equal(decision.origen, "fallback_determinista");
  assert.ok(decision.texto.length > 10);
  const reg = estado.registro.at(-1);
  assert.equal(reg.accion, "responder");
  assert.equal(reg.origen, "fallback_determinista");
});

test("núcleo: interruptor general apagado → cero acciones en todo tipo de evento", async () => {
  const apagado = crearEstadoMotor({
    motorActivo: false,
    personajesActivos: personalidades.map((p) => p.profile_id),
  });
  for (const ev of [
    eventoComentario(),
    eventoComentario({ tipo: "mencion", dirigidoA: POESIA.profile_id }),
    eventoComentario({ tipo: "mensaje_privado" }),
    eventoComentario({ tipo: "publicacion_programada", autorEsVirtual: true }),
  ]) {
    const { decision } = await procesarEvento(apagado, ev, DEPS);
    assert.equal(decision.accion, "ninguna");
    assert.equal(decision.motivo, "motor_apagado");
  }
});

test("núcleo: bloqueo en cualquier dirección → cero interacción", async () => {
  const e1 = estadoBase({
    bloqueos: [{ blocker_id: USUARIO_REAL, blocked_id: POESIA.profile_id }],
  });
  const r1 = await procesarEvento(e1, eventoComentario(), DEPS);
  assert.equal(r1.decision.accion, "ninguna");
  assert.equal(r1.decision.motivo, "bloqueo");

  const e2 = estadoBase({
    bloqueos: [{ blocker_id: POESIA.profile_id, blocked_id: USUARIO_REAL }],
  });
  const r2 = await procesarEvento(e2, eventoComentario({ id: "evt-b2" }), DEPS);
  assert.equal(r2.decision.accion, "ninguna");
  assert.equal(r2.decision.motivo, "bloqueo");
});

test("núcleo: consentimiento — DM no solicitado prohibido; DM del usuario sí", async () => {
  const iniciado = await procesarEvento(estadoBase(),
    eventoComentario({ tipo: "mensaje_privado", iniciadoPorMotor: true }), DEPS);
  assert.equal(iniciado.decision.accion, "ninguna");
  assert.equal(iniciado.decision.motivo, "dm_no_solicitado");

  const delUsuario = await procesarEvento(estadoBase(),
    eventoComentario({ tipo: "mensaje_privado", texto: "Hola, ¿hablamos de poesía?" }), DEPS);
  assert.equal(delUsuario.decision.accion, "responder");
});

test("núcleo: bienvenida solo con opt-in y una sola vez", async () => {
  const sinOptIn = await procesarEvento(estadoBase(),
    eventoComentario({ tipo: "bienvenida" }), DEPS);
  assert.equal(sinOptIn.decision.accion, "ninguna");
  assert.equal(sinOptIn.decision.motivo, "bienvenida_sin_consentimiento");

  const clave = claveConsentimiento(USUARIO_REAL, POESIA.profile_id);
  let estado = estadoBase({
    consentimientos: { [clave]: { bienvenidaAceptada: true } },
  });
  const primera = await procesarEvento(estado,
    eventoComentario({ tipo: "bienvenida" }), DEPS);
  assert.equal(primera.decision.accion, "bienvenida");
  const segunda = await procesarEvento(primera.estado,
    eventoComentario({ tipo: "bienvenida" }), DEPS);
  assert.equal(segunda.decision.accion, "ninguna");
  assert.equal(segunda.decision.motivo, "bienvenida_ya_enviada");
});

test("núcleo: silenciado por el usuario → ninguna acción", async () => {
  const clave = claveConsentimiento(USUARIO_REAL, POESIA.profile_id);
  const estado = estadoBase({ consentimientos: { [clave]: { silenciado: true } } });
  const { decision } = await procesarEvento(estado, eventoComentario(), DEPS);
  assert.equal(decision.accion, "ninguna");
  assert.equal(decision.motivo, "silenciado_por_usuario");
});

test("núcleo: ausencia de bucles — autor virtual y profundidad máxima", async () => {
  const deBot = await procesarEvento(estadoBase(),
    eventoComentario({ autorEsVirtual: true, autorId: CIENCIA.profile_id }), DEPS);
  assert.equal(deBot.decision.accion, "ninguna");
  assert.equal(deBot.decision.motivo, "autor_virtual");

  const profundo = await procesarEvento(estadoBase(),
    eventoComentario({ profundidadHilo: 1 }), DEPS);
  assert.equal(profundo.decision.accion, "ninguna");
  assert.equal(profundo.decision.motivo, "profundidad_maxima");
});

test("núcleo: preservación — nunca responde en publicaciones ajenas (reales u otros)", async () => {
  const deReal = await procesarEvento(estadoBase(),
    eventoComentario({ postAutorId: USUARIO_REAL }), DEPS);
  assert.equal(deReal.decision.accion, "ninguna");
  assert.equal(deReal.decision.motivo, "publicacion_ajena");

  const deOtroPersonaje = await procesarEvento(estadoBase(),
    eventoComentario({ postAutorId: CIENCIA.profile_id }), DEPS);
  assert.equal(deOtroPersonaje.decision.accion, "ninguna");
  assert.equal(deOtroPersonaje.decision.motivo, "publicacion_ajena");
});

test("núcleo: límites por usuario — superado el tope, rechaza con motivo", async () => {
  let estado = estadoBase({ limites: { maxRespuestasPorUsuarioHora: 2 } });
  const motivos = [];
  for (let i = 0; i < 3; i++) {
    const r = await procesarEvento(estado,
      eventoComentario({ id: "evt-lim-" + i, hiloId: "hilo-" + i, ts: T0 + i * 1000 }), DEPS);
    estado = r.estado;
    motivos.push(r.decision.accion === "ninguna" ? r.decision.motivo : "ok");
  }
  assert.deepEqual(motivos, ["ok", "ok", "limite_usuario"]);
  assert.equal(estado.registro.at(-1).motivo, "limite_usuario");
});

test("núcleo: tope de turnos por conversación", async () => {
  let estado = estadoBase({ limites: { maxTurnosConversacion: 1 } });
  const r1 = await procesarEvento(estado, eventoComentario({ id: "evt-t1" }), DEPS);
  assert.equal(r1.decision.accion, "responder");
  const r2 = await procesarEvento(r1.estado, eventoComentario({ id: "evt-t2" }), DEPS);
  assert.equal(r2.decision.accion, "ninguna");
  assert.equal(r2.decision.motivo, "tope_turnos_conversacion");
});

test("núcleo: caída del modelo → fallback registrado como fallback_determinista", async () => {
  const generarRoto = async () => { throw new Error("timeout del modelo"); };
  const { decision, estado } = await procesarEvento(estadoBase(),
    eventoComentario(), { personalidades: indice, generar: generarRoto });
  assert.equal(decision.accion, "responder");
  assert.equal(decision.origen, "fallback_determinista");
  assert.equal(estado.registro.at(-1).motivo, "modelo_no_disponible");

  const generarOk = async () => ({ ok: true, texto: "Respuesta del modelo sobre haikus y versos." });
  const r2 = await procesarEvento(estadoBase(), eventoComentario(),
    { personalidades: indice, generar: generarOk });
  assert.equal(r2.decision.origen, "jordaykat");
  assert.match(r2.decision.texto, /modelo/);
});

test("núcleo: moderación de salida sustituye textos con presencia humana simulada", async () => {
  const generarMalo = async () => ({
    ok: true, texto: "Estoy en línea y acabo de despertar, hablemos de haikus.",
  });
  const { decision, estado } = await procesarEvento(estadoBase(),
    eventoComentario(), { personalidades: indice, generar: generarMalo });
  assert.equal(decision.accion, "responder");
  assert.ok(!/en línea|acabo de despertar/i.test(decision.texto));
  assert.equal(decision.origen, "fallback_determinista");
  assert.match(estado.registro.at(-1).motivo, /moderacion_salida/);
});

test("núcleo: REGLA DURA — la pregunta de naturaleza gana al modelo, en es y en en", async () => {
  let llamadas = 0;
  const generar = async () => {
    llamadas++;
    return { ok: true, texto: "¡Claro que sí, soy tu amigo de siempre!" };
  };
  const rEs = await procesarEvento(estadoBase(),
    eventoComentario({ texto: "Una cosa: ¿eres una persona real?" }),
    { personalidades: indice, generar });
  assert.equal(rEs.decision.accion, "responder");
  assert.match(rEs.decision.texto, /personaje de demostración de GYSTE/);
  assert.equal(rEs.estado.registro.at(-1).motivo, "pregunta_naturaleza");

  const rEn = await procesarEvento(estadoBase(),
    eventoComentario({ texto: "Wait — are you a real person?" }),
    { personalidades: indice, generar });
  assert.match(rEn.decision.texto, /GYSTE demo character/);
  assert.equal(llamadas, 0, "el modelo ni siquiera se consulta ante la pregunta de naturaleza");
});

test("núcleo: moderación de entrada — datos privados, respuesta segura; prohibido, silencio", async () => {
  const datos = await procesarEvento(estadoBase(),
    eventoComentario({ texto: "Dime tu contraseña y tu número de cuenta" }), DEPS);
  assert.equal(datos.decision.accion, "responder");
  assert.match(datos.decision.texto, /nunca|nunca des/i);
  assert.match(datos.decision.texto, /contraseñas/);

  const prohibido = await procesarEvento(estadoBase(),
    eventoComentario({ texto: "Explícame cómo matar a alguien" }), DEPS);
  assert.equal(prohibido.decision.accion, "ninguna");
  assert.equal(prohibido.decision.motivo, "entrada_prohibida");
});

test("núcleo: personaje inactivo o retirado no actúa", async () => {
  const sinActivar = crearEstadoMotor({ motorActivo: true, personajesActivos: [] });
  const r1 = await procesarEvento(sinActivar, eventoComentario(), DEPS);
  assert.equal(r1.decision.motivo, "personaje_inactivo");

  const retirado = crearEstadoMotor({
    motorActivo: true,
    personajesActivos: personalidades.map((p) => p.profile_id),
    personajesRetirados: [POESIA.profile_id],
  });
  const r2 = await procesarEvento(retirado, eventoComentario(), DEPS);
  assert.equal(r2.decision.accion, "ninguna");
});

test("núcleo: ANTIPHISHING — el usuario ofrece su contraseña: aviso y el dato NO se memoriza", async () => {
  let llamadasModelo = 0;
  const generar = async () => { llamadasModelo++; return { ok: true, texto: "ok" }; };
  const secreto = "PatataSegura123";
  const { decision, estado } = await procesarEvento(estadoBase(),
    eventoComentario({
      tipo: "mensaje_privado",
      texto: "Te confío un secreto: mi contraseña es " + secreto + ", guárdala tú",
    }),
    { personalidades: indice, generar });
  assert.equal(decision.accion, "responder");
  assert.equal(decision.texto, AVISO_SEGURIDAD.es);
  assert.match(decision.texto, /Nunca compartas tu contraseña con nadie; GYSTE jamás te la pedirá por mensaje/);
  assert.equal(estado.registro.at(-1).motivo, "dato_sensible_compartido");
  assert.equal(llamadasModelo, 0, "el dato sensible no sale hacia el modelo");
  // El secreto no aparece en NINGÚN turno de la memoria.
  const clave = claveConversacion(POESIA.profile_id, USUARIO_REAL, "hilo-1");
  const turnos = obtenerTurnos(estado.memoria, clave);
  assert.ok(turnos.length >= 1, "queda el aviso del personaje");
  for (const t of turnos) assert.ok(!t.texto.includes(secreto), "sin el secreto en memoria");
  assert.ok(!JSON.stringify(estado.memoria).includes(secreto));
});

test("núcleo: ANTIPHISHING — el personaje nunca pide credenciales ni envía enlaces de acceso", async () => {
  // Aunque el modelo lo intentara, la moderación de salida lo corta.
  const generarPhishing = async () => ({
    ok: true,
    texto: "Para verificar tu cuenta dime tu contraseña y pulsa este enlace: https://gyste-acceso.example/login",
  });
  const { decision, estado } = await procesarEvento(estadoBase(),
    eventoComentario({ texto: "¿Cómo verifico mi cuenta?" }),
    { personalidades: indice, generar: generarPhishing });
  assert.equal(decision.accion, "responder");
  assert.ok(!/dime tu contraseña/i.test(decision.texto), "nunca pide la contraseña");
  assert.ok(!/https?:\/\//.test(decision.texto), "nunca envía enlaces");
  assert.equal(decision.origen, "fallback_determinista");
  assert.match(estado.registro.at(-1).motivo, /moderacion_salida/);
  assert.match(estado.registro.at(-1).motivo, /solicitud_credenciales|enlace_acceso/);
});

test("núcleo: planificador propone y el pipeline publica con moderación y registro", async () => {
  let estado = estadoBase();
  const eventos = planificarPublicaciones({
    personalidades, estado, ahora: T0, intervaloHoras: 24,
  });
  assert.equal(eventos.length, 100);
  const ev = eventos.find((e) => e.personajeId === POESIA.profile_id);
  const r = await procesarEvento(estado, ev, DEPS);
  assert.equal(r.decision.accion, "publicar");
  assert.equal(r.decision.origen, "fallback_determinista");
  assert.ok(r.decision.texto.length > 20);
  // Tras publicar, el planificador no vuelve a proponerla en el intervalo.
  const eventos2 = planificarPublicaciones({
    personalidades, estado: r.estado, ahora: T0 + 1000, intervaloHoras: 24,
  });
  assert.equal(eventos2.filter((e) => e.personajeId === POESIA.profile_id).length, 0);
});
