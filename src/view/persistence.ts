import { goods } from '../sim/engine.js';
import { normalize } from '../sim/population.js';
import { createRegion, validateRegion, type Region, type RegionReport, type FriendlyActionResult } from '../sim/region.js';
import type { HistoryEntry, Scenario } from './game.js';
import { initialMilestones, type MilestoneRecords } from './milestones.js';
import { construction, initialPlots, type Plot } from './settlement.js';

export const SAVE_KEY = 'aldea-de-papel:save:v1';
export interface Snapshot {
  version: 1;
  scenario: Scenario;
  state: Region;
  report: RegionReport | null;
  plots: Plot[];
  speed: 1 | 2 | 4;
  streak: number;
  won: boolean;
  failed: boolean;
  log: string[];
  history: HistoryEntry[];
  pausedJobs: [string, number][];
  milestones: MilestoneRecords;
  lastFriendlyAction: FriendlyActionResult | null;
}

type Check = (value: unknown, path: string) => void;
const invalid = (path: string): never => { throw new Error(`Guardado inválido: revisa ${path}. La partida actual se conserva.`); };
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const qty = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e6 && normalize(value) === value;
const test = (predicate: (value: any) => boolean): Check => (value, path) => { if (!predicate(value)) invalid(path); };
const count = test(integer), quantity = test(qty), text = test(v => typeof v === 'string'), bool = test(v => typeof v === 'boolean');
const oneOf = (...values: unknown[]): Check => test(v => values.includes(v));
const optional = (check: Check): Check => (v, p) => { if (v !== undefined) check(v, p); };
const nullable = (check: Check): Check => (v, p) => { if (v !== null) check(v, p); };
const list = (check: Check, max = 10000): Check => (v, p) => {
  if (!Array.isArray(v) || v.length > max) invalid(p);
  (v as unknown[]).forEach((item, i) => check(item, `${p}[${i}]`));
};
const object = (fields: Record<string, Check>): Check => (v, p) => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some(k => !Object.hasOwn(fields, k))) invalid(p);
  for (const [k, check] of Object.entries(fields)) check((v as Record<string, unknown>)[k], `${p}.${k}`);
};
const dictionary = (check: Check): Check => (v, p) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) invalid(p);
  for (const [k, item] of Object.entries(v as object)) check(item, `${p}.${k}`);
};
const stock = object(Object.fromEntries(goods.map(g => [g, quantity])));
const partialStock = object(Object.fromEntries(goods.map(g => [g, optional(quantity)])));
const coverage = object(Object.fromEntries(goods.map(g => [g, optional(test(v => qty(v) && v <= 1))])));
const tier = oneOf('cool', 'neutral', 'cordial', 'allied');
const relation = object({ score: test(v => qty(v) && v <= 100), tier,
  tradeWindow: list(object({ tick: count, volume: quantity, value: quantity }), 10),
  cooldownUntilTick: count, agreementUntilTick: count, recentGifts: list(count, 2) });
const region = object({ tick: count, pricing: object({ base: stock, epsilon: quantity, min: quantity, max: quantity }),
  routes: list(object({ id: text, a: text, b: text, capacity: quantity, delay: count })),
  cargo: list((v, p) => cargo(v, p)),
  towns: list(object({ id: text, name: text, cash: quantity, autonomous: optional(bool), relation: optional(relation),
    autonomy: optional(object({ jobLimits: dictionary(count), expansions: count, landLimit: count, housingLimit: count,
      capacityLimit: quantity, cooldownTicks: count, lastExpansionTick: nullable(count) })),
    policy: object({ target: stock, reserve: stock, breadReserveTicks: quantity, maxBuy: stock, minSell: stock }),
    village: object({ tick: count, population: count, housing: count, capacity: quantity, stock, demandPerPerson: partialStock,
      buildings: list(object({ id: text, jobs: count, priority: test(v => typeof v === 'number' && Number.isFinite(v)), inputs: partialStock, outputs: partialStock }), 100),
      demography: object({ window: count, growthTicks: count, hungerTicks: count, growthStreak: count, hungerStreak: count,
        history: list(object({ consumed: object({ bread: quantity, salt: quantity, tools: quantity }), demand: object({ bread: quantity, salt: quantity, tools: quantity }) })) }) }) }), 3) });
