import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from './game.js';
import { validateRegion } from '../sim/region.js';
import { goods } from '../sim/engine.js';
import { canDemolishPlot, demolish } from './settlement.js';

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
  const game = new Game('balance'); game.step();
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
  const game = new Game('balance'); game.step();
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
  assert.ok(game.state.towns.reduce((sum, t) => sum + t.village.population, 0) >= 36);
}

test('crisis de hambre provoca hambre y emigración; decisiones de trabajo y reserva recuperan la victoria', () => {
  const game = new Game('hunger');
  assertEconomy(game);
  const initial = structuredClone(game.state);
  for (let i = 0; i < 10; i++) { game.step(); assertEconomy(game); }
  assert.ok(game.state.towns.every(t => t.village.population < 12));
  assert.ok(game.state.towns.every(t => game.report!.towns[t.id]!.local.coverage.bread! < 1));
  const before = structuredClone(game.state);
  game.applyWorkPolicies(game.workPolicies().map(b => ({ ...b, jobs: 4, priority: b.id === 'farm' ? 5 : 4 })));
  const p = game.tradePolicies(); p.breadReserveTicks = 2; game.applyTradePolicies(p);
  assert.deepEqual(game.state.towns.map(t => [t.cash, t.village.stock]), before.towns.map(t => [t.cash, t.village.stock]));
  winByStepping(game);
  assert.equal(game.state.tick, 59);
  game.reset(); assert.deepEqual(game.state, initial);
  const untouched = new Game('hunger');
  for (let i = 0; i < 100 && !untouched.failed; i++) { untouched.step(); assertEconomy(untouched); }
  assert.equal(untouched.won, false);
  assert.equal(untouched.failed, true);
  assert.equal(untouched.state.tick, 64);
  assert.equal(untouched.state.towns[0]!.village.population, 0);
  assertEconomy(untouched);
});

test('bloqueo restringe precios y reservas, acumula pan y se resuelve solo con comercio editable', () => {
  const game = new Game('blockade');
  assertEconomy(game);
  game.step(2);
  assert.equal(game.report!.towns.port!.failed.bread, 'reserve');
  assert.equal(game.report!.towns.valley!.failed.salt, 'price');
  assert.equal(game.report!.towns.valley!.failed.tools, 'price');
  for (let i = 2; i < 10; i++) { game.step(); assertEconomy(game); }
  assert.equal(game.report!.towns.port!.failed.bread, 'price');
  assert.equal(game.report!.towns.peak!.failed.bread, 'price');
  assert.equal(game.state.towns[0]!.village.stock.bread, 156);
  assert.ok(game.state.towns.slice(1).every(t => t.village.population < 12 && game.report!.towns[t.id]!.local.coverage.bread! < 1));
  assert.equal(game.state.cargo.filter(c => c.to === 'valley').length, 0);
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
  winByStepping(game);
  assert.equal(game.state.tick, 45);
});

test('historial registra resultados reales, conserva solo 12 turnos y reinicia al cambiar escenario', () => {
  const game = new Game('balance'); assert.equal(game.history.length, 0);
  game.step(15);
  assert.equal(game.history.length, 12);
  assert.deepEqual(game.history.map(h => h.tick), Array.from({ length: 12 }, (_, i) => i + 4));
  const v = game.state.towns[0]!;
  assert.deepEqual(game.history.at(-1), { tick: 15, population: 36, valleyBread: v.village.stock.bread, valleyCash: v.cash,
    cargoCount: game.state.cargo.length, supplied: true });
  for (const scenario of ['hunger', 'blockade', 'scarcity', 'balance'] as const) {
    game.reset(scenario);
    assert.equal(game.history.length, 0); assert.equal(game.state.tick, 0);
    assert.equal(game.playing, false); assert.equal(game.report, undefined);
    assert.equal(game.failed, false); assert.equal(game.won, false); assert.equal(game.streak, 0);
    game.step();
    assert.equal(game.history.length, 1);
    assert.equal(game.history[0]!.supplied, game.state.towns.every(t => game.report!.towns[t.id]!.local.coverage.bread === 1));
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
