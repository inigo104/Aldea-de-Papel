import { emptyStock, type Village } from './engine.js';

/** Experimental local scenario; no trade yet. */
export function createVillage(): Village {
  return {
    tick: 0, population: 12, capacity: 200, housing: 12,
    demography: { window: 5, growthTicks: 10, hungerTicks: 5, history: [], growthStreak: 0, hungerStreak: 0 },
    stock: { ...emptyStock(), grain: 12, bread: 36, wood: 8, tools: 12, salt: 12 },
    demandPerPerson: { bread: 1, salt: 0.02, tools: 0.01 },
    buildings: [
      { id: 'farm', priority: 3, jobs: 4, inputs: {}, outputs: { grain: 2 } },
      { id: 'bakery', priority: 2, jobs: 4, inputs: { grain: 2 }, outputs: { bread: 3 } },
      { id: 'woodcutter', priority: 1, jobs: 0, inputs: {}, outputs: { wood: 1 } },
    ],
  };
}
