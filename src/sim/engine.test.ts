import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, emptyStock, goods, type Village } from './engine.js';
import { createVillage } from './scenario.js';

test('ticks are deterministic, serializable and do not mutate their input', () => {
  const initial = createVillage();
  const snapshot = structuredClone(initial);
  assert.deepEqual(advance(initial), advance(JSON.parse(JSON.stringify(initial))));
  assert.deepEqual(initial, snapshot);
  const first = advance(initial).state;
  assert.deepEqual(advance(first), advance(JSON.parse(JSON.stringify(first))));
});

test('1000 ticks reconcile every stock and respect capacity and worker limits', () => {
  let state = createVillage();
  for (let tick = 0; tick < 1000; tick++) {
    const result = advance(state);
    const r = result.report;
    for (const good of goods) {
      assert.ok(Math.abs(r.opening[good] + r.produced[good] - r.inputs[good] -
        r.consumed[good] - r.closing[good]) < 1e-8);
      assert.ok(result.state.stock[good] >= 0);
    }
    assert.ok(Object.values(result.state.stock).reduce((a, b) => a + b, 0) <= state.capacity + 1e-8);
    assert.ok(r.production.reduce((sum, p) => sum + p.workers, 0) <= state.population);
    state = result.state;
  }
});

test('default scenario supplies bread for 1000 ticks without storage deadlock', () => {
  let state = createVillage();
  for (let tick = 0; tick < 1000; tick++) {
    const result = advance(state);
    assert.equal(result.report.coverage.bread, 1, `bread coverage at tick ${tick + 1}`);
    state = result.state;
  }
});

test('buildings compete for inputs by priority, and zero jobs produce nothing', () => {
  const state = recipeVillage();
  state.population = 4;
  state.buildings.push({ ...state.buildings[0]!, id: 'priority-bakery', priority: 2 });
  state.buildings.push({ id: 'idle', priority: 3, jobs: 0, inputs: {}, outputs: { wood: 1 } });
  const result = advance(state);
  assert.equal(result.report.production.find(p => p.id === 'priority-bakery')?.batches, 1);
  assert.equal(result.report.production.find(p => p.id === 'bakery')?.stopped, 'inputs');
  assert.equal(result.state.stock.wood, 0);
});

function recipeVillage(): Village {
  return {
    ...createVillage(), tick: 0, population: 2, capacity: 10, stock: { ...emptyStock(), grain: 2 },
    demandPerPerson: {}, buildings: [
      { id: 'bakery', priority: 1, jobs: 2, inputs: { grain: 2 }, outputs: { bread: 3 } },
    ],
  };
}

test('recipes are atomic and stop when inputs run out', () => {
  const result = advance(recipeVillage());
  assert.equal(result.state.stock.grain, 0);
  assert.equal(result.state.stock.bread, 3);
  assert.deepEqual(result.report.production[0], {
    id: 'bakery', workers: 2, batches: 1, stopped: 'inputs',
  });
});

test('floating point residue does not block a valid fractional recipe', () => {
  const state = recipeVillage();
  state.population = 3;
  state.stock.grain = 0.3;
  state.buildings[0] = {
    id: 'bakery', priority: 1, jobs: 3, inputs: { grain: 0.1 }, outputs: { bread: 1 },
  };
  const result = advance(state);
  assert.equal(result.report.production[0]?.batches, 3);
  assert.equal(result.state.stock.grain, 0);
});

test('capacity uses stock after subtracting recipe inputs', () => {
  const state = recipeVillage();
  state.capacity = 3;
  assert.equal(advance(state).state.stock.bread, 3);
  state.capacity = 2;
  const result = advance(state);
  assert.equal(result.state.stock.grain, 2);
  assert.equal(result.state.stock.bread, 0);
  assert.equal(result.report.production[0]?.stopped, 'capacity');
});

