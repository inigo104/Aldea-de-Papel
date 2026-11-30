import { advance, emptyStock, goods, validateVillage, type Good, type Report, type Stock, type Village } from './engine.js';
import { MAX_QUANTITY, normalize as n } from './population.js';
export { createRegion } from './region-scenario.js';

export interface Policy {
  target: Stock;
  reserve: Stock; // Bread must be zero here: its reserve is measured in consumption ticks.
  breadReserveTicks: number;
  maxBuy: Stock;
  minSell: Stock;
}
export interface Town { id: string; name: string; village: Village; cash: number; policy: Policy }
export interface Route { id: string; a: string; b: string; capacity: number; delay: number }
export interface Cargo {
  id: string; route: string; from: string; to: string; sentAt: number; eta: number;
  stock: Stock; prices: Stock; paid: number;
}
export interface Region {
  tick: number; towns: Town[]; routes: Route[]; cargo: Cargo[];
  pricing: { base: Stock; epsilon: number; min: number; max: number };
}
export type Failure = 'disabled' | 'no-route' | 'no-seller' | 'reserve' | 'price' | 'money' | 'route' | 'space' | 'extinct';
export interface TownReport {
  opening: Stock; arrivals: Stock; local: Report; dispatch: Stock; closing: Stock;
  cash: { opening: number; sales: number; purchases: number; closing: number };
  failed: Partial<Record<Good, Failure>>;
}
export interface RegionReport {
  tick: number; quotes: Record<string, Stock>; towns: Record<string, TownReport>;
  arrivals: Cargo[]; dispatches: Cargo[];
}
const units = (x: number) => Math.round(x * 1e9);
const sum = (s: Stock) => goods.reduce((a, g) => a + units(s[g]), 0) / 1e9;
const add = (a: number, b: number) => (units(a) + units(b)) / 1e9;
const qty = (x: number) => Number.isFinite(x) && x >= 0 && x <= MAX_QUANTITY && n(x) === x;
const positive = (x: number) => qty(x) && x > 0;
const stockValid = (s: Stock, check = qty) => !!s && Object.keys(s).length === goods.length &&
  Object.keys(s).every(g => goods.includes(g as Good)) && goods.every(g => check(s[g]));
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const sorted = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => compare(a.id, b.id));
const unique = (xs: { id: string }[]) => xs.every(x => typeof x.id === 'string' && x.id.length > 0) && new Set(xs.map(x => x.id)).size === xs.length;
const incoming = (s: Region, id: string, good?: Good) => s.cargo.filter(c => c.to === id)
  .reduce((a, c) => a + units(good ? c.stock[good] : sum(c.stock)), 0) / 1e9;
const deficit = (s: Region, t: Town, g: Good) => Math.max(0, n(t.policy.target[g] - t.village.stock[g] - incoming(s, t.id, g)));
const reserve = (t: Town, g: Good) => g === 'bread'
  ? n(t.policy.breadReserveTicks * t.village.population * (t.village.demandPerPerson.bread ?? 0)) : t.policy.reserve[g];