const relationReport = object({ label: text, before: relation, after: relation, delta: test(v => typeof v === 'number' && qty(Math.abs(v))),
  causes: list(text, 100), bonuses: object({ discount: test(v => qty(v) && v <= 1), routeCapacityExtra: quantity, growthPopulation: count, descriptions: list(text, 100) }) });
const cargo = object({ id: text, route: text, from: text, to: text, sentAt: count, eta: count,
  stock, prices: stock, paid: quantity, kind: optional(oneOf('gift')), capacityAtDispatch: optional(quantity) });
const population = object({ population: count, freeHousing: count, growthStreak: count, hungerStreak: count });
const demography = object({ coverage, samples: count, window: count, housing: count, before: population, after: population,
  reason: oneOf('extinct', 'warming-up', 'hunger', 'emigration', 'needs', 'housing', 'growing', 'growth'),
  unmetNeeds: list(oneOf('bread', 'salt', 'tools'), 3) });
const townReport = object({ opening: stock, arrivals: stock, dispatch: stock, closing: stock,
  cash: object({ opening: quantity, sales: quantity, purchases: quantity, closing: quantity }),
  failed: object(Object.fromEntries(goods.map(g => [g, optional(oneOf('disabled', 'no-route', 'no-seller', 'reserve', 'price', 'money', 'route', 'space', 'extinct'))]))),
  local: object({ opening: stock, produced: stock, inputs: stock, consumed: stock, closing: stock, coverage, demography,
    production: list(object({ id: text, workers: count, batches: count, stopped: oneOf(null, 'workers', 'inputs', 'capacity') }), 100) }),
  autonomy: optional(object({ actions: list(object({ kind: oneOf('food', 'reserve', 'throttle', 'resume', 'housing', 'food-capacity', 'storage', 'steady'),
    message: text, reason: text, building: optional(text), before: optional(count), after: optional(count), cost: optional(partialStock) }), 100), blocked: optional(text), spent: stock })),
  relation: optional(relationReport) });
const report = object({ tick: count, quotes: dictionary(stock), towns: dictionary(townReport), arrivals: list(cargo), dispatches: list(cargo) });
const friendly = object({ kind: oneOf('gift', 'agreement'), partnerId: oneOf('port', 'peak'), tick: count,
  cost: object({ stock, cash: quantity }), cooldownUntilTick: count, agreementUntilTick: count, relation: relationReport, cargo: optional(cargo), message: text });
const historyEntry = object({ tick: count, valleyPopulation: count, valleyBread: quantity, valleyCash: quantity,
  valleyCargoCount: count, valleyBreadCoverage: test(v => qty(v) && v <= 1), supplied: bool });
const snapshot = object({ version: oneOf(1), scenario: oneOf('scarcity', 'balance', 'hunger', 'blockade'),
  state: region, report: nullable(report), plots: list(oneOf('empty', 'residential', ...Object.keys(construction)), 20),
  speed: oneOf(1, 2, 4), streak: count, won: bool, failed: bool, log: list(text, 24), history: list(historyEntry, 12),
  pausedJobs: list((v, p) => { if (!Array.isArray(v) || v.length !== 2) invalid(p); text((v as unknown[])[0], p); count((v as unknown[])[1], p); }, 20),
  milestones: object(Object.fromEntries(Object.keys(initialMilestones()).map(id => [id, nullable(count)]))),
  lastFriendlyAction: nullable(friendly) });

