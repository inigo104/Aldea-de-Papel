import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.js';

test('arranca pausado y sin cobertura medida; escasez solo reduce puestos agrícolas', () => {
  const game = new Game(), balance = new Game('balance');
  assert.equal(game.playing, false);
  assert.equal(game.state.tick, 0);
  assert.equal(game.report, undefined);
  assert.equal(game.streak, 0);
  assert.equal(game.controls().farmJobs, 2);
  const expected = structuredClone(balance.state);
  expected.towns[0]!.village.buildings[0]!.jobs = 2;
  assert.deepEqual(game.state, expected);
});
test('la escasez real se recupera con granja de 2 a 4, sin regalar bienes ni tesorería', () => {
  const game = new Game();
  game.step(8);
  assert.ok(game.report!.towns.port!.local.coverage.bread! < 1);
  assert.equal(game.streak, 0);
  const before = structuredClone(game.state);
  game.apply({ ...game.controls(), farmJobs: 4 });
  const expected = structuredClone(before);
  expected.towns[0]!.village.buildings[0]!.jobs = 4;
  assert.deepEqual(game.state, expected);
  game.step(12);
  assert.ok(game.state.towns.every(t => game.report!.towns[t.id]!.local.coverage.bread === 1));
  assert.ok(game.state.towns.some(t => t.village.population < 12));
  assert.equal(game.won, false, 'recuperar pan sin 36 habitantes aún no cumple el objetivo');
  game.step(17);
  assert.equal(game.state.tick, 37);
  assert.equal(game.state.towns.reduce((sum, t) => sum + t.village.population, 0), 36);
  assert.equal(game.streak, 0, 'la llegada al final del turno todavía no consumió pan');
  game.step(9);
  assert.equal(game.won, false, 'el turno 46 solo completa nueve consumos para 36 habitantes');
  game.step();
  assert.equal(game.won, true, 'el turno 47 completa el décimo consumo para los 36');
});
test('el éxito necesita diez avances reales y se anuncia una sola vez', () => {
  const game = new Game('balance');
  game.step(9);
  assert.equal(game.won, false);
  assert.equal(game.streak, 9);
  game.step();
  assert.equal(game.won, true);
  game.step(2);
  assert.equal(game.log.filter(s => s.includes('Objetivo conseguido')).length, 1);
});
test('rechaza políticas inválidas sin mutar y reinicia el escenario seleccionado sin heredar políticas', () => {
  const game = new Game('balance'), before = structuredClone(game.state);
  for (const patch of [{ farmJobs: 13 }, { bakeryJobs: -1 }, { reserve: 1.5 }, { farmPriority: NaN }, { bakeryPriority: 11 }]) {
    assert.throws(() => game.apply({ ...game.controls(), ...patch }));
    assert.deepEqual(game.state, before);
  }
  game.apply({ ...game.controls(), farmJobs: 10, reserve: 7 });
  game.playing = true; game.step(3); game.reset();
  assert.equal(game.scenario, 'balance');
  assert.deepEqual(game.state, before);
  assert.equal(game.playing, false);
  assert.equal(game.report, undefined);
  assert.equal(game.streak, 0);
  game.reset('scarcity'); game.apply({ ...game.controls(), farmJobs: 4 }); game.reset();
  assert.equal(game.controls().farmJobs, 2);
});
test('el fracaso al vaciarse un pueblo pausa y detiene cualquier avance posterior', () => {
  const game = new Game();
  game.apply({ ...game.controls(), farmJobs: 0, bakeryJobs: 0 });
  game.playing = true; game.step(100);
  assert.equal(game.failed, true);
  assert.equal(game.playing, false);
  const failedState = structuredClone(game.state);
  assert.throws(() => game.apply({ ...game.controls(), farmJobs: 4 }), /terminado/);
  assert.deepEqual(game.state, failedState);
  const tick = game.state.tick;
  game.step(5);
  assert.equal(game.state.tick, tick);
  assert.ok(game.log.length <= 24);
  game.reset();
  assert.equal(game.failed, false);
  assert.equal(game.state.tick, 0);
});
