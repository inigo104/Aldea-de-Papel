import { evaluatePopulation, MAX_QUANTITY, normalize, validDemography, type Demography, type PopulationReport } from './population.js';

export const goods = ['grain', 'bread', 'wood', 'iron', 'tools', 'salt'] as const;
export type Good = typeof goods[number];
export type Stock = Record<Good, number>;
export interface Building {
  id: string;
  priority: number;
  jobs: number;
  inputs: Partial<Stock>;
  outputs: Partial<Stock>;
}
export interface Village {
  tick: number;
  population: number;
  capacity: number;
  housing: number;
  demography: Demography;
  stock: Stock;
  buildings: Building[];
  demandPerPerson: Partial<Stock>;
}
export interface Production {
  id: string;
  workers: number;
  batches: number;
  stopped: 'workers' | 'inputs' | 'capacity' | null;
}
export interface Report {
  opening: Stock;
  produced: Stock;
  inputs: Stock;
  consumed: Stock;
  closing: Stock;
  coverage: Partial<Stock>;
  production: Production[];
  demography: PopulationReport;
}
export const emptyStock = (): Stock => ({ grain: 0, bread: 0, wood: 0, iron: 0, tools: 0, salt: 0 });
const total = (stock: Partial<Stock>) => normalize(goods.reduce((sum, good) => sum + normalize(stock[good] ?? 0), 0));

export function validateVillage(state: Village, reservedSpace = 0): void {
  const nonnegative = (n: number) => Number.isFinite(n) && n >= 0 && n <= MAX_QUANTITY;
  const quantities = (stock: Partial<Stock>) =>
    Object.entries(stock).every(([key, n]) => goods.includes(key as Good) && nonnegative(n));
  if (!Number.isSafeInteger(state.tick) || state.tick < 0 ||
      !Number.isSafeInteger(state.population) || state.population < 0 ||
      !validDemography(state, state.tick) || !nonnegative(reservedSpace) || !nonnegative(state.capacity) || !quantities(state.stock) ||
      !goods.every(g => nonnegative(state.stock[g])) ||
      normalize(total(state.stock) + normalize(reservedSpace)) > normalize(state.capacity) || !quantities(state.demandPerPerson) ||
      goods.some(g => !nonnegative(Math.max(state.population, state.housing) *
        (state.demandPerPerson[g] ?? 0))) ||
      new Set(state.buildings.map(b => b.id)).size !== state.buildings.length ||
      state.buildings.some(b => !b.id || !Number.isFinite(b.priority) ||
        !Number.isSafeInteger(b.jobs) || b.jobs < 0 || !quantities(b.inputs) ||
        !quantities(b.outputs) || total(b.outputs) <= 0) ||
      goods.some(g => (['inputs', 'outputs'] as const).some(flow =>
        state.buildings.reduce((sum, b) => sum + Math.min(b.jobs, Math.max(state.population, state.housing)) *
          normalize(b[flow][g] ?? 0), 0) > MAX_QUANTITY))) {
    throw new Error('Estado de aldea inválido');
  }
}

/** One whole recipe batch per worker per tick. No mutation, DOM or clock. */
export function advance(state: Village, reservedSpace = 0): { state: Village; report: Report } {
  validateVillage(state, reservedSpace);
  const next = structuredClone(state);
  next.tick++;
  next.capacity = normalize(next.capacity);
  for (const good of goods) next.stock[good] = normalize(next.stock[good]);
  const report: Omit<Report, 'demography'> = {
    opening: { ...next.stock }, produced: emptyStock(), inputs: emptyStock(),
    consumed: emptyStock(), closing: emptyStock(), coverage: {}, production: [],
  };
  let available = state.population;
  // Priority controls both assignment and production order. IDs break ties.
  const buildings = [...next.buildings].sort((a, b) =>
    b.priority - a.priority || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const building of buildings) {
    const workers = Math.min(available, building.jobs);
    available -= workers; // Idle assigned workers do not move to another sector.
    const result: Production = {
      id: building.id, workers, batches: 0,
      stopped: workers < building.jobs ? 'workers' : null,
    };
    for (let batch = 0; batch < workers; batch++) {
      if (goods.some(g => next.stock[g] < normalize(building.inputs[g] ?? 0))) {
        result.stopped = 'inputs';
        break;
      }
      const candidate = emptyStock();
      for (const good of goods) candidate[good] = normalize(next.stock[good] -
        normalize(building.inputs[good] ?? 0) + normalize(building.outputs[good] ?? 0));
      if (normalize(total(candidate) + normalize(reservedSpace)) > next.capacity) {
        result.stopped = 'capacity';
        break;
      }
      for (const good of goods) {
        const input = normalize(building.inputs[good] ?? 0);
        const output = normalize(building.outputs[good] ?? 0);
        next.stock[good] = candidate[good];
        report.inputs[good] = normalize(report.inputs[good] + input);
        report.produced[good] = normalize(report.produced[good] + output);
      }
      result.batches++;
    }
    report.production.push(result);
  }
  const demands = emptyStock();
  for (const good of goods) {
    const demand = normalize(state.population * (state.demandPerPerson[good] ?? 0));
    demands[good] = demand;
    const consumed = Math.min(next.stock[good], demand);
    next.stock[good] = normalize(next.stock[good] - consumed);
    report.consumed[good] = consumed;
    if (demand > 0) report.coverage[good] = normalize(consumed / demand);
    // Missing coverage means no demand, not full satisfaction.
  }
  const demography = evaluatePopulation(next, {
    consumed: { bread: report.consumed.bread, salt: report.consumed.salt, tools: report.consumed.tools },
    demand: { bread: demands.bread, salt: demands.salt, tools: demands.tools },
  });
  report.closing = { ...next.stock };
  return { state: next, report: { ...report, demography } };
}
