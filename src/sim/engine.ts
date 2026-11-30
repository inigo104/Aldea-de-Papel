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
}
export const emptyStock = (): Stock => ({ grain: 0, bread: 0, wood: 0, iron: 0, tools: 0, salt: 0 });
const total = (stock: Partial<Stock>) => goods.reduce((sum, good) => sum + (stock[good] ?? 0), 0);

function validate(state: Village): void {
  const nonnegative = (n: number) => Number.isFinite(n) && n >= 0;
  const quantities = (stock: Partial<Stock>) =>
    Object.entries(stock).every(([key, n]) => goods.includes(key as Good) && nonnegative(n));
  if (!Number.isSafeInteger(state.tick) || state.tick < 0 ||
      !Number.isSafeInteger(state.population) || state.population < 0 ||
      !nonnegative(state.capacity) || !quantities(state.stock) ||
      !goods.every(g => nonnegative(state.stock[g])) ||
      total(state.stock) > state.capacity + 1e-9 || !quantities(state.demandPerPerson) ||
      new Set(state.buildings.map(b => b.id)).size !== state.buildings.length ||
      state.buildings.some(b => !b.id || !Number.isFinite(b.priority) ||
        !Number.isSafeInteger(b.jobs) || b.jobs < 0 || !quantities(b.inputs) ||
        !quantities(b.outputs) || total(b.outputs) <= 0)) {
    throw new Error('Estado de aldea inválido');
  }
}

/** One whole recipe batch per worker per tick. No mutation, DOM or clock. */
export function advance(state: Village): { state: Village; report: Report } {
  validate(state);
  const next = structuredClone(state);
  next.tick++;
  const report: Report = {
    opening: { ...state.stock }, produced: emptyStock(), inputs: emptyStock(),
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
      if (goods.some(g => next.stock[g] + Number.EPSILON * 8 *
          Math.max(1, next.stock[g], building.inputs[g] ?? 0) < (building.inputs[g] ?? 0))) {
        result.stopped = 'inputs';
        break;
      }
      if (total(next.stock) - total(building.inputs) + total(building.outputs) > next.capacity + 1e-9) {
        result.stopped = 'capacity';
        break;
      }
      for (const good of goods) {
        const input = building.inputs[good] ?? 0;
        const output = building.outputs[good] ?? 0;
        next.stock[good] = Math.max(0, next.stock[good] - input) + output;
        report.inputs[good] += input;
        report.produced[good] += output;
      }
      result.batches++;
    }
    report.production.push(result);
  }
  for (const good of goods) {
    const demand = state.population * (state.demandPerPerson[good] ?? 0);
    const consumed = Math.min(next.stock[good], demand);
    next.stock[good] -= consumed;
    report.consumed[good] = consumed;
    if (demand > 0) report.coverage[good] = consumed / demand;
    // Missing coverage means no demand, not full satisfaction.
  }
  report.closing = { ...next.stock };
  return { state: next, report };
}
