import { goods, type Good } from '../sim/engine.js';
import type { Failure } from '../sim/region.js';
import { Game, type Controls, type Scenario } from './game.js';
import './styles.css';

const game = new Game();
let selected = 'valley';
let inspectorTown = selected;
const names: Record<Good, string> = { grain: 'Grano', bread: 'Pan', wood: 'Madera', iron: 'Hierro', tools: 'Herramientas', salt: 'Sal' };
const buildings: Record<string, string> = { farm: 'Granja', bakery: 'Panadería', mine: 'Mina', woodcutter: 'Aserradero', smith: 'Herrería', saltworks: 'Salinas' };
const failures: Record<Failure, string> = { disabled: 'Comercio detenido', 'no-route': 'Sin ruta', 'no-seller': 'Sin vendedor con excedentes', reserve: 'El vendedor conserva sus reservas', price: 'Precio fuera del límite', money: 'Tesorería insuficiente', route: 'Ruta llena', space: 'Almacén lleno o reservado', extinct: 'Pueblo sin habitantes' };
const reasons: Record<string, string> = { extinct: 'Sin habitantes', 'warming-up': 'Reuniendo datos de consumo', hunger: 'Escasez de pan sostenida', emigration: 'Emigración por hambre', needs: 'Faltan sal o herramientas', housing: 'Viviendas completas', growing: 'Preparando crecimiento', growth: 'Nuevo habitante' };
const stopped = { workers: 'Faltan trabajadores', inputs: 'Faltan materias primas', capacity: 'Almacén sin espacio' };
const fmt = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 2 });
const pct = (n: number | undefined) => n === undefined ? (game.report ? 'No aplicable' : 'Sin medir')
  : n >= 1 - 1e-9 ? '100 %' : n > 0.9999 ? '<100 %' : `${fmt(n * 100)} %`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const root = document.querySelector<HTMLDivElement>('#app')!;
