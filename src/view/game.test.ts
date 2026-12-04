import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.js';
import { getRelationBonuses, validateRegion } from '../sim/region.js';
import { goods } from '../sim/engine.js';
import { canDemolishPlot, demolish } from './settlement.js';

test('arranca pausado y sin cobertura medida; escasez solo reduce puestos agrícolas', () => {
  const game = new Game(), balance = new Game('balance');
  assert.equal(game.playing, false);
  assert.equal(game.state.tick, 0);
  assert.equal(game.report, undefined);
  assert.equal(game.streak, 0);
  assert.equal(game.controls().farmJobs, 1);
  const expected = structuredClone(balance.state);
  expected.towns[0]!.village.buildings[0]!.jobs = 1;
  assert.deepEqual(game.state, expected);
});
test('la escasez local se recupera con granja de 1 a 4, sin regalar bienes ni tesorería', () => {
  const game = new Game();
  game.step(9);
  assert.ok(game.report!.towns.valley!.local.coverage.bread! < 1);
  assert.equal(game.streak, 0);
  const before = structuredClone(game.state);
  game.apply({ ...game.controls(), farmJobs: 4 });
  const expected = structuredClone(before);
  expected.towns[0]!.village.buildings[0]!.jobs = 4;
  assert.deepEqual(game.state, expected);
  winByStepping(game);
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
  assert.equal(game.controls().farmJobs, 1);
});
test('el fracaso al vaciarse Valle Verde pausa y detiene cualquier avance posterior', () => {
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
  assert.equal(valley.village.stock.tools, 1.9);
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

test('la ampliación permite ganar con más de 12 habitantes locales y conserva invariantes a largo plazo', () => {
  const game = new Game('balance');
  game.place(0, 'woodcutter'); game.step(12);
  game.place(1, 'farm'); game.place(2, 'bakery'); game.place(3, 'residential');
  game.won = false; game.streak = 0;
  game.step(15);
  assert.equal(game.state.towns[0]!.village.population, 13);
  game.won = false; game.streak = 0;
  game.step(10);
  assert.equal(game.won, true, '13 habitantes de Valle Verde abastecidos también cumplen el objetivo');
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

// New decisions are tested through the same public Game API as the pilot UI.
test('demoler talleres construidos retira su producción sin devolver materiales ni moneda', () => {
  for (const kind of ['woodcutter', 'farm', 'bakery'] as const) {
    const game = new Game('balance');
    game.state.towns[0]!.village.stock.wood = 20;
    game.place(0, kind);
    const before = structuredClone(game.state);
    game.place(0, 'demolish');
    const expected = structuredClone(before);
    expected.towns[0]!.village.buildings = expected.towns[0]!.village.buildings.filter(b => b.id !== `${kind}@0`);
    assert.deepEqual(game.state, expected);
    assert.equal(game.plots[0], 'empty');
    assert.match(game.log[0]!, /demolido.*No se recuperan materiales/);
    validateRegion(game.state);
  }
});

test('demoler una vivienda desocupada libera el solar; se protege la vivienda ocupada', () => {
  const game = new Game('balance');
  game.place(0, 'residential'); game.place(1, 'woodcutter'); game.step(8);
  assert.equal(game.plots[0], 'house');
  assert.equal(game.state.towns[0]!.village.population, 12);
  const stock = structuredClone(game.state.towns[0]!.village.stock);
  game.place(0, 'demolish');
  assert.equal(game.state.towns[0]!.village.housing, 12);
  assert.deepEqual(game.state.towns[0]!.village.stock, stock);
  assert.equal(game.plots[0], 'empty');
  const before = structuredClone(game.state), plots = [...game.plots];
  assert.throws(() => game.place(6, 'demolish'), /12 habitantes.*8 plazas/);
  assert.deepEqual(game.state, before);
  assert.deepEqual(game.plots, plots);
  validateRegion(game.state);
});

test('demolición rechaza índices, reservas, vacíos y talleres base sin mutar', () => {
  const game = new Game('balance'); game.place(0, 'residential');
  const before = structuredClone(game.state), plots = [...game.plots], log = [...game.log];
  for (const index of [-1, 20, 1.5, NaN, 0, 1, 11, 12]) {
    assert.throws(() => game.place(index, 'demolish'));
    assert.deepEqual(game.state, before);
    assert.deepEqual(game.plots, plots);
    assert.deepEqual(game.log, log);
  }
  assert.throws(() => game.place(11, 'demolish'), /edificio base.*puestos a 0/);
  game.playing = true;
  assert.throws(() => game.place(13, 'demolish'), /Pausa/);
  game.playing = false; game.failed = true;
  assert.throws(() => game.place(13, 'demolish'), /terminado/);
  assert.deepEqual(game.state, before);
});

test('almacenes iniciales y nuevos reducen capacidad sin regalar materiales', () => {
  for (const initial of [true, false]) {
    const game = new Game('balance');
    if (!initial) { game.state.towns[0]!.village.stock.wood = 20; game.place(0, 'warehouse'); }
    const before = structuredClone(game.state);
    game.place(initial ? 13 : 0, 'demolish');
    const expected = structuredClone(before);
    expected.towns[0]!.village.capacity -= 100;
    assert.deepEqual(game.state, expected);
    assert.equal(game.plots[initial ? 13 : 0], 'empty');
    validateRegion(game.state);
  }
});

test('demoler almacén protege el stock actual y no permite capacidad negativa', () => {
  const game = new Game('balance'), v = game.state.towns[0]!.village;
  v.stock.bread = 110;
  const before = structuredClone(game.state);
  assert.throws(() => game.place(13, 'demolish'), /capacidad resultante 100, stock actual.*espacio reservado/);
  assert.deepEqual(game.state, before);
  v.stock.bread = 0; v.capacity = 99;
  const smaller = structuredClone(game.state);
  assert.throws(() => game.place(13, 'demolish'), /capacidad resultante -1/);
  assert.deepEqual(game.state, smaller);
});

test('capacidad comprometida suma exactamente todas las cargas entrantes y se libera al consumirlas', () => {
  const game = new Game('balance');
  game.state.towns[0]!.village.stock.salt = 2.4;
  game.state.towns[0]!.village.stock.tools = 1.2;
  game.step();
  const v = game.state.towns[0]!.village;
  // Two real, paid dispatches reserve .24 salt + .12 tools. Only .3 capacity would remain.
  v.capacity = 100.3;
  for (const g of goods) v.stock[g] = 0;
  v.stock.bread = 0.01;
  validateRegion(game.state);
  const before = structuredClone(game.state), plots = [...game.plots];
  assert.throws(() => game.place(13, 'demolish'), /capacidad resultante 0.3, stock actual 0.01.*tránsito 0.36/);
  assert.deepEqual(game.state, before);
  assert.deepEqual(game.plots, plots);
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, jobs: 0 })));
  const p = game.tradePolicies(); p.goods.salt.maxBuy = 0; p.goods.tools.maxBuy = 0;
  game.applyTradePolicies(p);
  game.step();
  assert.equal(game.state.cargo.filter(c => c.to === 'valley').length, 0);
  assert.equal(game.report!.towns.valley!.arrivals.salt, 0.24);
  assert.equal(game.report!.towns.valley!.arrivals.tools, 0.12);
  game.place(13, 'demolish');
  assert.equal(game.state.towns[0]!.village.capacity, 0.3);
  validateRegion(game.state);
});

