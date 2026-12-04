import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, emptyStock, goods, type Stock } from './engine.js';
import { advanceRegion, createRegion, validateRegion, createPartnerRelation, performFriendlyAction,
  getRelationBonuses, relationTier, RELATION_RULES, type Region, type FriendlyActionKind } from './region.js';
import { normalize as n } from './population.js';

const stock = (value: number): Stock => Object.fromEntries(goods.map(g => [g, value])) as Stock;
const total = (s: Stock) => n(goods.reduce((a, g) => a + s[g], 0));
const money = (s: Region) => s.towns.reduce((a, t) => a + Math.round(t.cash * 1e9), 0);
function fixture(): Region {
  const s = createRegion();
  s.towns = s.towns.slice(0, 2);
  for (const t of s.towns) {
    t.autonomous = false; delete t.autonomy;
    t.village.buildings = []; t.village.demandPerPerson = {}; t.village.stock = stock(1);
    t.policy = { target: stock(1), reserve: emptyStock(), breadReserveTicks: 0,
      minSell: stock(1e6), maxBuy: stock(100) };
  }
  s.towns[0]!.village.stock.bread = 20;
  s.towns[0]!.policy.minSell.bread = 0;
  s.towns[1]!.village.stock.bread = 0;
  s.towns[1]!.policy.target.bread = 10;
  s.routes = [{ id: 'road', a: 'valley', b: 'port', capacity: 5, delay: 2 }];
  s.pricing.base = stock(1);
  return s;
}

test('region is pure, serializable and deterministic, including continuation', () => {
  const s = createRegion(), snapshot = structuredClone(s);
  assert.deepEqual(advanceRegion(s), advanceRegion(JSON.parse(JSON.stringify(s))));
  assert.deepEqual(s, snapshot);
  const next = advanceRegion(s).state;
  assert.deepEqual(advanceRegion(next), advanceRegion(JSON.parse(JSON.stringify(next))));
});

test('1000 ticks conserve exact currency units and reconcile local, regional and transit stocks', () => {
  let s = createRegion();
  const cash = money(s);
  for (let tick = 0; tick < 1000; tick++) {
    const r = advanceRegion(s);
    assert.equal(money(r.state), cash);
    for (const t of r.state.towns) {
      const tr = r.report.towns[t.id]!;
      assert.equal(n(tr.cash.opening + tr.cash.sales - tr.cash.purchases), tr.cash.closing);
      for (const g of goods) assert.equal(n(tr.opening[g] + tr.arrivals[g] - (tr.autonomy?.spent[g] ?? 0) + tr.local.produced[g] -
        tr.local.inputs[g] - tr.local.consumed[g] - tr.dispatch[g]), tr.closing[g]);
      const reserved = n(r.state.cargo.filter(c => c.to === t.id).reduce((a, c) => a + total(c.stock), 0));
      assert.ok(n(total(t.village.stock) + reserved) <= t.village.capacity);
    }
    for (const g of goods) {
      const inventory = (region: Region) => n(region.towns.reduce((a, t) => a + t.village.stock[g], 0) +
        region.cargo.reduce((a, c) => a + c.stock[g], 0));
      const flow = Object.values(r.report.towns).reduce((a, t) => a + t.local.produced[g] - t.local.inputs[g] - t.local.consumed[g] - (t.autonomy?.spent[g] ?? 0), 0);
      assert.equal(n(inventory(s) + flow), inventory(r.state));
    }
    s = r.state;
  }
});

test('grouped loads share capacity, delay arrivals, and pay exactly once at dispatch', () => {
  const initial = fixture();
  initial.towns[0]!.village.stock.grain = 20;
  initial.towns[0]!.policy.minSell.grain = 0;
  initial.towns[1]!.village.stock.grain = 0;
  initial.towns[1]!.policy.target.grain = 3;
  const one = advanceRegion(initial);
  assert.equal(one.report.dispatches.length, 1);
  const c = one.report.dispatches[0]!;
  assert.equal(c.stock.grain, 3); assert.equal(c.stock.bread, 2); assert.equal(c.eta, 3);
  assert.equal(one.state.towns[1]!.cash, 97.5);
  const two = advanceRegion(one.state, { trade: false });
  assert.equal(two.state.towns[1]!.village.stock.bread, 0);
  assert.equal(two.report.arrivals.length, 0);
  const three = advanceRegion(two.state, { trade: false });
  assert.equal(three.report.arrivals.length, 1);
  assert.equal(three.state.towns[1]!.village.stock.bread, 2);
  assert.equal(three.state.towns[1]!.cash, 97.5);
  const four = advanceRegion(three.state, { trade: false });
  assert.equal(four.report.arrivals.length, 0);
  assert.equal(four.state.towns[1]!.village.stock.bread, 2);
  assert.equal(four.state.towns[1]!.cash, 97.5);
});

test('incoming cargo reduces import target, even on different routes', () => {
  const s = fixture();
  s.routes[0]!.capacity = 10; s.routes[0]!.delay = 4;
  const secondSeller = structuredClone(s.towns[0]!); secondSeller.id = 'peak';
  s.towns.push(secondSeller);
  s.routes.push({ id: 'second', a: 'peak', b: 'port', capacity: 10, delay: 4 });
  let r = advanceRegion(s);
  assert.equal(r.state.cargo[0]!.stock.bread, 10);
  for (let i = 0; i < 3; i++) {
    r = advanceRegion(r.state);
    assert.equal(r.report.dispatches.length, 0);
    assert.equal(r.state.cargo.length, 1);
  }
});

test('opposite directions have independent throughput and partial imports explain their limit', () => {
  const s = fixture();
  s.towns[0]!.village.stock.tools = 0;
  s.towns[0]!.policy.target.tools = 10;
  s.towns[1]!.village.stock.tools = 20;
  s.towns[1]!.policy.minSell.tools = 0;
  const r = advanceRegion(s);
  assert.equal(r.report.dispatches.length, 2);
  assert.deepEqual(r.report.dispatches.map(c => total(c.stock)), [5, 5]);
  assert.equal(r.report.towns.port!.failed.bread, 'route');
  assert.equal(r.report.towns.valley!.failed.tools, 'route');
});

test('production respects reservations while physical capacity remains unchanged', () => {
  let s = advanceRegion(fixture()).state;
  const buyer = s.towns[1]!;
  buyer.village.capacity = 10;
  buyer.village.buildings = [{ id: 'wood', priority: 1, jobs: 1, inputs: {}, outputs: { wood: 1 } }];
  const r = advanceRegion(s, { trade: false });
  assert.equal(r.report.towns.port!.local.production[0]!.stopped, 'capacity');
  assert.equal(r.state.towns[1]!.village.capacity, 10);
  assert.equal(r.state.towns[1]!.village.stock.wood, 1);
  const arrival = advanceRegion(r.state, { trade: false });
  assert.equal(arrival.state.towns[1]!.village.stock.bread, 5);
  assert.equal(arrival.state.towns[1]!.village.capacity, 10);
  assert.throws(() => advance(buyer.village, 6), /inválido/);
  for (const value of [-1, NaN, 1e6 + 1]) assert.throws(() => advance(buyer.village, value), /inválido/);
});

test('dispatch reserves destination storage, including other inbound goods', () => {
  const s = fixture();
  s.towns[1]!.village.capacity = 7;
  let r = advanceRegion(s);
  assert.equal(r.state.cargo[0]!.stock.bread, 2);
  r = advanceRegion(r.state);
  assert.equal(r.report.dispatches.length, 0);
  assert.equal(r.report.towns.port!.failed.bread, 'space');
});

test('bread reserve uses current population and actual per-person bread consumption', () => {
  const s = fixture(), seller = s.towns[0]!;
  seller.village.population = 2; seller.village.demandPerPerson.bread = 2;
  seller.policy.breadReserveTicks = 3; s.routes[0]!.capacity = 20;
  const r = advanceRegion(s);
  assert.equal(r.report.dispatches[0]!.stock.bread, 4);
  assert.equal(r.state.towns[0]!.village.stock.bread, 12);
  seller.village.population = 1;
  assert.equal(advanceRegion(s).report.dispatches[0]!.stock.bread, 10);
});

