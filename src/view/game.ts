import { advanceRegion, createRegion, validateRegion, type RegionReport } from '../sim/region.js';
import { construct, construction, initialPlots, type Tool } from './settlement.js';

export type Scenario = 'scarcity' | 'balance';
export interface Controls { farmJobs: number; bakeryJobs: number; farmPriority: number; bakeryPriority: number; reserve: number }
export class Game {
  state = createRegion();
  report?: RegionReport;
  playing = false;
  speed: 1 | 2 | 4 = 1;
  streak = 0;
  won = false;
  failed = false;
  log: string[] = [];
  plots = initialPlots();
  constructor(public scenario: Scenario = 'scarcity') { this.reset(scenario); }
  reset(scenario: Scenario = this.scenario) {
    this.scenario = scenario;
    this.state = createRegion();
    this.plots = initialPlots();
    if (scenario === 'scarcity') this.state.towns[0]!.village.buildings[0]!.jobs = 2;
    this.report = undefined; this.playing = false; this.streak = 0; this.won = false; this.failed = false;
    this.log = ['Partida pausada. Examina el grano y los puestos de Valle Verde.'];
  }
  note(message: string) { this.log.unshift(`Turno ${this.state.tick}: ${message}`); this.log.length = Math.min(this.log.length, 24); }
  place(index: number, tool: Tool) {
    if (this.failed) throw new Error('La partida ha terminado. Reinicia para construir.');
    if (this.playing) throw new Error('Pausa los turnos automáticos para diseñar la aldea.');
    if (!Number.isInteger(index) || index < 0 || index >= this.plots.length) throw new Error('Solar inválido.');
    if (tool === 'residential' || tool === 'clear') {
      if (this.plots[index] !== (tool === 'clear' ? 'residential' : 'empty'))
        throw new Error('Solo puedes reservar solares vacíos o retirar una reserva sin construir.');
      this.plots[index] = tool === 'clear' ? 'empty' : 'residential';
      this.note(tool === 'clear' ? 'Reserva residencial retirada.' : 'Solar residencial reservado: la aldea construirá cuando haya bienestar y materiales.');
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
    building.jobs = building.jobs ? 0 : 2;
    validateRegion(next); this.state = next;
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
      const supplied = this.state.towns.every(t => (this.report!.towns[t.id]!.local.coverage.bread ?? 0) >= 1 - 1e-9);
      const consumedFor = this.state.towns.reduce((sum, t) => sum + this.report!.towns[t.id]!.local.demography.before.population, 0);
      this.streak = supplied && consumedFor >= 36 && this.state.towns.reduce((sum, t) => sum + t.village.population, 0) >= 36 ? this.streak + 1 : 0;
      for (const t of this.state.towns) {
        const r = this.report.towns[t.id]!.local;
        if ((r.coverage.bread ?? 0) < 1 - 1e-9) this.note(`${t.name}: falta pan; consumo ${r.consumed.bread} de ${r.demography.before.population}.`);
        if (r.demography.before.population !== t.village.population) this.note(`${t.name}: población ${r.demography.before.population} → ${t.village.population}.`);
      }
      if (!this.won && this.streak >= 10) { this.won = true; this.note('Objetivo conseguido: 10 turnos de pan para al menos 36 habitantes.'); }
      if (this.state.towns.some(t => t.village.population === 0)) { this.failed = true; this.playing = false; this.note('Fracaso: un pueblo se ha quedado sin habitantes. Reinicia para volver a intentarlo.'); }
    }
  }
}