test('demolición es pura y respeta el límite exacto de capacidad a un nanounidad', () => {
  const game = new Game('balance');
  const v = game.state.towns[0]!.village;
  for (const g of goods) v.stock[g] = 0;
  v.capacity = 100.3; v.stock.bread = 0.1; v.stock.grain = 0.2;
  const before = structuredClone(game.state), plots = [...game.plots];
  assert.equal(canDemolishPlot(game.state, game.plots, 13), true);
  const result = demolish(game.state, game.plots, 13);
  assert.deepEqual(game.state, before); assert.deepEqual(game.plots, plots);
  assert.equal(result.removed, 'warehouse');
  assert.equal(result.state.towns[0]!.village.capacity, 0.3);
  validateRegion(result.state);
  v.stock.grain = 0.200000001;
  assert.equal(canDemolishPlot(game.state, game.plots, 13), false);
  assert.throws(() => demolish(game.state, game.plots, 13), /stock actual 0.300000001/);
});

test('demolición respeta el límite exacto de stock más cargas en tránsito a una nanounidad', () => {
  const game = new Game('balance');
  game.state.towns[0]!.village.stock.salt = 2.4;
  game.state.towns[0]!.village.stock.tools = 1.2;
  game.step();
  const v = game.state.towns[0]!.village;
  // Incoming real cargo reserves 0.24 salt + 0.12 tools = 0.36.
  for (const g of goods) v.stock[g] = 0;
  v.capacity = 101;
  v.stock.bread = 0.64;
  validateRegion(game.state);
  const exact = structuredClone(game.state), plots = [...game.plots];
  assert.equal(canDemolishPlot(game.state, game.plots, 13), true);
  const ok = demolish(game.state, game.plots, 13);
  assert.deepEqual(game.state, exact);
  assert.equal(ok.state.towns[0]!.village.capacity, 1);
  validateRegion(ok.state);
  v.stock.bread = 0.640000001;
  validateRegion(game.state);
  const over = structuredClone(game.state);
  assert.equal(canDemolishPlot(game.state, game.plots, 13), false);
  assert.throws(() => game.place(13, 'demolish'), /capacidad resultante 1, stock actual 0.640000001.*tránsito 0.36/);
  assert.deepEqual(game.state, over);
  assert.deepEqual(game.plots, plots);
});

test('trabajo incluye talleres construidos y sus prioridades cambian asignación y producción reales', () => {
  const game = new Game('balance'); game.place(0, 'woodcutter');
  assert.deepEqual(game.workPolicies().map(b => [b.id, b.maxJobs]), [['farm', 12], ['bakery', 12], ['woodcutter@0', 2]]);
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, jobs: b.id === 'farm' ? 12 : b.id === 'bakery' ? 0 : 2, priority: b.id === 'farm' ? 10 : 1 })));
  game.step();
  assert.equal(game.report!.towns.valley!.local.production.find(b => b.id === 'woodcutter@0')!.workers, 0);
  assert.equal(game.report!.towns.valley!.local.produced.wood, 0);
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, priority: b.id === 'woodcutter@0' ? 10 : 9 })));
  game.step();
  assert.equal(game.report!.towns.valley!.local.production.find(b => b.id === 'woodcutter@0')!.workers, 2);
  assert.equal(game.report!.towns.valley!.local.produced.wood, 2);
  assert.equal(game.report!.towns.valley!.local.production.find(b => b.id === 'farm')!.workers, 10);
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, jobs: b.id === 'woodcutter@0' ? 0 : b.jobs })));
  assert.equal(game.workPolicies().at(-1)!.jobs, 0);
  validateRegion(game.state);
});

test('trabajo edita granjas y panaderías del plano con su límite de dos puestos', () => {
  const game = new Game('balance');
  game.state.towns[0]!.village.stock.wood = 20;
  game.place(0, 'farm'); game.place(1, 'bakery');
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, jobs: b.id.includes('@') ? 1 : 0, priority: b.id === 'farm@0' ? 10 : 1 })));
  game.step();
  assert.equal(game.report!.towns.valley!.local.produced.grain, 2);
  assert.equal(game.report!.towns.valley!.local.produced.bread, 6);
  assert.ok(game.workPolicies().filter(b => b.id.includes('@')).every(b => b.maxJobs === 2 && b.jobs === 1));
});

test('trabajo exige un conjunto completo, único y válido; todos los errores son atómicos', () => {
  const game = new Game('balance'); game.place(0, 'woodcutter');
  const before = structuredClone(game.state), log = [...game.log], policies = game.workPolicies();
  const invalid = [policies.slice(1), [...policies, policies[0]!], policies.map((b, i) => ({ ...b, id: i === 1 ? policies[0]!.id : b.id })),
    policies.map(b => ({ ...b, id: b.id === 'woodcutter@0' ? 'unknown' : b.id }))];
  for (const patch of [{ jobs: -1 }, { jobs: 1.5 }, { jobs: 13 }, { priority: -1 }, { priority: 11 }, { priority: NaN }, { jobs: Infinity }])
    invalid.push(policies.map((b, i) => i === 0 ? { ...b, ...patch } : b));
  invalid.push(policies.map(b => b.id.includes('@') ? { ...b, jobs: 3 } : { ...b, jobs: 0 }));
  for (const entries of invalid) {
    assert.throws(() => game.applyWorkPolicies(entries));
    assert.deepEqual(game.state, before); assert.deepEqual(game.log, log);
  }
  game.failed = true;
  assert.throws(() => game.applyWorkPolicies(policies), /terminado/);
  assert.deepEqual(game.state, before);
});

