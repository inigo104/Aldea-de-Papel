import { advanceRegion, createRegion, validateRegion, performFriendlyAction, type FriendlyActionKind, type FriendlyActionResult, type RegionReport } from '../sim/region.js';
import { goods, type Good } from '../sim/engine.js';
import { normalize } from '../sim/population.js';
import { construct, construction, demolish, initialPlots, type Tool } from './settlement.js';
import { evaluateMilestones, initialMilestones } from './milestones.js';
import { parseSnapshot, type Snapshot } from './persistence.js';

export type Scenario = 'scarcity' | 'balance' | 'hunger' | 'blockade';
const goodNames: Record<Good, string> = { grain: 'Grano', bread: 'Pan', wood: 'Madera', iron: 'Hierro', tools: 'Herramientas', salt: 'Sal' };
const objective = 'Consigue 10 turnos seguidos de consumo de pan al 100 % en Valle Verde, con al menos 12 habitantes al inicio y al cierre de cada turno. Puedes crecer por encima de 12.';
const failure = 'Solo pierdes si Valle Verde se queda sin habitantes. La población y el hambre de los socios externos no deciden tu partida; comerciar es opcional.';
export const scenarios: Record<Scenario, { name: string; summary: string; objective: string; failure: string; hint: string }> = {
  scarcity: { name: 'Escasez agrícola', summary: 'La granja de Valle Verde tiene solo 1 puesto: su cadena de pan necesita recuperar grano.', objective, failure,
    hint: 'Sube la granja de 1 a 4 puestos y mantén su prioridad por encima de la panadería. Aplica trabajo y observa el siguiente turno.' },
  balance: { name: 'Equilibrio', summary: 'Valle Verde empieza abastecida. Sostén a sus habitantes y practica la expansión con sus reservas locales de sal y herramientas.', objective, failure,
    hint: 'Avanza 10 turnos para comprobar el suministro. Para ampliar, construye un aserradero y reserva un solar residencial; vigila los excedentes.' },
  hunger: { name: 'Crisis de hambre', summary: 'Quedan muy pocas reservas de pan y grano. La granja tiene solo un puesto y la panadería está parada: Valle Verde corre peligro de vaciarse.', objective, failure,
    hint: 'Actúa pronto: pon 4 puestos en granja y panadería, con prioridades 5 y 4. Una reserva de pan de 2 turnos permite alimentar a Valle Verde y vender el excedente para financiar su prosperidad.' },
  blockade: { name: 'Bloqueo comercial', summary: 'Valle Verde guarda demasiado pan y exige precios imposibles: no consigue vender su excedente ni importar sal y herramientas. Esto amenaza su prosperidad y llena su almacén; el pan local aún permite ganar.', objective, failure,
    hint: 'Prueba objetivo de pan 36, reserva de 2 turnos, exportación de pan con venta mínima 0, compra máxima de sal 50 y de herramientas 100. Aplica comercio y compara las compras pendientes.' },
};
export interface WorkPolicy { id: string; jobs: number; priority: number }
export interface TradeGoodPolicy { target: number; reserve?: number; maxBuy: number; minSell: number; allowExport: boolean }
export interface TradePolicies { breadReserveTicks: number; goods: Record<Good, TradeGoodPolicy> }
export interface HistoryEntry { tick: number; valleyPopulation: number; valleyBread: number; valleyCash: number; valleyCargoCount: number; valleyBreadCoverage: number; supplied: boolean }
export interface Controls { farmJobs: number; bakeryJobs: number; farmPriority: number; bakeryPriority: number; reserve: number }
export class Game {
  state = createRegion();
  report?: RegionReport;
  lastFriendlyAction?: FriendlyActionResult;
  playing = false;
  speed: 1 | 2 | 4 = 1;
  streak = 0;
  won = false;
  failed = false;
  log: string[] = [];
  history: HistoryEntry[] = [];
  plots = initialPlots();
  milestones = initialMilestones();
  private pausedJobs = new Map<string, number>();
  constructor(public scenario: Scenario = 'scarcity') { this.reset(scenario); }
  serialize(): string {
    const snapshot: Snapshot = { version: 1, scenario: this.scenario, state: this.state, report: this.report ?? null,
      plots: this.plots, speed: this.speed, streak: this.streak, won: this.won, failed: this.failed,
      log: this.log, history: this.history, pausedJobs: [...this.pausedJobs], milestones: this.milestones,
      lastFriendlyAction: this.lastFriendlyAction ?? null };
    return JSON.stringify(snapshot, null, 2);
  }
  loadSnapshot(raw: string): void {
    const s = parseSnapshot(raw);
    this.scenario = s.scenario; this.state = s.state; this.report = s.report ?? undefined;
    this.plots = s.plots; this.speed = s.speed; this.streak = s.streak; this.won = s.won; this.failed = s.failed;
    this.log = s.log; this.history = s.history; this.pausedJobs = new Map(s.pausedJobs); this.milestones = s.milestones;
    this.lastFriendlyAction = s.lastFriendlyAction ?? undefined;
    this.playing = false;
    this.note('Partida cargada. El reloj está pausado.');
  }
  milestoneProgress() { return evaluateMilestones(this); }
  private recordMilestones() {
    for (const m of this.milestoneProgress()) if (m.completedAt === null && m.progress >= 1) {
      this.milestones[m.id] = this.state.tick;
      this.note(`Hito de Valle Verde: ${m.name}.`);
    }
  }
  reset(scenario: Scenario = this.scenario) {
    this.scenario = scenario;
    this.state = createRegion();
    this.plots = initialPlots();
    // Finite local expansion buffer, separate from the regional simulation benchmark.
    // Covers construction and the gradual arrival of four inhabitants; no free income.
    const valley = this.state.towns.find(t => t.id === 'valley')!;
    valley.village.stock.salt = 4.8;
    valley.village.stock.tools = 2.4;
    this.pausedJobs.clear();
    if (scenario === 'scarcity') this.state.towns[0]!.village.buildings[0]!.jobs = 1;
    if (scenario === 'hunger') {
      for (const t of this.state.towns) {
        t.village.stock.bread = t.id === 'valley' ? 6 : 12;
        t.village.stock.grain = t.id === 'valley' ? 2 : 4;
      }
      for (const b of this.state.towns[0]!.village.buildings) b.jobs = b.id === 'farm' ? 1 : 0;
    }
    if (scenario === 'blockade') {
      const p = this.state.towns[0]!.policy;
      p.minSell.bread = 5; p.maxBuy.salt = 10; p.maxBuy.tools = 20;
      p.breadReserveTicks = 6; p.target.bread = 60;
    }
    validateRegion(this.state);
    this.lastFriendlyAction = undefined;
    this.report = undefined; this.playing = false; this.streak = 0; this.won = false; this.failed = false;
    this.history = [];
    this.milestones = initialMilestones();
    this.log = [`Partida pausada. ${scenarios[scenario].hint}`];
  }
  note(message: string) { this.log.unshift(`Turno ${this.state.tick}: ${message}`); this.log.length = Math.min(this.log.length, 24); }
  friendlyAction(partnerId: string, action: FriendlyActionKind): FriendlyActionResult {
    if (this.failed) throw new Error('La partida ha terminado. Reinicia para realizar acciones amistosas.');
    if (this.playing) throw new Error('Pausa los turnos automáticos para realizar una acción amistosa.');
    const next = performFriendlyAction(this.state, partnerId, action);
    this.state = next.state;
    this.lastFriendlyAction = next.effect;
    const partner = this.state.towns.find(t => t.id === partnerId)!;
    this.note(`${partner.name}: ${next.effect.message}`);
    return next.effect;
  }
  place(index: number, tool: Tool) {
    if (this.failed) throw new Error('La partida ha terminado. Reinicia para construir.');
    if (this.playing) throw new Error('Pausa los turnos automáticos para diseñar la aldea.');
    if (!Number.isInteger(index) || index < 0 || index >= this.plots.length) throw new Error('Solar inválido.');
    if (tool === 'residential' || tool === 'clear') {
      if (this.plots[index] !== (tool === 'clear' ? 'residential' : 'empty'))
        throw new Error('Solo puedes reservar solares vacíos o retirar una reserva sin construir.');
      this.plots[index] = tool === 'clear' ? 'empty' : 'residential';
      this.note(tool === 'clear' ? 'Reserva residencial retirada.' : 'Solar residencial reservado: la aldea construirá cuando haya bienestar y materiales.');
    } else if (tool === 'demolish') {
      const next = demolish(this.state, this.plots, index);
      this.state = next.state; this.plots = next.plots;
      this.pausedJobs.delete(`${next.removed}@${index}`);
      this.note(`${construction[next.removed].name} demolido en el solar ${index + 1}. No se recuperan materiales.`);
    } else {
      const next = construct(this.state, this.plots, index, tool);
      this.state = next.state; this.plots = next.plots;
      const cost = construction[tool];
      this.note(`${cost.name} construido: −${cost.wood} madera, −${cost.tools} herramientas. Disponible para el próximo turno.`);
    }
  }
  toggleProduction(id: string) {
    if (this.failed || this.playing) throw new Error('Pausa una partida activa para cambiar la producción.');
    const next = structuredClone(this.state);
    const building = next.towns.find(t => t.id === 'valley')!.village.buildings.find(b => b.id === id && b.id.includes('@'));
    if (!building) throw new Error('Elige un taller construido en el plano.');
    const previousJobs = building.jobs;
    const restoredJobs = this.pausedJobs.get(id) ?? 2;
    building.jobs = previousJobs ? 0 : restoredJobs;
    validateRegion(next); this.state = next;
    if (previousJobs) this.pausedJobs.set(id, previousJobs); else this.pausedJobs.delete(id);
    this.note(`${construction[id.split('@')[0] as keyof typeof construction].name}: ${building.jobs ? 'producción reanudada' : 'producción pausada; trabajadores liberados'}.`);
  }
  housingStatus(): string {
    const v = this.state.towns.find(t => t.id === 'valley')!.village;
    const d = this.report?.towns.valley?.local.demography;
    if (this.failed) return 'Partida terminada. Reinicia para volver a desarrollar la aldea.';
    if (!this.plots.includes('residential')) return 'Reserva un solar residencial para permitir nuevas viviendas.';
    if (v.population < v.housing - 1) return 'Ya hay plazas libres. Las nuevas viviendas esperan a que se ocupen casi todas.';
    if (!d || d.samples < v.demography.window) return `La aldea necesita observar ${v.demography.window} turnos de consumo antes de construir.`;
    if (['bread', 'salt', 'tools'].some(g => (d.coverage[g as 'bread' | 'salt' | 'tools'] ?? 0) < 1 - 1e-9))
      return 'La vivienda espera: faltan pan, sal o herramientas en la ventana de consumo.';
    if (v.stock.wood < construction.house.wood || v.stock.tools < construction.house.tools)
      return 'La vivienda espera: hacen falta 4 de madera y 0,2 de herramientas. Construye un aserradero para obtener madera.';
    return 'En el próximo turno la aldea construirá una vivienda en el primer solar reservado.';
  }
  controls(): Controls {
    const town = this.state.towns.find(t => t.id === 'valley')!;
    const farm = town.village.buildings.find(b => b.id === 'farm')!, bakery = town.village.buildings.find(b => b.id === 'bakery')!;
    return { farmJobs: farm.jobs, bakeryJobs: bakery.jobs, farmPriority: farm.priority, bakeryPriority: bakery.priority, reserve: town.policy.breadReserveTicks };
  }
  workPolicies(): (WorkPolicy & { maxJobs: number })[] {
    return this.state.towns.find(t => t.id === 'valley')!.village.buildings
      .map(({ id, jobs, priority }) => ({ id, jobs, priority, maxJobs: id.includes('@') ? 2 : 12 }));
  }
  applyWorkPolicies(entries: WorkPolicy[]) {
    if (this.failed) throw new Error('La partida ha terminado. Reinicia para aplicar nuevas políticas.');
    const current = this.workPolicies();
    if (entries.length !== current.length || new Set(entries.map(e => e.id)).size !== current.length ||
        current.some(b => !entries.some(e => e.id === b.id)))
      throw new Error('Incluye todos los edificios actuales de Valle Verde, sin duplicados ni edificios desconocidos.');
    for (const e of entries) {
      const b = current.find(b => b.id === e.id)!;
      if (!Number.isInteger(e.jobs) || e.jobs < 0 || e.jobs > b.maxJobs ||
          !Number.isInteger(e.priority) || e.priority < 0 || e.priority > 10)
        throw new Error(`Usa puestos enteros de 0 a ${b.maxJobs} para ${e.id} y prioridades enteras de 0 a 10.`);
    }
    const next = structuredClone(this.state);
    for (const b of next.towns.find(t => t.id === 'valley')!.village.buildings) {
      const e = entries.find(e => e.id === b.id)!;
      b.jobs = e.jobs; b.priority = e.priority;
    }
    validateRegion(next); this.state = next;
    for (const e of entries) if (e.jobs > 0) this.pausedJobs.delete(e.id);
    this.note(`Trabajo aplicado: ${entries.map(e => `${construction[e.id.split('@')[0] as 'farm' | 'bakery' | 'woodcutter'].name} (${e.id}): ${e.jobs} puestos, prioridad ${e.priority}`).join('; ')}.`);
  }
  tradePolicies(): TradePolicies {
    const p = this.state.towns.find(t => t.id === 'valley')!.policy;
    return { breadReserveTicks: p.breadReserveTicks, goods: Object.fromEntries(goods.map(g => [g,
      { target: p.target[g], reserve: p.reserve[g], maxBuy: p.maxBuy[g], minSell: p.minSell[g], allowExport: p.minSell[g] < 1e6 },
    ])) as TradePolicies['goods'] };
  }
  applyTradePolicies(input: TradePolicies) {
    if (this.failed) throw new Error('La partida ha terminado. Reinicia para aplicar nuevas políticas.');
    if (!Number.isInteger(input.breadReserveTicks) || input.breadReserveTicks < 0 || input.breadReserveTicks > 10)
      throw new Error('La reserva de pan debe ser un número entero de turnos entre 0 y 10.');
    const next = structuredClone(this.state), p = next.towns.find(t => t.id === 'valley')!.policy;
    const quantity = (n: number, positive = false) => Number.isFinite(n) && normalize(n) === n && n >= 0 && n <= 1000 && (!positive || n > 0);
    for (const g of goods) {
      const e = input.goods[g], reserve = e?.reserve ?? p.reserve[g];
      if (!e || typeof e.allowExport !== 'boolean' || !quantity(e.target, true) || !quantity(e.maxBuy) ||
          (g !== 'bread' && !quantity(reserve)) || (e.allowExport && !quantity(e.minSell)))
        throw new Error(`Política comercial inválida para ${goodNames[g]}: objetivo mayor que 0 y cantidades entre 0 y 1000, finitas y con hasta 9 decimales.`);
      p.target[g] = e.target; p.reserve[g] = g === 'bread' ? 0 : reserve;
      p.maxBuy[g] = e.maxBuy; p.minSell[g] = e.allowExport ? e.minSell : 1_000_000;
    }
    p.breadReserveTicks = input.breadReserveTicks;
    validateRegion(next); this.state = next;
    this.note(`Comercio aplicado: ${goods.map(g => `${goodNames[g]}: objetivo ${p.target[g]}, reserva ${g === 'bread' ? `${p.breadReserveTicks} turnos` : p.reserve[g]}, compra máx. ${p.maxBuy[g]}, ${p.minSell[g] < 1e6 ? `venta mín. ${p.minSell[g]}` : 'exportación cerrada'}`).join('; ')}.`);
  }
  apply(c: Controls) {
    if (this.failed) throw new Error('La partida ha terminado. Reinicia para aplicar nuevas políticas.');
    const fields = ['farmJobs', 'bakeryJobs', 'farmPriority', 'bakeryPriority', 'reserve'] as const;
    if (fields.some(k => !Number.isInteger(c[k]) || c[k] < 0 || c[k] > (k.endsWith('Jobs') ? 12 : 10)))
      throw new Error('Usa puestos enteros de 0 a 12 y prioridades y reserva enteras de 0 a 10.');
    const next = structuredClone(this.state), town = next.towns.find(t => t.id === 'valley')!;
    Object.assign(town.village.buildings.find(b => b.id === 'farm')!, { jobs: c.farmJobs, priority: c.farmPriority });
    Object.assign(town.village.buildings.find(b => b.id === 'bakery')!, { jobs: c.bakeryJobs, priority: c.bakeryPriority });
    town.policy.breadReserveTicks = c.reserve;
    validateRegion(next); this.state = next;
    this.note(`Política aplicada: granja ${c.farmJobs} puestos (prioridad ${c.farmPriority}), panadería ${c.bakeryJobs} (prioridad ${c.bakeryPriority}), reserva ${c.reserve} turnos.`);
  }
  step(count = 1) {
    for (let i = 0; i < count && !this.failed; i++) {
      const v = this.state.towns.find(t => t.id === 'valley')!.village;
      const d = this.report?.towns.valley?.local.demography;
      if (this.plots.includes('residential') && v.population > 0 && v.population >= v.housing - 1 &&
          d && d.samples === v.demography.window &&
          (['bread', 'salt', 'tools'] as const).every(g => (d.coverage[g] ?? 0) >= 1 - 1e-9) &&
          v.stock.wood >= construction.house.wood && v.stock.tools >= construction.house.tools) {
        const next = construct(this.state, this.plots, this.plots.indexOf('residential'), 'house');
        this.state = next.state; this.plots = next.plots;
        this.note('La aldea construye una vivienda: −4 madera, −0,2 herramientas, +4 plazas. Los habitantes llegarán gradualmente si se mantienen sus necesidades.');
      }
      const next = advanceRegion(this.state);
      this.state = next.state; this.report = next.report;
      const valley = this.state.towns.find(t => t.id === 'valley')!;
      const r = this.report.towns.valley!.local;
      const valleyBreadCoverage = r.coverage.bread ?? 0;
      const supplied = valleyBreadCoverage >= 1 - 1e-9;
      this.history.push({ tick: this.state.tick, valleyPopulation: valley.village.population,
        valleyBread: valley.village.stock.bread, valleyCash: valley.cash,
        valleyCargoCount: this.state.cargo.filter(c => c.from === 'valley' || c.to === 'valley').length,
        valleyBreadCoverage, supplied });
      if (this.history.length > 12) this.history.shift();
      this.streak = supplied && r.demography.before.population >= 12 && valley.village.population >= 12 ? this.streak + 1 : 0;
      if (!supplied) this.note(`Valle Verde: falta pan; consumo ${r.consumed.bread} de ${r.demography.before.population}.`);
      if (r.demography.before.population !== valley.village.population)
        this.note(`Valle Verde: población ${r.demography.before.population} → ${valley.village.population}.`);
      if (!this.won && this.streak >= 10) { this.won = true; this.note('Objetivo conseguido: 10 turnos de pan al 100 % para al menos 12 habitantes de Valle Verde.'); }
      if (valley.village.population === 0) { this.failed = true; this.playing = false; this.note('Fracaso: Valle Verde se ha quedado sin habitantes. Reinicia para volver a intentarlo.'); }
      this.recordMilestones();
    }
  }
}
