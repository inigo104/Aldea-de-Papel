import { advanceRegion, createRegion, validateRegion, type RegionReport } from '../sim/region.js';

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
  constructor(public scenario: Scenario = 'scarcity') { this.reset(scenario); }
  reset(scenario: Scenario = this.scenario) {
    this.scenario = scenario;
    this.state = createRegion();
    if (scenario === 'scarcity') this.state.towns[0]!.village.buildings[0]!.jobs = 2;
    this.report = undefined; this.playing = false; this.streak = 0; this.won = false; this.failed = false;
    this.log = ['Partida pausada. Examina el grano y los puestos de Valle Verde.'];
  }
  note(message: string) { this.log.unshift(`Turno ${this.state.tick}: ${message}`); this.log.length = Math.min(this.log.length, 24); }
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
      const next = advanceRegion(this.state);
      this.state = next.state; this.report = next.report;
      const supplied = this.state.towns.every(t => (this.report!.towns[t.id]!.local.coverage.bread ?? 0) >= 1 - 1e-9);
      const consumedFor = this.state.towns.reduce((sum, t) => sum + this.report!.towns[t.id]!.local.demography.before.population, 0);
      this.streak = supplied && consumedFor === 36 && this.state.towns.reduce((sum, t) => sum + t.village.population, 0) === 36 ? this.streak + 1 : 0;
      for (const t of this.state.towns) {
        const r = this.report.towns[t.id]!.local;
        if ((r.coverage.bread ?? 0) < 1 - 1e-9) this.note(`${t.name}: falta pan; consumo ${r.consumed.bread} de ${r.demography.before.population}.`);
        if (r.demography.before.population !== t.village.population) this.note(`${t.name}: población ${r.demography.before.population} → ${t.village.population}.`);
      }
      if (!this.won && this.streak >= 10) { this.won = true; this.note('Objetivo conseguido: 10 turnos de pan para los 36 habitantes.'); }
      if (this.state.towns.some(t => t.village.population === 0)) { this.failed = true; this.playing = false; this.note('Fracaso: un pueblo se ha quedado sin habitantes. Reinicia para volver a intentarlo.'); }
    }
  }
}