test('las políticas devueltas son copias y comercio aplica objetivos, reservas y límites por bien', () => {
  const game = new Game('balance'), before = structuredClone(game.state);
  const work = game.workPolicies(), trade = game.tradePolicies();
  work[0]!.jobs = 0; trade.goods.grain.target = 9;
  assert.deepEqual(game.state, before);
  trade.breadReserveTicks = 3;
  Object.assign(trade.goods.grain, { reserve: 7.5, maxBuy: 4, minSell: 1.25, allowExport: true });
  Object.assign(trade.goods.bread, { target: 20.25, reserve: 123, allowExport: false, minSell: NaN });
  game.applyTradePolicies(trade);
  const expected = structuredClone(before), p = expected.towns[0]!.policy;
  p.target.grain = 9; p.reserve.grain = 7.5; p.maxBuy.grain = 4; p.minSell.grain = 1.25;
  p.target.bread = 20.25; p.reserve.bread = 0; p.minSell.bread = 1e6; p.breadReserveTicks = 3;
  assert.deepEqual(game.state, expected);
  assert.equal(game.tradePolicies().goods.bread.allowExport, false);
  trade.goods.bread.target = 100;
  assert.equal(game.state.towns[0]!.policy.target.bread, 20.25);
  validateRegion(game.state);
});

test('comercio rechaza cantidades inválidas y reservas no enteras sin aplicar cambios parciales', () => {
  const game = new Game('balance'), before = structuredClone(game.state), log = [...game.log];
  for (const key of ['target', 'reserve', 'maxBuy', 'minSell'] as const) {
    for (const value of [-1, NaN, Infinity, 1000.000000001, 0.1234567891, ...(key === 'target' ? [0] : [])]) {
      const p = game.tradePolicies(); p.goods.grain.target = 50;
      p.goods.salt.allowExport = true; p.goods.salt[key] = value;
      assert.throws(() => game.applyTradePolicies(p));
      assert.deepEqual(game.state, before); assert.deepEqual(game.log, log);
    }
  }
  for (const breadReserveTicks of [-1, 11, 1.5, NaN]) {
    assert.throws(() => game.applyTradePolicies({ ...game.tradePolicies(), breadReserveTicks }));
    assert.deepEqual(game.state, before);
  }
  const incomplete = game.tradePolicies(); delete (incomplete.goods as Partial<typeof incomplete.goods>).salt;
  assert.throws(() => game.applyTradePolicies(incomplete));
  assert.deepEqual(game.state, before);
  game.failed = true;
  assert.throws(() => game.applyTradePolicies(game.tradePolicies()), /terminado/);
  assert.deepEqual(game.state, before);
});

test('comercio admite los límites y conserva reservas omitidas', () => {
  const game = new Game('balance'), p = game.tradePolicies();
  p.breadReserveTicks = 0;
  for (const g of goods) Object.assign(p.goods[g], { target: 1000, reserve: 1000, maxBuy: 1000, minSell: 1000, allowExport: true });
  delete p.goods.iron.reserve;
  game.applyTradePolicies(p);
  assert.equal(game.state.towns[0]!.policy.reserve.bread, 0);
  assert.equal(game.state.towns[0]!.policy.reserve.iron, 1);
  assert.equal(game.state.towns[0]!.policy.maxBuy.tools, 1000);
  validateRegion(game.state);
});

function assertEconomy(game: Game) {
  validateRegion(game.state);
  assert.equal(game.state.towns.reduce((sum, t) => sum + Math.round(t.cash * 1e9), 0), 300e9);
}
function winByStepping(game: Game) {
  for (let i = 0; i < 120 && !game.won && !game.failed; i++) { game.step(); assertEconomy(game); }
  assert.equal(game.won, true);
  assert.equal(game.failed, false);
  assert.ok(game.streak >= 10);
  assert.ok(game.state.towns[0]!.village.population >= 12);
}

test('crisis de hambre provoca hambre y emigración; decisiones de trabajo y reserva recuperan la victoria', () => {
  const game = new Game('hunger');
  assertEconomy(game);
  const initial = structuredClone(game.state);
  for (let i = 0; i < 10; i++) { game.step(); assertEconomy(game); }
  assert.ok(game.state.towns[0]!.village.population < 12);
  assert.ok(game.report!.towns.valley!.local.coverage.bread! < 1);
  for (const t of game.state.towns.slice(1)) {
    assert.ok(t.village.population >= initial.towns.find(before => before.id === t.id)!.village.population);
    assert.equal(game.report!.towns[t.id]!.local.coverage.bread, 1);
  }
  const before = structuredClone(game.state);
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, jobs: 4, priority: b.id === 'farm' ? 5 : 4 })));
  const p = game.tradePolicies(); p.breadReserveTicks = 2; game.applyTradePolicies(p);
  assert.deepEqual(game.state.towns.map(t => [t.cash, t.village.stock]), before.towns.map(t => [t.cash, t.village.stock]));
  winByStepping(game);
  assert.ok(game.state.tick > 20);
  game.reset(); assert.deepEqual(game.state, initial);
  const untouched = new Game('hunger');
  for (let i = 0; i < 100 && !untouched.failed; i++) { untouched.step(); assertEconomy(untouched); }
  assert.equal(untouched.won, false);
  assert.equal(untouched.failed, true);
  assert.equal(untouched.state.tick, 64);
  assert.equal(untouched.state.towns[0]!.village.population, 0);
  assertEconomy(untouched);
});

test('bloqueo afecta la prosperidad y el almacén locales; el comercio es opcional para ganar', () => {
  const game = new Game('blockade');
  game.step(15);
  assert.equal(game.report!.towns.valley!.failed.salt, 'price');
  assert.equal(game.report!.towns.valley!.failed.tools, 'price');
  assert.ok(game.state.towns[0]!.village.stock.bread > 100);
  assert.equal(game.won, true, 'el bloqueo no invalida diez turnos de alimento local');
  assert.equal(game.failed, false);
  const before = structuredClone(game.state), p = game.tradePolicies();
  p.goods.bread.target = 36; p.breadReserveTicks = 2;
  p.goods.bread.allowExport = true; p.goods.bread.minSell = 0;
  p.goods.salt.maxBuy = 50; p.goods.tools.maxBuy = 100;
  game.applyTradePolicies(p);
  assert.deepEqual(game.state.towns.map(t => [t.cash, t.village.stock]), before.towns.map(t => [t.cash, t.village.stock]));
  game.step(); assertEconomy(game);
  assert.ok(game.report!.dispatches.some(c => c.from === 'valley' && c.stock.bread > 0));
  assert.ok(game.report!.dispatches.some(c => c.to === 'valley' && c.stock.salt > 0));
  assert.ok(game.report!.dispatches.some(c => c.to === 'valley' && c.stock.tools > 0));
  assert.equal(game.failed, false);
});

