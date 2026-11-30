import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, emptyStock, type Village } from './engine.js';
import { createVillage } from './scenario.js';

// Declared reserves cover all inhabitants throughout these short experiments.
function supplied(): Village {
  return { ...createVillage(), population: 2, housing: 10, capacity: 1000,
    buildings: [], stock: { ...emptyStock(), bread: 300, salt: 100, tools: 100 },
    demandPerPerson: { bread: 1, salt: 1, tools: 1 },
    demography: { window: 3, growthTicks: 2, hungerTicks: 2,
      history: [], growthStreak: 0, hungerStreak: 0 } };
}
function ticks(state: Village, count: number): Village {
  for (let i = 0; i < count; i++) state = advance(state).state;
  return state;
}

test('window aggregates actual consumption / demand, rather than averaging ratios', () => {
  let state = supplied();
  state.stock.bread = 1; // 1 / 2
  state = advance(state).state;
  state.population = 4;
  state.stock.bread = 4; // 4 / 4
  const result = advance(state);
  assert.equal(result.report.demography.coverage.bread, 0.833333333);
  assert.equal(result.report.demography.reason, 'warming-up');
  assert.equal(result.state.demography.growthStreak, 0);
  assert.deepEqual(result.state.demography.history.map(s => [s.consumed.bread, s.demand.bread]),
    [[1, 2], [4, 4]]);
});

test('complete window precedes growth; changes affect consumption on the following tick', () => {
  let state = ticks(supplied(), 2);
  assert.equal(state.demography.growthStreak, 0);
  const third = advance(state);
  assert.equal(third.state.demography.growthStreak, 1);
  const fourth = advance(third.state);
  assert.equal(fourth.report.demography.reason, 'growth');
  assert.deepEqual(fourth.report.demography.before,
    { population: 2, freeHousing: 8, growthStreak: 1, hungerStreak: 0 });
  assert.deepEqual(fourth.report.demography.after,
    { population: 3, freeHousing: 7, growthStreak: 0, hungerStreak: 0 });
  assert.equal(fourth.report.consumed.bread, 2);
  assert.equal(advance(fourth.state).report.consumed.bread, 3);
  state = ticks(fourth.state, 10);
  assert.equal(state.demography.history.length, 3);
});

test('no demand is undefined and cannot supply the prosperity condition', () => {
  const state = supplied();
  state.demandPerPerson = {};
  const result = advance(ticks(state, 5));
  assert.deepEqual(result.report.coverage, {});
  assert.deepEqual(result.report.demography.coverage, {});
  assert.equal(result.report.demography.reason, 'needs');
  assert.equal(result.state.population, 2);
  assert.equal(result.state.demography.hungerStreak, 0);
});

test('housing stops and resets growth without banking arrivals', () => {
  let state = ticks(supplied(), 3);
  state.housing = 2;
  const blocked = advance(state);
  assert.equal(blocked.report.demography.reason, 'housing');
  assert.equal(blocked.report.demography.after.freeHousing, 0);
  assert.equal(blocked.state.demography.growthStreak, 0);
  state = ticks(blocked.state, 5);
  state.housing = 3;
  const resumed = advance(state);
  assert.equal(resumed.state.population, 2);
  assert.equal(resumed.state.demography.growthStreak, 1);
  assert.equal(advance(resumed.state).state.population, 3);
});

test('missing prosperity goods reset growth but never cause emigration', () => {
  for (const need of ['salt', 'tools'] as const) {
    let state = ticks(supplied(), 3);
    state.stock[need] = 0;
    const blocked = advance(state);
    assert.equal(blocked.state.demography.growthStreak, 0);
    assert.equal(blocked.report.demography.reason, 'needs');
    assert.ok(blocked.report.demography.unmetNeeds.includes(need));
    state = ticks(blocked.state, 20);
    assert.equal(state.population, 2);
    assert.equal(state.demography.hungerStreak, 0);
    state.stock[need] = 100;
    state = ticks(state, 3); // Old deficits must first leave the window.
    assert.equal(state.demography.growthStreak, 1);
  }
});

test('hunger waits for the full window, emigrates at its own threshold and resets', () => {
  const initial = supplied();
  initial.stock.bread = 0;
  let state = ticks(initial, 2);
  assert.equal(state.demography.hungerStreak, 0);
  const hungry = advance(state);
  assert.equal(hungry.report.demography.reason, 'hunger');
  assert.equal(hungry.state.demography.hungerStreak, 1);
  const emigrated = advance(hungry.state);
  assert.equal(emigrated.report.demography.reason, 'emigration');
  assert.equal(emigrated.state.population, 1);
  assert.equal(emigrated.state.demography.hungerStreak, 0);
  state = ticks(emigrated.state, 2);
  assert.equal(state.population, 0);
});

test('recovery clears hunger separately and starts a fresh deficit streak', () => {
  const initial = supplied();
  initial.demography.window = 1;
  initial.stock.bread = 0;
  let state = advance(initial).state;
  assert.equal(state.demography.hungerStreak, 1);
  state.stock.bread = 2;
  state = advance(state).state;
  assert.equal(state.demography.hungerStreak, 0);
  const hungry = advance(state);
  assert.equal(hungry.state.population, 2);
  assert.equal(hungry.state.demography.hungerStreak, 1);
  assert.equal(hungry.state.demography.growthStreak, 0);
});