test('quotes precede arrivals and production, obey clamp, and remain fixed in cargo', () => {
  const s = fixture();
  s.towns[0]!.policy.target.bread = 10;
  s.towns[0]!.village.buildings = [{ id: 'bakery', priority: 1, jobs: 1, inputs: {}, outputs: { bread: 10 } }];
  const r = advanceRegion(s);
  assert.equal(r.report.quotes.valley!.bread, 0.5);
  assert.equal(r.report.quotes.port!.bread, 2);
  assert.equal(r.report.dispatches[0]!.prices.bread, 0.5);
  assert.equal(r.report.dispatches[0]!.paid, 2.5);
  const s2 = advanceRegion(r.state, { trade: false }).state;
  const arrival = advanceRegion(s2, { trade: false });
  assert.equal(arrival.report.quotes.port!.bread, 2);
  assert.equal(arrival.state.towns[1]!.village.stock.bread, 5);
});

test('both seller minimum and buyer maximum prices can block a purchase', () => {
  const s = fixture();
  s.towns[0]!.policy.minSell.bread = 0.6;
  assert.equal(advanceRegion(s).report.towns.port!.failed.bread, 'price');
  s.towns[0]!.policy.minSell.bread = 0;
  s.towns[1]!.policy.maxBuy.bread = 0.4;
  assert.equal(advanceRegion(s).report.towns.port!.failed.bread, 'price');
});

test('purchase is limited by cash and no zero-price microcargo is created', () => {
  const s = fixture(); s.towns[1]!.cash = 0.75;
  const r = advanceRegion(s);
  assert.equal(r.report.dispatches[0]!.stock.bread, 1.5);
  assert.equal(r.state.towns[1]!.cash, 0);
  assert.equal(money(r.state), money(s));
  s.towns[1]!.policy.target.bread = 1e-9;
  s.pricing.base.bread = 1e-9; s.pricing.min = 1;
  const tiny = advanceRegion(s);
  assert.equal(tiny.report.dispatches.length, 0);
  assert.equal(tiny.report.towns.port!.failed.bread, 'money');
});

test('a seller with an unmet target cannot offer even when export reserve is low', () => {
  const s = fixture(); s.towns[0]!.policy.target.bread = 30;
  const r = advanceRegion(s);
  assert.equal(r.report.dispatches.length, 0);
  assert.equal(r.report.towns.port!.failed.bread, 'no-seller');
});

test('imports cannot turn physical target stock into automatic circular resale', () => {
  const s = fixture();
  for (const t of s.towns) {
    t.policy.target.bread = 10;
    t.policy.minSell.bread = 0;
    t.village.stock.bread = t.id === 'port' ? 10 : 5;
  }
  const cash = s.towns.map(t => t.cash);
  let state = s;
  for (let tick = 0; tick < 8; tick++) {
    const r = advanceRegion(state);
    assert.equal(r.report.dispatches.length, 0);
    assert.deepEqual(r.state.towns.map(t => t.cash), cash);
    state = r.state;
  }
});

test('storage reservation sums do not depend on cargo array order', () => {
  const s = fixture();
  s.tick = 31;
  s.routes[0]!.capacity = 1e6;
  s.routes[0]!.delay = 40;
  for (const t of s.towns) t.village.tick = 31;
  const buyer = s.towns[1]!;
  buyer.village.stock = emptyStock();
  buyer.village.capacity = 900000.000000059;
  s.cargo = Array.from({ length: 31 }, (_, i) => ({
    id: JSON.stringify([i + 1, 'road', 'valley']), route: 'road', from: 'valley', to: 'port', sentAt: i + 1, eta: i + 41,
    stock: { ...emptyStock(), bread: i === 0 ? 900000 : 2e-9 },
    prices: { ...emptyStock(), bread: 1 }, paid: i === 0 ? 900000 : 2e-9,
  }));
  assert.throws(() => validateRegion(s));
  s.cargo.reverse();
  assert.throws(() => validateRegion(s));
});

test('decimal cash buys an exact whole quantity without a spurious money deficit', () => {
  const s = fixture();
  s.towns[1]!.cash = 0.3;
  s.towns[1]!.policy.target.bread = 3;
  s.pricing.base.bread = 0.1;
  s.pricing.min = s.pricing.max = 1;
  const r = advanceRegion(s);
  assert.equal(r.report.dispatches[0]!.stock.bread, 3);
  assert.equal(r.report.dispatches[0]!.paid, 0.3);
  assert.equal(r.report.towns.port!.failed.bread, undefined);
});

test('cargo IDs must match their departure and cannot collide with future loads', () => {
  const s = createRegion();
  s.routes.find(r => r.id === 'coast')!.delay = 3;
  const next = advanceRegion(s).state;
  next.cargo.find(c => c.route === 'coast' && c.from === 'port')!.id = JSON.stringify([2, 'coast', 'port']);
  assert.throws(() => validateRegion(next), /inválida/);
});

test('an ineligible later route cannot hide a viable offer blocked by money', () => {
  const s = createRegion();
  const port = s.towns.find(t => t.id === 'port')!;
  port.autonomous = false;
  port.village.buildings.find(b => b.id === 'bakery')!.jobs = 2;
  port.cash = 0;
  port.policy.minSell.salt = 1e6;
  assert.equal(advanceRegion(s).report.towns.port!.failed.bread, 'money');
  const partial = createRegion();
  partial.routes.find(r => r.id === 'coast')!.capacity = 1;
  assert.equal(advanceRegion(partial).report.towns.port!.failed.bread, 'route');
});

test('treasury limits preserve exact transfers without clipping or creating an invalid next tick', () => {
  const s = fixture(); s.towns[0]!.cash = 999999.999999999;
  const r = advanceRegion(s);
  assert.equal(r.state.towns[0]!.cash, 1e6);
  assert.equal(r.state.towns[1]!.cash, 99.999999999);
  assert.equal(money(r.state), money(s));
  assert.equal(r.report.dispatches[0]!.paid, 1e-9);
  assert.doesNotThrow(() => advanceRegion(r.state));
});

test('extinct settlements receive previously purchased cargo but never trade or produce', () => {
  const initial = advanceRegion(fixture()).state;
  initial.towns[1]!.village.population = 0;
  initial.towns[1]!.village.buildings = [{ id: 'wood', priority: 1, jobs: 1, inputs: {}, outputs: { wood: 1 } }];
  let r = advanceRegion(initial);
  assert.equal(r.report.dispatches.length, 0);
  assert.equal(r.report.towns.port!.failed.bread, 'extinct');
  r = advanceRegion(r.state);
  assert.equal(r.report.arrivals.length, 1);
  assert.equal(r.state.towns[1]!.village.stock.bread, 5);
  assert.equal(r.state.towns[1]!.village.stock.wood, 1);
  assert.equal(r.state.towns[1]!.village.population, 0);
  const deadSeller = fixture(); deadSeller.towns[0]!.village.population = 0;
  assert.equal(advanceRegion(deadSeller).report.dispatches.length, 0);
});

test('route IDs, town IDs and goods determine dispatch order independently of array order', () => {
  const s = createRegion(), reversed = structuredClone(s);
  reversed.towns.reverse(); reversed.routes.reverse();
  const a = advanceRegion(s), b = advanceRegion(reversed);
  assert.deepEqual(a.report, b.report);
  assert.deepEqual([...a.state.towns].sort((a, b) => a.id.localeCompare(b.id)),
    [...b.state.towns].sort((a, b) => a.id.localeCompare(b.id)));
  assert.deepEqual(a.state.cargo, b.state.cargo);
});

test('clear failure reasons cover disabled, no route, reserve, money, and route throughput', () => {
  const s = fixture();
  assert.equal(advanceRegion(s, { trade: false }).report.towns.port!.failed.bread, 'disabled');
  s.routes = []; assert.equal(advanceRegion(s).report.towns.port!.failed.bread, 'no-route');
  const reserve = fixture(); reserve.towns[0]!.policy.breadReserveTicks = 30;
  reserve.towns[0]!.village.demandPerPerson.bread = 1;
  assert.equal(advanceRegion(reserve).report.towns.port!.failed.bread, 'reserve');
  const broke = fixture(); broke.towns[1]!.cash = 0;
  assert.equal(advanceRegion(broke).report.towns.port!.failed.bread, 'money');
  const shared = fixture(); shared.towns[0]!.village.stock.grain = 20;
  shared.towns[0]!.policy.minSell.grain = 0;
  shared.towns[1]!.village.stock.grain = 0; shared.towns[1]!.policy.target.grain = 5;
  assert.equal(advanceRegion(shared).report.towns.port!.failed.bread, 'route');
});