test('historial registra resultados reales, conserva solo 12 turnos y reinicia al cambiar escenario', () => {
  const game = new Game('balance'); assert.equal(game.history.length, 0);
  game.step(15);
  assert.equal(game.history.length, 12);
  assert.deepEqual(game.history.map(h => h.tick), Array.from({ length: 12 }, (_, i) => i + 4));
  const v = game.state.towns[0]!;
  assert.deepEqual(game.history.at(-1), { tick: 15, valleyPopulation: 12, valleyBread: v.village.stock.bread, valleyCash: v.cash,
    valleyCargoCount: game.state.cargo.filter(c => c.from === 'valley' || c.to === 'valley').length, valleyBreadCoverage: 1, supplied: true });
  for (const scenario of ['hunger', 'blockade', 'scarcity', 'balance'] as const) {
    game.reset(scenario);
    assert.equal(game.history.length, 0); assert.equal(game.state.tick, 0);
    assert.equal(game.playing, false); assert.equal(game.report, undefined);
    assert.equal(game.failed, false); assert.equal(game.won, false); assert.equal(game.streak, 0);
    game.step();
    assert.equal(game.history.length, 1);
    assert.equal(game.history[0]!.supplied, game.report!.towns.valley!.local.coverage.bread === 1);
    assertEconomy(game);
  }
});

test('pausar y reanudar un taller conserva puestos personalizados y se limpia al reiniciar', () => {
  const game = new Game('balance');
  game.place(0, 'woodcutter');
  game.applyWorkPolicies(game.workPolicies().map(b => b.id === 'woodcutter@0' ? { ...b, jobs: 1 } : b));
  game.toggleProduction('woodcutter@0');
  assert.equal(game.workPolicies().find(b => b.id === 'woodcutter@0')!.jobs, 0);
  game.toggleProduction('woodcutter@0');
  assert.equal(game.workPolicies().find(b => b.id === 'woodcutter@0')!.jobs, 1);
  game.reset();
  game.place(0, 'woodcutter');
  game.toggleProduction('woodcutter@0');
  game.toggleProduction('woodcutter@0');
  assert.equal(game.workPolicies().find(b => b.id === 'woodcutter@0')!.jobs, 2);
});

test('los cuatro escenarios son deterministas al repetir, reiniciar o agrupar turnos', () => {
  for (const scenario of ['scarcity', 'balance', 'hunger', 'blockade'] as const) {
    const grouped = new Game(scenario), single = new Game(scenario);
    grouped.step(5);
    for (let i = 0; i < 5; i++) single.step();
    assert.deepEqual(grouped.state, single.state);
    assert.deepEqual(grouped.history, single.history);
    assert.equal(grouped.streak, single.streak);
    grouped.reset();
    grouped.step(5);
    assert.deepEqual(grouped.state, single.state);
  }
});


test('en los cuatro escenarios, hambre o extinción vecina y no comerciar nunca deciden la partida', () => {
  for (const scenario of ['scarcity', 'balance', 'hunger', 'blockade'] as const) {
    const reference = new Game(scenario);
    reference.apply({ ...reference.controls(), farmJobs: 4, bakeryJobs: 4 });
    const variants = ['hungry', 'extinct', 'no-trade'].map(kind => {
      const g = new Game(scenario);
      g.apply({ ...g.controls(), farmJobs: 4, bakeryJobs: 4 });
      if (kind === 'no-trade') g.state.routes = [];
      else for (const t of g.state.towns.filter(t => t.id !== 'valley')) {
        if (kind === 'hungry') {
          t.autonomous = false;
          if (t.autonomy) { t.autonomy.jobLimits.farm = 0; t.autonomy.jobLimits.bakery = 0; }
        }
        t.village.stock.bread = 0;
        t.village.stock.grain = 0;
        for (const b of t.village.buildings) b.jobs = 0;
        t.policy.maxBuy.bread = 0;
        if (kind === 'extinct') t.village.population = 0;
      }
      return g;
    });
    for (let tick = 1; tick <= 10; tick++) {
      reference.step();
      for (const g of variants) {
        g.step(); assertEconomy(g);
        assert.deepEqual([g.streak, g.won, g.failed], [reference.streak, reference.won, reference.failed], `${scenario}, turno ${tick}`);
        assert.ok(g.log.every(message => !/Puerto Blanco|Pico Gris/.test(message)));
      }
    }
    assert.equal(reference.won, true);
    assert.ok(variants.every(g => g.won && !g.failed));
    assert.ok(variants[0]!.state.towns.slice(1).every(t => variants[0]!.report!.towns[t.id]!.local.coverage.bread! < 1));
    assert.ok(variants[1]!.state.towns.slice(1).every(t => t.village.population === 0));
    assert.equal(variants[2]!.state.cargo.length, 0);
  }
});

test('los cuatro escenarios pierden por extinción local en el mismo turno pese a variar socios y comercio', () => {
  for (const scenario of ['scarcity', 'balance', 'hunger', 'blockade'] as const) {
    const games = ['normal', 'hungry', 'extinct', 'no-trade'].map(kind => {
      const game = new Game(scenario);
      const valley = game.state.towns[0]!;
      valley.village.stock.bread = 0; valley.village.stock.grain = 0;
      valley.policy.maxBuy.bread = 0;
      game.apply({ ...game.controls(), farmJobs: 0, bakeryJobs: 0 });
      if (kind === 'no-trade') game.state.routes = [];
      if (kind === 'hungry' || kind === 'extinct') for (const t of game.state.towns.slice(1)) {
        t.village.stock.bread = 0; t.village.stock.grain = 0;
        for (const b of t.village.buildings) b.jobs = 0;
        if (kind === 'extinct') t.village.population = 0;
      }
      return game;
    });
    const reference = games[0]!;
    for (let i = 0; i < 100 && !reference.failed; i++) {
      for (const game of games) {
        game.step(); assertEconomy(game);
        assert.equal(game.failed, game.state.towns[0]!.village.population === 0);
        assert.deepEqual([game.state.tick, game.streak, game.won, game.failed],
          [reference.state.tick, reference.streak, reference.won, reference.failed]);
      }
    }
    for (const game of games) {
      assert.equal(game.failed, true); assert.equal(game.won, false);
      assert.match(game.log[0]!, /Fracaso: Valle Verde/);
    }
  }
});

test('llegar a 12 al cierre aún no cuenta; los diez turnos deben empezar y acabar con al menos 12', () => {
  const game = new Game('balance');
  game.state.towns[0]!.village.population = 11;
  for (let i = 0; i < 30 && game.state.towns[0]!.village.population < 12; i++) game.step();
  assert.equal(game.state.towns[0]!.village.population, 12);
  assert.equal(game.report!.towns.valley!.local.demography.before.population, 11);
  assert.equal(game.streak, 0);
  game.step(9); assert.equal(game.won, false); assert.equal(game.streak, 9);
  game.step(); assert.equal(game.won, true);
});

test('salir del mínimo local al cierre interrumpe la racha incluso con consumo completo ese turno', () => {
  const game = new Game('balance'); game.step(5);
  const d = game.state.towns[0]!.village.demography;
  for (const sample of d.history) sample.consumed.bread = 0;
  d.hungerStreak = 4; d.growthStreak = 0;
  game.step();
  assert.equal(game.report!.towns.valley!.local.coverage.bread, 1);
  assert.equal(game.report!.towns.valley!.local.demography.before.population, 12);
  assert.equal(game.state.towns[0]!.village.population, 11);
  assert.equal(game.streak, 0); assert.equal(game.won, false); assert.equal(game.failed, false);
});

