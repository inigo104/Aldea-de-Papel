import { goods, type Building } from '../sim/engine.js';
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
export type Tool = Exclude<Construction, 'house'> | 'residential' | 'clear' | 'demolish';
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

/** Demolition never refunds materials; incoming cargo keeps its reserved space. */
export function demolish(state: Region, plots: Plot[], index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= plots.length)
    throw new Error('Solar inválido para demoler.');
  const removed = plots[index]!;
  if (removed === 'empty' || removed === 'residential')
    throw new Error('Este solar no tiene edificio. Usa «Retirar reserva» para una reserva residencial.');
  const next = structuredClone(state), v = next.towns.find(t => t.id === 'valley')!.village;
  if (removed === 'warehouse') {
    const units = (n: number) => Math.round(n * 1e9);
    const currentStock = goods.reduce((sum, g) => sum + units(v.stock[g]), 0);
    const reservedIncoming = next.cargo.filter(c => c.to === 'valley')
      .reduce((sum, c) => sum + goods.reduce((a, g) => a + units(c.stock[g]), 0), 0);
    const nextCapacity = units(normalize(v.capacity - 100));
    if (nextCapacity < 0 || nextCapacity < currentStock + reservedIncoming)
      throw new Error(`No puedes demoler: capacidad resultante ${nextCapacity / 1e9}, stock actual ${currentStock / 1e9} y espacio reservado para cargas en tránsito ${reservedIncoming / 1e9}.`);
    v.capacity = nextCapacity / 1e9;
  } else if (removed === 'house') {
    const housing = v.housing - 4;
    if (housing < v.population)
      throw new Error(`No puedes demoler: hay ${v.population} habitantes actuales y quedarían ${housing} plazas de vivienda.`);
    v.housing = housing;
  } else {
    const id = `${removed}@${index}`;
    if (!v.buildings.some(b => b.id === id))
      throw new Error('Este es un edificio base: puedes detenerlo poniendo sus puestos a 0 en Trabajo y prioridades.');
    v.buildings = v.buildings.filter(b => b.id !== id);
  }
  validateRegion(next);
  const nextPlots = [...plots]; nextPlots[index] = 'empty';
  return { state: next, plots: nextPlots, removed };
}

export function canDemolishPlot(state: Region, plots: Plot[], index: number): boolean {
  try { demolish(state, plots, index); return true; } catch { return false; }
}
