export const needs = ['bread', 'salt', 'tools'] as const;
export type Need = typeof needs[number];
export type Needs = Record<Need, number>;
// Experimental local economy: this range keeps 1e-9 changes representable.
export const MAX_QUANTITY = 1_000_000;
export interface NeedSample { consumed: Needs; demand: Needs }
export interface Demography {
  window: number;
  growthTicks: number;
  hungerTicks: number;
  history: NeedSample[];
  growthStreak: number;
  hungerStreak: number;
}
export interface PopulationState {
  population: number;
  housing: number;
  demography: Demography;
}
export interface PopulationReport {
  coverage: Partial<Needs>;
  samples: number;
  window: number;
  housing: number;
  before: { population: number; freeHousing: number; growthStreak: number; hungerStreak: number };
  after: PopulationReport['before'];
  reason: 'extinct' | 'warming-up' | 'hunger' | 'emigration' | 'needs' | 'housing' | 'growing' | 'growth';
  unmetNeeds: Need[];
}

// Quantities and derived calculations use a 1e-9 grid before comparisons.
// This removes floating-point dust; each rounding changes at most half a grid unit.
export const normalize = (n: number): number => Number(n.toFixed(9));
// Coverage within 1e-9 of one counts as satisfied, including hunger recovery.
const covered = (n: number | undefined) => n !== undefined && n >= 1 - 1e-9;

export function validDemography(state: PopulationState, tick: number): boolean {
  const d = state.demography;
  const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
  const counter = (n: number, limit: number) => Number.isSafeInteger(n) && n >= 0 && n < limit;
  return Number.isSafeInteger(state.housing) && state.housing >= 0 && !!d &&
    positive(d.window) && positive(d.growthTicks) && positive(d.hungerTicks) &&
    counter(d.growthStreak, d.growthTicks) && counter(d.hungerStreak, d.hungerTicks) &&
    !(d.growthStreak && d.hungerStreak) &&
    (state.population > 0 || (d.growthStreak === 0 && d.hungerStreak === 0)) &&
    Array.isArray(d.history) && d.history.length <= Math.min(d.window, tick) &&
    (d.history.length === d.window || (d.growthStreak === 0 && d.hungerStreak === 0)) &&
    Array.from(d.history).every(s => s && needs.every(n =>
      Number.isFinite(s.demand?.[n]) && s.demand[n] >= 0 && s.demand[n] <= MAX_QUANTITY &&
      Number.isFinite(s.consumed?.[n]) && s.consumed[n] >= 0 &&
      s.consumed[n] <= s.demand[n]));
}

/** Called after consumption; population changes only affect the following tick. */
export function evaluatePopulation(state: PopulationState, sample: NeedSample): PopulationReport {
  const d = state.demography;
  const snapshot = () => ({ population: state.population,
    freeHousing: Math.max(0, state.housing - state.population),
    growthStreak: d.growthStreak, hungerStreak: d.hungerStreak });
  const before = snapshot();
  d.history.push(sample);
  if (d.history.length > d.window) d.history.shift();
  const coverage: Partial<Needs> = {};
  for (const need of needs) {
    // Scale both sums equally: this preserves their ratio without overflowing.
    const scale = d.history.reduce((max, s) => Math.max(max, s.demand[need]), 0);
    if (scale === 0) continue;
    const demand = d.history.reduce((sum, s) => sum + s.demand[need] / scale, 0);
    const consumed = d.history.reduce((sum, s) => sum + s.consumed[need] / scale, 0);
    coverage[need] = normalize(consumed / demand);
  }
  const unmetNeeds = needs.filter(n => coverage[n] !== undefined && !covered(coverage[n]));
  const supplied = needs.every(n => covered(coverage[n]));
  let reason: PopulationReport['reason'];
  if (state.population === 0 || d.history.length < d.window) {
    d.growthStreak = d.hungerStreak = 0;
    reason = state.population === 0 ? 'extinct' : 'warming-up';
  } else {
    const hungry = coverage.bread !== undefined && !covered(coverage.bread);
    d.hungerStreak = hungry ? d.hungerStreak + 1 : 0;
    d.growthStreak = supplied && state.population < state.housing
      ? d.growthStreak + 1 : 0;
    if (d.hungerStreak >= d.hungerTicks) {
      state.population--;
      d.hungerStreak = 0;
      reason = 'emigration';
    } else if (d.growthStreak >= d.growthTicks) {
      state.population++;
      d.growthStreak = 0;
      reason = 'growth';
    } else {
      reason = hungry ? 'hunger' : !supplied ? 'needs'
        : state.population >= state.housing ? 'housing' : 'growing';
    }
  }
  return { coverage, samples: d.history.length, window: d.window, housing: state.housing,
    before, after: snapshot(), reason, unmetNeeds };
}