test('expansión reproducible: aserradero, vivienda autónoma y 16 habitantes con necesidades cubiertas hasta el turno 60', () => {
  const run = () => {
    const game = new Game('balance');
    game.place(0, 'woodcutter'); game.place(1, 'residential');
    assert.equal(game.state.towns[0]!.village.stock.tools, 1.9);
    for (let tick = 1; tick <= 60; tick++) {
      if (tick === 7) game.toggleProduction('woodcutter@0');
      game.step(); assertEconomy(game);
      const v = game.state.towns[0]!.village, r = game.report!.towns.valley!.local;
      for (const need of ['bread', 'salt', 'tools'] as const) assert.equal(r.coverage[need], 1, `${need}, turno ${tick}`);
      assert.ok(r.production.every(p => p.stopped !== 'capacity'));
      const incoming = game.state.cargo.filter(c => c.to === 'valley').reduce((sum, c) => sum + goods.reduce((a, g) => a + c.stock[g], 0), 0);
      assert.ok(v.capacity - goods.reduce((a, g) => a + v.stock[g], 0) - incoming > 100);
      if (tick === 5) { assert.equal(game.plots[1], 'residential'); assert.equal(v.stock.wood, 11); }
      if (tick === 6) { assert.equal(game.plots[1], 'house'); assert.equal(v.housing, 16); assert.equal(v.stock.wood, 9); }
      if (tick >= 45) assert.equal(v.population, 16);
    }
    assert.equal(game.won, true); assert.equal(game.failed, false);
    assert.equal(game.state.towns[0]!.village.stock.wood, 9);
    return game;
  };
  const first = run(), second = run();
  assert.deepEqual(first.state, second.state);
  assert.deepEqual(first.history, second.history);
});


test('una partida normal explica decisiones y bloqueos de expansión de cada socio', () => {
  const game = new Game('balance');
  const decisions = new Set<string>(), blocks = new Set<string>();
  for (let tick = 1; tick <= 80; tick++) {
    game.step();
    for (const id of ['port', 'peak']) {
      const autonomy = game.report!.towns[id]!.autonomy;
      assert.ok(autonomy, `${id}, turno ${tick}`);
      assert.ok(autonomy.actions.length || autonomy.blocked);
      for (const action of autonomy.actions) {
        assert.ok(action.message.trim()); assert.ok(action.reason.trim());
        if (action.kind !== 'steady') decisions.add(id);
      }
      if (autonomy.blocked) blocks.add(id);
      for (const good of goods) {
        assert.equal(autonomy.spent[good], autonomy.actions.reduce((sum, action) => sum + (action.cost?.[good] ?? 0), 0));
      }
    }
  }
  assert.deepEqual([...decisions].sort(), ['peak', 'port']);
  assert.deepEqual([...blocks].sort(), ['peak', 'port']);
});

test('todos los controles de Game editan solo Valle Verde en los cuatro escenarios', () => {
  for (const scenario of ['scarcity', 'balance', 'hunger', 'blockade'] as const) {
    const game = new Game(scenario);
    const neighbors = structuredClone(game.state.towns.filter(t => t.id !== 'valley'));
    const unchanged = () => assert.deepEqual(game.state.towns.filter(t => t.id !== 'valley'), neighbors, scenario);
    game.apply({ ...game.controls(), farmJobs: 4, bakeryJobs: 4 }); unchanged();
    game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, priority: 8 }))); unchanged();
    const trade = game.tradePolicies(); trade.breadReserveTicks = 2;
    game.applyTradePolicies(trade); unchanged();
    game.place(0, 'residential'); unchanged();
    game.place(0, 'clear'); unchanged();
    game.place(0, 'woodcutter'); unchanged();
    game.toggleProduction('woodcutter@0'); unchanged();
    game.toggleProduction('woodcutter@0'); unchanged();
    game.place(0, 'demolish'); unchanged();
    for (const town of neighbors) {
      for (const building of town.village.buildings) {
        assert.throws(() => game.toggleProduction(`${town.id}/${building.id}`)); unchanged();
        assert.throws(() => game.applyWorkPolicies(game.workPolicies().map((b, i) => i ? b : { ...b, id: `${town.id}/${building.id}` }))); unchanged();
      }
      for (const building of town.village.buildings.filter(b => !game.workPolicies().some(local => local.id === b.id))) {
        assert.throws(() => game.toggleProduction(building.id)); unchanged();
        assert.throws(() => game.applyWorkPolicies([...game.workPolicies(), building])); unchanged();
      }
    }
    validateRegion(game.state);
  }
});


test('acciones amistosas descuentan costes reales, registran envío y acuerdo y conservan las 300 monedas', () => {
  const game = new Game('balance'), initial = structuredClone(game.state);
  const gift = game.friendlyAction('port', 'gift');
  assert.equal(game.state.towns[0]!.village.stock.bread, initial.towns[0]!.village.stock.bread - 6);
  assert.equal(gift.cost.stock.bread, 6);
  assert.equal(gift.relation.delta, 8);
  assert.equal(game.state.towns.find(t => t.id === 'port')!.relation!.score, 58);
  assert.equal(game.state.cargo.length, 1);
  assert.equal(game.state.cargo[0]!.kind, 'gift');
  assert.equal(game.state.cargo[0]!.stock.bread, 6);
  assert.equal(game.state.cargo[0]!.eta, game.state.tick + 1);
  assert.match(game.log[0]!, /6 panes.*afinidad \+8.*10 ticks/);
  assertEconomy(game);
  const agreement = game.friendlyAction('peak', 'agreement');
  assert.equal(agreement.cost.cash, 12);
  assert.equal(agreement.relation.delta, 4);
  assert.equal(game.state.towns[0]!.cash, initial.towns[0]!.cash - 12);
  assert.equal(game.state.towns.find(t => t.id === 'peak')!.cash, initial.towns.find(t => t.id === 'peak')!.cash + 12);
  assert.equal(game.state.towns.find(t => t.id === 'peak')!.relation!.score, 54);
  assert.deepEqual(game.lastFriendlyAction, agreement);
  assert.match(game.log[0]!, /12 monedas.*afinidad \+4.*15 ticks/);
  assertEconomy(game);
  game.step();
  assert.ok(game.report!.arrivals.some(c => c.kind === 'gift'));
  assertEconomy(game);
  game.reset();
  assert.deepEqual(game.state, initial);
  assert.equal(game.lastFriendlyAction, undefined);
  assert.ok(game.state.towns.slice(1).every(t => t.relation!.score === 50 && t.relation!.tier === 'neutral'));
});

