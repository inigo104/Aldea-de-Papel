import { goods, type Good } from '../sim/engine.js';
import type { Failure } from '../sim/region.js';
import { Game, type Controls, type Scenario } from './game.js';
import { construction, type Tool } from './settlement.js';
import './styles.css';

const game = new Game();
let selected = 'valley';
let inspectorTown = selected;
const names: Record<Good, string> = { grain: 'Grano', bread: 'Pan', wood: 'Madera', iron: 'Hierro', tools: 'Herramientas', salt: 'Sal' };
const buildings: Record<string, string> = { farm: 'Granja', bakery: 'Panadería', mine: 'Mina', woodcutter: 'Aserradero', smith: 'Herrería', saltworks: 'Salinas' };
const buildingName = (id: string) => buildings[id.split('@')[0]!] ?? id;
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
<p id="error" role="alert"></p><section class="objective"><h2>Pan para todos</h2><p>Consigue 10 turnos seguidos de consumo completo de pan en los tres pueblos, manteniendo al menos 36 habitantes.</p><p id="goal" role="status"></p><progress id="progress" max="10" value="0" aria-label="Progreso del objetivo de suministro"></progress></section>
<section class="guide"><h2>Tu plan, una aldea que cobra vida</h2><p><b>Tú decides</b> dónde construir y dónde reservar espacio para vivir. <b>La aldea se encarga</b> de repartir el trabajo, producir, comerciar y atraer habitantes si cubres sus necesidades.</p><ol><li>Alimenta la región: la granja produce grano y la panadería lo convierte en pan.</li><li>Construye un aserradero para reunir madera. La construcción consume madera y herramientas del almacén.</li><li>Reserva solares residenciales. Con bienestar sostenido y materiales, las viviendas aparecen solas; después llegan habitantes.</li></ol><p class="small">Un turno resuelve producción → consumo → población → comercio. Las cargas viajan durante un turno. «Turnos automáticos» repite estos mismos pasos.</p></section>
<section class="settlement"><h2>Diseña Valle Verde</h2><p>Elige una acción y después un solar. La ubicación define el aspecto de la aldea; en esta versión las distancias no afectan a la producción.</p><label>Acción <select id="build-tool"><option value="residential">Reservar solar residencial · gratis</option>${(['woodcutter', 'farm', 'bakery', 'warehouse'] as const).map(kind => `<option value="${kind}">${construction[kind].name} · ${fmt(construction[kind].wood)} madera + ${fmt(construction[kind].tools)} herramientas</option>`).join('')}<option value="clear">Retirar reserva residencial · gratis</option></select></label><p id="build-effect" class="small"></p><div id="plots" class="plots" role="group" aria-label="Solares de Valle Verde, 5 columnas y 4 filas"></div><div id="workshops"></div><p id="housing-status" role="status"></p><p class="small">Cada vivienda automática cuesta 4 de madera y 0,2 de herramientas y añade 4 plazas. Se construye como máximo una por turno cuando queda una plaza libre o ninguna y las necesidades están cubiertas durante los últimos 5 turnos. Los edificios que colocas están listos para el próximo turno. Pausa para editar el plano; solo se pueden retirar reservas vacías.</p></section>
<section class="turn-summary"><h2>Qué ha pasado este turno</h2><p id="turn-summary" role="status"></p></section>
<div class="layout"><div><nav id="towns" aria-label="Seleccionar pueblo"></nav><section id="inspector"></section></div><aside><section><h2>Decisiones de Valle Verde</h2><p>En escasez, mira el grano: prueba subir la granja de 2 a 4 puestos. La prioridad mayor trabaja primero: si la granja precede a la panadería, esta aprovecha su grano en ese turno. Cuando faltan trabajadores, la prioridad también decide su reparto.</p><form id="policy"><div id="fields"></div><button>Aplicar política</button></form><p id="policy-status" role="status"></p><p id="reserve-note" class="small"></p><p class="small">Los otros pueblos se gestionan solos. Los cambios se mantienen hasta reiniciar.</p></section><section><h2>Cuaderno de decisiones</h2><ol id="log"></ol></section></aside></div><section><h2>Cargas en camino</h2><div id="cargo"></div></section><footer>Un turno equivale a un ciclo de producción, consumo y comercio. Las cargas llegan en el turno indicado.</footer>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fields: [keyof Controls, string, number][] = [['farmJobs', 'Puestos de granja', 12], ['bakeryJobs', 'Puestos de panadería', 12], ['farmPriority', 'Prioridad de granja', 10], ['bakeryPriority', 'Prioridad de panadería', 10], ['reserve', 'Reserva de pan (turnos)', 10]];
function syncFields() {
  const c = game.controls();
  el('fields').innerHTML = fields.map(([key, label, max]) => `<label>${label}<input name="${key}" type="number" min="0" max="${max}" step="1" required value="${c[key]}"></label>`).join('');
}
function render() {
  el('clock').textContent = `Turno ${game.state.tick} · ${game.playing ? 'En marcha' : 'Pausado'}`;
  el('play').textContent = game.playing ? 'Pausar' : 'Turnos automáticos';
  el<HTMLButtonElement>('play').disabled = game.failed;
  for (const id of ['one', 'five']) el<HTMLButtonElement>(id).disabled = game.playing || game.failed;
  el('policy').querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(field => { field.disabled = game.failed; });
  if (game.failed) el('policy-status').textContent = 'Partida terminada. Reinicia para cambiar políticas.';
  const valley = game.state.towns.find(t => t.id === 'valley')!;
  const tool = el<HTMLSelectElement>('build-tool').value as Tool;
  el('build-effect').textContent = tool === 'residential' ? 'Reserva espacio: la aldea pagará y construirá una vivienda cuando pueda sostenerla.' : tool === 'clear' ? 'Libera un solar reservado que todavía no tenga vivienda.' : `${construction[tool].effect}. El trabajo se asigna automáticamente; construir no crea trabajadores.`;
  el<HTMLSelectElement>('build-tool').disabled = game.failed || game.playing;
  if (!el('plots').children.length) el('plots').innerHTML = game.plots.map((_, i) => `<button type="button" data-plot="${i}"></button>`).join('');
  const symbols = { empty: '＋', residential: '⌂', house: '⌂', farm: '♧', bakery: '♨', woodcutter: '♧', warehouse: '▤' };
  game.plots.forEach((plot, i) => {
    const button = el('plots').children[i] as HTMLButtonElement;
    const name = plot === 'empty' ? 'Solar libre' : plot === 'residential' ? 'Residencial reservado' : construction[plot].name;
    button.className = `plot ${plot}`;
    button.innerHTML = `<span aria-hidden="true">${symbols[plot]}</span><small>${name}</small>`;
    button.setAttribute('aria-label', `Fila ${Math.floor(i / 5) + 1}, columna ${i % 5 + 1}: ${name}`);
    button.disabled = game.failed || game.playing || plot !== (tool === 'clear' ? 'residential' : 'empty');
  });
  el('housing-status').textContent = game.housingStatus();
  const workshopFocus = document.activeElement?.getAttribute('data-production');
  const workshopList = el('workshops');
  workshopList.innerHTML = valley.village.buildings.filter(b => b.id.includes('@')).map(b =>
    `<p>${esc(buildingName(b.id))} · fila ${Math.floor(Number(b.id.split('@')[1]) / 5) + 1}, columna ${Number(b.id.split('@')[1]) % 5 + 1} · ${b.jobs} puestos <button type="button" data-production="${esc(b.id)}" aria-label="${b.jobs ? 'Pausar' : 'Reanudar'} ${esc(buildingName(b.id))} del solar ${Number(b.id.split('@')[1]) + 1}" ${game.playing || game.failed ? 'disabled' : ''}>${b.jobs ? 'Pausar producción' : 'Reanudar producción'}</button></p>`).join('');
  if (workshopFocus) workshopList.querySelector<HTMLButtonElement>(`[data-production="${workshopFocus}"]`)?.focus({ preventScroll: true });
  const valleyReport = game.report?.towns.valley?.local;
  el('turn-summary').textContent = valleyReport
    ? `Turno ${game.state.tick}: Valle Verde produjo ${fmt(valleyReport.produced.grain)} de grano y ${fmt(valleyReport.produced.bread)} de pan. Sus habitantes comieron ${fmt(valleyReport.consumed.bread)} de ${valleyReport.demography.before.population} de pan necesario. ${reasons[valleyReport.demography.reason]}. ${game.report!.dispatches.length} cargas salieron entre los pueblos; llegarán en el turno indicado más abajo.`
    : 'La partida empieza pausada. En escasez, sube la granja de 2 a 4 puestos en «Decisiones de Valle Verde», aplica la política y avanza un turno. Para ampliar la aldea, empieza por un aserradero.';
  if (game.report) {
    const hungry = game.state.towns.filter(t => (game.report!.towns[t.id]!.local.coverage.bread ?? 0) < 1 - 1e-9);
    const blocked = valleyReport!.production.some(p => p.stopped === 'capacity');
    const money = Object.values(game.report.towns.valley!.failed).includes('money');
    el('turn-summary').textContent += `${hungry.length ? ` Falta pan en ${hungry.map(t => t.name).join(', ')}.` : ' Los tres pueblos cubrieron su consumo de pan.'}${blocked ? ' El almacén está bloqueando producción: pausa talleres que acumulen excedentes o amplía la capacidad.' : ''}${money ? ' No alcanza la tesorería para importar: revisa las ventas y las reservas de pan.' : ''}`;
  }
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
  <h3>Asignación para el próximo turno</h3>${assignments.map(({ b, workers }) => `<p>${esc(buildingName(b.id))}: <b>${workers}/${b.jobs}</b> puestos · prioridad ${b.priority}</p>`).join('')}<p>Sin asignar: ${available} habitantes.</p>
  <h3>Resultado de producción</h3>${r ? r.local.production.map(p => `<p>${esc(buildingName(p.id))}: ${p.workers} asignados, ${p.batches} tandas. ${p.stopped ? stopped[p.stopped] : 'Producción completa'}.</p>`).join('') : '<p>Sin medir.</p>'}
  ${r && Object.keys(r.failed).length ? `<h3>Compras pendientes</h3>${goods.filter(g => r.failed[g]).map(g => `<p>${names[g]}: ${failures[r.failed[g]!]}</p>`).join('')}` : ''}`;
  el('inspector').querySelectorAll<HTMLDivElement>('.table-wrap').forEach((table, i) => { table.scrollLeft = scroll[i] ?? 0; if (i === focusedTable) table.focus({ preventScroll: true }); });
  inspectorTown = selected;
  el('cargo').innerHTML = game.state.cargo.length ? `<ul>${game.state.cargo.map(c => `<li><b>${esc(game.state.towns.find(t => t.id === c.from)!.name)} → ${esc(game.state.towns.find(t => t.id === c.to)!.name)}</b>: ${goods.filter(g => c.stock[g] > 0).map(g => `${names[g]} ${fmt(c.stock[g])}`).join(', ')} · llegada turno ${c.eta} (en ${c.eta - game.state.tick})</li>`).join('')}</ul>` : '<p>No hay cargas en tránsito.</p>';
  el('cargo').innerHTML += `<div class="routes">${game.state.routes.map(route => `<p>${esc(game.state.towns.find(t => t.id === route.a)!.name)} ↔ ${esc(game.state.towns.find(t => t.id === route.b)!.name)}: ${route.capacity} unidades por dirección y turno · viaje ${route.delay} turno.</p>`).join('')}</div>`;
  el('log').innerHTML = game.log.map(s => `<li>${esc(s)}</li>`).join('');
}
function act(fn: () => void) { try { fn(); el('error').textContent = ''; } catch (e) { game.playing = false; el('error').textContent = e instanceof Error ? e.message : 'No se pudo completar la acción.'; } render(); }
el('build-tool').onchange = render;
el('workshops').addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-production]');
  if (button) act(() => game.toggleProduction(button.dataset.production!));
});
el('plots').addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-plot]');
  if (button) act(() => game.place(Number(button.dataset.plot), el<HTMLSelectElement>('build-tool').value as Tool));
});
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
