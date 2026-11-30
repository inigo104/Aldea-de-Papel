import { advance } from './engine.js';
import { createVillage } from './scenario.js';

const ticks = Number(process.argv[2] ?? 10);
if (process.argv.length > 3 || !Number.isSafeInteger(ticks) || ticks < 1 || ticks > 10000) {
  console.error('Usa npm run sim -- <ticks>, entre 1 y 10000.');
  process.exit(1);
}
let state = createVillage();
console.log('Valle Verde · experimento local (sin comercio ni demografía)');
for (let i = 0; i < ticks; i++) {
  const result = advance(state);
  state = result.state;
  console.log(JSON.stringify({ tick: state.tick, report: result.report },
    (_key, value: unknown) => typeof value === 'number' ? Number(value.toFixed(6)) : value));
}