test('acciones rechazan espera, reloj en marcha y partida terminada sin cambios parciales', () => {
  for (const [partner, action] of [['port', 'gift'], ['peak', 'agreement']] as const) {
    const game = new Game('balance');
    game.friendlyAction(partner, action);
    const before = structuredClone(game.state), log = [...game.log], last = structuredClone(game.lastFriendlyAction);
    assert.throws(() => game.friendlyAction(partner, action), /en espera/);
    game.playing = true;
    assert.throws(() => game.friendlyAction(partner, action), /Pausa/);
    game.playing = false; game.failed = true;
    assert.throws(() => game.friendlyAction(partner, action), /terminado/);
    assert.deepEqual(game.state, before);
    assert.deepEqual(game.log, log);
    assert.deepEqual(game.lastFriendlyAction, last);
    assertEconomy(game);
  }
});

test('Game conserva el error exacto por pan, dinero, ruta y espacio insuficientes', () => {
  for (const problem of ['bread', 'cash', 'route', 'space'] as const) {
    const game = new Game('balance');
    if (problem === 'bread') game.state.towns[0]!.village.stock.bread = 0;
    if (problem === 'cash') { game.state.towns[0]!.cash = 0; game.state.towns[1]!.cash += 100; }
    if (problem === 'route') game.state.routes = [];
    if (problem === 'space') {
      const village = game.state.towns[1]!.village;
      village.stock.wood += village.capacity - goods.reduce((sum, g) => sum + village.stock[g], 0);
    }
    const before = structuredClone(game.state);
    assert.throws(() => game.friendlyAction('port', problem === 'cash' ? 'agreement' : 'gift'),
      { message: problem === 'bread' ? 'Pan insuficiente: el envío solidario cuesta 6 panes reales de Valle Verde.' :
        problem === 'cash' ? 'Tesorería insuficiente: el acuerdo cuesta 12 monedas de Valle Verde.' :
        problem === 'route' ? 'Falta una ruta para el envío solidario.' : 'Falta espacio en destino para reservar los 6 panes del envío.' });
    assert.deepEqual(game.state, before);
    assert.equal(game.lastFriendlyAction, undefined);
    assertEconomy(game);
  }
});

test('acciones y comercio estable activan ventajas; el crecimiento vecino aporta caudal explicado', () => {
  const game = new Game('balance');
  assert.deepEqual(getRelationBonuses(game.state, 'peak').descriptions, []);
  game.friendlyAction('port', 'gift');
  game.friendlyAction('peak', 'agreement');
  assert.equal(getRelationBonuses(game.state, 'peak').discount, 0.1);
  assert.equal(getRelationBonuses(game.state, 'peak').routeCapacityExtra, 2);
  game.step(200);
  assertEconomy(game);
  const partner = game.state.towns.find(t => t.id === 'port')!;
  assert.equal(partner.relation!.tier, 'cordial');
  assert.ok(partner.relation!.score > 58);
  assert.ok(game.report!.towns.port!.relation!.causes.some(c => /Comercio estable/.test(c)));
  assert.ok(partner.autonomy!.expansions > 0);
  assert.equal(getRelationBonuses(game.state, 'port').discount, 0.05);
  const grown = getRelationBonuses(game.state, 'port');
  assert.equal(grown.routeCapacityExtra, 4);
  assert.ok(grown.descriptions.some(c => /Crecimiento vecino: \+2/.test(c)));
  game.step();
  assert.equal(game.report!.towns.port!.relation!.bonuses.routeCapacityExtra, 4);
  assertEconomy(game);
});

test('ganar sin comercio, acciones ni bonificaciones conserva la relación inicial neutral', () => {
  const game = new Game('balance');
  game.state.routes = [];
  winByStepping(game);
  assert.equal(game.lastFriendlyAction, undefined);
  for (const partner of game.state.towns.slice(1)) {
    assert.equal(partner.relation!.score, 50);
    assert.equal(partner.relation!.tier, 'neutral');
    assert.deepEqual(getRelationBonuses(game.state, partner.id).descriptions, []);
  }
});

// Persistence compares JSON text, including ordering and all simulation/view counters.
function continuedJSON(game: Game): string {
  const { log: _log, ...snapshot } = JSON.parse(game.serialize());
  return JSON.stringify(snapshot);
}

test('hitos locales muestran progreso puro y registran suministro y solvencia en su turno exacto', () => {
  const game = new Game('balance');
  const initial = game.serialize();
  assert.equal(game.milestoneProgress().length, 5);
  assert.equal(game.milestoneProgress().find(m => m.id === 'supply')!.progress, 0);
  assert.equal(game.serialize(), initial, 'consultar progreso no muta la partida');
  game.step(9);
  assert.equal(game.milestones.supply, null);
  assert.equal(game.milestoneProgress().find(m => m.id === 'supply')!.progress, 0.9);
  game.step();
  assert.equal(game.milestones.supply, 10);
  game.step(4);
  assert.equal(game.milestones.solvency, null);
  game.step();
  assert.ok(game.state.towns[0]!.cash >= 100);
  assert.equal(game.milestones.solvency, 15);
  game.apply({ ...game.controls(), farmJobs: 0, bakeryJobs: 0 });
  game.step(25);
  assert.ok(game.streak < 10);
  assert.equal(game.milestones.supply, 10, 'el logro no se pierde cuando empeora el suministro');
  assert.equal(game.milestones.solvency, 15);
  assert.equal(game.log.filter(s => s.includes('Hito de Valle Verde: Suministro')).length <= 1, true);
  const loaded = new Game();
  loaded.loadSnapshot(game.serialize());
  assert.deepEqual(loaded.milestones, game.milestones);
  loaded.reset();
  assert.ok(Object.values(loaded.milestones).every(tick => tick === null));
});

test('barrio y ciudad consolidada exigen vivienda, habitantes y cinco consumos completos locales', () => {
  const game = new Game('balance');
  game.place(0, 'woodcutter'); game.place(1, 'residential');
  game.step(6); game.toggleProduction('woodcutter@0');
  assert.equal(game.state.towns[0]!.village.housing, 16);
  assert.equal(game.milestones.neighborhood, null);
  game.step(18);
  assert.equal(game.state.tick, 24);
  assert.equal(game.state.towns[0]!.village.population, 13);
  game.step();
  assert.equal(game.milestones.neighborhood, 25);
  assert.equal(game.milestones.city, null);
  game.step(19);
  assert.equal(game.milestones.city, null);
  game.step();
  assert.equal(game.state.towns[0]!.village.population, 16);
  assert.equal(game.milestones.city, 45);
  const before = game.serialize();
  const partner = game.state.towns[1]!, other = structuredClone(partner);
  partner.village.population = 0; partner.village.stock.bread = 0;
  assert.equal(game.milestoneProgress().find(m => m.id === 'city')!.progress, 1);
  Object.assign(partner, other);
  assert.equal(game.serialize(), before, 'las metas no necesitan población ni cobertura vecinas');
});