test('malformed regional quantities, policies, routes, IDs, money and loads are rejected', () => {
  const changes: ((s: Region) => void)[] = [
    s => { s.towns[0]!.cash = -1; }, s => { s.towns[0]!.cash = 1e6 + 1; },
    s => { s.towns[0]!.cash = 1e-10; }, s => { s.towns[0]!.village.stock.bread = 1e-10; },
    s => { s.towns[0]!.policy.target.bread = 0; }, s => { s.towns[0]!.policy.reserve.bread = 1; },
    s => { s.towns[0]!.policy.maxBuy.bread = NaN; }, s => { s.towns[0]!.policy.minSell.bread = -1; },
    s => { s.towns[0]!.policy.breadReserveTicks = 1e6; },
    s => { s.towns[1]!.id = s.towns[0]!.id; }, s => { s.towns[0]!.village.tick = 2; },
    s => { s.routes[0]!.delay = 0; }, s => { s.routes[0]!.delay = 0.5; },
    s => { s.routes[0]!.capacity = -1; }, s => { s.routes[0]!.a = 'missing'; },
    s => { s.routes.push({ ...s.routes[0]! }); },
    s => { s.routes.push({ ...s.routes[0]!, id: 'another' }); },
    s => { s.pricing.min = 3; }, s => { s.pricing.base.bread = 1e6; },
    s => { s.pricing.epsilon = 0; },
  ];
  for (const change of changes) { const s = createRegion(); change(s); assert.throws(() => advanceRegion(s)); }
  const loadChanges: ((s: Region) => void)[] = [
    s => { s.cargo.push(structuredClone(s.cargo[0]!)); },
    s => { s.cargo.push({ ...structuredClone(s.cargo[0]!), id: 'duplicate-departure' }); },
    s => { s.cargo[0]!.eta = s.tick; }, s => { s.cargo[0]!.paid = 0; },
    s => { s.cargo[0]!.from = 'missing'; }, s => { s.cargo[0]!.stock.bread = 6; },
    s => { s.cargo[0]!.prices.bread = 0; }, s => { s.towns[1]!.village.capacity = 9; },
  ];
  for (const change of loadChanges) { const s = advanceRegion(fixture()).state; change(s); assert.throws(() => advanceRegion(s)); }
});

test('1000-tick trade improves access and sustains all villages with conservative preferential prices', () => {
  const run = (trade: boolean) => {
    let s = createRegion(); const consumed = emptyStock(), demand = emptyStock(); const net = [0, 0, 0];
    for (let tick = 0; tick < 1000; tick++) {
      const r = advanceRegion(s, { trade });
      for (const [i, t] of s.towns.entries()) {
        const tr = r.report.towns[t.id]!;
        for (const g of goods) {
          consumed[g] = n(consumed[g] + tr.local.consumed[g]);
          demand[g] = n(demand[g] + t.village.population * (t.village.demandPerPerson[g] ?? 0));
        }
        if (tick >= 750) net[i] = n(net[i]! + tr.cash.sales - tr.cash.purchases);
      }
      s = r.state; validateRegion(s);
    }
    return { s, consumed, demand, net };
  };
  const on = run(true), off = run(false);
  assert.deepEqual(on.s.towns.map(t => t.village.population), [12, 20, 20]);
  assert.equal(money(on.s), 300e9);
  assert.ok(on.s.towns.every(t => t.cash > 0));
  assert.equal(n(on.net.reduce((a, x) => a + x, 0)), 0);
  assert.ok(on.net.every(x => Math.abs(x) < 150));
  for (const g of ['bread', 'salt', 'tools'] as const) assert.ok(on.consumed[g] > off.consumed[g]);
  for (const g of ['bread', 'salt', 'tools'] as const) assert.equal(on.consumed[g], on.demand[g]);
});

function prosperousRegion(): Region {
  let s = createRegion();
  for (let tick = 0; tick < 5; tick++) s = advanceRegion(s).state;
  for (const t of s.towns.slice(1)) {
    t.village.stock.wood = 20;
    t.village.stock.tools = 4;
  }
  return s;
}

function assertAccounting(before: Region, after: Region, report: ReturnType<typeof advanceRegion>['report']): void {
  assert.equal(money(before), money(after));
  for (const t of after.towns) {
    const r = report.towns[t.id]!;
    for (const g of goods) {
      assert.equal(n(r.opening[g] + r.arrivals[g] - (r.autonomy?.spent[g] ?? 0) +
        r.local.produced[g] - r.local.inputs[g] - r.local.consumed[g] - r.dispatch[g]) + 0, r.closing[g]);
      assert.equal(n(r.local.opening[g] + r.local.produced[g] - r.local.inputs[g] - r.local.consumed[g]) + 0, r.local.closing[g]);
    }
    const transit = after.cargo.filter(c => c.to === t.id).reduce((a, c) => a + total(c.stock), 0);
    assert.ok(n(total(t.village.stock) + transit) <= t.village.capacity);
  }
  validateRegion(after);
}

test('neighbors expand from real production and trade without injected materials over 1000 ticks', () => {
  for (const trade of [true, false]) {
    let s = createRegion();
    const projects: Record<string, number[]> = { port: [], peak: [] };
    const net = Object.fromEntries(s.towns.map(t => [t.id, 0]));
    for (let tick = 0; tick < 1000; tick++) {
      const r = advanceRegion(s, { trade });
      assertAccounting(s, r.state, r.report);
      assert.equal(money(r.state), 300e9);
      for (const t of r.state.towns) if (tick >= 750) {
        const tr = r.report.towns[t.id]!;
        net[t.id] = n(net[t.id]! + tr.cash.sales - tr.cash.purchases);
      }
      for (const t of r.state.towns.slice(1)) {
        const tr = r.report.towns[t.id]!;
        assert.equal(tr.local.coverage.bread, 1);
        assert.equal(t.village.demography.hungerStreak, 0);
        assert.ok(t.village.population >= 12);
        if (tr.autonomy!.actions.some(a => a.cost)) projects[t.id]!.push(r.state.tick);
      }
      if (trade) {
        for (const t of r.state.towns) {
          assert.equal(r.report.towns[t.id]!.local.coverage.bread, 1);
          assert.equal(r.report.towns[t.id]!.local.coverage.salt, 1);
          assert.equal(r.report.towns[t.id]!.local.coverage.tools, 1);
          assert.ok(t.cash > 1, `${t.id} loses solvency at tick ${r.state.tick}`);
        }
      }
      s = r.state;
    }
    if (trade) {
      for (const t of s.towns.slice(1)) {
        assert.ok(projects[t.id]!.length >= 2, `${t.id} must prepare food and build housing`);
        assert.ok(t.village.population > 12);
      }
      assert.ok(Object.values(net).every(x => Math.abs(x) <= 12), 'settled trade must keep treasuries stable');
    } else {
      assert.deepEqual(s.towns.map(t => t.cash), [100, 100, 100]);
      assert.equal(s.cargo.length, 0);
    }
  }
});

test('a warehouse filled entirely with wood clears only the space needed for food and reconciles every unit', () => {
  let s = createRegion();
  s.towns[1]!.village.stock = { ...emptyStock(), wood: 200 };
  validateRegion(s);
  const first = advanceRegion(s, { trade: false });
  assert.deepEqual(first, advanceRegion(JSON.parse(JSON.stringify(s)) as Region, { trade: false }));
  assert.equal(first.report.towns.port!.local.coverage.bread, 1);
  assert.equal(first.report.towns.port!.autonomy!.spent.wood, 12);
  assert.equal(first.state.towns[1]!.village.stock.wood, 188);
  assert.ok(first.report.towns.port!.autonomy!.actions.some(a => a.kind === 'storage' && a.reason.includes('alimento')));
  for (let tick = 0; tick < 1000; tick++) {
    const r = advanceRegion(s, { trade: false });
    assertAccounting(s, r.state, r.report);
    assert.equal(r.report.towns.port!.local.coverage.bread, 1);
    assert.equal(r.state.towns[1]!.village.population, 12);
    assert.equal(r.state.towns[1]!.village.demography.hungerStreak, 0);
    s = r.state;
  }
});