/** Parse and validate everything before Game commits a single field. No live objects are touched. */
export function parseSnapshot(raw: string): Snapshot {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('JSON de partida malformado. La partida actual se conserva.'); }
  if (parsed && typeof parsed === 'object' && 'version' in parsed && parsed.version !== 1)
    throw new Error('Versión de guardado no compatible. Se requiere la versión 1. La partida actual se conserva.');
  snapshot(parsed, 'el archivo');
  const s = parsed as Snapshot;
  try { validateRegion(s.state); } catch { invalid('el estado de la región (monedas, inventario, población, rutas o relaciones)'); }
  const state = s.state;
  const canonical = createRegion();
  const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const totalCashUnits = state.towns.reduce((sum, t) => sum + Math.round(t.cash * 1e9), 0);
  if (totalCashUnits !== 300e9) invalid('la conservación de las 300 monedas regionales');
  if (!sameJson(state.pricing, canonical.pricing) || !sameJson(state.routes, canonical.routes)) invalid('precios o rutas de la región');
  if (state.towns.length !== 3 || !['valley', 'port', 'peak'].every(id => state.towns.some(t => t.id === id))) invalid('los pueblos');
  if (state.towns.some(t => t.id !== 'valley' && (!t.relation || !t.autonomy))) invalid('la autonomía y relación de los socios');
  const workshopRecipes: Record<'farm' | 'bakery' | 'woodcutter', { inputs: Partial<Record<string, number>>; outputs: Partial<Record<string, number>> }> = {
    farm: { inputs: {}, outputs: { grain: 2 } },
    bakery: { inputs: { grain: 2 }, outputs: { bread: 6 } },
    woodcutter: { inputs: {}, outputs: { wood: 1 } },
  };
  for (const t of state.towns) {
    const ref = canonical.towns.find(r => r.id === t.id)!;
    if (!sameJson(t.village.demandPerPerson, ref.village.demandPerPerson) ||
        t.village.demography.window !== ref.village.demography.window ||
        t.village.demography.growthTicks !== ref.village.demography.growthTicks ||
        t.village.demography.hungerTicks !== ref.village.demography.hungerTicks) invalid('las reglas demográficas de los pueblos');
    if (t.id !== 'valley') {
      if (t.village.buildings.length !== ref.village.buildings.length ||
          t.village.buildings.some((b, i) => b.id !== ref.village.buildings[i]!.id ||
            !sameJson(b.inputs, ref.village.buildings[i]!.inputs) ||
            !sameJson(b.outputs, ref.village.buildings[i]!.outputs))) invalid('las recetas de los socios');
    }
  }
  const valley = state.towns.find(t => t.id === 'valley')!.village;
  // The view needs these base recipes and IDs, even when their jobs are set to zero.
  const initial = initialPlots();
  if (s.plots.length !== initial.length || s.plots[11] !== 'farm' || s.plots[12] !== 'bakery') invalid('los solares base');
  const workshopIds = new Set(s.plots.flatMap((p, i) => ['farm', 'bakery', 'woodcutter'].includes(p) && i !== 11 && i !== 12 ? [`${p}@${i}`] : []));
  if (valley.buildings.length !== workshopIds.size + 2 || !['farm', 'bakery'].every(id => valley.buildings.some(b => b.id === id)) ||
    valley.buildings.some(b => !['farm', 'bakery'].includes(b.id) && !workshopIds.has(b.id)) ||
    valley.buildings.some(b => {
      const kind = b.id.split('@')[0]! as 'farm' | 'bakery' | 'woodcutter';
      const expected = workshopRecipes[kind];
      return !expected || !sameJson(b.inputs, expected.inputs) || !sameJson(b.outputs, expected.outputs);
    }) ||
    valley.buildings.some(b => b.jobs > (b.id.includes('@') ? 2 : 12) || !integer(b.priority) || b.priority > 10) ||
    valley.housing !== s.plots.filter(p => p === 'house').length * 4 ||
    valley.capacity !== s.plots.filter(p => p === 'warehouse').length * 100 + 100) invalid('la correspondencia entre solares, recetas y edificios');
  const paused = new Set<string>();
  for (const [id, jobs] of s.pausedJobs) {
    if (paused.has(id) || !workshopIds.has(id) || jobs < 1 || jobs > 2 || valley.buildings.find(b => b.id === id)?.jobs !== 0) invalid('los talleres pausados');
    paused.add(id);
  }
  if (s.streak > state.tick || s.failed !== (valley.population === 0) || (s.streak >= 10 && !s.won) ||
    s.won !== (s.milestones.supply !== null)) invalid('el progreso de la partida');
  const milestoneMinTicks: Record<string, number> = { supply: 10, neighborhood: 24, city: 44, production: 1, solvency: 15 };
  for (const [id, tick] of Object.entries(s.milestones))
    if (tick !== null && (tick < (milestoneMinTicks[id] ?? 1) || tick > state.tick)) invalid('los hitos');
  if (s.history.length !== Math.min(state.tick, 12) || s.history.some((h, i) =>
    h.tick !== state.tick - s.history.length + i + 1 || h.supplied !== (h.valleyBreadCoverage >= 1 - 1e-9))) invalid('el historial');
  let trailingStreak = 0;
  let truncatedBoundary = false;
  for (let i = s.history.length - 1; i >= 0; i--) {
    const h = s.history[i]!;
    if (!h.supplied || h.valleyPopulation < 12) break;
    const beforePop = i === s.history.length - 1 && s.report
      ? s.report.towns.valley!.local.demography.before.population
      : i > 0 ? s.history[i - 1]!.valleyPopulation
      : h.tick === 1 ? 12 : undefined;
    if (beforePop === undefined) { truncatedBoundary = true; break; }
    if (beforePop < 12) break;
    trailingStreak++;
  }
  if (s.history.length === 0) {
    if (s.streak !== 0) invalid('la racha inicial');
  } else if (truncatedBoundary) {
    if (s.streak < trailingStreak) invalid('la correspondencia entre racha e historial');
  } else if (s.streak !== trailingStreak) {
    invalid('la correspondencia entre racha e historial');
  }
  if (s.report === null ? state.tick !== 0 : s.report.tick !== state.tick || state.tick === 0) invalid('el informe del último turno');
  if (s.report) {
    const r = s.report;
    if (Object.keys(r.towns).length !== 3 || Object.keys(r.quotes).length !== 3) invalid('los pueblos del informe');
    const validProductionId = (townId: string, id: string) => {
      if (townId !== 'valley') return canonical.towns.find(t => t.id === townId)!.village.buildings.some(b => b.id === id);
      if (id === 'farm' || id === 'bakery') return true;
      const m = /^(farm|bakery|woodcutter)@(\d+)$/.exec(id);
      if (!m) return false;
      const idx = Number(m[2]);
      return idx >= 0 && idx < initial.length && idx !== 11 && idx !== 12;
    };
    for (const t of state.towns) {
      const tr = r.towns[t.id], d = tr?.local.demography, history = t.village.demography.history;
      if (!tr || !r.quotes[t.id] || !d || d.samples !== history.length || d.window !== t.village.demography.window ||
          d.after.population !== t.village.population) invalid('la demografía del informe');
      if (tr!.local.production.some(p => !validProductionId(t.id, p.id)) ||
          tr!.autonomy?.actions.some(a => a.building !== undefined && !validProductionId(t.id, a.building)))
        invalid('los edificios del informe');
      for (const g of ['bread', 'salt', 'tools'] as const) {
        const scale = history.reduce((max, h) => Math.max(max, h.demand[g]), 0);
        const expected = scale === 0 ? undefined : normalize(history.reduce((n, h) => n + h.consumed[g] / scale, 0) / history.reduce((n, h) => n + h.demand[g] / scale, 0));
        if (d!.coverage[g] !== expected) invalid('la cobertura del informe');
      }
    }
  }
  if (s.lastFriendlyAction && s.lastFriendlyAction.tick > state.tick) invalid('la última acción amistosa');
  return s;
}
