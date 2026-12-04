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
export interface NeighborAutonomy {
  jobLimits: Record<string, number>;
  expansions: number;
  landLimit: number;
  housingLimit: number;
  capacityLimit: number;
  cooldownTicks: number;
  lastExpansionTick: number | null;
}
export interface NeighborDecision {
  kind: 'food' | 'reserve' | 'throttle' | 'resume' | 'housing' | 'food-capacity' | 'storage' | 'steady';
  message: string;
  reason: string;
  building?: string;
  before?: number;
  after?: number;
  cost?: Partial<Stock>;
}
export interface NeighborReport {
  actions: NeighborDecision[];
  blocked?: string;
  spent: Stock;
}
export type RelationTier = 'cool' | 'neutral' | 'cordial' | 'allied';
export interface TradeSample { tick: number; volume: number; value: number }
export interface PartnerRelation {
  score: number;
  tier: RelationTier;
  tradeWindow: TradeSample[];
  cooldownUntilTick: number;
  agreementUntilTick: number;
  recentGifts: number[];
}
export interface RelationBonuses {
  discount: number;
  routeCapacityExtra: number;
  /** Extra inhabitants already generating natural demand; never creates goods or money. */
  growthPopulation: number;
  descriptions: string[];
}
export interface RelationReport {
  label: string;
  before: PartnerRelation;
  after: PartnerRelation;
  delta: number;
  causes: string[];
  /** Terms used for this tick's dispatches, before its trade changes the score. */
  bonuses: RelationBonuses;
}
export type FriendlyActionKind = 'gift' | 'agreement';
export interface FriendlyActionResult {
  kind: FriendlyActionKind;
  partnerId: string;
  tick: number;
  cost: { stock: Stock; cash: number };
  cooldownUntilTick: number;
  agreementUntilTick: number;
  relation: RelationReport;
  cargo?: Cargo;
  message: string;
}
export const RELATION_RULES = Object.freeze({
  windowTicks: 10, significantValue: 5, significantVolume: 0.1, stableTicks: 5,
  tradeGain: 0.1, neutralDrift: 0.05, giftWindowTicks: 30, maxRecentGifts: 2,
});
export const FRIENDLY_ACTIONS = Object.freeze({
  gift: Object.freeze({ bread: 6, cash: 0, gain: 8, cooldownTicks: 10, durationTicks: 0 }),
  agreement: Object.freeze({ bread: 0, cash: 12, gain: 4, cooldownTicks: 15, durationTicks: 15 }),
});
export const RELATION_LABELS: Readonly<Record<RelationTier, string>> = Object.freeze({
  cool: 'Receloso', neutral: 'Neutral', cordial: 'Cordial', allied: 'Aliado',
});
export function relationTier(score: number): RelationTier {
  return score < 40 ? 'cool' : score < 65 ? 'neutral' : score < 85 ? 'cordial' : 'allied';
}
export function createPartnerRelation(): PartnerRelation {
  return { score: 50, tier: 'neutral', tradeWindow: [], cooldownUntilTick: 0, agreementUntilTick: 0, recentGifts: [] };
}
export interface Town {
  id: string; name: string; village: Village; cash: number; policy: Policy;
  autonomous?: boolean;
  autonomy?: NeighborAutonomy;
  relation?: PartnerRelation;
}
export interface Route { id: string; a: string; b: string; capacity: number; delay: number }
export interface Cargo {
  id: string; route: string; from: string; to: string; sentAt: number; eta: number;
  stock: Stock; prices: Stock; paid: number;
  kind?: 'gift';
  /** Frozen at dispatch: a later agreement expiry must not invalidate an owned cargo. */
  capacityAtDispatch?: number;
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
  autonomy?: NeighborReport;
  relation?: RelationReport;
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

const isPartner = (t: Town) => t.id === 'port' || t.id === 'peak';

/** Read-only terms; routes and prices themselves remain unchanged. */
export function getRelationBonuses(s: Region, partnerId: string, asOfTick = s.tick): RelationBonuses {
  const t = s.towns.find(t => t.id === partnerId && isPartner(t));
  const result: RelationBonuses = { discount: 0, routeCapacityExtra: 0, growthPopulation: 0, descriptions: [] };
  if (!t || !t.village.population || !s.towns.some(t => t.id === 'valley' && t.village.population > 0)) return result;
  const r = t.relation ?? createPartnerRelation();
  const agreement = asOfTick < r.agreementUntilTick;
  const close = r.tier === 'cordial' || r.tier === 'allied';
  const grown = t.village.population > 12 || (t.autonomy?.expansions ?? 0) > 0;
  result.discount = agreement || r.tier === 'allied' ? 0.1 : close ? 0.05 : 0;
  result.routeCapacityExtra = (close || agreement ? 2 : 0) + (grown ? 2 : 0);
  result.growthPopulation = Math.max(0, t.village.population - 12);
  if (result.discount) result.descriptions.push(`${agreement ? 'Acuerdo preferente activo' : RELATION_LABELS[r.tier]}: hasta ${result.discount * 100} % de descuento al comprar desde Valle Verde, respetando precio mínimo y límites de cotización.`);
  if (close || agreement) result.descriptions.push('Afinidad comercial: +2 unidades por tick y sentido en la ruta con Valle Verde.');
  if (grown) result.descriptions.push('Crecimiento vecino: +2 unidades por tick y sentido en la ruta con Valle Verde (bonificación total máxima +4).');
  if (result.growthPopulation) result.descriptions.push(`Población vecina: +${result.growthPopulation} habitantes generan ${n(result.growthPopulation * (t.village.demandPerPerson.bread ?? 0))} panes de demanda natural adicional por tick; producción sujeta a trabajo e insumos.`);
  return result;
}
const routeCapacity = (s: Region, r: Route, asOfTick = s.tick) => Math.min(MAX_QUANTITY, add(r.capacity,
  r.a === 'valley' ? getRelationBonuses(s, r.b, asOfTick).routeCapacityExtra :
  r.b === 'valley' ? getRelationBonuses(s, r.a, asOfTick).routeCapacityExtra : 0));

function advanceRelation(s: Region, t: Town, dispatches: Cargo[], bonuses: RelationBonuses): RelationReport {
  const r = t.relation ??= createPartnerRelation();
  const before = structuredClone(r), causes: string[] = [];
  const sample: TradeSample = { tick: s.tick, volume: 0, value: 0 };
  for (const c of dispatches) if (!c.kind &&
      ((c.from === 'valley' && c.to === t.id) || (c.to === 'valley' && c.from === t.id))) {
    sample.volume = Math.min(MAX_QUANTITY, add(sample.volume, sum(c.stock)));
    sample.value = Math.min(MAX_QUANTITY, add(sample.value, c.paid));
  }
  r.tradeWindow = [...r.tradeWindow.filter(x => x.tick > s.tick - RELATION_RULES.windowTicks), sample];
  r.recentGifts = r.recentGifts.filter(tick => tick > s.tick - RELATION_RULES.giftWindowTicks);
  const significant = (x: TradeSample) => x.value >= RELATION_RULES.significantValue && x.volume >= RELATION_RULES.significantVolume;
  if (significant(sample) && r.tradeWindow.filter(significant).length >= RELATION_RULES.stableTicks) {
    r.score = Math.min(100, add(r.score, RELATION_RULES.tradeGain));
    causes.push(r.score === before.score ? 'Comercio estable: afinidad en el máximo de 100.' :
      `Comercio estable efectivo: +${n(r.score - before.score)} (máximo ${RELATION_RULES.tradeGain} por tick; al menos ${RELATION_RULES.stableTicks} intercambios significativos en ${RELATION_RULES.windowTicks} ticks).`);
  } else if (r.tradeWindow.length === RELATION_RULES.windowTicks && !r.tradeWindow.some(significant) && r.score !== 50) {
    r.score = n(r.score + Math.sign(50 - r.score) * Math.min(RELATION_RULES.neutralDrift, Math.abs(50 - r.score)));
    causes.push(`Sin comercio significativo prolongado: retorno suave hacia Neutral (${n(r.score - before.score)}); no afecta a la subsistencia.`);
  } else causes.push(sample.value > 0 ? 'Intercambio insuficiente o aún no estable: sin variación de afinidad.' : 'Sin comercio estable: afinidad sin cambios.');
  r.tier = relationTier(r.score);
  if (before.agreementUntilTick === s.tick) causes.push('Ha vencido el acuerdo preferente: terminan sus condiciones temporales.');
  return { label: RELATION_LABELS[r.tier], before, after: structuredClone(r), delta: n(r.score - before.score), causes, bonuses };
}

/** Atomic paid gesture. Gifts use the same one-dispatch-per-direction rule as trade. */
export function performFriendlyAction(state: Region, partnerId: string, action: FriendlyActionKind): { state: Region; effect: FriendlyActionResult } {
  validateRegion(state);
  if (action !== 'gift' && action !== 'agreement') throw new Error('Acción amistosa desconocida.');
  const s = structuredClone(state);
  const valley = s.towns.find(t => t.id === 'valley');
  const partner = s.towns.find(t => t.id === partnerId && isPartner(t));
  if (!valley || !partner) throw new Error('Socio desconocido: elige Puerto Blanco o Pico Gris.');
  if (!valley.village.population || !partner.village.population) throw new Error('Asentamiento despoblado: no se puede realizar una acción amistosa.');
  const r = partner.relation ??= createPartnerRelation();
  if (s.tick < r.cooldownUntilTick) throw new Error(`Acción amistosa en espera: faltan ${r.cooldownUntilTick - s.tick} ticks.`);
  if (action === 'agreement' && s.tick < r.agreementUntilTick) throw new Error('Ya hay un acuerdo preferente activo.');
  const spec = FRIENDLY_ACTIONS[action];
  if (!Number.isSafeInteger(s.tick + spec.cooldownTicks)) throw new Error('No quedan ticks válidos para la espera amistosa.');
  const before = structuredClone(r);
  let cargo: Cargo | undefined;
  let gain: number = spec.gain;
  r.recentGifts = r.recentGifts.filter(tick => tick > s.tick - RELATION_RULES.giftWindowTicks);
  if (action === 'gift') {
    if (r.recentGifts.length >= RELATION_RULES.maxRecentGifts) throw new Error('Demasiados envíos solidarios recientes: espera a que pase la ventana de 30 ticks.');
    if (valley.village.stock.bread < spec.bread) throw new Error('Pan insuficiente: el envío solidario cuesta 6 panes reales de Valle Verde.');
    const route = s.routes.find(route => (route.a === valley.id && route.b === partner.id) || (route.b === valley.id && route.a === partner.id));
    if (!route) throw new Error('Falta una ruta para el envío solidario.');
    const capacity = routeCapacity(s, route);
    if (capacity < spec.bread || s.cargo.some(c => c.route === route.id && c.from === valley.id && c.sentAt === s.tick))
      throw new Error('Falta capacidad de ruta: el envío requiere 6 unidades y un despacho libre este tick.');
    if (n(partner.village.capacity - sum(partner.village.stock) - incoming(s, partner.id)) < spec.bread)
      throw new Error('Falta espacio en destino para reservar los 6 panes del envío.');
    cargo = { id: JSON.stringify([s.tick, route.id, valley.id]), route: route.id, from: valley.id, to: partner.id,
      sentAt: s.tick, eta: s.tick + route.delay, stock: { ...emptyStock(), bread: spec.bread }, prices: emptyStock(), paid: 0,
      kind: 'gift', capacityAtDispatch: capacity };
    valley.village.stock.bread = add(valley.village.stock.bread, -spec.bread);
    s.cargo.push(cargo);
    gain = r.recentGifts.length ? spec.gain / 2 : spec.gain;
    r.recentGifts.push(s.tick);
  } else {
    if (valley.cash < spec.cash) throw new Error('Tesorería insuficiente: el acuerdo cuesta 12 monedas de Valle Verde.');
    if (add(partner.cash, spec.cash) > MAX_QUANTITY) throw new Error('La tesorería del socio no admite el pago del acuerdo.');
    valley.cash = add(valley.cash, -spec.cash); partner.cash = add(partner.cash, spec.cash);
    r.agreementUntilTick = s.tick + spec.durationTicks;
  }
  r.cooldownUntilTick = s.tick + spec.cooldownTicks;
  r.score = Math.min(100, add(r.score, gain)); r.tier = relationTier(r.score);
  const message = action === 'gift' ? `Envío solidario: 6 panes en tránsito, llegada en tick ${cargo!.eta}; afinidad +${n(r.score - before.score)}; espera de 10 ticks. Segundo envío en 30 ticks aporta la mitad; máximo dos.` :
    `Acuerdo preferente: 12 monedas transferidas al socio; afinidad +${n(r.score - before.score)}; condiciones activas durante 15 turnos (hasta el cierre del tick ${r.agreementUntilTick}), espera de 15 ticks.`;
  const effect: FriendlyActionResult = { kind: action, partnerId, tick: s.tick,
    cost: { stock: { ...emptyStock(), bread: spec.bread }, cash: spec.cash },
    cooldownUntilTick: r.cooldownUntilTick, agreementUntilTick: r.agreementUntilTick,
    relation: { label: RELATION_LABELS[r.tier], before, after: structuredClone(r), delta: n(r.score - before.score), causes: [message], bonuses: getRelationBonuses(s, partnerId) },
    ...(cargo ? { cargo: structuredClone(cargo) } : {}), message };
  validateRegion(s);
  return { state: s, effect };
}

/** Limits persist independently of temporarily paused jobs and survive JSON saves. */
export function createNeighborAutonomy(village: Village): NeighborAutonomy {
  return { jobLimits: Object.fromEntries(village.buildings.map(b => [b.id, b.jobs])),
    expansions: 0, landLimit: 4, housingLimit: 20, capacityLimit: 400,
    cooldownTicks: 50, lastExpansionTick: null };
}

/** Small bounded policy, run after arrivals and before local production. Never orders Valle Verde. */
function decideNeighbor(s: Region, t: Town, trade: boolean): NeighborReport | undefined {
  if (t.id === 'valley' || t.autonomous === false || (!t.autonomy && t.autonomous !== true)) return;
  const a = t.autonomy ??= createNeighborAutonomy(t.village);
  const v = t.village, p = t.policy;
  const result: NeighborReport = { actions: [], spent: emptyStock() };
  const action = (decision: NeighborDecision) => result.actions.push(decision);
  const farm = v.buildings.find(b => b.id === 'farm');
  const bakery = v.buildings.find(b => b.id === 'bakery');
  if (!v.population) {
    result.blocked = 'Asentamiento despoblado: no puede trabajar ni ampliarse.';
    action({ kind: 'steady', message: 'Sin decisiones laborales.', reason: result.blocked });
    return result;
  }
  const demand = n(v.population * (v.demandPerPerson.bread ?? 0));
  const foodPlan = (population: number) => {
    const bakers = Math.ceil(n(population * (v.demandPerPerson.bread ?? 0)) / (bakery?.outputs.bread || 1));
    const farmers = Math.ceil(bakers * (bakery?.inputs.grain ?? 0) / (farm?.outputs.grain || 1));
    return { bakers, farmers };
  };
  const foodSpace = (farmers: number, bakers: number) => {
    if (!farm || !bakery) return 0;
    const farmSpace = n(farmers * (sum({ ...emptyStock(), ...farm.outputs }) - sum({ ...emptyStock(), ...farm.inputs })));
    const bakerySpace = n(bakers * (sum({ ...emptyStock(), ...bakery.outputs }) - sum({ ...emptyStock(), ...bakery.inputs })));
    return Math.max(0, farmSpace, n(farmSpace + bakerySpace));
  };
  const minimumFood = () => {
    if (!farm || !bakery) return { bakers: 0, farmers: 0, space: 0 };
    const bakers = Math.min(a.jobLimits.bakery!, Math.ceil(Math.max(0, n(demand - v.stock.bread)) / bakery.outputs.bread!));
    const farmers = Math.min(a.jobLimits.farm!, Math.ceil(Math.max(0,
      n(bakers * (bakery.inputs.grain ?? 0) - v.stock.grain)) / farm.outputs.grain!));
    return { bakers, farmers, space: foodSpace(farmers, bakers) };
  };
  const freeSpace = () => n(v.capacity - sum(v.stock) - incoming(s, t.id));
  const healthy = v.demography.history.length === v.demography.window &&
    v.demography.history.every(sample => (['bread', 'salt', 'tools'] as const).every(g =>
      sample.demand[g] > 0 && sample.consumed[g] >= sample.demand[g]));
  const future = Math.max(v.population, v.housing) + 4;
  const futureFood = foodPlan(future);
  const foodReady = !!farm && !!bakery && futureFood.farmers <= a.jobLimits.farm! &&
    futureFood.bakers <= a.jobLimits.bakery! && futureFood.farmers + futureFood.bakers <= future;
  // Every project occupies one finite plot and pays the same declared material cost.
  const cost = { wood: 4, tools: 0.2 };
  const payProject = () => {
    for (const g of ['wood', 'tools'] as const) {
      v.stock[g] = n(v.stock[g] - cost[g]); result.spent[g] = add(result.spent[g], cost[g]);
    }
    a.expansions++; a.lastExpansionTick = s.tick;
  };
  // Emergency storage takes priority over growth, even without a complete welfare window.
  const emergencyStorage = freeSpace() < minimumFood().space && a.expansions < a.landLimit &&
    v.capacity + 50 <= a.capacityLimit &&
    (a.lastExpansionTick === null || s.tick - a.lastExpansionTick >= a.cooldownTicks) &&
    v.stock.wood >= cost.wood && v.stock.tools >= cost.tools;
  let project: 'housing' | 'food-capacity' | 'storage' | undefined;
  if (emergencyStorage) project = 'storage';
  else if (!healthy) result.blocked = 'Falta bienestar sostenido: se necesita una ventana completa de pan, sal y herramientas.';
  else if (v.population < v.housing - 1) result.blocked = 'La vivienda aún tiene plazas: no hace falta ampliar.';
  else if (a.expansions >= a.landLimit) result.blocked = `Límite de suelo: ${a.expansions}/${a.landLimit} solares ocupados.`;
  else if (a.lastExpansionTick !== null && s.tick - a.lastExpansionTick < a.cooldownTicks)
    result.blocked = `Espera entre ampliaciones: faltan ${a.cooldownTicks - (s.tick - a.lastExpansionTick)} ticks.`;
  else if (v.housing + 4 > a.housingLimit) result.blocked = `Límite de vivienda: máximo ${a.housingLimit} plazas.`;
  else if (!farm || !bakery || futureFood.farmers + futureFood.bakers > future ||
    futureFood.farmers > 4 || futureFood.bakers > 8)
    result.blocked = 'Capacidad alimentaria futura insuficiente: falta trabajo o se alcanzó el límite de granja/panadería.';
  else {
    if (!foodReady) project = 'food-capacity';
    else if (v.capacity - incoming(s, t.id) < sum(v.stock) + future * 2) {
      if (v.capacity + 50 <= a.capacityLimit) project = 'storage';
      else result.blocked = `Capacidad de almacén insuficiente para el alimento futuro; límite ${a.capacityLimit}.`;
    } else project = 'housing';
  }
  if (project) {
    const missing = (['wood', 'tools'] as const).filter(g => v.stock[g] < cost[g]);
    if (missing.length) {
      result.blocked = `Faltan materiales: ${missing.map(g => `${n(cost[g] - v.stock[g])} ${g === 'wood' ? 'madera' : 'herramientas'}`).join(' y ')} para ${project === 'housing' ? 'vivienda' : project === 'food-capacity' ? 'capacidad alimentaria futura' : 'almacén'}.`;
    } else {
      payProject();
      if (project === 'housing') v.housing += 4;
      else if (project === 'storage') v.capacity += 50;
      else {
        a.jobLimits.farm = Math.max(a.jobLimits.farm!, futureFood.farmers);
        a.jobLimits.bakery = Math.max(a.jobLimits.bakery!, futureFood.bakers);
      }
      action({ kind: project, cost,
        message: project === 'housing' ? 'Construye vivienda: +4 plazas.' : project === 'storage' ? 'Amplía el almacén: +50 unidades.' :
          `Amplía alimento: hasta ${a.jobLimits.farm} puestos de granja y ${a.jobLimits.bakery} de panadería.`,
        reason: emergencyStorage ? 'La producción de alimento necesita espacio inmediato. Coste real: 4 madera y 0,2 herramientas.' :
          `Bienestar sostenido y vivienda casi llena; preparación para ${future} habitantes. Coste: 4 madera y 0,2 herramientas.` });
    }
  }
  const targetBread = Math.max(1e-9, n(2 * demand));
  if (p.breadReserveTicks !== 2 || p.target.bread !== targetBread) {
    p.breadReserveTicks = 2; p.target.bread = targetBread;
    action({ kind: 'reserve', message: `Protege ${targetBread} panes (2 ticks de consumo).`, reason: 'Reserva proporcional a la población; no vende su alimento.' });
  }
  const setJobs = (b: Village['buildings'][number], jobs: number, kind: NeighborDecision['kind'], reason: string, priority = b.priority) => {
    jobs = Math.max(0, Math.min(jobs, a.jobLimits[b.id] ?? 0));
    if (b.jobs !== jobs || b.priority !== priority) {
      const names: Record<string, string> = { farm: 'Granja', bakery: 'Panadería', saltworks: 'Salina', mine: 'Mina', woodcutter: 'Tala', smith: 'Herrería' };
      action({ kind, building: b.id, before: b.jobs, after: jobs,
        message: `${names[b.id] ?? b.id}: ${b.jobs} → ${jobs} puestos; prioridad ${priority}.`, reason });
      b.jobs = jobs; b.priority = priority;
    }
  };
  if (farm && bakery) {
    // Bread purchases are optional: abandon this saving as soon as the safe buffer falls.
    // Keep working capital for essential imports and construction instead of spending it on optional bread.
    const workingCapital = 50;
    const optionalImport = trade && t.cash >= workingCapital && s.routes.some(r => r.a === t.id || r.b === t.id) && v.stock.bread >= targetBread;
    const desired = optionalImport ? n(demand * 1.5) : targetBread;
    const bakers = Math.min(a.jobLimits.bakery!, Math.ceil(Math.max(0, n(demand + desired - v.stock.bread)) / bakery.outputs.bread!));
    const grainBuffer = Math.max(2, foodPlan(v.population).bakers * (bakery.inputs.grain ?? 0));
    const farmers = Math.ceil(Math.max(0, n(grainBuffer + bakers * (bakery.inputs.grain ?? 0) - v.stock.grain)) / farm.outputs.grain!);
    setJobs(farm, farmers, 'food', 'Protege grano para la panadería antes de emplear trabajo en la especialidad.', 100);
    setJobs(bakery, bakers, 'food', optionalImport ? 'Reserva segura: compra pan opcional para liberar trabajo; puede volver a producirlo localmente.' :
      trade && t.cash < workingCapital ? 'Tesorería inferior a 50 monedas: produce pan local para conservar capital destinado a compras esenciales.' :
        'Protege alimento local: repone consumo y reserva sin depender de compras.', 90);

    // Reserve the peak occupancy of the minimum whole-batch food chain, before consumption.
    const minimum = minimumFood();
    if (freeSpace() < foodSpace(farm.jobs, bakery.jobs)) {
      // Discard only non-food excess above protected minima; no cash or goods are created.
      const surplus = (g: Good) => Math.max(0, n(v.stock[g] - reserve(t, g)));
      const candidates: Good[] = ['wood', 'iron', 'salt', 'tools'];
      candidates.sort((x, y) => surplus(y) - surplus(x));
      for (const g of candidates) {
        const amount = Math.min(surplus(g), Math.max(0, n(minimum.space - freeSpace())));
        if (!amount) continue;
        v.stock[g] = add(v.stock[g], -amount); result.spent[g] = add(result.spent[g], amount);
        action({ kind: 'storage', message: `Despeja ${amount} ${g} de excedente del almacén.`,
          reason: 'Libera solo el espacio mínimo para desbloquear la producción de alimento; retirada registrada como gasto.' });
      }
      setJobs(farm, minimum.farmers, 'food', 'Prioriza el alimento mínimo antes de reponer reservas de grano.', 100);
      setJobs(bakery, minimum.bakers, 'food', 'Prioriza el alimento mínimo mientras recupera espacio de almacén.', 90);
    }
  }
  const tight = sum(v.stock) + incoming(s, t.id) > v.capacity * 0.8;
  for (const b of v.buildings.filter(b => ['saltworks', 'mine', 'woodcutter', 'smith'].includes(b.id))) {
    const excessive = goods.some(g => (b.outputs[g] ?? 0) > 0 && v.stock[g] >= Math.max(4 * p.target[g], 4));
    const jobs = tight || excessive ? 0 : a.jobLimits[b.id]!;
    setJobs(b, jobs, jobs === 0 ? 'throttle' : 'resume', tight ? 'Almacén por encima del 80 %: reserva espacio para la cadena alimentaria.' : excessive ?
      'Excedente sin salida: pausa el taller hasta recuperar demanda y espacio.' : 'Vuelve a haber margen y demanda; reactiva la especialidad.');
  }
  if (!result.actions.length) action({ kind: 'steady', message: 'Mantiene puestos y reservas.', reason: 'Alimento protegido y excedentes dentro de sus límites.' });
  return result;
}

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
        !Number.isSafeInteger(c.sentAt) || c.sentAt < (c.kind === 'gift' ? 0 : 1) || c.sentAt > s.tick ||
        c.eta !== c.sentAt + r.delay || c.eta <= s.tick || !stockValid(c.stock) || !stockValid(c.prices) ||
        !positive(sum(c.stock)) || sum(c.stock) > (c.capacityAtDispatch ?? r.capacity) ||
        (c.capacityAtDispatch !== undefined && (!positive(c.capacityAtDispatch) || c.capacityAtDispatch < r.capacity || c.capacityAtDispatch > Math.min(MAX_QUANTITY, add(r.capacity, 4)))) ||
        (c.kind !== undefined && c.kind !== 'gift') ||
        (c.kind === 'gift' ? c.from !== 'valley' || !s.towns.some(t => t.id === c.to && isPartner(t)) ||
          c.stock.bread !== FRIENDLY_ACTIONS.gift.bread || goods.some(g => g !== 'bread' && c.stock[g] !== 0) ||
          c.paid !== 0 || goods.some(g => c.prices[g] !== 0) :
          !positive(c.paid) || goods.some(g => c.stock[g] > 0 ? !positive(c.prices[g]) || !positive(n(c.stock[g] * c.prices[g])) : c.prices[g] !== 0)) ||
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
    if (t.relation !== undefined) {
      const r = t.relation;
      const tick = (x: number) => Number.isSafeInteger(x) && x >= 0;
      if (!r || !isPartner(t) || !qty(r.score) || r.score > 100 || r.tier !== relationTier(r.score) ||
          !tick(r.cooldownUntilTick) || r.cooldownUntilTick > s.tick + 15 ||
          !tick(r.agreementUntilTick) || r.agreementUntilTick > s.tick + 15 ||
          !Array.isArray(r.tradeWindow) || r.tradeWindow.length > RELATION_RULES.windowTicks ||
          [...r.tradeWindow].some((x, i) => !x || !tick(x.tick) || x.tick < 1 || x.tick > s.tick ||
            x.tick <= s.tick - RELATION_RULES.windowTicks || (i > 0 && x.tick !== r.tradeWindow[i - 1]!.tick + 1) ||
            !qty(x.volume) || !qty(x.value) || ((x.volume === 0) !== (x.value === 0))) ||
          (r.tradeWindow.length > 0 && r.tradeWindow.at(-1)!.tick !== s.tick) ||
          !Array.isArray(r.recentGifts) || r.recentGifts.length > RELATION_RULES.maxRecentGifts ||
          [...r.recentGifts].some((x, i) => !tick(x) || x > s.tick || x <= s.tick - RELATION_RULES.giftWindowTicks ||
            (i > 0 && x - r.recentGifts[i - 1]! < FRIENDLY_ACTIONS.gift.cooldownTicks))) invalid();
    }
    if (t.autonomous !== undefined && typeof t.autonomous !== 'boolean') invalid();
    if (t.autonomy !== undefined) {
      const a = t.autonomy;
      const integer = (x: number, min: number, max: number) => Number.isSafeInteger(x) && x >= min && x <= max;
      if (!a || !a.jobLimits || typeof a.jobLimits !== 'object' ||
          !integer(a.landLimit, 0, 4) || !integer(a.expansions, 0, a.landLimit) ||
          !integer(a.housingLimit, 0, 20) || a.housingLimit < t.village.housing ||
          !qty(a.capacityLimit) || a.capacityLimit > 400 || a.capacityLimit < t.village.capacity ||
          !integer(a.cooldownTicks, 1, 1000) ||
          (a.expansions === 0 ? a.lastExpansionTick !== null :
            a.lastExpansionTick === null || !integer(a.lastExpansionTick, 1, s.tick)) ||
          Object.keys(a.jobLimits).length !== t.village.buildings.length ||
          t.village.buildings.some(b => !Object.hasOwn(a.jobLimits, b.id) ||
            !integer(a.jobLimits[b.id]!, 0, b.id === 'farm' ? 4 : b.id === 'bakery' ? 8 : 12) || b.jobs > a.jobLimits[b.id]!)) invalid();
    }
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
    const autonomy = decideNeighbor(s, t, trade);
    const local = advance(t.village, incoming(s, t.id));
    t.village = local.state;
    Object.defineProperty(report.towns, t.id, { enumerable: true, configurable: true, writable: true, value: {
      opening, arrivals, local: local.report, dispatch: emptyStock(), closing: emptyStock(), failed: {},
      cash: { opening: t.cash, sales: 0, purchases: 0, closing: 0 },
      ...(autonomy ? { autonomy } : {}),
    } });
  }
  const turnTick = s.tick - 1;
  const bonuses = Object.fromEntries(s.towns.filter(isPartner).map(t => [t.id, getRelationBonuses(s, t.id, turnTick)]));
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
    const capacity = routeCapacity(s, r, turnTick);
    const cargo: Cargo = { id: JSON.stringify([s.tick, r.id, from]), route: r.id, from, to: buyer.id,
      sentAt: s.tick, eta: s.tick + r.delay, stock: emptyStock(), prices: emptyStock(), paid: 0,
      ...(capacity > r.capacity ? { capacityAtDispatch: capacity } : {}) };
    for (const g of goods) {
      const need = deficit(s, buyer, g) - cargo.stock[g];
      if (need <= 0) continue;
      let reason: Failure | undefined;
      const quote = quotes[seller.id]![g];
      const discount = buyer.id === 'valley' ? (bonuses[seller.id]?.discount ?? 0) : 0;
      // A concession may reach minSell, never force a price above the original quote.
      const floor = Math.max(seller.policy.minSell[g], n(s.pricing.base[g] * s.pricing.min));
      const price = discount && quote >= floor ? Math.max(floor, n(quote * (1 - discount))) : quote;
      const excess = n(seller.village.stock[g] - Math.max(reserve(seller, g), seller.policy.target[g]));
      if (!buyer.village.population || !seller.village.population) reason = 'extinct';
      else if (deficit(s, seller, g) > 0) reason = 'no-seller';
      else if (excess <= 0) reason = 'reserve';
      else if (price > buyer.policy.maxBuy[g] || price < seller.policy.minSell[g]) reason = 'price';
      else if (sum(cargo.stock) >= capacity) reason = 'route';
      const space = n(buyer.village.capacity - sum(buyer.village.stock) - incoming(s, buyer.id) - sum(cargo.stock));
      if (!reason && space <= 0) reason = 'space';
      // Round the affordable quantity, then verify the rounded payment before moving stock.
      const routeLeft = n(capacity - sum(cargo.stock));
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
    if (isPartner(t)) tr.relation = advanceRelation(s, t, report.dispatches, bonuses[t.id]!);
    tr.closing = { ...t.village.stock }; tr.cash.closing = t.cash;
    for (const g of goods) if (deficit(s, t, g) > 0) {
      tr.failed[g] = !t.village.population ? 'extinct' : !trade ? 'disabled' :
        !s.routes.some(r => r.a === t.id || r.b === t.id) ? 'no-route' : failures.get(key(t, g)) ?? 'no-seller';
    }
  }
  validateRegion(s);
  return { state: s, report };
}