test('emergency storage precedes welfare and growth projects, paying materials instead of discarding surplus', () => {
  for (const healthy of [false, true]) {
    const s = healthy ? advanceTicks(createRegion(), 6) : createRegion();
    const t = s.towns[1]!;
    t.village.stock = { ...emptyStock(), wood: 199.8, tools: 0.2 };
    const r = advanceRegion(s, { trade: false }), tr = r.report.towns.port!;
    assertAccounting(s, r.state, r.report);
    assert.equal(tr.local.coverage.bread, 1);
    assert.equal(r.state.towns[1]!.village.capacity, 250);
    assert.deepEqual(tr.autonomy!.spent, { ...emptyStock(), wood: 4, tools: 0.2 });
    assert.deepEqual(tr.autonomy!.actions.filter(a => a.cost).map(a => a.kind), ['storage']);
    assert.ok(tr.autonomy!.actions.some(a => a.reason.includes('alimento')));
  }
});

test('blocked storage projects clear minimal non-food surplus in abundance order and preserve protected reserves', () => {
  for (const limit of ['land', 'capacity', 'cooldown'] as const) {
    const s = advanceTicks(createRegion(), 6), t = s.towns[1]!;
    t.village.stock = { ...emptyStock(), wood: 6, iron: 187.8, salt: 6, tools: 0.2 };
    t.village.demography.history = [];
    if (limit === 'land') t.autonomy!.landLimit = 0;
    if (limit === 'capacity') t.autonomy!.capacityLimit = 200;
    if (limit === 'cooldown') {
      t.autonomy!.expansions = 1; t.autonomy!.lastExpansionTick = s.tick;
    }
    const r = advanceRegion(s, { trade: false }), tr = r.report.towns.port!;
    assertAccounting(s, r.state, r.report);
    assert.equal(tr.local.coverage.bread, 1);
    assert.equal(r.state.towns[1]!.village.capacity, 200);
    assert.equal(tr.autonomy!.spent.iron, 12);
    for (const g of goods.filter(g => g !== 'iron')) assert.equal(tr.autonomy!.spent[g], 0);
    assert.ok(r.state.towns[1]!.village.stock.iron >= t.policy.reserve.iron);
  }
});

test('food recovery preserves storage reserved for deliveries that have not arrived yet', () => {
  const initial = createRegion();
  initial.routes[0]!.delay = 3;
  const s = performFriendlyAction(initial, 'port', 'gift').state;
  s.towns[1]!.village.stock = { ...emptyStock(), wood: 194 };
  const r = advanceRegion(s, { trade: false });
  assertAccounting(s, r.state, r.report);
  assert.equal(r.report.towns.port!.autonomy!.spent.wood, 12);
  assert.equal(r.report.towns.port!.local.coverage.bread, 1);
  assert.equal(r.state.cargo[0]!.stock.bread, 6);
});

test('food recovery uses existing grain before refilling buffers and clears only the remaining space deficit', () => {
  for (const wood of [188, 196]) {
    const s = createRegion();
    s.towns[1]!.village.stock = { ...emptyStock(), grain: 4, wood };
    const r = advanceRegion(s, { trade: false }), tr = r.report.towns.port!;
    assertAccounting(s, r.state, r.report);
    assert.equal(tr.local.coverage.bread, 1);
    assert.equal(tr.local.produced.grain, 0);
    assert.equal(tr.autonomy!.spent.wood, Math.max(0, wood - 188));
  }
});

test('neighbors cover every bread demand for 1000 ticks from the same start, with real final production', () => {
  const initial = createRegion();
  for (const trade of [false, true]) {
    let s = structuredClone(initial);
    const final = Object.fromEntries(s.towns.map(t => [t.id, { produced: 0, consumed: 0, imported: 0, sales: 0, purchases: 0, openingBread: 0, exported: emptyStock() }]));
    for (let tick = 0; tick < 1000; tick++) {
      const r = advanceRegion(s, { trade });
      assertAccounting(s, r.state, r.report);
      for (const t of r.state.towns) {
        const tr = r.report.towns[t.id]!;
        if (t.id !== 'valley') {
          assert.equal(tr.local.coverage.bread, 1);
          assert.equal(tr.local.demography.after.hungerStreak, 0);
          assert.ok(!['hunger', 'emigration'].includes(tr.local.demography.reason));
          assert.ok(t.village.population >= 12);
          assert.ok(tr.autonomy!.actions.length > 0);
        }
        if (tick >= 750) {
          const f = final[t.id]!;
          if (tick === 750) f.openingBread = tr.opening.bread;
          f.produced = n(f.produced + tr.local.produced.bread);
          f.consumed = n(f.consumed + tr.local.consumed.bread);
          f.imported = n(f.imported + tr.arrivals.bread);
          f.sales = n(f.sales + tr.cash.sales); f.purchases = n(f.purchases + tr.cash.purchases);
          for (const g of goods) f.exported[g] = n(f.exported[g] + tr.dispatch[g]);
        }
      }
      s = r.state;
    }
    assert.equal(money(s), money(initial));
    if (!trade) assert.deepEqual(s.towns.map(t => t.cash), [100, 100, 100]);
    else assert.ok(s.towns.every(t => t.cash > 0));
    for (const t of s.towns.slice(1)) {
      const f = final[t.id]!;
      assert.equal(f.consumed, 250 * t.village.population);
      assert.ok(f.produced > 0);
      assert.equal(n(f.openingBread + f.produced + f.imported - f.consumed), t.village.stock.bread);
      if (trade) {
        assert.ok(f.produced < f.consumed);
        assert.ok(f.imported > 0);
      } else {
        assert.equal(f.produced, f.consumed);
        assert.equal(f.imported, 0);
        assert.equal(t.village.stock.bread, initial.towns.find(x => x.id === t.id)!.village.stock.bread);
      }
      assert.ok(t.village.stock.grain >= Math.ceil(t.village.population / 3));
    }
    if (trade) {
      for (const f of Object.values(final)) { assert.ok(f.sales > 0); assert.ok(f.purchases > 0); }
      assert.ok(Math.abs(final.valley!.exported.bread - 3000) <= 12);
      assert.ok(Math.abs(final.port!.exported.salt - (final.valley!.consumed + final.peak!.consumed) * 0.02) <= 2.4);
      assert.ok(Math.abs(final.peak!.exported.tools - (final.valley!.consumed + final.port!.consumed) * 0.01) <= 1.2);
    } else assert.equal(s.cargo.length, 0);
  }
});

test('autonomy, decisions, projects and continuation are bit-for-bit deterministic through JSON saves', () => {
  for (const trade of [false, true]) {
    let a = prosperousRegion(), b = JSON.parse(JSON.stringify(a)) as Region;
    for (let tick = 0; tick < 220; tick++) {
      const ra = advanceRegion(a, { trade }), rb = advanceRegion(b, { trade });
      assert.equal(JSON.stringify(ra), JSON.stringify(rb));
      assert.deepEqual(ra, rb);
      a = ra.state;
      b = JSON.parse(JSON.stringify(rb.state)) as Region;
    }
  }
});

test('food decisions restore paused farms/bakeries, protect reserves and never order Valle Verde', () => {
  const s = createRegion(), port = s.towns[1]!;
  port.village.stock.grain = port.village.stock.bread = 0;
  port.policy.breadReserveTicks = 0; port.policy.target.bread = 1;
  for (const b of port.village.buildings.filter(b => ['farm', 'bakery'].includes(b.id))) { b.jobs = 0; b.priority = -1; }
  s.towns[0]!.autonomous = true;
  const valley = advance(s.towns[0]!.village);
  const r = advanceRegion(s, { trade: false });
  assert.equal(r.report.towns.port!.local.coverage.bread, 1);
  assert.equal(r.state.towns[1]!.policy.breadReserveTicks, 2);
  assert.equal(r.state.towns[1]!.policy.target.bread, 24);
  assert.ok(r.report.towns.port!.autonomy!.actions.some(a => a.kind === 'reserve'));
  for (const id of ['farm', 'bakery']) {
    assert.ok(r.report.towns.port!.autonomy!.actions.some(a => a.kind === 'food' && a.building === id && a.after! > a.before!));
  }
  assert.equal(r.report.towns.valley!.autonomy, undefined);
  assert.deepEqual(r.state.towns[0]!.village, valley.state);
  assert.deepEqual(r.report.towns.valley!.local, valley.report);
});

