import type { Building } from '../sim/engine.js';
import { normalize } from '../sim/population.js';
import { validateRegion, type Region } from '../sim/region.js';

export const construction = {
  woodcutter: { name: 'Aserradero', wood: 0, tools: 0.5, effect: '2 puestos · hasta 2 de madera por turno' },
  farm: { name: 'Granja', wood: 6, tools: 0.4, effect: '2 puestos · hasta 4 de grano por turno' },
  bakery: { name: 'Panadería', wood: 6, tools: 0.4, effect: '2 puestos · 4 de grano → 12 de pan por turno' },
  warehouse: { name: 'Almacén', wood: 8, tools: 0.4, effect: '+100 de capacidad compartida' },
  house: { name: 'Vivienda', wood: 4, tools: 0.2, effect: '+4 plazas · llegada gradual de habitantes' },
} as const;
export type Construction = keyof typeof construction;
export type Plot = Construction | 'empty' | 'residential';
export type Tool = Exclude<Construction, 'house'> | 'residential' | 'clear';
export const initialPlots = (): Plot[] => Array.from({ length: 20 }, (_, i) =>
  ({ 6: 'house', 7: 'house', 8: 'house', 11: 'farm', 12: 'bakery', 13: 'warehouse' } as Record<number, Plot>)[i] ?? 'empty');

/** Material costs are paid between turns; no population or currency is created. */
export function construct(state: Region, plots: Plot[], index: number, kind: Construction) {
  if (!Number.isInteger(index) || index < 0 || index >= plots.length ||
      !Object.hasOwn(construction, kind) ||
      plots[index] !== (kind === 'house' ? 'residential' : 'empty'))
    throw new Error('Elige un solar disponible para esta construcción.');
  const next = structuredClone(state), town = next.towns.find(t => t.id === 'valley')!;
  const v = town.village, cost = construction[kind];
  if (v.stock.wood < cost.wood || v.stock.tools < cost.tools)
    throw new Error(`Faltan materiales: ${cost.name} necesita ${cost.wood} de madera y ${cost.tools} de herramientas.`);
  v.stock.wood = normalize(v.stock.wood - cost.wood);
  v.stock.tools = normalize(v.stock.tools - cost.tools);
  if (kind === 'house') v.housing += 4;
  else if (kind === 'warehouse') v.capacity += 100;
  else {
    const recipes: Record<'farm' | 'bakery' | 'woodcutter', Omit<Building, 'id'>> = {
      farm: { priority: 5, jobs: 2, inputs: {}, outputs: { grain: 2 } },
      bakery: { priority: 4, jobs: 2, inputs: { grain: 2 }, outputs: { bread: 6 } },
      woodcutter: { priority: 1, jobs: 2, inputs: {}, outputs: { wood: 1 } },
    };
    v.buildings.push({ id: `${kind}@${index}`, ...recipes[kind] });
  }
  validateRegion(next);
  const nextPlots = [...plots]; nextPlots[index] = kind;
  return { state: next, plots: nextPlots };
}