test('zero population remains terminal despite reserves, jobs, housing and old history', () => {
  const initial = supplied();
  initial.demography.window = initial.demography.hungerTicks = 1;
  initial.stock.bread = 0;
  let state = advance(initial).state;
  state = advance(state).state;
  assert.equal(state.population, 0);
  state.stock.bread = 100;
  state.buildings = createVillage().buildings;
  const stock = { ...state.stock };
  for (let i = 0; i < 10; i++) {
    const result = advance(state);
    assert.deepEqual(result.state.stock, stock);
    assert.deepEqual(result.report.consumed, emptyStock());
    assert.deepEqual(result.report.produced, emptyStock());
    assert.deepEqual(result.report.coverage, {});
    assert.deepEqual(result.report.demography.coverage, {});
    assert.equal(result.report.demography.reason, 'extinct');
    assert.equal(result.report.demography.after.freeHousing, 10);
    state = result.state;
  }
});

test('serialization preserves histories, counters and subsequent decisions', () => {
  let state = ticks(supplied(), 3);
  let restored: Village = JSON.parse(JSON.stringify(state));
  for (let i = 0; i < 40; i++) {
    const a = advance(state);
    const b = advance(restored);
    assert.deepEqual(a, b);
    state = a.state;
    restored = JSON.parse(JSON.stringify(b.state));
  }
});

test('new configuration, counters and history reject invalid states', () => {
  const invalid: ((s: Village) => void)[] = [
    s => { s.housing = -1; }, s => { s.housing = 1.5; },
    ...(['window', 'growthTicks', 'hungerTicks'] as const).flatMap(key =>
      [0, -1, 1.5, Infinity, NaN].map(value => (s: Village) => { s.demography[key] = value; })),
    s => { s.demography.growthStreak = -1; },
    s => { s.demography.growthStreak = s.demography.growthTicks; },
    s => { s.demography.hungerStreak = 0.5; },
    s => { s.demography.hungerStreak = s.demography.hungerTicks; },
    s => { s.demography.growthStreak = 1; s.demography.hungerStreak = 1; },
    s => { s.demography.history.push(s.demography.history[0]!); },
    s => { s.demography.history[0]!.demand.bread = -1; },
    s => { s.demography.history[0]!.consumed.salt = NaN; },
    s => { s.demography.history[0]!.consumed.bread = 10; },
    s => { s.demography.history[0]!.demand.tools = Infinity; },
  ];
  for (const modify of invalid) {
    const state = ticks(supplied(), 3);
    modify(state);
    assert.throws(() => advance(state), /inválido/);
  }
  const early = supplied();
  early.demography.growthStreak = 1;
  assert.throws(() => advance(early), /inválido/);
});

test('fractional reserves are exhausted exactly at ticks 50/100 without false coverage', () => {
  let state = createVillage();
  for (let tick = 1; tick <= 100; tick++) {
    const result = advance(state);
    if (tick <= 50) assert.equal(result.report.coverage.salt, 1);
    if (tick === 50) assert.equal(result.state.stock.salt, 0);
    if (tick > 50) assert.equal(result.report.coverage.salt, 0);
    assert.equal(result.report.coverage.tools, 1);
    if (tick === 100) assert.equal(result.state.stock.tools, 0);
    assert.equal(result.state.population, 12);
    state = result.state;
  }
  assert.equal(advance(state).report.coverage.tools, 0);
});

test('coverage tolerance accepts one grid unit short but rejects meaningful deficits', () => {
  for (const [missing, expected] of [[1e-9, 'growth'], [1e-6, 'hunger']] as const) {
    const state = supplied();
    state.population = 1;
    state.demography.window = state.demography.growthTicks = 1;
    state.stock.bread = 1 - missing;
    assert.equal(advance(state).report.demography.reason, expected);
  }
});

test('sparse history cannot complete a coverage window', () => {
  const state = supplied();
  state.tick = 1;
  state.demography.window = 2;
  state.demography.growthTicks = 1;
  state.demography.history = Array(1);
  assert.throws(() => advance(state), /inválido/);
});

test('extinction preserves coverage while the historical window still has demand', () => {
  const state = supplied();
  state.population = 1;
  state.demography.hungerTicks = 1;
  state.stock.bread = 0;
  const extinct = ticks(state, 3);
  assert.equal(extinct.population, 0);
  const result = advance(extinct);
  assert.equal(result.report.demography.reason, 'extinct');
  assert.deepEqual(result.report.demography.coverage, { bread: 0, salt: 1, tools: 1 });
  assert.deepEqual(result.report.demography.unmetNeeds, ['bread']);
});

test('window coverage stays exact at the supported quantity limit', () => {
  let state = supplied();
  state.population = state.housing = 1;
  state.capacity = 1e6;
  state.stock = emptyStock();
  state.demography.window = 11;
  state.demandPerPerson.bread = 1e6;
  for (let tick = 0; tick < 12; tick++) {
    state.stock.bread = state.demandPerPerson.bread!;
    const result = advance(state);
    assert.equal(result.report.demography.coverage.bread, 1);
    assert.notEqual(result.report.demography.reason, 'hunger');
    state = result.state;
  }
});