test('lost trade, exhausted cash and absent routes trigger local bread production without hunger', () => {
  let initial = createRegion();
  for (let tick = 0; tick < 20; tick++) initial = advanceRegion(initial).state;
  for (const kind of ['disabled', 'broke', 'no-routes'] as const) {
    let s = structuredClone(initial);
    if (kind === 'broke') for (const t of s.towns.slice(1)) t.cash = 0;
    if (kind === 'no-routes') {
      // Settle already-owned deliveries before removing their route definitions.
      s = advanceRegion(s, { trade: false }).state;
      s.routes = [];
    }
    for (let tick = 0; tick < 100; tick++) {
      const r = advanceRegion(s, { trade: kind !== 'disabled' });
      for (const t of r.state.towns.slice(1)) {
        assert.equal(r.report.towns[t.id]!.local.coverage.bread, 1);
        assert.ok(t.village.population >= 12);
      }
      s = r.state;
    }
  }
});

test('surplus throttling protects the food chain near full storage for 1000 ticks and resumes when space returns', () => {
  let s = createRegion();
  for (const t of s.towns.slice(1)) { t.village.stock.wood = 140; t.autonomy!.landLimit = 0; }
  let throttled = 0;
  for (let tick = 0; tick < 1000; tick++) {
    const r = advanceRegion(s, { trade: false });
    assertAccounting(s, r.state, r.report);
    for (const t of r.state.towns.slice(1)) {
      const tr = r.report.towns[t.id]!;
      throttled += tr.autonomy!.actions.filter(a => a.kind === 'throttle').length;
      assert.equal(tr.local.coverage.bread, 1);
      assert.ok(tr.local.production.filter(p => ['farm', 'bakery'].includes(p.id)).every(p => p.stopped !== 'capacity'));
      assert.equal(t.village.population, 12);
    }
    s = r.state;
  }
  assert.ok(throttled >= 4);
  s.towns[1]!.village.stock.wood = 1;
  const r = advanceRegion(s, { trade: false });
  assert.ok(r.report.towns.port!.autonomy!.actions.some(a => a.kind === 'resume' && a.building === 'saltworks'));
});

test('unsold specialty surplus pauses before storage pressure and restarts as it is consumed', () => {
  let s = createRegion();
  s.towns[1]!.village.stock.salt = 12;
  let r = advanceRegion(s, { trade: false });
  assert.ok(r.report.towns.port!.autonomy!.actions.some(a => a.kind === 'throttle' && a.reason.includes('Excedente')));
  assert.equal(r.report.towns.port!.local.produced.salt, 0);
  let resumed = false;
  for (let tick = 0; tick < 20; tick++) {
    r = advanceRegion(r.state, { trade: false });
    resumed ||= r.report.towns.port!.autonomy!.actions.some(a => a.kind === 'resume') ?? false;
    assert.equal(r.report.towns.port!.local.coverage.bread, 1);
  }
  assert.ok(resumed);
});

test('real food/housing projects pay materials, honor land/cadence, grow, and survive another 1000 ticks', () => {
  const prepared = prosperousRegion();
  // Two plots: improve food, then build housing. No room for a third project.
  for (const t of prepared.towns.slice(1)) t.autonomy!.landLimit = 2;
  let s = prepared;
  const last: Record<string, number> = {};
  const projects: Record<string, string[]> = { port: [], peak: [] };
  const landBlocked = new Set<string>();
  let firstHousingTick = 0;
  for (let tick = 0; tick < 1100; tick++) {
    const r = advanceRegion(s);
    assertAccounting(s, r.state, r.report);
    for (const t of r.state.towns.slice(1)) {
      const tr = r.report.towns[t.id]!, a = t.autonomy!;
      if (tr.autonomy!.blocked?.includes('suelo')) landBlocked.add(t.id);
      assert.equal(tr.local.coverage.bread, 1);
      assert.ok(!['hunger', 'emigration'].includes(tr.local.demography.reason));
      assert.ok(a.expansions <= a.landLimit);
      assert.ok(t.village.housing <= a.housingLimit);
      const project = tr.autonomy!.actions.find(a => ['housing', 'food-capacity', 'storage'].includes(a.kind));
      if (project) {
        if (last[t.id] !== undefined) assert.ok(r.state.tick - last[t.id]! >= a.cooldownTicks);
        last[t.id] = r.state.tick; projects[t.id]!.push(project.kind);
        assert.deepEqual(project.cost, { wood: 4, tools: 0.2 });
        assert.equal(tr.autonomy!.spent.wood, 4); assert.equal(tr.autonomy!.spent.tools, 0.2);
        assert.equal(tr.local.opening.wood, n(tr.opening.wood + tr.arrivals.wood - 4));
        assert.equal(tr.local.opening.tools, n(tr.opening.tools + tr.arrivals.tools - 0.2));
        if (project.kind === 'housing') {
          firstHousingTick ||= r.state.tick;
          assert.equal(t.village.housing, s.towns.find(x => x.id === t.id)!.village.housing + 4);
          assert.ok(a.jobLimits.bakery! * 3 >= t.village.housing);
          assert.ok(a.jobLimits.farm! * 2 >= Math.ceil(t.village.housing / 3));
        }
      } else assert.equal(total(tr.autonomy!.spent), 0);
    }
    s = r.state;
  }
  assert.ok(firstHousingTick > 0 && s.tick - firstHousingTick >= 1000);
  for (const t of s.towns.slice(1)) {
    assert.deepEqual(projects[t.id], ['food-capacity', 'housing']);
    assert.equal(t.autonomy!.expansions, 2);
    assert.equal(t.village.population, 16);
    assert.ok(landBlocked.has(t.id));
    assert.ok(advanceRegion(s).report.towns[t.id]!.autonomy!.blocked);
  }
  // The expanded settlements retain their diet even if all future commerce stops.
  const finalProduction: Record<string, number> = { port: 0, peak: 0 };
  for (let tick = 0; tick < 1000; tick++) {
    const r = advanceRegion(s, { trade: false });
    assertAccounting(s, r.state, r.report);
    for (const t of r.state.towns.slice(1)) {
      assert.equal(t.village.population, 16);
      assert.equal(r.report.towns[t.id]!.local.coverage.bread, 1);
      if (tick >= 750) finalProduction[t.id] = n(finalProduction[t.id]! + r.report.towns[t.id]!.local.produced.bread);
    }
    s = r.state;
  }
  for (const production of Object.values(finalProduction)) assert.ok(Math.abs(production - 4000) <= 3);
});

test('expansion blocks explain real welfare, material, cadence, land, housing and food limits', () => {
  const cases: [RegExp, (s: Region) => void][] = [
    [/bienestar/, s => { s.towns[1]!.village.demography.history = []; }],
    [/plazas/, s => { s.towns[1]!.village.population = 10; }],
    [/Faltan materiales: 3 madera/, s => { s.towns[1]!.village.stock.wood = 1; }],
    [/herramientas/, s => { s.towns[1]!.village.stock.tools = 0; }],
    [/suelo/, s => { s.towns[1]!.autonomy!.landLimit = 0; }],
    [/Espera.*49 ticks/, s => { s.towns[1]!.autonomy!.expansions = 1; s.towns[1]!.autonomy!.lastExpansionTick = s.tick; }],
    [/Límite de vivienda/, s => { s.towns[1]!.autonomy!.housingLimit = 12; }],
    [/alimentaria futura insuficiente/, s => { s.towns[1]!.village.buildings.find(b => b.id === 'bakery')!.outputs.bread = 1; }],
  ];
  for (const [message, change] of cases) {
    const s = prosperousRegion(); change(s);
    const r = advanceRegion(s, { trade: false });
    const a = r.report.towns.port!.autonomy!;
    assert.match(a.blocked!, message);
    assert.equal(total(a.spent), 0);
    assert.equal(r.state.towns[1]!.autonomy!.expansions, s.towns[1]!.autonomy!.expansions);
  }
});

test('warehouse expansion pays real materials before housing and respects the finite storage limit', () => {
  const s = prosperousRegion(), t = s.towns[1]!;
  t.autonomy!.jobLimits.farm = 3; t.autonomy!.jobLimits.bakery = 6;
  t.village.capacity = 80;
  const r = advanceRegion(s, { trade: false });
  assert.equal(r.state.towns[1]!.village.capacity, 130);
  assert.ok(r.report.towns.port!.autonomy!.actions.some(a => a.kind === 'storage'));
  assertAccounting(s, r.state, r.report);
  t.autonomy!.capacityLimit = 80;
  const blocked = advanceRegion(s, { trade: false });
  assert.match(blocked.report.towns.port!.autonomy!.blocked!, /almacén insuficiente.*límite 80/);
  assert.equal(total(blocked.report.towns.port!.autonomy!.spent), 0);
});