test('cadena ampliada cuenta solo talleres nuevos y descuenta espacio reservado a cargas', () => {
  const game = new Game('balance');
  assert.equal(game.milestoneProgress().find(m => m.id === 'production')!.progress, 0);
  game.place(0, 'woodcutter'); game.step(4);
  assert.equal(game.milestoneProgress().find(m => m.id === 'production')!.progress, 0.5);
  game.place(1, 'farm');
  assert.equal(game.milestones.production, null, 'los hitos se registran al cerrar el turno');
  const v = game.state.towns[0]!.village;
  const wood = v.stock.wood;
  const inbound = game.state.cargo.filter(c => c.to === 'valley').reduce((n, c) => n + goods.reduce((a, g) => a + c.stock[g], 0), 0);
  const stock = goods.reduce((n, g) => n + v.stock[g], 0);
  v.stock.wood += v.capacity - stock - inbound - 29;
  assert.ok(game.milestoneProgress().find(m => m.id === 'production')!.progress < 1);
  v.stock.wood = wood;
  game.step();
  assert.equal(game.milestones.production, 5);
  game.toggleProduction('woodcutter@0');
  game.step();
  assert.equal(game.milestones.production, 5, 'un taller pausado sigue construido');
});

test('ciudad consolidada no se desbloquea con una necesidad incompleta dentro de los últimos cinco turnos', () => {
  const game = new Game('balance');
  game.place(0, 'woodcutter'); game.place(1, 'residential'); game.step(6);
  game.toggleProduction('woodcutter@0'); game.step(39);
  assert.equal(game.milestones.city, 45);
  game.milestones.city = null;
  game.state.towns[0]!.village.demography.history[0]!.consumed.tools = 0;
  const progress = game.milestoneProgress().find(m => m.id === 'city')!;
  assert.equal(progress.progress, 0.8);
  assert.match(progress.detail, /4\/5/);
});

test('snapshot v1 es determinista, restaura políticas/velocidad y pausa siempre el reloj', () => {
  const game = new Game('blockade');
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, priority: b.id === 'farm' ? 8 : 7 })));
  const policies = game.tradePolicies(); policies.breadReserveTicks = 3;
  game.applyTradePolicies(policies); game.speed = 4; game.step(8); game.playing = true;
  const raw = game.serialize();
  assert.equal(game.serialize(), raw);
  assert.equal(JSON.parse(raw).version, 1);
  const loaded = new Game(); loaded.playing = true; loaded.loadSnapshot(raw);
  assert.equal(loaded.playing, false);
  assert.equal(loaded.speed, 4);
  assert.equal(loaded.scenario, 'blockade');
  assert.deepEqual(loaded.workPolicies(), game.workPolicies());
  assert.deepEqual(loaded.tradePolicies(), game.tradePolicies());
  assert.match(loaded.log[0]!, /Turno 8: Partida cargada.*pausado/);
  assert.equal(continuedJSON(loaded), continuedJSON(game));
});

test('guardar antes de vivienda autónoma conserva exactamente treinta turnos, talleres pausados, decisiones y relaciones', () => {
  for (const scenario of ['balance', 'scarcity', 'hunger', 'blockade'] as const) {
    const game = new Game(scenario);
    // These are applied UI drafts, not free changes to population or economic state.
    game.apply({ ...game.controls(), farmJobs: 4, bakeryJobs: 4, farmPriority: 5, bakeryPriority: 4, reserve: 2 });
    const policy = game.tradePolicies();
    policy.goods.bread = { ...policy.goods.bread, target: 36, minSell: 0, allowExport: true };
    policy.goods.salt.maxBuy = 50; policy.goods.tools.maxBuy = 100;
    game.applyTradePolicies(policy);
    game.friendlyAction('port', 'gift');
    game.place(0, 'woodcutter'); game.place(1, 'residential');
    game.step(5);
    game.place(2, 'woodcutter');
    game.applyWorkPolicies(game.workPolicies().map(b => b.id === 'woodcutter@2' ? { ...b, jobs: 1 } : b));
    game.toggleProduction('woodcutter@2');
    const work = game.workPolicies().map(b => b.id === 'woodcutter@0' ? { ...b, priority: 2 } : b);
    game.applyWorkPolicies(work);
    game.friendlyAction('peak', 'agreement');
    game.speed = 2;
    assert.equal(game.state.towns[0]!.village.housing, 12);
    assert.match(game.housingStatus(), /próximo turno/);
    assert.ok(game.report!.towns.port!.autonomy!.actions.length > 0);
    assert.equal(game.state.towns.find(t => t.id === 'peak')!.relation!.agreementUntilTick, 20);
    const raw = game.serialize(), loaded = new Game();
    loaded.loadSnapshot(raw);
    assert.deepEqual(JSON.parse(loaded.serialize()).pausedJobs, [['woodcutter@2', 1]]);
    assert.deepEqual(loaded.lastFriendlyAction, game.lastFriendlyAction);
    // A missing report would prevent this next-turn automatic construction.
    game.step(); loaded.step();
    assert.equal(loaded.plots[1], 'house');
    assert.equal(loaded.state.towns[0]!.village.housing, 16);
    game.step(29); loaded.step(29);
    assert.equal(continuedJSON(loaded), continuedJSON(game), scenario);
    game.toggleProduction('woodcutter@2'); loaded.toggleProduction('woodcutter@2');
    assert.equal(loaded.workPolicies().find(b => b.id === 'woodcutter@2')!.jobs, 1);
    assert.equal(continuedJSON(loaded), continuedJSON(game), 'reanudar conserva los puestos anteriores');
  }
});

test('snapshot conserva acciones de turno cero, cargas en tránsito, demoliciones y derrota terminal', () => {
  const game = new Game('balance');
  game.friendlyAction('port', 'gift');
  game.place(0, 'woodcutter'); game.step(6); game.place(0, 'demolish');
  game.place(1, 'residential');
  const loaded = new Game(); loaded.loadSnapshot(game.serialize());
  game.step(30); loaded.step(30);
  assert.equal(continuedJSON(loaded), continuedJSON(game));
  const start = new Game('balance'); start.friendlyAction('port', 'gift');
  loaded.loadSnapshot(start.serialize());
  assert.equal(continuedJSON(loaded), continuedJSON(start));
  assert.equal(loaded.report, undefined);
  start.apply({ ...start.controls(), farmJobs: 0, bakeryJobs: 0 }); start.step(200);
  assert.equal(start.failed, true);
  loaded.loadSnapshot(start.serialize());
  assert.equal(continuedJSON(loaded), continuedJSON(start));
  loaded.step(30);
  assert.equal(continuedJSON(loaded), continuedJSON(start));
});

