import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, emptyStock, goods, type Stock } from './engine.js';
import { advanceRegion, createRegion, validateRegion, type Region } from './region.js';
import { normalize as n } from './population.js';

const stock = (value: number): Stock => Object.fromEntries(goods.map(g => [g, value])) as Stock;
const total = (s: Stock) => n(goods.reduce((a, g) => a + s[g], 0));
const money = (s: Region) => s.towns.reduce((a, t) => a + Math.round(t.cash * 1e9), 0);
function fixture(): Region {
  const s = createRegion();
  s.towns = s.towns.slice(0, 2);
  for (const t of s.towns) {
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
      for (const g of goods) assert.equal(n(tr.opening[g] + tr.arrivals[g] + tr.local.produced[g] -
        tr.local.inputs[g] - tr.local.consumed[g] - tr.dispatch[g]), tr.closing[g]);
      const reserved = n(r.state.cargo.filter(c => c.to === t.id).reduce((a, c) => a + total(c.stock), 0));
      assert.ok(n(total(t.village.stock) + reserved) <= t.village.capacity);
    }
    for (const g of goods) {
      const inventory = (region: Region) => n(region.towns.reduce((a, t) => a + t.village.stock[g], 0) +
        region.cargo.reduce((a, c) => a + c.stock[g], 0));
      const flow = Object.values(r.report.towns).reduce((a, t) => a + t.local.produced[g] - t.local.inputs[g] - t.local.consumed[g], 0);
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

test('1000-tick trade improves access and sustains all villages without treasury erosion', () => {
  const run = (trade: boolean) => {
    let s = createRegion(); const consumed = emptyStock(); const net = [0, 0, 0];
    for (let tick = 0; tick < 1000; tick++) {
      const r = advanceRegion(s, { trade });
      for (const [i, t] of s.towns.entries()) {
        const tr = r.report.towns[t.id]!;
        for (const g of goods) consumed[g] = n(consumed[g] + tr.local.consumed[g]);
        if (tick >= 750) net[i] = n(net[i]! + tr.cash.sales - tr.cash.purchases);
      }
      s = r.state; validateRegion(s);
    }
    return { s, consumed, net };
  };
  const on = run(true), off = run(false);
  assert.deepEqual(on.s.towns.map(t => t.village.population), [12, 12, 12]);
  assert.deepEqual(on.s.towns.map(t => t.cash), [100, 100, 100]);
  assert.deepEqual(on.net, [0, 0, 0]);
  for (const g of ['bread', 'salt', 'tools'] as const) assert.ok(on.consumed[g] > off.consumed[g]);
  assert.deepEqual([on.consumed.bread, on.consumed.salt, on.consumed.tools], [36000, 720, 360]);
});