root.innerHTML = `<header><p class="eyebrow">Cuaderno de una pequeña región</p><h1>Aldea de papel</h1><p>Tres pueblos, un mismo suministro. Tus decisiones empiezan en Valle Verde.</p></header>
<section class="toolbar" aria-label="Reloj y escenario"><label>Escenario <select id="scenario"><option value="scarcity">Escasez agrícola</option><option value="balance">Equilibrio</option></select></label><button id="play">Jugar</button><button id="one">+1 turno</button><button id="five">+5 turnos</button><label>Velocidad <select id="speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label><button id="reset">Reiniciar</button><strong id="clock"></strong></section>
<p id="error" role="alert"></p><section class="objective"><h2>Pan para todos</h2><p>Consigue 10 turnos seguidos de consumo completo de pan en los tres pueblos, manteniendo 36 habitantes.</p><p id="goal" role="status"></p><progress id="progress" max="10" value="0" aria-label="Progreso del objetivo de suministro"></progress></section>
<div class="layout"><div><nav id="towns" aria-label="Seleccionar pueblo"></nav><section id="inspector"></section></div><aside><section><h2>Decisiones de Valle Verde</h2><p>En escasez, mira el grano: prueba subir la granja de 2 a 4 puestos. La prioridad mayor trabaja primero: si la granja precede a la panadería, esta aprovecha su grano en ese turno. Cuando faltan trabajadores, la prioridad también decide su reparto.</p><form id="policy"><div id="fields"></div><button>Aplicar política</button></form><p id="policy-status" role="status"></p><p id="reserve-note" class="small"></p><p class="small">Los otros pueblos se gestionan solos. Los cambios se mantienen hasta reiniciar.</p></section><section><h2>Cuaderno de decisiones</h2><ol id="log"></ol></section></aside></div><section><h2>Cargas en camino</h2><div id="cargo"></div></section><footer>Un turno equivale a un ciclo de producción, consumo y comercio. Las cargas llegan en el turno indicado.</footer>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fields: [keyof Controls, string, number][] = [['farmJobs', 'Puestos de granja', 12], ['bakeryJobs', 'Puestos de panadería', 12], ['farmPriority', 'Prioridad de granja', 10], ['bakeryPriority', 'Prioridad de panadería', 10], ['reserve', 'Reserva de pan (turnos)', 10]];
function syncFields() {
  const c = game.controls();
  el('fields').innerHTML = fields.map(([key, label, max]) => `<label>${label}<input name="${key}" type="number" min="0" max="${max}" step="1" required value="${c[key]}"></label>`).join('');
}
function render() {
  el('clock').textContent = `Turno ${game.state.tick} · ${game.playing ? 'En marcha' : 'Pausado'}`;
  el('play').textContent = game.playing ? 'Pausar' : 'Jugar';
  el<HTMLButtonElement>('play').disabled = game.failed;
  for (const id of ['one', 'five']) el<HTMLButtonElement>(id).disabled = game.playing || game.failed;
  el('policy').querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(field => { field.disabled = game.failed; });
  if (game.failed) el('policy-status').textContent = 'Partida terminada. Reinicia para cambiar políticas.';
  const valley = game.state.towns.find(t => t.id === 'valley')!;
  const breadReserve = valley.policy.breadReserveTicks * valley.village.population * (valley.village.demandPerPerson.bread ?? 0);
  el('reserve-note').textContent = `Pan protegido antes de vender: ${fmt(Math.max(valley.policy.target.bread, breadReserve))}. Se conserva el mayor entre tu reserva (${fmt(breadReserve)}) y el objetivo fijo (${fmt(valley.policy.target.bread)}).`;
  el('goal').textContent = game.failed ? 'Fracaso: un pueblo ha quedado vacío. Reinicia para volver a jugar.' : `${game.won ? `¡Objetivo conseguido! 10/10. Racha actual: ${game.streak} turnos` : `${game.streak}/10 turnos seguidos`} · ${game.state.towns.reduce((n, t) => n + t.village.population, 0)}/36 habitantes`;
  el<HTMLProgressElement>('progress').value = game.failed ? 0 : game.won ? 10 : Math.min(10, game.streak);
  if (!el('towns').children.length) el('towns').innerHTML = game.state.towns.map(t => `<button data-town="${esc(t.id)}"></button>`).join('');
  for (const t of game.state.towns) {
    const button = el('towns').querySelector<HTMLButtonElement>(`[data-town="${t.id}"]`)!;
    button.setAttribute('aria-pressed', String(selected === t.id));
    button.innerHTML = `<span>${esc(t.name)}</span><strong>${t.village.population} habitantes</strong><small>Pan consumido: ${pct(game.report?.towns[t.id]?.local.coverage.bread)}</small>`;
  }
  const t = game.state.towns.find(t => t.id === selected)!, v = t.village, r = game.report?.towns[t.id], d = r?.local.demography;
  const reserved = game.state.cargo.filter(c => c.to === t.id).reduce((sum, c) => sum + goods.reduce((a, g) => a + c.stock[g], 0), 0);
  let available = v.population;
  const assignments = [...v.buildings].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)).map(b => { const workers = Math.min(available, b.jobs); available -= workers; return { b, workers }; });
  const previousTables = [...el('inspector').querySelectorAll<HTMLDivElement>('.table-wrap')];
  const scroll = inspectorTown === selected ? previousTables.map(table => table.scrollLeft) : [];
  const focusedTable = inspectorTown === selected ? previousTables.findIndex(table => table === document.activeElement) : -1;
  el('inspector').innerHTML = `<h2>${esc(t.name)} <small>${t.id === 'valley' ? 'Tu pueblo' : 'Gestión autónoma'}</small></h2><div class="stats"><p>Habitantes / viviendas<strong>${v.population} / ${v.housing}</strong></p><p>Tesorería<strong>${fmt(t.cash)} monedas</strong></p><p>Almacén / capacidad<strong>${fmt(goods.reduce((a, g) => a + v.stock[g], 0))} / ${fmt(v.capacity)}</strong></p><p>Espacio reservado a llegadas<strong>${fmt(reserved)}</strong></p></div>
  <p>Pan del último turno: <b>${pct(r?.local.coverage.bread)}</b> · Cobertura acumulada de ${d?.samples ?? 0}/${v.demography.window} turnos: <b>${pct(d?.coverage.bread)}</b></p><p>${d ? esc(reasons[d.reason] ?? d.reason) : 'Avanza un turno para medir el consumo real.'} Plazas de vivienda libres: ${Math.max(0, v.housing - v.population)}.</p>
  <div class="table-wrap"><table><caption>Cobertura de necesidades</caption><thead><tr><th>Necesidad</th><th>Último turno</th><th>Ventana de consumo</th></tr></thead><tbody>${(['bread', 'salt', 'tools'] as const).map(g => `<tr><th>${names[g]}</th><td>${pct(r?.local.coverage[g])}</td><td>${pct(d?.coverage[g])}</td></tr>`).join('')}</tbody></table></div>
  <div class="table-wrap"><table><caption>Bienes · flujos del último turno</caption><thead><tr><th>Bien</th><th>Stock</th><th>Cotización</th><th>Producción</th><th>Insumos</th><th>Consumo</th></tr></thead><tbody>${goods.map(g => `<tr><th>${names[g]}</th><td>${fmt(v.stock[g])}</td><td>${game.report ? fmt(game.report.quotes[t.id]![g]) : '—'}</td><td>${r ? fmt(r.local.produced[g]) : '—'}</td><td>${r ? fmt(r.local.inputs[g]) : '—'}</td><td>${r ? fmt(r.local.consumed[g]) : '—'}</td></tr>`).join('')}</tbody></table></div>
  <p class="small">Cotizaciones al inicio del último turno, en monedas por unidad. Compras: ${r ? fmt(r.cash.purchases) : '—'} · Ventas: ${r ? fmt(r.cash.sales) : '—'}.</p>
  <h3>Asignación para el próximo turno</h3>${assignments.map(({ b, workers }) => `<p>${esc(buildings[b.id] ?? b.id)}: <b>${workers}/${b.jobs}</b> puestos · prioridad ${b.priority}</p>`).join('')}<p>Sin asignar: ${available} habitantes.</p>
  <h3>Resultado de producción</h3>${r ? r.local.production.map(p => `<p>${esc(buildings[p.id] ?? p.id)}: ${p.workers} asignados, ${p.batches} tandas. ${p.stopped ? stopped[p.stopped] : 'Producción completa'}.</p>`).join('') : '<p>Sin medir.</p>'}
  ${r && Object.keys(r.failed).length ? `<h3>Compras pendientes</h3>${goods.filter(g => r.failed[g]).map(g => `<p>${names[g]}: ${failures[r.failed[g]!]}</p>`).join('')}` : ''}`;
  el('inspector').querySelectorAll<HTMLDivElement>('.table-wrap').forEach((table, i) => { table.scrollLeft = scroll[i] ?? 0; if (i === focusedTable) table.focus({ preventScroll: true }); });
  inspectorTown = selected;
  el('cargo').innerHTML = game.state.cargo.length ? `<ul>${game.state.cargo.map(c => `<li><b>${esc(game.state.towns.find(t => t.id === c.from)!.name)} → ${esc(game.state.towns.find(t => t.id === c.to)!.name)}</b>: ${goods.filter(g => c.stock[g] > 0).map(g => `${names[g]} ${fmt(c.stock[g])}`).join(', ')} · llegada turno ${c.eta} (en ${c.eta - game.state.tick})</li>`).join('')}</ul>` : '<p>No hay cargas en tránsito.</p>';
  el('cargo').innerHTML += `<div class="routes">${game.state.routes.map(route => `<p>${esc(game.state.towns.find(t => t.id === route.a)!.name)} ↔ ${esc(game.state.towns.find(t => t.id === route.b)!.name)}: ${route.capacity} unidades por dirección y turno · viaje ${route.delay} turno.</p>`).join('')}</div>`;
  el('log').innerHTML = game.log.map(s => `<li>${esc(s)}</li>`).join('');
}
function act(fn: () => void) { try { fn(); el('error').textContent = ''; } catch (e) { game.playing = false; el('error').textContent = e instanceof Error ? e.message : 'No se pudo completar la acción.'; } render(); }
el('policy').addEventListener('submit', event => { event.preventDefault(); act(() => { const data = new FormData(el<HTMLFormElement>('policy')); game.apply(Object.fromEntries(fields.map(([key]) => [key, data.get(key) === '' ? NaN : Number(data.get(key))])) as unknown as Controls); el('policy-status').textContent = 'Política aplicada. Se usará en el próximo turno.'; }); });
el('towns').addEventListener('click', event => { const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-town]'); if (button) { selected = button.dataset.town!; render(); el('towns').querySelector<HTMLButtonElement>(`[data-town="${selected}"]`)?.focus(); } });
let elapsed = 0;
el('play').onclick = () => act(() => { game.playing = !game.playing; elapsed = 0; });
el('one').onclick = () => act(() => game.step());
el('five').onclick = () => act(() => game.step(5));
el('speed').onchange = () => { game.speed = Number(el<HTMLSelectElement>('speed').value) as 1 | 2 | 4; elapsed = 0; };
function reset() { act(() => { game.reset(el<HTMLSelectElement>('scenario').value as Scenario); elapsed = 0; syncFields(); el('policy-status').textContent = ''; }); }
el('reset').onclick = reset;
el('scenario').onchange = reset;
setInterval(() => { if (game.playing) { elapsed += 100; if (elapsed >= 1000 / game.speed) { elapsed -= 1000 / game.speed; act(() => game.step()); } } }, 100);
syncFields(); render();