export function validateRegion(s: Region): void {
  const invalid = () => { throw new Error('Región inválida'); };
  if (!s || !Number.isSafeInteger(s.tick) || s.tick < 0 || !Array.isArray(s.towns) || !s.towns.length ||
      !Array.isArray(s.routes) || !Array.isArray(s.cargo) || !unique(s.towns) || !unique(s.routes) || !unique(s.cargo) ||
      !s.pricing || !stockValid(s.pricing.base, positive) || !positive(s.pricing.epsilon) ||
      !positive(s.pricing.min) || !positive(s.pricing.max) || s.pricing.min > s.pricing.max ||
      goods.some(g => !positive(n(s.pricing.base[g] * s.pricing.min)) || !positive(n(s.pricing.base[g] * s.pricing.max)))) invalid();
  const ids = new Set(s.towns.map(t => t.id));
  const pairs = new Set<string>();
  for (const r of s.routes) {
    const pair = JSON.stringify([r.a, r.b].sort(compare));
    if (!ids.has(r.a) || !ids.has(r.b) || r.a === r.b || pairs.has(pair) || !positive(r.capacity) ||
        !Number.isSafeInteger(r.delay) || r.delay < 1 || !Number.isSafeInteger(s.tick + r.delay + 1)) invalid();
    pairs.add(pair);
  }
  for (const c of s.cargo) {
    const r = s.routes.find(r => r.id === c.route);
    if (!r || !((c.from === r.a && c.to === r.b) || (c.from === r.b && c.to === r.a)) ||
        c.id !== JSON.stringify([c.sentAt, c.route, c.from]) ||
        !Number.isSafeInteger(c.sentAt) || c.sentAt < 1 || c.sentAt > s.tick ||
        c.eta !== c.sentAt + r.delay || c.eta <= s.tick || !stockValid(c.stock) || !stockValid(c.prices) ||
        !positive(sum(c.stock)) || sum(c.stock) > r.capacity || !positive(c.paid) ||
        goods.some(g => c.stock[g] > 0 ? !positive(c.prices[g]) || !positive(n(c.stock[g] * c.prices[g])) : c.prices[g] !== 0) ||
        c.paid !== goods.reduce((a, g) => add(a, n(c.stock[g] * c.prices[g])), 0)) invalid();
  }
  const departures = s.cargo.map(c => JSON.stringify([c.route, c.from, c.sentAt]));
  if (new Set(departures).size !== departures.length) invalid();
  for (const t of s.towns) {
    const p = t.policy;
    if (!t.village || t.village.tick !== s.tick || !qty(t.cash) || typeof t.name !== 'string' || !p ||
        !stockValid(p.target, positive) || !stockValid(p.reserve) || p.reserve.bread !== 0 ||
        !qty(p.breadReserveTicks) || !stockValid(p.maxBuy) || !stockValid(p.minSell) ||
        !qty(n(p.breadReserveTicks * Math.max(t.village.population, t.village.housing) * (t.village.demandPerPerson.bread ?? 0)))) invalid();
    validateVillage(t.village, incoming(s, t.id));
    if (!stockValid(t.village.stock)) invalid();
  }
}

