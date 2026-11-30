import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.js';
import { validateRegion } from '../sim/region.js';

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
  assert.throws(() => game.place(0, 'residential'), /terminado/);
  assert.deepEqual(game.state, failedState);
  const tick = game.state.tick;
  game.step(5);
  assert.equal(game.state.tick, tick);
  assert.ok(game.log.length <= 24);
  game.reset();
  assert.equal(game.failed, false);
  assert.equal(game.state.tick, 0);
});

test('construcción paga materiales una sola vez, ocupa un solar y produce desde el próximo turno', () => {
  const game = new Game('balance');
  const before = structuredClone(game.state);
  game.place(0, 'woodcutter');
  const valley = game.state.towns[0]!;
  assert.equal(valley.village.stock.tools, 0.7);
  assert.equal(valley.cash, before.towns[0]!.cash);
  assert.equal(valley.village.stock.wood, 1);
  assert.equal(valley.village.buildings.at(-1)!.id, 'woodcutter@0');
  assert.equal(game.plots[0], 'woodcutter');
  const built = structuredClone(game.state);
  assert.throws(() => game.place(0, 'woodcutter'), /solar/);
  assert.deepEqual(game.state, built);
  game.step();
  assert.equal(game.report!.towns.valley!.local.produced.wood, 2);
  assert.equal(game.state.towns[0]!.village.stock.wood, 3);
  validateRegion(game.state);
});

test('solares y costes inválidos se rechazan sin mutar; no hay demolición accidental', () => {
  const game = new Game('balance'), before = structuredClone(game.state), plots = [...game.plots];
  for (const index of [-1, 20, 1.5, NaN]) assert.throws(() => game.place(index, 'woodcutter'));
  assert.throws(() => game.place(0, 'farm'), /materiales/);
  assert.throws(() => game.place(0, 'unknown' as never));
  assert.deepEqual(game.state, before);
  assert.deepEqual(game.plots, plots);
  game.place(0, 'residential');
  assert.deepEqual(game.state, before, 'reservar no descuenta materiales ni crea vivienda');
  assert.throws(() => game.place(6, 'clear'));
  assert.throws(() => game.place(0, 'farm'));
  game.place(0, 'clear');
  assert.deepEqual(game.plots, plots);
  game.playing = true;
  assert.throws(() => game.place(0, 'residential'), /Pausa/);
});

test('la aldea espera bienestar y materiales; construye solo en solares reservados y sin crear habitantes', () => {
  const game = new Game('balance');
  game.place(0, 'residential'); game.place(1, 'residential');
  game.step(5);
  assert.equal(game.plots[0], 'residential', 'sin madera no se construye');
  assert.match(game.housingStatus(), /materiales|madera/);
  game.place(2, 'woodcutter');
  game.step(2);
  assert.equal(game.plots[0], 'residential', 'los materiales recién producidos se evalúan al siguiente turno');
  const before = structuredClone(game.state.towns[0]!.village);
  game.step();
  assert.equal(game.plots[0], 'house');
  assert.equal(game.plots[1], 'residential');
  assert.equal(game.state.towns[0]!.village.housing, 16);
  assert.equal(game.state.towns[0]!.village.population, 12);
  assert.equal(game.report!.towns.valley!.opening.wood, before.stock.wood - 4);
  assert.equal(game.report!.towns.valley!.opening.tools, Number((before.stock.tools - 0.2).toFixed(9)));
  game.step(8);
  assert.equal(game.state.towns[0]!.village.population, 12);
  game.step();
  assert.equal(game.state.towns[0]!.village.population, 13, 'inmigración tras diez turnos favorables');
  assert.equal(game.plots[1], 'residential', 'no se construye de nuevo mientras sobran plazas');
  validateRegion(game.state);
});

test('hambre y falta de prosperidad impiden construir viviendas aun con materiales', () => {
  for (const need of ['bread', 'salt', 'tools'] as const) {
    const game = new Game('balance');
    game.place(0, 'residential'); game.step(5);
    game.state.towns[0]!.village.stock.wood = 10;
    game.report!.towns.valley!.local.demography.coverage[need] = 0.9;
    assert.match(game.housingStatus(), /faltan/);
    game.step();
    assert.equal(game.plots[0], 'residential');
    assert.equal(game.state.towns[0]!.village.housing, 12);
  }
});

test('la ampliación permite ganar con más de 36 habitantes y conserva invariantes a largo plazo', () => {
  const game = new Game('balance');
  game.place(0, 'woodcutter'); game.step(12);
  game.place(1, 'farm'); game.place(2, 'bakery'); game.place(3, 'residential');
  game.won = false; game.streak = 0;
  game.step(15);
  assert.equal(game.state.towns[0]!.village.population, 13);
  game.won = false; game.streak = 0;
  game.step(10);
  assert.equal(game.won, true, '37 habitantes abastecidos también cumplen el objetivo');
  for (let i = 0; i < 100 && !game.failed; i++) {
    game.step(); validateRegion(game.state);
    assert.equal(game.state.towns.reduce((sum, t) => sum + Math.round(t.cash * 1e9), 0), 300e9);
  }
  game.reset();
  assert.equal(game.plots[0], 'empty');
  assert.equal(game.state.towns[0]!.village.housing, 12);
  assert.equal(game.state.towns[0]!.village.buildings.length, 2);
});

test('pausar un nuevo taller evita excedentes y libera sus trabajadores sin coste adicional', () => {
  const game = new Game('balance');
  game.place(0, 'woodcutter'); game.step();
  game.toggleProduction('woodcutter@0');
  const stock = game.state.towns[0]!.village.stock.wood;
  game.step(3);
  assert.equal(game.report!.towns.valley!.local.produced.wood, 0);
  assert.equal(game.state.towns[0]!.village.stock.wood, stock);
  game.toggleProduction('woodcutter@0'); game.step();
  assert.equal(game.report!.towns.valley!.local.produced.wood, 2);
  const before = structuredClone(game.state);
  assert.throws(() => game.toggleProduction('farm'));
  assert.deepEqual(game.state, before);
});
