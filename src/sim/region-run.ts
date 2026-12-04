import { advanceRegion, getRelationBonuses, RELATION_LABELS } from './region.js';
import { createRegion } from './region-scenario.js';
import { normalize } from './population.js';
import { emptyStock, goods } from './engine.js';

const args = process.argv.slice(2);
const ticks = Number(args.find(a => a !== '--no-trade') ?? 1000);
if (!Number.isSafeInteger(ticks) || ticks < 0 || ticks > 10000 || args.filter(a => a !== '--no-trade').length > 1 ||
    args.filter(a => a === '--no-trade').length > 1) {
  console.error('Uso: npm run region -- [ticks enteros de 0 a 10000] [--no-trade]');
  process.exit(1);
}
const trade = !args.includes('--no-trade');
let state = createRegion();
const window = Math.min(ticks, 250);
const net: Record<string, number> = Object.fromEntries(state.towns.map(t => [t.id, 0]));
const consumption = { bread: 0, salt: 0, tools: 0 };
const projectNames = { housing: 'vivienda', 'food-capacity': 'alimento', storage: 'almacén' };
const totals = Object.fromEntries(state.towns.map(t => [t.id,
  { consumed: emptyStock(), demand: emptyStock(), sales: 0, purchases: 0,
    finalBread: 0, finalBreadDemand: 0, hunger: 0, spent: emptyStock(), projects: [] as string[], firstGrowth: null as number | null }]));
for (let tick = 0; tick < ticks; tick++) {
  const result = advanceRegion(state, { trade });
  for (const t of state.towns) {
    const r = result.report.towns[t.id]!;
    const stats = totals[t.id]!;
    for (const a of r.autonomy?.actions ?? []) if (a.cost && a.kind in projectNames)
      stats.projects.push(`${result.state.tick}: ${projectNames[a.kind as keyof typeof projectNames]}`);
    if (stats.firstGrowth === null && r.local.demography.reason === 'growth') stats.firstGrowth = result.state.tick;
    if (r.local.demography.reason === 'hunger' || r.local.demography.reason === 'emigration') stats.hunger++;
    for (const g of goods)
      stats.spent[g] = normalize(stats.spent[g] + (r.autonomy?.spent[g] ?? 0));
    for (const g of ['bread', 'salt', 'tools'] as const) consumption[g] = normalize(consumption[g] + r.local.consumed[g]);
    for (const g of ['bread', 'salt', 'tools'] as const) {
      stats.consumed[g] = normalize(stats.consumed[g] + r.local.consumed[g]);
      stats.demand[g] = normalize(stats.demand[g] + t.village.population * (t.village.demandPerPerson[g] ?? 0));
    }
    if (tick >= ticks - window) {
      net[t.id] = normalize(net[t.id]! + r.cash.sales - r.cash.purchases);
      stats.sales = normalize(stats.sales + r.cash.sales);
      stats.purchases = normalize(stats.purchases + r.cash.purchases);
      stats.finalBread = normalize(stats.finalBread + r.local.produced.bread);
      stats.finalBreadDemand = normalize(stats.finalBreadDemand + t.village.population * (t.village.demandPerPerson.bread ?? 0));
    }
  }
  state = result.state;
}
console.log(`Región tras ${ticks} ticks · comercio ${trade ? 'activo' : 'inactivo'} · moneda total ${normalize(state.towns.reduce((a, t) => a + t.cash, 0))}`);
console.table(state.towns.map(t => ({ pueblo: t.name, población: t.village.population, tesorería: t.cash,
  [`saldo últimos ${window} ticks`]: net[t.id], pan: t.village.stock.bread, sal: t.village.stock.salt,
  herramientas: t.village.stock.tools, cargas: state.cargo.filter(c => c.to === t.id).length })));
console.log(`Compras y ventas: últimos ${window} ticks. Cobertura: consumo/demanda de toda la partida.`);
console.table(state.towns.map(t => ({ pueblo: t.name,
  compras: totals[t.id]!.purchases, ventas: totals[t.id]!.sales,
  ...Object.fromEntries((['bread', 'salt', 'tools'] as const).map(g => [g,
    totals[t.id]!.demand[g] > 0 ? `${(100 * totals[t.id]!.consumed[g] / totals[t.id]!.demand[g]).toFixed(1)}%` : 'n/a'])),
})));
console.log('Consumo regional acumulado:', consumption);
console.log(`Producción propia de pan frente a demanda: últimos ${window} ticks. El comercio completa la parte opcional.`);
console.table(state.towns.map(t => ({ pueblo: t.name, panProducido: totals[t.id]!.finalBread,
  panDemandado: totals[t.id]!.finalBreadDemand, turnosConHambre: totals[t.id]!.hunger,
  almacén: Object.values(t.village.stock).reduce((a, x) => normalize(a + x), 0), capacidad: t.village.capacity,
  ampliaciones: t.autonomy?.expansions ?? 0, maderaInvertida: totals[t.id]!.spent.wood,
  herramientasInvertidas: totals[t.id]!.spent.tools })));
console.table(state.towns.filter(t => t.id !== 'valley').map(t => ({ pueblo: t.name,
  proyectos: totals[t.id]!.projects.join(' · ') || 'ninguno', primerCrecimiento: totals[t.id]!.firstGrowth ?? 'ninguno' })));
console.log(`Cargas en tránsito: ${state.cargo.length}. Llegadas previstas: ${[...new Set(state.cargo.map(c => c.eta))].join(', ') || 'ninguna'}.`);

console.log('Relación y oportunidades opcionales con Valle Verde (caudal extra máximo +4; descuento máximo 10 %):');
console.table(state.towns.filter(t => t.id !== 'valley').map(t => {
  const bonuses = getRelationBonuses(state, t.id);
  return { socio: t.name, relación: t.relation ? RELATION_LABELS[t.relation.tier] : 'Neutral',
    afinidad: t.relation?.score ?? 50, descuento: `${bonuses.discount * 100} %`,
    caudalExtra: bonuses.routeCapacityExtra, poblaciónAdicional: bonuses.growthPopulation,
    esperaHasta: t.relation?.cooldownUntilTick ?? 0, acuerdoHasta: t.relation?.agreementUntilTick ?? 0 };
}));
