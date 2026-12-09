// Verificaciones r107 — parche de botones de llamada en perfiles (r108).
// Lógica pura: (1) aserciones estáticas sobre el propio parche entregado;
// (2) modelo transcrito de la vigilancia de la intención de llamada
// (hunk C del parche): intervalo de 250 ms, máximo 60 intentos (15 s),
// un solo clic cuando el botón del panel se habilita; expira en silencio
// si la vista deja de ser válida o el motor nunca habilita el botón.
// REAL = ejecutado contra el parche entregado y el modelo transcrito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const patch = readFileSync(new URL('../gyste-botones-perfil-r108.patch', import.meta.url), 'utf8');

test('el parche solo toca index.html', () => {
  const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)$/gm)].map(m => m[1]);
  assert.deepEqual([...new Set(files)], ['index.html']);
});

test('hunk A: los botones nacen junto a «Mensaje», con el mismo criterio de visibilidad', () => {
  assert.ok(patch.includes('data-profile-call="audio"'));
  assert.ok(patch.includes('data-profile-call="video"'));
  assert.ok(patch.includes('data-profile-peer="${esc(id)}"'));
  // van DESPUÉS del botón data-chat existente, dentro de las mismas acciones del perfil
  const iChat = patch.indexOf('data-chat="${esc(id)}">Mensaje</button>');
  const iCall = patch.indexOf('data-profile-call="audio"');
  assert.ok(iChat >= 0 && iCall > iChat);
});

test('hunk B: el binding guarda la intención y abre el chat con esa persona', () => {
  assert.ok(patch.includes('sessionStorage.setItem("gyste-call-start-v1"'));
  assert.ok(patch.includes('video:b.dataset.profileCall==="video"'));
  assert.ok(patch.includes('chatUser=b.dataset.profilePeer;goTab("messages",null,true)'));
});

test('hunk C: la intención solo se ejecuta si es para el interlocutor abierto', () => {
  assert.ok(patch.includes('startIntent.peer===target'));
  assert.ok(patch.includes('sessionStorage.removeItem("gyste-call-start-v1")'));
  assert.ok(patch.includes('startTries>60'));
});

// Modelo transcrito de la vigilancia (hunk C): ticks de 250 ms.
function watchOutcome({ enabledAtTick = Infinity, invalidAtTick = Infinity } = {}) {
  let clicks = 0;
  for (let tries = 1; tries <= 61; tries++) {
    if (tries === invalidAtTick) return { clicks, result: 'expira-invalido' };
    if (tries > 60) return { clicks, result: 'expira-sin-habilitar' };
    if (tries >= enabledAtTick) { clicks++; return { clicks, result: 'clic' }; }
  }
  return { clicks, result: 'expira-sin-habilitar' };
}

test('vigilancia: clic único cuando el botón se habilita', () => {
  const r = watchOutcome({ enabledAtTick: 5 });
  assert.equal(r.result, 'clic');
  assert.equal(r.clicks, 1);
});

test('vigilancia: si el motor nunca habilita, expira sin clics (el panel ya muestra el motivo)', () => {
  const r = watchOutcome({});
  assert.equal(r.result, 'expira-sin-habilitar');
  assert.equal(r.clicks, 0);
});

test('vigilancia: si la vista deja de ser válida, se detiene sin clics', () => {
  const r = watchOutcome({ enabledAtTick: 10, invalidAtTick: 3 });
  assert.equal(r.result, 'expira-invalido');
  assert.equal(r.clicks, 0);
});