test('malformed autonomous counters, job limits and finite bounds are rejected, including after JSON loading', () => {
  const changes: ((s: Region) => void)[] = [
    s => { s.towns[1]!.autonomous = 'yes' as unknown as boolean; },
    s => { s.towns[1]!.autonomy!.expansions = -1; },
    s => { s.towns[1]!.autonomy!.expansions = 1; },
    s => { s.towns[1]!.autonomy!.landLimit = 5; },
    s => { s.towns[1]!.autonomy!.landLimit = 0.5; },
    s => { s.towns[1]!.autonomy!.housingLimit = 11; },
    s => { s.towns[1]!.autonomy!.housingLimit = 21; },
    s => { s.towns[1]!.autonomy!.capacityLimit = 199; },
    s => { s.towns[1]!.autonomy!.capacityLimit = 401; },
    s => { s.towns[1]!.autonomy!.cooldownTicks = 0; },
    s => { s.towns[1]!.autonomy!.cooldownTicks = 0.5; },
    s => { s.towns[1]!.autonomy!.lastExpansionTick = 1; },
    s => { s.towns[1]!.autonomy!.jobLimits.farm = 5; },
    s => { s.towns[1]!.autonomy!.jobLimits.bakery = 3; },
    s => { s.towns[1]!.autonomy!.jobLimits.saltworks = 0.5; },
    s => { delete s.towns[1]!.autonomy!.jobLimits.farm; },
    s => { s.towns[1]!.autonomy!.jobLimits.unknown = 1; },
    s => { s.towns[1]!.autonomy = null as unknown as NonNullable<typeof s.towns[1]>['autonomy']; },
  ];
  for (const change of changes) {
    const s = createRegion(); change(s);
    assert.throws(() => validateRegion(s));
    assert.throws(() => advanceRegion(JSON.parse(JSON.stringify(s)) as Region));
  }
  const future = prosperousRegion();
  future.towns[1]!.autonomy!.expansions = 1;
  future.towns[1]!.autonomy!.lastExpansionTick = future.tick + 1;
  assert.throws(() => validateRegion(future));
});


const partner = (s: Region, id = 'port') => s.towns.find(t => t.id === id)!;
function setScore(s: Region, score: number, id = 'port'): void {
  partner(s, id).relation = { ...createPartnerRelation(), score, tier: relationTier(score) };
}
function advanceTicks(s: Region, ticks: number, trade = false): Region {
  for (let i = 0; i < ticks; i++) s = advanceRegion(s, { trade }).state;
  return s;
}
const inventory = (s: Region, g: keyof Stock) => n(s.towns.reduce((a, t) => a + t.village.stock[g], 0) +
  s.cargo.reduce((a, c) => a + c.stock[g], 0));

// Isolated real seller/buyer: no local flows obscure prices or route throughput.
function bonusFixture(score = 50): Region {
  const s = fixture(), valley = partner(s, 'valley'), port = partner(s);
  s.routes[0]!.capacity = 10;
  valley.village.stock.bread = 0; valley.policy.target.bread = 20;
  port.village.stock.bread = 60; port.policy.target.bread = 30; port.policy.minSell.bread = 0;
  setScore(s, score);
  return s;
}

test('three branches from the same start distinguish abstention, stable trade and paid friendship', () => {
  const initial = createRegion();
  const untouched = structuredClone(initial);
  let off = structuredClone(initial), trade = structuredClone(initial);
  let gift = performFriendlyAction(initial, 'port', 'gift').state;
  let agreement = performFriendlyAction(initial, 'port', 'agreement').state;
  for (let tick = 0; tick < 30; tick++) {
    off = advanceRegion(off, { trade: false }).state;
    trade = advanceRegion(trade).state;
    gift = advanceRegion(gift, { trade: false }).state;
    agreement = advanceRegion(agreement, { trade: false }).state;
    for (const s of [off, trade, gift, agreement]) {
      assert.equal(money(s), 300e9);
      for (const t of s.towns) assert.equal(t.village.population, 12);
      for (const t of s.towns.slice(1)) assert.equal(t.village.demography.hungerStreak, 0);
    }
  }
  assert.deepEqual(initial, untouched);
  assert.equal(partner(off).relation!.score, 50);
  assert.ok(partner(trade).relation!.score > 50);
  assert.ok(partner(gift).relation!.score > partner(trade).relation!.score);
  assert.ok(partner(agreement).relation!.score > 50);
  assert.equal(partner(gift).cash, 100);
  assert.equal(partner(agreement).cash, 112);
});

test('relationship requires significant repeated trade, limits per-tick gains, and explains each delta', () => {
  let s = createRegion();
  let reachedCordial = false, reachedCap = false;
  for (let tick = 1; tick <= 1000; tick++) {
    const r = advanceRegion(s), rel = r.report.towns.port!.relation!;
    assert.deepEqual(rel.before, partner(s).relation);
    assert.deepEqual(rel.after, partner(r.state).relation);
    assert.equal(rel.delta, n(rel.after.score - rel.before.score));
    assert.ok(rel.delta >= 0 && rel.delta <= RELATION_RULES.tradeGain);
    assert.ok(rel.causes.length > 0);
    reachedCap ||= rel.causes.some(cause => cause.includes('máximo de 100'));
    assert.ok(rel.after.tradeWindow.length <= 10);
    if (tick < 5) assert.equal(rel.after.score, 50);
    if (tick === 5) assert.equal(rel.after.score, 50.1);
    if (rel.before.tier === 'neutral' && rel.after.tier === 'cordial') {
      assert.equal(rel.before.tier, 'neutral'); assert.equal(rel.after.tier, 'cordial');
      assert.equal(rel.label, 'Cordial');
      assert.equal(rel.bonuses.discount, 0); // New level applies to the next dispatch.
      reachedCordial = true;
    }
    if (rel.before.tier === 'cordial') assert.equal(rel.bonuses.discount, 0.05);
    s = r.state;
  }
  assert.ok(reachedCordial);
  assert.equal(partner(s).relation!.score, 100);
  assert.ok(reachedCap);
});

test('micro trades cannot farm affinity and one large isolated shipment cannot count as stable commerce', () => {
  let s = bonusFixture();
  const v = partner(s, 'valley'); v.village.demandPerPerson.bread = 0.001;
  v.policy.target.bread = 0.02; v.village.stock.bread = 0.02;
  partner(s).village.stock.bread = 60;
  for (let tick = 0; tick < 100; tick++) {
    const r = advanceRegion(s);
    assert.ok(r.report.dispatches.some(c => c.from === 'port' && c.paid > 0));
    assert.equal(partner(r.state).relation!.score, 50);
    assert.ok(partner(r.state).relation!.tradeWindow.every(x => x.value < 5));
    s = r.state;
  }
  setScore(s, 75);
  const heldByMicroTrade = advanceTicks(s, 20, true);
  assert.ok(partner(heldByMicroTrade).relation!.score < 75);
  const large = bonusFixture(); large.routes[0]!.capacity = 30;
  s = advanceRegion(large).state;
  assert.ok(s.cargo[0]!.paid >= 5);
  s = advanceTicks(s, 15, true);
  assert.equal(partner(s).relation!.score, 50);
});

test('prolonged absence of trade drifts gently toward Neutral from either side without crossing it', () => {
  for (const score of [50, 50.02, 75, 39.98]) {
    let s = createRegion(); setScore(s, score);
    for (let tick = 1; tick <= 30; tick++) {
      const r = advanceRegion(s, { trade: false }), rel = r.report.towns.port!.relation!;
      if (tick < 10) assert.equal(rel.delta, 0);
      assert.ok(Math.abs(rel.delta) <= 0.05);
      assert.ok(Math.abs(rel.after.score - 50) <= Math.abs(rel.before.score - 50));
      assert.equal(r.report.towns.port!.local.coverage.bread, 1);
      s = r.state;
    }
  }
});

