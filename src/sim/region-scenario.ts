import { emptyStock, type Building } from './engine.js';
import { createVillage } from './scenario.js';
import { createPartnerRelation, createNeighborAutonomy, type Region, type Town } from './region.js';

/** Neighbors can bake their full diet. Optional imports sustain the circular trade. */
export function createRegion(): Region {
  const town = (id: string, name: string, specialty: Building[], valley = false): Town => ({
    id, name, cash: 100, autonomous: !valley,
    village: { ...createVillage(),
      stock: { grain: valley ? 12 : 4, bread: valley ? 36 : 24, wood: 1, iron: 1, salt: 2.4, tools: 1.2 },
      buildings: [
        { id: 'farm', priority: 5, jobs: valley ? 4 : 2, inputs: {}, outputs: { grain: 2 } },
        { id: 'bakery', priority: 4, jobs: 4, inputs: { grain: valley ? 2 : 1 }, outputs: { bread: valley ? 6 : 3 } },
        ...specialty,
      ],
    },
    policy: { target: { grain: valley ? 12 : 4, bread: valley ? 36 : 24, wood: valley ? 1 : 5, iron: 1, salt: 2.4, tools: 1.2 },
      reserve: { ...emptyStock(), salt: 1, tools: 0.5, grain: valley ? 12 : 4, wood: 1, iron: 1 },
      breadReserveTicks: 2, minSell: { grain: 1e6, bread: valley ? 0 : 1e6, wood: id === 'peak' ? 0 : 1e6, iron: 1e6,
        salt: id === 'port' ? 0 : 1e6, tools: id === 'peak' ? 0 : 1e6 },
      maxBuy: { grain: 100, bread: 2, wood: 100, iron: 100, salt: 50, tools: 100 } },
  });
  const region: Region = {
    tick: 0,
    pricing: { base: { grain: 1, bread: 1, wood: 1, iron: 1, salt: 25, tools: 50 }, epsilon: 1e-9, min: 0.5, max: 2 },
    towns: [town('valley', 'Valle Verde', [], true), town('port', 'Puerto Blanco', [
      // Two specialists retain a small surplus even at the regional housing limit (52 people).
      { id: 'saltworks', priority: 3, jobs: 2, inputs: {}, outputs: { salt: 0.6 } },
    ]), town('peak', 'Pico Gris', [
      { id: 'mine', priority: 3, jobs: 2, inputs: {}, outputs: { iron: 0.12 } },
      { id: 'woodcutter', priority: 2, jobs: 2, inputs: {}, outputs: { wood: 0.24 } },
      { id: 'smith', priority: 1, jobs: 2, inputs: { iron: 0.12, wood: 0.12 }, outputs: { tools: 0.3 } },
    ])],
    routes: [{ id: 'coast', a: 'valley', b: 'port', capacity: 10, delay: 1 },
      { id: 'mountain', a: 'valley', b: 'peak', capacity: 10, delay: 1 },
      { id: 'pass', a: 'port', b: 'peak', capacity: 10, delay: 1 }],
    cargo: [],
  };
  for (const t of region.towns) if (t.autonomous) {
    t.autonomy = createNeighborAutonomy(t.village); t.relation = createPartnerRelation();
  }
  return region;
}