/** Quotes precede arrivals; cash changes only when a grouped cargo is dispatched. */
export function advanceRegion(state: Region, { trade = true }: { trade?: boolean } = {}): { state: Region; report: RegionReport } {
  validateRegion(state);
  if (typeof trade !== 'boolean') throw new Error('Opción de comercio inválida');
  const s = structuredClone(state);
  s.tick++;
  const quotes = Object.fromEntries(sorted(s.towns).map(t => [t.id, Object.fromEntries(goods.map(g => [g,
    n(s.pricing.base[g] * Math.max(s.pricing.min, Math.min(s.pricing.max,
      t.policy.target[g] / Math.max(t.village.stock[g], s.pricing.epsilon))))])) as Stock]));
  const report: RegionReport = { tick: s.tick, quotes, towns: {}, arrivals: [], dispatches: [] };
  for (const t of sorted(s.towns)) {
    const opening = { ...t.village.stock };
    const arrivals = emptyStock();
    for (const c of sorted(s.cargo).filter(c => c.to === t.id && c.eta === s.tick)) {
      for (const g of goods) { t.village.stock[g] = add(t.village.stock[g], c.stock[g]); arrivals[g] = add(arrivals[g], c.stock[g]); }
      report.arrivals.push(structuredClone(c));
    }
    s.cargo = s.cargo.filter(c => !(c.to === t.id && c.eta === s.tick));
    const local = advance(t.village, incoming(s, t.id));
    t.village = local.state;
    Object.defineProperty(report.towns, t.id, { enumerable: true, configurable: true, writable: true, value: {
      opening, arrivals, local: local.report, dispatch: emptyStock(), closing: emptyStock(), failed: {},
      cash: { opening: t.cash, sales: 0, purchases: 0, closing: 0 },
    } });
  }
  const failures = new Map<string, Failure>();
  const key = (t: Town, g: Good) => JSON.stringify([t.id, g]);
  // Keep the offer that passed the most checks, rather than the last route visited.
  const stages: Failure[] = ['extinct', 'no-seller', 'reserve', 'price', 'route', 'space', 'money'];
  const fail = (t: Town, g: Good, reason: Failure) => {
    if (stages.indexOf(reason) > stages.indexOf(failures.get(key(t, g))!)) failures.set(key(t, g), reason);
  };
  if (trade) for (const r of sorted(s.routes)) for (const from of [r.a, r.b].sort(compare)) {
    const seller = s.towns.find(t => t.id === from)!;
    const buyer = s.towns.find(t => t.id === (from === r.a ? r.b : r.a))!;
    const cargo: Cargo = { id: JSON.stringify([s.tick, r.id, from]), route: r.id, from, to: buyer.id,
      sentAt: s.tick, eta: s.tick + r.delay, stock: emptyStock(), prices: emptyStock(), paid: 0 };
    for (const g of goods) {
      const need = deficit(s, buyer, g) - cargo.stock[g];
      if (need <= 0) continue;
      let reason: Failure | undefined;
      const price = quotes[seller.id]![g];
      const excess = n(seller.village.stock[g] - Math.max(reserve(seller, g), seller.policy.target[g]));
      if (!buyer.village.population || !seller.village.population) reason = 'extinct';
      else if (deficit(s, seller, g) > 0) reason = 'no-seller';
      else if (excess <= 0) reason = 'reserve';
      else if (price > buyer.policy.maxBuy[g] || price < seller.policy.minSell[g]) reason = 'price';
      else if (sum(cargo.stock) >= r.capacity) reason = 'route';
      const space = n(buyer.village.capacity - sum(buyer.village.stock) - incoming(s, buyer.id) - sum(cargo.stock));
      if (!reason && space <= 0) reason = 'space';
      // Round the affordable quantity, then verify the rounded payment before moving stock.
      const routeLeft = n(r.capacity - sum(cargo.stock));
      const moneyLimit = Math.min(buyer.cash, n(MAX_QUANTITY - seller.cash));
      const affordable = n(Math.min(MAX_QUANTITY, moneyLimit / price));
      const limit = Math.min(excess, routeLeft, space, affordable);
      let amount = Math.min(need, limit);
      if (n(amount * price) > moneyLimit) amount = n(Math.max(0, amount - 1e-9));
      const paid = n(amount * price);
      if (!reason && (amount <= 0 || paid <= 0 || paid > moneyLimit)) reason = 'money';
      if (reason) { fail(buyer, g, reason); continue; }
      if (amount < need) fail(buyer, g, limit === affordable ? 'money' :
        limit === space ? 'space' : limit === routeLeft ? 'route' : 'reserve');
      seller.village.stock[g] = add(seller.village.stock[g], -amount);
      seller.cash = add(seller.cash, paid); buyer.cash = add(buyer.cash, -paid);
      cargo.stock[g] = amount; cargo.prices[g] = price; cargo.paid = add(cargo.paid, paid);
      const sr = report.towns[seller.id]!, br = report.towns[buyer.id]!;
      sr.dispatch[g] = add(sr.dispatch[g], amount);
      sr.cash.sales = add(sr.cash.sales, paid); br.cash.purchases = add(br.cash.purchases, paid);
    }
    if (sum(cargo.stock) > 0) { s.cargo.push(cargo); report.dispatches.push(structuredClone(cargo)); }
  }
  for (const t of sorted(s.towns)) {
    const tr = report.towns[t.id]!;
    tr.closing = { ...t.village.stock }; tr.cash.closing = t.cash;
    for (const g of goods) if (deficit(s, t, g) > 0) {
      tr.failed[g] = !t.village.population ? 'extinct' : !trade ? 'disabled' :
        !s.routes.some(r => r.a === t.id || r.b === t.id) ? 'no-route' : failures.get(key(t, g)) ?? 'no-seller';
    }
  }
  validateRegion(s);
  return { state: s, report };
}