test('gifts pay real stock, reserve transport/storage and arrive exactly once without currency or trade credit', () => {
  const s = createRegion(), snapshot = structuredClone(s);
  const r = performFriendlyAction(s, 'port', 'gift'), { effect } = r;
  assert.deepEqual(s, snapshot);
  assert.equal(effect.cost.stock.bread, 6); assert.equal(effect.cost.cash, 0);
  assert.equal(effect.relation.delta, 8); assert.equal(effect.cooldownUntilTick, 10);
  assert.equal(effect.cargo!.stock.bread, 6); assert.equal(effect.cargo!.paid, 0);
  assert.equal(effect.cargo!.eta, s.tick + s.routes[0]!.delay);
  assert.equal(partner(r.state, 'valley').village.stock.bread, partner(s, 'valley').village.stock.bread - 6);
  assert.deepEqual(partner(r.state).village, partner(s).village);
  assert.equal(money(r.state), money(s));
  for (const g of goods) assert.equal(inventory(r.state, g), inventory(s, g));
  const next = advanceRegion(r.state, { trade: false });
  assertAccounting(r.state, next.state, next.report);
  assert.equal(next.report.towns.port!.arrivals.bread, 6);
  assert.equal(next.report.arrivals.filter(c => c.kind === 'gift').length, 1);
  assert.equal(next.report.towns.port!.relation!.after.tradeWindow[0]!.value, 0);
  assert.equal(advanceRegion(next.state, { trade: false }).report.arrivals.length, 0);
});

test('agreement transfers exact currency, has a fixed duration and cooldown shared with gifts', () => {
  const s = createRegion(), r = performFriendlyAction(s, 'peak', 'agreement');
  assert.equal(partner(r.state, 'valley').cash, 88); assert.equal(partner(r.state, 'peak').cash, 112);
  assert.equal(money(r.state), 300e9);
  for (const g of goods) assert.equal(inventory(s, g), inventory(r.state, g));
  assert.equal(r.effect.cost.cash, 12); assert.equal(total(r.effect.cost.stock), 0);
  assert.equal(r.effect.relation.delta, 4);
  assert.equal(r.effect.cooldownUntilTick, 15); assert.equal(r.effect.agreementUntilTick, 15);
  assert.equal(r.effect.relation.bonuses.discount, 0.1); assert.equal(r.effect.relation.bonuses.routeCapacityExtra, 2);
  assert.deepEqual(partner(s, 'peak').village, partner(r.state, 'peak').village);
  for (const kind of ['gift', 'agreement'] as const) assert.throws(() => performFriendlyAction(r.state, 'peak', kind), /espera.*15 ticks/);
  const almost = advanceTicks(r.state, 14);
  assert.equal(getRelationBonuses(almost, 'peak').discount, 0.1);
  assert.throws(() => performFriendlyAction(almost, 'peak', 'gift'), /espera.*1 ticks/);
  const lastTurn = advanceRegion(almost, { trade: false });
  assert.equal(lastTurn.report.towns.peak!.relation!.bonuses.discount, 0.1);
  assert.equal(lastTurn.report.towns.peak!.relation!.bonuses.routeCapacityExtra, 2);
  assert.ok(lastTurn.report.towns.peak!.relation!.causes.some(c => c.includes('vencido')));
  assert.equal(getRelationBonuses(lastTurn.state, 'peak').discount, 0);
  const afterExpiry = advanceRegion(lastTurn.state, { trade: false });
  assert.equal(afterExpiry.report.towns.peak!.relation!.bonuses.discount, 0);
  assert.doesNotThrow(() => performFriendlyAction(lastTurn.state, 'peak', 'agreement'));
  assert.equal(partner(performFriendlyAction(lastTurn.state, 'peak', 'agreement').state, 'peak').cash, 124);
});

test('repeated gifts have diminishing gains, a bounded window, independent partner cooldowns and a hard score cap', () => {
  let s = performFriendlyAction(createRegion(), 'port', 'gift').state;
  assert.doesNotThrow(() => performFriendlyAction(s, 'peak', 'gift'));
  for (const kind of ['gift', 'agreement'] as const) assert.throws(() => performFriendlyAction(s, 'port', kind), /espera/);
  s = advanceTicks(s, 10);
  const second = performFriendlyAction(s, 'port', 'gift'); assert.equal(second.effect.relation.delta, 4);
  assert.equal(second.effect.cost.stock.bread, 6);
  s = advanceTicks(second.state, 10);
  assert.throws(() => performFriendlyAction(s, 'port', 'gift'), /Demasiados.*30 ticks/);
  s = advanceTicks(s, 10);
  assert.deepEqual(partner(s).relation!.recentGifts, [10]);
  assert.doesNotThrow(() => performFriendlyAction(s, 'port', 'gift'));
  const high = createRegion(); setScore(high, 99);
  assert.equal(performFriendlyAction(high, 'port', 'gift').effect.relation.delta, 1);
  assert.equal(partner(performFriendlyAction(high, 'port', 'gift').state).relation!.score, 100);
});

test('friendly actions reject invalid destinations, insufficient resources, blocked transport and extinct towns atomically', () => {
  const cases: [FriendlyActionKind, RegExp, (s: Region) => void][] = [
    ['gift', /Pan insuficiente/, s => { partner(s, 'valley').village.stock.bread = 5; }],
    ['agreement', /Tesorería insuficiente/, s => { partner(s, 'valley').cash = 11; }],
    ['agreement', /tesorería del socio/, s => { partner(s).cash = 1e6 - 1; }],
    ['gift', /Falta espacio/, s => { partner(s).village.capacity = total(partner(s).village.stock) + 5; }],
    ['gift', /capacidad de ruta/, s => { s.routes[0]!.capacity = 5; }],
    ['gift', /Falta una ruta/, s => { s.routes = s.routes.filter(r => r.id !== 'coast'); }],
    ['gift', /despoblado/, s => { partner(s).village.population = 0; }],
    ['agreement', /despoblado/, s => { partner(s, 'valley').village.population = 0; }],
    ['agreement', /acuerdo preferente activo/, s => { partner(s).relation!.agreementUntilTick = 10; }],
  ];
  for (const [kind, message, change] of cases) {
    const s = createRegion(); change(s); const snapshot = structuredClone(s);
    assert.throws(() => performFriendlyAction(s, 'port', kind), message);
    assert.deepEqual(s, snapshot);
  }
  assert.throws(() => performFriendlyAction(createRegion(), 'valley', 'gift'), /Socio desconocido/);
  assert.throws(() => performFriendlyAction(createRegion(), 'nowhere', 'agreement'), /Socio desconocido/);
  assert.throws(() => performFriendlyAction(createRegion(), 'port', 'free' as FriendlyActionKind), /desconocida/);
  const busy = advanceRegion(createRegion()).state;
  assert.throws(() => performFriendlyAction(busy, 'port', 'gift'), /despacho libre/);
  const reserved = advanceRegion(createRegion()).state;
  // At this tick only a pre-existing owned load occupies storage; the next route departure is free.
  reserved.routes[0]!.delay = 3;
  for (const c of reserved.cargo.filter(c => c.route === 'coast')) c.eta = c.sentAt + 3;
  const later = advanceTicks(reserved, 1);
  partner(later).village.capacity = n(total(partner(later).village.stock) +
    later.cargo.filter(c => c.to === 'port').reduce((a, c) => a + total(c.stock), 0) + 5);
  assert.throws(() => performFriendlyAction(later, 'port', 'gift'), /Falta espacio/);
});