test('snapshot admite ampliar almacén y demoler el almacén inicial sin perder capacidad ni correspondencia del plano', () => {
  const game = new Game('balance'), loaded = new Game();
  game.place(0, 'woodcutter'); game.step(8); game.toggleProduction('woodcutter@0');
  game.place(2, 'warehouse');
  assert.equal(game.state.towns[0]!.village.capacity, 300);
  loaded.loadSnapshot(game.serialize());
  assert.equal(continuedJSON(loaded), continuedJSON(game));
  game.place(13, 'demolish'); loaded.place(13, 'demolish');
  assert.equal(game.state.towns[0]!.village.capacity, 200);
  loaded.loadSnapshot(game.serialize());
  game.step(30); loaded.step(30);
  assert.equal(continuedJSON(loaded), continuedJSON(game));
});

test('rechaza JSON, versión y datos corruptos con errores en español sin mutar absolutamente ningún campo', () => {
  const game = new Game('balance');
  game.place(0, 'woodcutter'); game.place(1, 'residential'); game.step(5);
  game.toggleProduction('woodcutter@0'); game.friendlyAction('port', 'agreement');
  game.playing = true; game.speed = 4;
  const before = game.serialize(), state = game.state, report = game.report, plots = game.plots;
  const corruptions: ((s: any) => void)[] = [
    s => { s.version = 2; }, s => { delete s.version; }, s => { s.scenario = '__proto__'; },
    s => { s.plots[0] = 'castle'; }, s => { s.plots.pop(); }, s => { s.plots[0] = 'empty'; },
    s => { s.plots[11] = 'empty'; }, s => { s.plots[2] = 'house'; }, s => { s.plots[2] = 'warehouse'; },
    s => { s.state.towns[0].cash = -1; }, s => { s.state.towns[0].cash = '100'; },
    s => { s.state.towns[0].village.stock.bread = -0.1; }, s => { s.state.towns[0].village.stock.tools = null; },
    s => { s.state.towns[0].village.tick = 2; }, s => { s.state.towns[0].village.buildings[0].id = 4; },
    s => { s.state.towns[0].village.buildings[2].jobs = 3; }, s => { s.state.towns[0].village.buildings[0].priority = 11; },
    s => { s.state.towns[1].relation.score = 101; }, s => { delete s.state.towns[1].relation; },
    s => { s.state.towns[1].autonomy.jobLimits.farm = -1; }, s => { delete s.state.towns[1].autonomy; },
    s => { s.state.towns[0].id = 'elsewhere'; }, s => { s.pausedJobs = [['unknown@0', 2]]; },
    s => { s.pausedJobs = [['woodcutter@0', 0]]; }, s => { s.pausedJobs = [['woodcutter@0', 3]]; },
    s => { s.pausedJobs.push(s.pausedJobs[0]); }, s => { s.pausedJobs = {}; },
    s => { s.speed = 3; }, s => { s.streak = -1; }, s => { s.streak = 99; },
    s => { s.won = 1; }, s => { s.won = true; }, s => { s.failed = true; },
    s => { s.history[0].tick = 100; }, s => { s.history[0].valleyCash = -1; },
    s => { s.history[0].valleyBreadCoverage = 2; }, s => { s.history[0].supplied = false; }, s => { s.history = []; },
    s => { s.log = [7]; }, s => { s.log = Array(25).fill('demasiado'); },
    s => { s.milestones.supply = 1; }, s => { s.milestones.city = 100; }, s => { delete s.milestones.city; },
    s => { s.report = null; }, s => { s.report.tick = 2; }, s => { s.report.towns.valley.local.demography.coverage.bread = 0; },
    s => { s.report.towns.valley.local.demography.samples = 4; }, s => { delete s.report.quotes.valley; },
    s => { s.report.towns.port.autonomy.actions[0].message = 12; }, s => { s.report.towns.port.relation.before.score = -1; },
    s => { s.report.towns.valley.local.production[0].stopped = 'misterio'; },
    s => { s.report.towns.valley.local.production[0].id = 'constructor'; },
    s => { s.report.towns.port.local.production[0].id = 'woodcutter@0'; },
    s => { s.state.towns[0].cash += 100; },
    s => { s.state.towns[0].village.buildings[0].outputs = { salt: 2 }; },
    s => { s.state.towns[1].village.buildings[0].outputs = { bread: 9 }; },
    s => { s.state.pricing.base.bread = 9; },
    s => { s.state.routes[0].capacity = 50; },
    s => { s.milestones.city = 1; },
    s => { s.milestones.neighborhood = 5; },
    s => { s.streak = 0; },
    s => { s.lastFriendlyAction.tick = 100; }, s => { s.lastFriendlyAction.cost.cash = -1; },
    s => { s.lastFriendlyAction.partnerId = 'valley'; }, s => { s.extra = true; },
  ];
  const invalidJSON = ['{', 'null', '[]', '1', '"texto"', ...corruptions.map(change => {
    const s = JSON.parse(before); change(s); return JSON.stringify(s);
  })];
  for (const raw of invalidJSON) {
    assert.throws(() => game.loadSnapshot(raw), /(?:Guardado inválido|JSON de partida malformado|Versión de guardado no compatible)/);
    assert.equal(game.serialize(), before);
    assert.equal(game.playing, true, 'un error tampoco pausa el reloj');
    assert.equal(game.state, state); assert.equal(game.report, report); assert.equal(game.plots, plots);
  }
  game.loadSnapshot(before);
  assert.equal(game.playing, false);
  const { log: _log, ...expected } = JSON.parse(before);
  assert.equal(continuedJSON(game), JSON.stringify(expected));
});

test('snapshot acepta racha legítima de 11 cuando el turno más antiguo del historial truncado recuperó población a 12', () => {
  const game = new Game('hunger');
  game.step(9);
  assert.equal(game.state.towns[0]!.village.population, 11);
  game.apply({ ...game.controls(), farmJobs: 4, bakeryJobs: 4, farmPriority: 5, bakeryPriority: 4, reserve: 2 });
  game.step(14);
  assert.equal(game.state.tick, 23);
  assert.equal(game.state.towns[0]!.village.population, 12);
  assert.equal(game.streak, 0);
  game.step(11);
  assert.equal(game.state.tick, 34);
  assert.equal(game.streak, 11);
  const raw = game.serialize(), loaded = new Game();
  loaded.loadSnapshot(raw);
  assert.equal(loaded.streak, 11);
  game.step(10); loaded.step(10);
  assert.equal(continuedJSON(loaded), continuedJSON(game));
  const tampered = JSON.parse(raw);
  tampered.streak = 10;
  assert.throws(() => loaded.loadSnapshot(JSON.stringify(tampered)), /racha e historial/);
});