test('priority and stable IDs allocate workers without opportunistic reassignment', () => {
  const state = recipeVillage();
  state.population = 1;
  state.stock.grain = 0;
  state.buildings.push({ id: 'wood', priority: 0, jobs: 1, inputs: {}, outputs: { wood: 1 } });
  const result = advance(state);
  assert.equal(result.state.stock.wood, 0);
  assert.equal(result.report.production[0]?.stopped, 'inputs');
  state.buildings[1]!.priority = 2;
  assert.equal(advance(state).state.stock.wood, 1);
  state.buildings[1]!.priority = 1;
  state.buildings.reverse();
  assert.equal(advance(state).report.production[0]?.id, 'bakery');
});

test('consumption uses same-tick production and reports actual coverage', () => {
  const state = recipeVillage();
  state.demandPerPerson = { bread: 2, salt: 0.1 };
  const result = advance(state);
  assert.equal(result.report.consumed.bread, 3);
  assert.equal(result.report.coverage.bread, 0.75);
  assert.equal(result.report.coverage.salt, 0);
  assert.equal(result.report.coverage.tools, undefined);
  assert.equal(result.state.stock.bread, 0);
});

test('zero population neither works nor consumes', () => {
  const state = createVillage();
  state.population = 0;
  const result = advance(state);
  assert.deepEqual(result.state.stock, state.stock);
  assert.deepEqual(result.report.coverage, {});
});

test('invalid quantities, capacities and duplicate IDs are rejected', () => {
  for (const modify of [
    (s: Village) => { s.stock.grain = -1; },
    (s: Village) => { s.capacity = 1; },
    (s: Village) => { s.population = 1.5; },
    (s: Village) => { s.demandPerPerson.bread = NaN; },
    (s: Village) => { s.buildings.push({ ...s.buildings[0]! }); },
  ]) {
    const state = createVillage();
    modify(state);
    assert.throws(() => advance(state), /inválido/);
  }
});

test('capacity checks the same rounded quantities that a batch stores', () => {
  const state = createVillage();
  state.population = 1;
  state.stock = emptyStock();
  state.capacity = 2e-9;
  state.demandPerPerson = {};
  state.buildings = [{ id: 'tiny', priority: 1, jobs: 1, inputs: {},
    outputs: { grain: 5e-10, bread: 2.5e-9 } }];
  const result = advance(state);
  assert.equal(result.report.production[0]?.stopped, 'capacity');
  assert.deepEqual(result.state.stock, emptyStock());
  assert.doesNotThrow(() => advance(result.state));
});

test('opening balances use the normalized stock accounting base', () => {
  const state = createVillage();
  state.population = 0;
  state.stock.iron = 4e-10;
  const result = advance(state);
  assert.deepEqual(result.report.opening, result.report.closing);
});

test('demand overflow is rejected before it can create invalid history', () => {
  const state = createVillage();
  state.population = 2;
  state.demandPerPerson.bread = Number.MAX_VALUE;
  assert.throws(() => advance(state), /inválido/);
});

test('unsupported magnitudes cannot silently lose production or overflow flows', () => {
  const state = createVillage();
  state.population = 2;
  state.capacity = 2 ** 24;
  state.stock = { ...emptyStock(), wood: state.capacity };
  state.demandPerPerson = {};
  state.buildings = [{ id: 'tiny', priority: 1, jobs: 1, inputs: {}, outputs: { wood: 1e-9 } }];
  assert.throws(() => advance(state), /inválido/);
  state.capacity = 1e308;
  state.stock.wood = 1e308;
  state.buildings = [{ id: 'cycle', priority: 1, jobs: 2,
    inputs: { wood: 1e308 }, outputs: { wood: 1e308 } }];
  assert.throws(() => advance(state), /inválido/);
});

test('gross flow limits also apply to recipes that recycle the same stock', () => {
  const state = createVillage();
  state.capacity = 1e6;
  state.stock = { ...emptyStock(), wood: 600000 };
  state.buildings = [{ id: 'cycle', priority: 1, jobs: 2,
    inputs: { wood: 600000 }, outputs: { wood: 600000 } }];
  assert.throws(() => advance(state), /inválido/);
});