test('discounts and route throughput are deterministic, capped and respect seller/buyer price limits and currency', () => {
  for (const [score, rate, capacity] of [[50, 0, 10], [65, 0.05, 12], [85, 0.1, 12], [100, 0.1, 12]]) {
    const s = bonusFixture(score), snapshot = structuredClone(s);
    const r = advanceRegion(s), c = r.report.dispatches[0]!;
    assert.deepEqual(r, advanceRegion(JSON.parse(JSON.stringify(s)) as Region));
    assert.deepEqual(s, snapshot);
    assert.equal(c.prices.bread, 0.5); // Lower clamp remains binding, even with affinity.
    assert.equal(total(c.stock), capacity);
    assert.equal(r.report.towns.port!.relation!.bonuses.discount, rate);
    assert.equal(partner(r.state).cash, partner(s).cash + c.paid);
    assert.equal(partner(r.state, 'valley').cash, partner(s, 'valley').cash - c.paid);
    assertAccounting(s, r.state, r.report);
  }
  const s = bonusFixture(85); partner(s).policy.target.bread = 60;
  partner(s).village.stock.bread = 90; // 2/3 quote, still has exportable stock.
  const quoted = advanceRegion(s), price = quoted.report.dispatches[0]!.prices.bread;
  assert.equal(price, n(quoted.report.quotes.port!.bread * 0.9));
  partner(s).policy.minSell.bread = 0.65;
  assert.equal(advanceRegion(s).report.dispatches[0]!.prices.bread, 0.65);
  partner(s, 'valley').policy.maxBuy.bread = 0.64;
  assert.equal(advanceRegion(s).report.dispatches.length, 0);
  partner(s, 'valley').policy.maxBuy.bread = 100;
  partner(s).policy.minSell.bread = 0.7;
  assert.equal(advanceRegion(s).report.dispatches.length, 0);
});

test('grown partners add at most two more route units and expose their existing natural demand without free goods', () => {
  const s = bonusFixture(85), p = partner(s);
  p.village.population = 16; p.village.housing = 16;
  p.village.demandPerPerson.bread = 1;
  const bonuses = getRelationBonuses(s, 'port');
  assert.equal(bonuses.discount, 0.1); assert.equal(bonuses.routeCapacityExtra, 4);
  assert.equal(bonuses.growthPopulation, 4);
  assert.ok(bonuses.descriptions.some(c => c.includes('4 panes de demanda natural')));
  const r = advanceRegion(s), cargo = r.report.dispatches[0]!;
  assert.equal(total(cargo.stock), 14); assert.equal(cargo.capacityAtDispatch, 14);
  assertAccounting(s, r.state, r.report);
  assert.equal(r.report.towns.port!.local.consumed.bread, 16);
  assert.equal(r.report.towns.port!.relation!.bonuses.routeCapacityExtra, 4);
  const noAffinity = structuredClone(s); setScore(noAffinity, 50);
  assert.equal(getRelationBonuses(noAffinity, 'port').routeCapacityExtra, 2);
  const expanded = advanceTicks(createRegion(), 1), e = partner(expanded);
  e.autonomy!.expansions = 1; e.autonomy!.lastExpansionTick = 1;
  assert.equal(getRelationBonuses(expanded, 'port').routeCapacityExtra, 2);
  assert.equal(getRelationBonuses(expanded, 'port').growthPopulation, 0);
  e.village.population = 0;
  assert.equal(getRelationBonuses(expanded, 'port').routeCapacityExtra, 0);
  assert.equal(getRelationBonuses(expanded, 'nowhere').discount, 0);
});

test('extra throughput never affects routes between partners and survives agreement expiry on long owned deliveries', () => {
  let s = bonusFixture();
  s.routes[0]!.delay = 20;
  s = performFriendlyAction(s, 'port', 'agreement').state;
  const sent = advanceRegion(s);
  assert.equal(total(sent.report.dispatches[0]!.stock), 12);
  assert.equal(sent.report.dispatches[0]!.capacityAtDispatch, 12);
  s = advanceTicks(sent.state, 15);
  assert.equal(getRelationBonuses(s, 'port').routeCapacityExtra, 0);
  assert.equal(s.cargo.length, 1);
  assert.doesNotThrow(() => validateRegion(JSON.parse(JSON.stringify(s)) as Region));
  const received = advanceRegion(advanceTicks(s, 4), { trade: false });
  assert.equal(received.report.arrivals[0]!.stock.bread, 12);
  const initial = createRegion(); setScore(initial, 100, 'port'); setScore(initial, 100, 'peak');
  const r = advanceRegion(initial);
  for (const c of r.report.dispatches.filter(c => c.route === 'pass')) {
    assert.ok(total(c.stock) <= 10); assert.equal(c.capacityAtDispatch, undefined);
  }
});

test('relations, actions, cargo and reports survive JSON with exact deterministic continuation', () => {
  let a = performFriendlyAction(createRegion(), 'port', 'gift').state;
  a = performFriendlyAction(a, 'peak', 'agreement').state;
  let b = JSON.parse(JSON.stringify(a)) as Region;
  for (let i = 0; i < 80; i++) {
    if (i === 30) {
      const ra = performFriendlyAction(a, 'port', 'gift'), rb = performFriendlyAction(b, 'port', 'gift');
      assert.deepEqual(ra, rb); a = ra.state; b = JSON.parse(JSON.stringify(rb.state)) as Region;
    }
    // Leave one real departure free before repeating the serialized gift.
    const options = { trade: i !== 29 };
    const ra = advanceRegion(a, options), rb = advanceRegion(b, options);
    assert.equal(JSON.stringify(ra), JSON.stringify(rb));
    assertAccounting(a, ra.state, ra.report);
    a = ra.state; b = JSON.parse(JSON.stringify(rb.state)) as Region;
  }
  const legacy = createRegion(); for (const t of legacy.towns) delete t.relation;
  assert.doesNotThrow(() => validateRegion(legacy));
  assert.deepEqual(advanceRegion(legacy), advanceRegion(createRegion()));
  assert.equal(partner(performFriendlyAction(legacy, 'port', 'gift').state).relation!.score, 58);
});

test('relationship serialization rejects malformed scores, levels, windows, dates and gift/capacity accounting', () => {
  const changes: ((s: Region) => void)[] = [
    s => { partner(s).relation!.score = 101; },
    s => { partner(s).relation!.score = -1; },
    s => { partner(s).relation!.score = 1e-10; },
    s => { partner(s).relation!.score = NaN; },
    s => { partner(s).relation!.tier = 'allied'; },
    s => { partner(s).relation!.tradeWindow = [{ tick: 0, volume: 5, value: 5 }]; },
    s => { partner(s).relation!.tradeWindow = [{ tick: 1, volume: -1, value: 5 }]; },
    s => { partner(s).relation!.recentGifts = [1]; },
    s => { partner(s).relation!.tradeWindow = new Array(1); },
    s => { partner(s).relation!.recentGifts = new Array(1); },
    s => { partner(s).relation!.recentGifts = [0, 0]; },
    s => { partner(s).relation!.cooldownUntilTick = 16; },
    s => { partner(s).relation!.cooldownUntilTick = 0.5; },
    s => { partner(s).relation!.agreementUntilTick = -1; },
    s => { partner(s).relation = null as unknown as NonNullable<Region['towns'][number]['relation']>; },
  ];
  for (const change of changes) {
    const s = createRegion(); change(s);
    assert.throws(() => validateRegion(s));
    assert.throws(() => advanceRegion(JSON.parse(JSON.stringify(s)) as Region));
    assert.throws(() => performFriendlyAction(s, 'port', 'gift'));
  }
  for (const change of [
    (s: Region) => { s.cargo[0]!.paid = 1; },
    (s: Region) => { s.cargo[0]!.stock.bread = 5; },
    (s: Region) => { s.cargo[0]!.prices.bread = 1; },
    (s: Region) => { s.cargo[0]!.capacityAtDispatch = 15; },
    (s: Region) => { s.cargo[0]!.capacityAtDispatch = 9; },
  ]) {
    const s = performFriendlyAction(createRegion(), 'port', 'gift').state;
    change(s); assert.throws(() => validateRegion(s));
  }
  const gap = advanceTicks(createRegion(), 12);
  partner(gap).relation!.tradeWindow.splice(5, 1);
  assert.throws(() => validateRegion(gap));
});

test('neither affinity nor neighbor bonuses are needed to sustain Valle Verde and its local food goal', () => {
  let s = createRegion();
  // The player balances local production for 12 inhabitants when choosing no trade.
  for (const b of partner(s, 'valley').village.buildings) b.jobs = 2;
  for (let tick = 0; tick < 1000; tick++) {
    const r = advanceRegion(s, { trade: false });
    assert.equal(r.report.towns.valley!.local.coverage.bread, 1);
    assert.equal(partner(r.state, 'valley').village.population, 12);
    for (const id of ['port', 'peak']) {
      const rel = r.report.towns[id]!.relation!;
      assert.equal(rel.after.score, 50);
      assert.equal(rel.bonuses.discount, 0); assert.equal(rel.bonuses.routeCapacityExtra, 0);
    }
    assert.equal(money(r.state), 300e9);
    s = r.state;
  }
});
