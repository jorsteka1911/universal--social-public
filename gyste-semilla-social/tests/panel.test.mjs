import { test } from "node:test";
import assert from "node:assert/strict";
import {
  estadisticasSeparadas,
  accionPerfilDemo,
  accionLote,
  estadoSustitucion,
  CODIGO_SALVAGUARDA,
} from "../modulos/gyste-semilla-panel-v01.mjs";

function fixture() {
  const perfiles = [
    { id: "demo-1", is_demo: true, tipo: "personal", activo: true },
    { id: "demo-2", is_demo: true, tipo: "personal", activo: false },
    { id: "demo-ofi", is_demo: true, tipo: "oficial", activo: true },
    { id: "real-1", is_demo: false, tipo: "personal", activo: true },
    { id: "real-2", is_demo: false, tipo: "personal", activo: true },
  ];
  const publicaciones = [
    { id: "p1", author_id: "demo-1", is_demo: true },
    { id: "p2", author_id: "demo-2" },              // sin marca: manda el autor demo
    { id: "p3", author_id: "real-1", is_demo: false },
    { id: "p4", author_id: "real-2" },
  ];
  const comentarios = [
    { id: "c1", author_id: "demo-1", is_demo: true },
    { id: "c2", author_id: "real-1", is_demo: false },
  ];
  const likes = [
    { post_id: "p3", user_id: "demo-1", is_demo: true },
    { post_id: "p1", user_id: "real-1", is_demo: false },
    { post_id: "p1", user_id: "demo-2" },           // autor demo sin marca
  ];
  const seguidores = [
    { follower_id: "demo-1", followed_id: "real-1", is_demo: true },
    { follower_id: "real-1", followed_id: "real-2", is_demo: false },
  ];
  return { perfiles, publicaciones, comentarios, likes, seguidores };
}

test("estadísticas reales y demo siempre separadas", () => {
  const s = estadisticasSeparadas(fixture());
  assert.equal(s.demo.usuarios, 3);
  assert.equal(s.demo.usuariosActivos, 2);
  assert.equal(s.reales.usuarios, 2);
  assert.equal(s.demo.publicaciones, 2);
  assert.equal(s.reales.publicaciones, 2);
  assert.equal(s.demo.comentarios, 1);
  assert.equal(s.reales.comentarios, 1);
  assert.equal(s.demo.likes, 2);
  assert.equal(s.reales.likes, 1);
  assert.equal(s.demo.seguidores, 1);
  assert.equal(s.reales.seguidores, 1);
  // Ninguna fila se cuenta dos veces ni se pierde
  const f = fixture();
  assert.equal(s.demo.publicaciones + s.reales.publicaciones, f.publicaciones.length);
  assert.equal(s.demo.likes + s.reales.likes, f.likes.length);
});

test("acción individual sobre un perfil real: salvaguarda", () => {
  const { perfiles } = fixture();
  assert.throws(() => accionPerfilDemo(perfiles, "real-1", false),
    (e) => e.code === CODIGO_SALVAGUARDA);
  assert.throws(() => accionPerfilDemo(perfiles, "fantasma", true),
    (e) => e.code === CODIGO_SALVAGUARDA);
});

test("acción individual: desactivar, reactivar y sin_cambio", () => {
  const { perfiles } = fixture();
  assert.deepEqual(accionPerfilDemo(perfiles, "demo-1", false).operacion, "desactivar");
  assert.deepEqual(accionPerfilDemo(perfiles, "demo-2", true).operacion, "reactivar");
  assert.deepEqual(accionPerfilDemo(perfiles, "demo-1", true).operacion, "sin_cambio");
  const ofi = accionPerfilDemo(perfiles, "demo-ofi", false);
  assert.equal(ofi.esOficial, true);
  assert.ok(ofi.advertencia); // avisa de que es cuenta oficial
});

test("lote todo-o-nada: un id real aborta sin plan parcial", () => {
  const { perfiles } = fixture();
  assert.throws(
    () => accionLote(perfiles, ["demo-1", "real-2", "demo-2"], false),
    (e) => e.code === CODIGO_SALVAGUARDA);
  const ops = accionLote(perfiles, ["demo-1", "demo-2"], false);
  assert.equal(ops.length, 2);
  assert.equal(ops[0].operacion, "desactivar");
  assert.equal(ops[1].operacion, "sin_cambio");
});

test("estado de la sustitución en el panel", () => {
  const perfiles = [];
  for (let i = 0; i < 12; i++) {
    perfiles.push({ id: "ofi-" + i, is_demo: true, tipo: "oficial", activo: true, actividad: 1 });
  }
  for (let i = 0; i < 88; i++) {
    perfiles.push({ id: "per-" + i, is_demo: true, tipo: "personal", activo: true, actividad: i + 1 });
  }
  const e25 = estadoSustitucion(25, perfiles);
  assert.equal(e25.personalesDemoActivos, 88);
  assert.equal(e25.objetivoPersonalesActivos, 63);
  assert.equal(e25.cambiosPendientes, 25);
  assert.equal(e25.alDia, false);
  const e0 = estadoSustitucion(0, perfiles);
  assert.equal(e0.alDia, true);
  const e100 = estadoSustitucion(100, perfiles);
  assert.equal(e100.objetivoPersonalesActivos, 0);
  assert.equal(e100.oficialesActivos, 12);
});
