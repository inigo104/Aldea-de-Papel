import { goods } from '../sim/engine.js';
import type { Game } from './game.js';

export const milestoneIds = ['supply', 'neighborhood', 'city', 'production', 'solvency'] as const;
export type MilestoneId = typeof milestoneIds[number];
export type MilestoneRecords = Record<MilestoneId, number | null>;
export const initialMilestones = (): MilestoneRecords => ({ supply: null, neighborhood: null, city: null, production: null, solvency: null });
export interface Milestone {
  id: MilestoneId;
  name: string;
  condition: string;
  detail: string;
  progress: number;
  completedAt: number | null;
}

/** Only local facts count. Evaluation is pure; Game records first completion separately. */
export function evaluateMilestones(game: Pick<Game, 'state' | 'plots' | 'streak' | 'milestones'>): Milestone[] {
  const town = game.state.towns.find(t => t.id === 'valley')!, v = town.village;
  const portion = (value: number, target: number) => Math.min(1, Math.max(0, value / target));
  const recent = v.demography.history.slice(-5);
  const healthy = recent.filter(s => (['bread', 'salt', 'tools'] as const).every(g =>
    s.demand[g] > 0 && s.consumed[g] >= s.demand[g])).length;
  const workshops = v.buildings.filter(b => b.id.includes('@')).length;
  const incoming = game.state.cargo.filter(c => c.to === 'valley').reduce((n, c) => n + goods.reduce((a, g) => a + c.stock[g], 0), 0);
  const free = v.capacity - goods.reduce((n, g) => n + v.stock[g], 0) - incoming;
  const storageReady = game.plots.filter(p => p === 'warehouse').length > 1 || free >= 30 - 1e-9;
  const definitions: Omit<Milestone, 'completedAt'>[] = [
    { id: 'supply', name: 'Suministro asegurado', condition: '10 turnos seguidos con pan al 100 % y al menos 12 habitantes al inicio y cierre de cada turno.',
      detail: `${Math.min(10, game.streak)}/10 turnos`, progress: portion(game.streak, 10) },
    { id: 'neighborhood', name: 'Barrio en marcha', condition: 'Al menos 16 plazas de vivienda y 14 habitantes en Valle Verde al cierre de un turno.',
      detail: `${v.housing}/16 plazas · ${v.population}/14 habitantes`, progress: Math.min(portion(v.housing, 16), portion(v.population, 14)) },
    { id: 'city', name: 'Ciudad consolidada', condition: 'Al menos 16 habitantes y los últimos 5 turnos con pan, sal y herramientas al 100 %.',
      detail: `${v.population}/16 habitantes · ${healthy}/5 turnos completos`, progress: Math.min(portion(v.population, 16), portion(healthy, 5)) },
    { id: 'production', name: 'Cadena productiva ampliada', condition: '2 talleres nuevos en el plano y un almacén adicional o al menos 30 unidades libres, descontando cargas en tránsito.',
      detail: `${workshops}/2 talleres nuevos · ${storageReady ? 'capacidad suficiente' : `${Math.max(0, Math.floor(free))}/30 unidades libres`}`,
      progress: Math.min(portion(workshops, 2), storageReady ? 1 : portion(free, 30)) },
    { id: 'solvency', name: 'Solvencia comercial', condition: 'Al menos 100 monedas tras 15 turnos seguidos con pan al 100 % y al menos 12 habitantes al inicio y cierre.',
      detail: `${town.cash.toLocaleString('es', { maximumFractionDigits: 2 })}/100 monedas · ${Math.min(15, game.streak)}/15 turnos`,
      progress: Math.min(portion(town.cash, 100), portion(game.streak, 15)) },
  ];
  return definitions.map(m => ({ ...m, completedAt: game.milestones[m.id] }));
}
