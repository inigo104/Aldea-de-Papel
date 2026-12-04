import { goods, type Good, type Stock } from '../sim/engine.js';
import { getRelationBonuses, RELATION_LABELS, RELATION_RULES, type FriendlyActionKind, type Failure, type Town, type TownReport } from '../sim/region.js';
import { Game, scenarios, type Scenario } from './game.js';
import { canDemolishPlot, construction, type Tool } from './settlement.js';
import { parseSnapshot, SAVE_KEY } from './persistence.js';
import './styles.css';

const game = new Game();
let selected = 'valley';
let inspectorTown = selected;
let selectedTool: Tool = 'residential';
let workSignature = '';
let pendingFriendly: FriendlyActionKind | undefined;
let friendlyMessage = '';
let friendlyError = false;
const names: Record<Good, string> = { grain: 'Grano', bread: 'Pan', wood: 'Madera', iron: 'Hierro', tools: 'Herramientas', salt: 'Sal' };
const buildings: Record<string, string> = { farm: 'Granja', bakery: 'Panadería', mine: 'Mina', woodcutter: 'Aserradero', smith: 'Herrería', saltworks: 'Salinas' };
const buildingName = (id: string) => {
  const kind = id.split('@')[0]!;
  return Object.hasOwn(buildings, kind) ? buildings[kind]! : id;
};
const failures: Record<Failure, string> = { disabled: 'Comercio detenido', 'no-route': 'Sin ruta', 'no-seller': 'Sin vendedor con excedentes', reserve: 'El vendedor conserva sus reservas', price: 'Precio fuera del límite', money: 'Tesorería insuficiente', route: 'Ruta llena', space: 'Almacén lleno o reservado', extinct: 'Pueblo sin habitantes' };
const reasons: Record<string, string> = { extinct: 'Sin habitantes', 'warming-up': 'Reuniendo datos de consumo', hunger: 'Escasez de pan sostenida', emigration: 'Emigración por hambre', needs: 'Faltan sal o herramientas', housing: 'Viviendas completas', growing: 'Preparando crecimiento', growth: 'Nuevo habitante' };
const stopped = { workers: 'Faltan trabajadores', inputs: 'Faltan materias primas', capacity: 'Almacén sin espacio' };
const fmt = (n: number) => n.toLocaleString('es', { maximumFractionDigits: 2 });
const pct = (n: number | undefined) => n === undefined ? (game.report ? 'No aplicable' : 'Sin medir')
  : n >= 1 - 1e-9 ? '100 %' : n > 0.9999 ? '<100 %' : `${fmt(n * 100)} %`;
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const materials = (stock: Partial<Stock>) => goods.filter(g => (stock[g] ?? 0) > 0)
  .map(g => `${fmt(stock[g]!)} ${names[g].toLowerCase()}`).join(' · ');
function relationSection(t: Town, report?: TownReport): string {
  if (t.id !== 'port' && t.id !== 'peak') return '';
  const relation = t.relation!;
  const latest = game.lastFriendlyAction;
  const actionNow = latest?.partnerId === t.id && latest.tick === game.state.tick ? latest : undefined;
  const bonuses = getRelationBonuses(game.state, t.id);
  const wait = Math.max(0, relation.cooldownUntilTick - game.state.tick);
  const agreement = Math.max(0, relation.agreementUntilTick - game.state.tick);
  const recentGifts = relation.recentGifts.filter(tick => tick > game.state.tick - RELATION_RULES.giftWindowTicks);
  const giftWindowWait = recentGifts.length >= RELATION_RULES.maxRecentGifts
    ? Math.max(0, recentGifts[0]! + RELATION_RULES.giftWindowTicks - game.state.tick) : 0;
  const blocked = game.failed ? 'Partida terminada: reinicia para realizar acciones.' : game.playing ? 'Reloj en marcha: pausa para realizar acciones.' : wait ? `En espera: faltan ${wait} turnos (ticks).` : '';
  const controls = (kind: FriendlyActionKind, label: string, cost: string, detail: string) => {
    const reason = blocked
      || (kind === 'agreement' && agreement ? `Acuerdo ya activo durante ${agreement} turnos más.` : '')
      || (kind === 'gift' && giftWindowWait ? `Límite de 2 envíos en ${RELATION_RULES.giftWindowTicks} turnos: faltan ${giftWindowWait} turnos.` : '');
    return `<div class="friendly-action"><h4>${label}</h4><p id="${kind}-terms"><b>Coste: ${cost}.</b> ${detail}</p>
      <button id="friendly-${kind}" type="button" data-friendly="${kind}" aria-describedby="${kind}-terms ${kind}-reason" ${reason ? 'disabled' : ''}>${label}</button>
      <p id="${kind}-reason" class="small">${reason || 'Disponible con confirmación del coste.'}</p>
      ${pendingFriendly === kind && !reason ? `<div class="friendly-confirm"><p>Confirmar ${label.toLowerCase()} a ${esc(t.name)}: se descontarán <b>${cost}</b> de Valle Verde ahora.</p><button id="friendly-confirm-${kind}" type="button" data-confirm-friendly="${kind}">Confirmar: pagar ${cost}</button> <button id="friendly-cancel" type="button" data-cancel-friendly="${kind}">Cancelar</button></div>` : ''}</div>`;
  };
  return `<section class="partner-relation" aria-labelledby="relation-title"><h3 id="relation-title">Relación e influencia indirecta</h3>
    <p><b>${RELATION_LABELS[relation.tier]} · ${fmt(relation.score)}/100</b>${agreement ? ` · Acuerdo preferente activo: ${agreement} turnos restantes` : ''}.</p>
    <p>Variación del último turno: ${report?.relation ? `${report.relation.delta > 0 ? '+' : ''}${fmt(report.relation.delta)}` : 'sin medir'}.</p>
    <ul>${(report?.relation?.causes ?? ['Relación inicial neutral. Avanza un turno para consultar sus causas.']).map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    ${actionNow ? `<p>Acción recién aplicada: ${actionNow.relation.delta > 0 ? '+' : ''}${fmt(actionNow.relation.delta)} afinidad.</p><ul>${actionNow.relation.causes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    <h4>Bonificaciones activas</h4>${bonuses.descriptions.length ? `<ul>${bonuses.descriptions.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : '<p>Aún no hay bonificaciones activas. Son opcionales.</p>'}
    <p class="hint">Estas acciones son opcionales: no controlas al socio, sus edificios, puestos ni políticas. No es obligatorio comerciar ni conseguir afinidad para ganar en Valle Verde.</p>
    ${controls('gift', 'Envío solidario', '6 pan', '+8 afinidad; +4 si es el segundo envío en 30 turnos (máximo dos). Llegada: 1 turno. Espera: 10 turnos compartida entre acciones.')}
    ${controls('agreement', 'Acuerdo preferente', '12 monedas', 'Transferidas al socio. +4 afinidad, hasta 10 % de descuento y +2 de caudal de ruta. Duración: 15 turnos. Espera: 15 turnos compartida entre acciones.')}
    <p id="friendly-status" tabindex="-1" role="${friendlyError ? 'alert' : 'status'}">${esc(friendlyMessage)}</p>
  </section>`;
}
function neighborDecisions(town: Town, report?: TownReport): string {
  if (!town.autonomous) return '';
  const a = town.autonomy, decisions = report?.autonomy;
  const wait = a?.lastExpansionTick === null || !a ? 0 : Math.max(0, a.cooldownTicks - (game.state.tick - a.lastExpansionTick));
  return `<section class="neighbor-decisions" aria-labelledby="neighbor-decisions-title"><h3 id="neighbor-decisions-title">Decisiones propias del socio</h3>
    <p class="small">Gestión autónoma · solo consulta. Este socio cubre su propio alimento.</p>
    ${a ? `<p>Ampliaciones / límite de suelo: <b>${a.expansions} / ${a.landLimit}</b>. Viviendas: <b>${town.village.housing} / ${a.housingLimit}</b> plazas. Límite de almacén: ${fmt(a.capacityLimit)}.</p><p>Cadencia: una ampliación cada ${a.cooldownTicks} turnos. ${wait ? `En espera: faltan ${wait} turnos.` : 'Sin espera de cadencia pendiente.'}</p>` : '<p>Límites de expansión sin medir.</p>'}
    ${decisions ? `<ul>${decisions.actions.length ? decisions.actions.map(action => `<li><b>${esc(action.message)}</b><p>Motivo: ${esc(action.reason)}</p>${action.cost && materials(action.cost) ? `<p class="small">Coste: ${materials(action.cost)}.</p>` : ''}</li>`).join('') : '<li>Mantuvo su operación sin ajustes este turno.</li>'}</ul><p class="small">Materiales gastados este turno: ${materials(decisions.spent) || 'ninguno'}.</p>${decisions.blocked ? `<p class="neighbor-blocked"><b>Próxima expansión frenada:</b> ${esc(decisions.blocked)}</p>` : ''}` : '<p>Avanza un turno para consultar sus decisiones y el motivo de espera de expansión.</p>'}
  </section>`;
}
const root = document.querySelector<HTMLDivElement>('#app')!;
root.innerHTML = `<header><p class="eyebrow">Tu ciudad y sus oportunidades</p><h1>Aldea de papel</h1><p>Valle Verde es tu ciudad. Sostén a sus habitantes, diseña su crecimiento y consulta a sus socios externos.</p></header>
<main><section class="toolbar" aria-label="Reloj y escenario"><label>Escenario <select id="scenario">${Object.entries(scenarios).map(([id, s]) => `<option value="${id}">${s.name}</option>`).join('')}</select></label><button id="play">Jugar</button><button id="one">+1 turno</button><button id="five">+5 turnos</button><label>Velocidad <select id="speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label><button id="reset">Reiniciar</button><strong id="clock"></strong></section>
<p id="error" role="alert"></p><section class="objective"><h2 id="scenario-name"></h2><p id="scenario-summary"></p><p id="scenario-objective"></p><p id="scenario-failure" class="small"></p><p id="scenario-hint" class="hint"></p><p id="goal" role="status"></p><progress id="progress" max="10" value="0" aria-label="Progreso del objetivo de suministro"></progress></section>
<section class="save-game" aria-labelledby="save-title"><h2 id="save-title">Guardar y cargar partida</h2><p class="small">Guarda en este navegador o conserva un archivo JSON. Al cargar, el reloj queda pausado y los formularios muestran las políticas guardadas.</p><div class="save-actions"><button id="save-local" type="button">Guardar en navegador</button><button id="load-local" type="button" disabled>Cargar guardado</button><button id="export-json" type="button">Exportar JSON</button></div><p id="local-save-status" class="small"></p><label for="import-file">Importar archivo JSON</label><input id="import-file" type="file" accept="application/json,.json"><details><summary>Ver, copiar o pegar JSON</summary><label for="snapshot-json">JSON de la partida</label><textarea id="snapshot-json" rows="6" spellcheck="false"></textarea><button id="import-json" type="button">Importar texto JSON</button></details><p id="save-status" role="status"></p><p id="save-error" role="alert"></p></section>
<section class="city-state" aria-labelledby="city-title"><p class="eyebrow">Tu ciudad</p><h2 id="city-title">Valle Verde · estado y necesidades</h2><div id="city-stats" class="stats"></div><p id="city-needs"></p><p id="city-storage" role="status"></p></section>
<section class="milestones" aria-labelledby="milestones-title"><h2 id="milestones-title">Hitos de Valle Verde</h2><p class="small">Se comprueban al cerrar cada turno y conservan el primer turno de logro. Solo cuenta tu ciudad.</p><div id="milestones"></div></section>
<section class="guide"><h2>Tu plan, una aldea que cobra vida</h2><p><b>Tú decides</b> dónde construir y dónde reservar espacio para vivir. <b>La aldea se encarga</b> de repartir el trabajo, producir, comerciar y atraer habitantes si cubres sus necesidades.</p><ol><li>Alimenta Valle Verde: la granja produce grano y la panadería lo convierte en pan.</li><li>Construye un aserradero para reunir madera. La construcción consume madera y herramientas del almacén.</li><li>Reserva un solar residencial. Con bienestar durante 5 turnos y 4 de madera + 0,2 herramientas aparece una vivienda (+4 plazas); llega un habitante cada 10 turnos de necesidades cubiertas.</li></ol><p>Ruta de expansión en Equilibrio: construye un aserradero y reserva un solar; al cerrar el turno 6 ya tendrás vivienda y 9 de madera. Pausa entonces el aserradero para evitar excedentes: puedes llegar a 16 habitantes en el turno 45. La cadena base produce hasta 24 panes por turno. Las reservas iniciales de 4,8 sal y 2,4 herramientas dan margen para construir y crecer; el crecimiento aumenta también el consumo de sal y herramientas. Antes de ampliar de nuevo, asegura esas importaciones: las reservas se agotan.</p><p class="small">Un turno resuelve producción → consumo → población → comercio. Las cargas viajan durante un turno. «Turnos automáticos» repite estos mismos pasos.</p></section>
<section class="settlement"><h2>Diseña Valle Verde</h2><p>Elige una acción y después un solar. La ubicación define el aspecto de la aldea; en esta versión las distancias no afectan a la producción.</p><div id="build-tools" class="build-tools" role="group" aria-label="Acción sobre el plano"><button type="button" data-tool="residential" aria-pressed="true">Reservar solar residencial<small>Gratis · vivienda autónoma</small></button>${(['woodcutter', 'farm', 'bakery', 'warehouse'] as const).map(kind => `<button type="button" data-tool="${kind}" aria-pressed="false">${construction[kind].name}<small>${fmt(construction[kind].wood)} madera + ${fmt(construction[kind].tools)} herramientas</small><small>${construction[kind].effect}</small></button>`).join('')}<button type="button" data-tool="clear" aria-pressed="false">Retirar reserva<small>Gratis · solo reservas sin construir</small></button><button type="button" data-tool="demolish" class="danger" aria-pressed="false">Demoler edificio<small>Sin devolución de materiales</small></button></div><p id="build-effect" class="small"></p><p id="plot-error" role="alert"></p><div id="plots" class="plots" role="group" aria-label="Solares de Valle Verde, 5 columnas y 4 filas"></div><div id="workshops"></div><p id="housing-status" role="status"></p><p class="small">Cada vivienda automática cuesta 4 de madera y 0,2 de herramientas y añade 4 plazas. Se construye como máximo una por turno cuando queda una plaza libre o ninguna y las necesidades están cubiertas durante los últimos 5 turnos. Los edificios que colocas están listos para el próximo turno. Pausa para editar el plano. Demoler no devuelve materiales: se protegen las viviendas ocupadas y la capacidad del almacén comprometida con stock o cargas en tránsito. La granja y panadería base se detienen poniendo sus puestos a 0.</p></section>
<section class="turn-summary"><h2>Qué ha pasado este turno</h2><p id="turn-summary" role="status"></p></section>
<section class="decisions"><h2>Decisiones de Valle Verde</h2><p>Estas políticas solo afectan a tu ciudad. Aplica cambios y avanza turnos para comprobar sus consecuencias.</p><h3>Trabajo y prioridades</h3><p class="small">La prioridad mayor recibe trabajadores y produce primero. La granja debe aportar grano antes de que la panadería lo use. Los talleres del plano admiten 2 puestos; los edificios base, hasta 12.</p><form id="policy"><div id="fields"></div><button>Aplicar trabajo</button></form><p id="policy-status" role="status"></p><h3>Comercio, objetivos y reservas</h3><p class="small">El objetivo fija el stock deseado y afecta a la cotización. La reserva protege existencias antes de vender. Los precios se expresan en monedas por unidad.</p><form id="trade-policy"><div id="trade-fields"></div><button>Aplicar comercio</button></form><p id="trade-status" role="status"></p><p id="reserve-note" class="small"></p></section><section class="evolution"><h2>Evolución reciente</h2><div class="table-wrap" tabindex="0" role="region" aria-label="Evolución reciente, tabla desplazable"><table><caption>Últimos 12 turnos · solo Valle Verde</caption><thead><tr><th>Turno</th><th>Habitantes de Valle Verde</th><th>Consumo de pan local</th><th>Pan en Valle Verde</th><th>Tesorería de Valle Verde</th><th>Cargas de Valle Verde</th></tr></thead><tbody id="history"></tbody></table></div></section><div class="layout consultation"><div><h2>Inspector de consulta</h2><p>Consulta tu ciudad o sus socios externos. Puerto Blanco y Pico Gris tienen gestión autónoma: sus problemas no son condiciones de fracaso.</p><nav id="towns" aria-label="Consultar tu ciudad o un socio externo"></nav><section id="inspector"></section></div><aside><section><h2>Cuaderno de decisiones</h2><ol id="log"></ol></section></aside></div><section><h2>Cargas en camino</h2><div id="cargo"></div></section></main><footer>Un turno equivale a un ciclo de producción, consumo y comercio. Las cargas llegan en el turno indicado.</footer>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
// Forms are synchronized only after explicit decisions or changes to the buildings.
// A clock tick updates measured cells, preserving both focus and unfinished edits.
function syncFields(work = true, trade = true, options: { preserveWorkDrafts?: boolean; resetWorkJobsIds?: Set<string> } = {}) {
  const active = document.activeElement?.id;
  if (work) {
    const workScroll = el('fields').querySelector<HTMLElement>('.table-wrap')?.scrollLeft ?? 0;
    const drafts = new Map<string, { jobs?: string; priority?: string }>();
    if (options.preserveWorkDrafts) {
      el('fields').querySelectorAll<HTMLInputElement>('input[data-work-id]').forEach(input => {
        const id = input.dataset.workId!;
        const entry = drafts.get(id) ?? {};
        if (input.dataset.workField === 'jobs' && !options.resetWorkJobsIds?.has(id)) entry.jobs = input.value;
        else if (input.dataset.workField === 'priority') entry.priority = input.value;
        drafts.set(id, entry);
      });
    }
    const entries = game.workPolicies();
    workSignature = entries.map(e => e.id).join(',');
    el('fields').innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="Políticas de trabajo, tabla desplazable"><table><caption>Todos los edificios productivos de Valle Verde</caption><thead><tr><th>Edificio</th><th>Puestos</th><th>Prioridad (0–10)</th></tr></thead><tbody>${entries.map((e, i) => {
      const draft = drafts.get(e.id);
      const jobs = draft?.jobs ?? String(e.jobs);
      const priority = draft?.priority ?? String(e.priority);
      const label = `${buildingName(e.id)}${e.id.includes('@') ? ` del solar ${Number(e.id.split('@')[1]) + 1}` : ' base'}`;
      return `<tr><th>${esc(buildingName(e.id))}${e.id.includes('@') ? ` · solar ${Number(e.id.split('@')[1]) + 1}` : ' · base'}</th><td><label class="sr-only" for="jobs-${i}">Puestos de ${esc(label)}</label><input id="jobs-${i}" name="jobs-${i}" data-work-id="${esc(e.id)}" data-work-field="jobs" type="number" min="0" max="${e.maxJobs}" step="1" required value="${esc(jobs)}"></td><td><label class="sr-only" for="priority-${i}">Prioridad de ${esc(label)}</label><input id="priority-${i}" name="priority-${i}" data-work-id="${esc(e.id)}" data-work-field="priority" type="number" min="0" max="10" step="1" required value="${esc(priority)}"></td></tr>`;
    }).join('')}</tbody></table></div>`;
    const wrap = el('fields').querySelector<HTMLElement>('.table-wrap');
    if (wrap) wrap.scrollLeft = workScroll;
  }
  if (trade) {
    const tradeScroll = el('trade-fields').querySelector<HTMLElement>('.table-wrap')?.scrollLeft ?? 0;
    const p = game.tradePolicies();
    const number = (g: Good, key: 'target' | 'reserve' | 'maxBuy' | 'minSell', label: string) => {
      const bread = g === 'bread' && key === 'reserve';
      const value = bread ? p.breadReserveTicks : p.goods[g][key]!;
      return `<label class="sr-only" for="${g}-${key}">${label} de ${names[g]}${bread ? ', turnos' : ''}</label><input id="${g}-${key}" name="${g}-${key}" type="number" min="${key === 'target' ? '0.000000001' : '0'}" max="${bread ? 10 : 1000}" step="${bread ? 1 : '0.000000001'}" required value="${key === 'minSell' && !p.goods[g].allowExport ? 0 : value}">`;
    };
    el('trade-fields').innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-label="Políticas comerciales, tabla desplazable"><table><caption>Reservas de pan en turnos; las demás, en unidades</caption><thead><tr><th>Bien</th><th>Stock actual</th><th>Cotización</th><th>Objetivo</th><th>Reserva</th><th>Compra máx.</th><th>Exportar</th><th>Venta mín.</th></tr></thead><tbody>${goods.map(g => `<tr><th>${names[g]}</th><td id="stock-${g}"></td><td id="quote-${g}"></td><td>${number(g, 'target', 'Objetivo')}</td><td>${number(g, 'reserve', 'Reserva')}</td><td>${number(g, 'maxBuy', 'Compra máxima')}</td><td><label class="sr-only" for="${g}-export">Exportar ${names[g]}</label><input id="${g}-export" name="${g}-export" type="checkbox" ${p.goods[g].allowExport ? 'checked' : ''}></td><td>${number(g, 'minSell', 'Venta mínima')}</td></tr>`).join('')}</tbody></table></div>`;
    const wrap = el('trade-fields').querySelector<HTMLElement>('.table-wrap');
    if (wrap) wrap.scrollLeft = tradeScroll;
    syncExportFields();
  }
  if (active) document.getElementById(active)?.focus({ preventScroll: true });
}
function syncExportFields() {
  for (const g of goods) el<HTMLInputElement>(`${g}-minSell`).disabled = game.failed || !el<HTMLInputElement>(`${g}-export`).checked;
}
function renderReserveNote() {
  const valley = game.state.towns.find(t => t.id === 'valley')!;
  const target = el<HTMLInputElement>('bread-target').valueAsNumber;
  const ticks = el<HTMLInputElement>('bread-reserve').valueAsNumber;
  if (!Number.isFinite(target) || !Number.isInteger(ticks) || target <= 0 || target > 1000 || ticks < 0 || ticks > 10) {
    el('reserve-note').textContent = 'Completa un objetivo de pan válido y una reserva entera de 0 a 10 turnos para calcular el pan protegido.';
    return;
  }
  const reserve = ticks * valley.village.population * (valley.village.demandPerPerson.bread ?? 0);
  const pending = target !== valley.policy.target.bread || ticks !== valley.policy.breadReserveTicks;
  el('reserve-note').textContent = `${pending ? 'Propuesta sin aplicar' : 'Política vigente'}: pan protegido antes de vender ${fmt(Math.max(target, reserve))}. Se conserva el mayor entre la reserva (${fmt(reserve)}) y el objetivo (${fmt(target)}).`;
}
function render() {
  el('clock').textContent = `Turno ${game.state.tick} · ${game.playing ? 'En marcha' : 'Pausado'}`;
  el('play').textContent = game.playing ? 'Pausar' : 'Turnos automáticos';
  el<HTMLButtonElement>('play').disabled = game.failed;
  for (const id of ['one', 'five']) el<HTMLButtonElement>(id).disabled = game.playing || game.failed;
  if (workSignature !== game.workPolicies().map(e => e.id).join(',')) syncFields(true, false, { preserveWorkDrafts: true });
  const scenario = scenarios[game.scenario];
  for (const key of ['name', 'summary', 'objective', 'failure', 'hint'] as const) el(`scenario-${key}`).textContent = scenario[key];
  el('trade-policy').querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(field => { field.disabled = game.failed; });
  syncExportFields();
  el('policy').querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button').forEach(field => { field.disabled = game.failed; });
  if (game.failed) el('policy-status').textContent = 'Partida terminada. Reinicia para cambiar políticas.';
  const valley = game.state.towns.find(t => t.id === 'valley')!;
  const local = valley.village;
  const localReport = game.report?.towns.valley?.local;
  const stock = goods.reduce((sum, g) => sum + local.stock[g], 0);
  const incoming = game.state.cargo.filter(c => c.to === 'valley').reduce((sum, c) => sum + goods.reduce((a, g) => a + c.stock[g], 0), 0);
  const free = local.capacity - stock - incoming;
  el('city-stats').innerHTML = `<p>Habitantes / plazas<strong>${local.population} / ${local.housing}</strong></p><p>Pan en almacén<strong>${fmt(local.stock.bread)} · demanda ${local.population}/turno</strong></p><p>Tesorería<strong>${fmt(valley.cash)} monedas</strong></p><p>Materiales de construcción<strong>${fmt(local.stock.wood)} madera · ${fmt(local.stock.tools)} herramientas</strong></p>`;
  el('city-needs').textContent = `Necesidades del último turno: pan ${pct(localReport?.coverage.bread)} · sal ${pct(localReport?.coverage.salt)} · herramientas ${pct(localReport?.coverage.tools)}. Plazas libres: ${Math.max(0, local.housing - local.population)}.`;
  el('milestones').innerHTML = game.milestoneProgress().map(m => `<article class="milestone${m.completedAt !== null ? ' achieved' : ''}"><h3>${m.name}</h3><p>${m.condition}</p><progress max="1" value="${m.completedAt !== null ? 1 : m.progress}" aria-label="Progreso de ${m.name}"></progress><p class="small">${esc(m.detail)}</p><strong>${m.completedAt !== null ? `Alcanzado · turno ${m.completedAt}` : `Pendiente · ${Math.floor(m.progress * 100)} %`}</strong></article>`).join('');
  el('city-storage').textContent = `Almacén: ${fmt(stock)} / ${fmt(local.capacity)}. Reservado a llegadas: ${fmt(incoming)}. Espacio libre real: ${fmt(free)}. ${free < 30 || localReport?.production.some(p => p.stopped === 'capacity') ? 'Aviso: los excedentes amenazan la cadena de pan. Pausa talleres o amplía el almacén (+100; 8 madera y 0,4 herramientas).' : 'Pausa el aserradero cuando tengas madera suficiente; acumular excedentes ocupa espacio compartido con el pan.'}`;
  const tool = selectedTool;
  el('build-effect').textContent = tool === 'residential' ? 'Reserva gratis. La vivienda automática cuesta 4 madera + 0,2 herramientas y añade 4 plazas; requiere 5 turnos de bienestar y una plaza libre o ninguna.' : tool === 'clear' ? 'Libera un solar reservado que todavía no tenga vivienda.' : tool === 'demolish' ? 'Demolición irreversible: no devuelve materiales. Pulsa un edificio para demolerlo o ver qué lo protege (viviendas ocupadas, edificios base o capacidad de almacén comprometida con stock y cargas en tránsito).' : `${construction[tool].effect}. El trabajo se asigna automáticamente; construir no crea trabajadores.`;
  el('build-tools').querySelectorAll<HTMLButtonElement>('button').forEach(button => { button.disabled = game.failed || game.playing; button.setAttribute('aria-pressed', String(button.dataset.tool === selectedTool)); });
  if (!el('plots').children.length) el('plots').innerHTML = game.plots.map((_, i) => `<button type="button" data-plot="${i}"></button>`).join('');
  const symbols = { empty: '＋', residential: '⌂', house: '⌂', farm: '♧', bakery: '♨', woodcutter: '♧', warehouse: '▤' };
  game.plots.forEach((plot, i) => {
    const button = el('plots').children[i] as HTMLButtonElement;
    const name = plot === 'empty' ? 'Solar libre' : plot === 'residential' ? 'Residencial reservado' : construction[plot].name;
    const paused = valley.village.buildings.find(b => b.id === `${plot}@${i}` || (i === 11 && b.id === 'farm') || (i === 12 && b.id === 'bakery'))?.jobs === 0;
    const built = plot !== 'empty' && plot !== 'residential';
    const demolishable = tool === 'demolish' && built && canDemolishPlot(game.state, game.plots, i);
    const demolishBlocked = tool === 'demolish' && built && !demolishable;
    button.className = `plot ${plot}${demolishable ? ' demolishable' : demolishBlocked ? ' demolish-blocked' : ''}`;
    button.innerHTML = `<span aria-hidden="true">${symbols[plot]}</span><small>${name}${paused ? ' · Pausado' : demolishBlocked ? ' · Protegido' : ''}</small>`;
    button.setAttribute('aria-label', `Fila ${Math.floor(i / 5) + 1}, columna ${i % 5 + 1}: ${name}${paused ? ' · Pausado' : ''}${demolishBlocked ? ' · Protegido, pulsa para ver el motivo' : ''}`);
    button.disabled = game.failed || game.playing || (tool === 'demolish' ? !built : plot !== (tool === 'clear' ? 'residential' : 'empty'));
  });
  el('housing-status').textContent = game.housingStatus();
  const workshopFocus = document.activeElement?.getAttribute('data-production');
  const workshopList = el('workshops');
  workshopList.innerHTML = valley.village.buildings.filter(b => b.id.includes('@')).map(b =>
    `<p>${esc(buildingName(b.id))} · fila ${Math.floor(Number(b.id.split('@')[1]) / 5) + 1}, columna ${Number(b.id.split('@')[1]) % 5 + 1} · ${b.jobs} puestos <button type="button" data-production="${esc(b.id)}" aria-label="${b.jobs ? 'Pausar' : 'Reanudar'} ${esc(buildingName(b.id))} del solar ${Number(b.id.split('@')[1]) + 1}" ${game.playing || game.failed ? 'disabled' : ''}>${b.jobs ? 'Pausar producción' : 'Reanudar producción'}</button></p>`).join('');
  if (workshopFocus) workshopList.querySelector<HTMLButtonElement>(`[data-production="${workshopFocus}"]`)?.focus({ preventScroll: true });
  const valleyReport = game.report?.towns.valley?.local;
  el('turn-summary').textContent = valleyReport
    ? `Turno ${game.state.tick}: Valle Verde produjo ${fmt(valleyReport.produced.grain)} de grano y ${fmt(valleyReport.produced.bread)} de pan. Sus habitantes comieron ${fmt(valleyReport.consumed.bread)} de ${valleyReport.demography.before.population} de pan necesario. ${reasons[valleyReport.demography.reason]}. ${game.report!.dispatches.filter(c => c.from === 'valley' || c.to === 'valley').length} cargas de Valle Verde salieron; llegarán en el turno indicado más abajo.`
    : `La partida empieza pausada. ${scenario.hint}`;
  if (game.report) {
    const hungry = (valleyReport!.coverage.bread ?? 0) < 1 - 1e-9;
    const blocked = valleyReport!.production.some(p => p.stopped === 'capacity');
    const money = Object.values(game.report.towns.valley!.failed).includes('money');
    el('turn-summary').textContent += `${hungry ? ' Falta pan en Valle Verde.' : ' Valle Verde cubrió su consumo de pan.'}${blocked ? ' El almacén está bloqueando producción: pausa talleres que acumulen excedentes o amplía la capacidad.' : ''}${money ? ' No alcanza la tesorería para importar: revisa las ventas y las reservas de pan.' : ''}`;
  }
  for (const g of goods) {
    el(`stock-${g}`).textContent = fmt(valley.village.stock[g]);
    el(`quote-${g}`).textContent = game.report ? fmt(game.report.quotes.valley![g]) : 'Sin medir';
  }
  el('history').innerHTML = game.history.length ? [...game.history].reverse().map(h => `<tr><th>${h.tick}</th><td>${h.valleyPopulation}</td><td>${pct(h.valleyBreadCoverage)}</td><td>${fmt(h.valleyBread)}</td><td>${fmt(h.valleyCash)}</td><td>${h.valleyCargoCount}</td></tr>`).join('') : '<tr><td colspan="6">Avanza un turno para observar la evolución.</td></tr>';
  renderReserveNote();
  el('goal').textContent = game.failed ? 'Fracaso: Valle Verde ha quedado vacía. Reinicia para volver a jugar.' : `${game.won ? `¡Objetivo conseguido! 10/10. Racha actual: ${game.streak} turnos` : `${game.streak}/10 turnos seguidos`} · Valle Verde: ${valley.village.population} habitantes · mínimo 12 al inicio y cierre`;
  el<HTMLProgressElement>('progress').value = game.failed ? 0 : game.won ? 10 : Math.min(10, game.streak);
  if (!el('towns').children.length) el('towns').innerHTML = `<div class="local-choice"><button data-town="valley"></button></div><div class="external-partners"><h3>Socios externos · influencia indirecta</h3>${game.state.towns.filter(t => t.id !== 'valley').map(t => `<button data-town="${esc(t.id)}"></button>`).join('')}</div>`;
  for (const t of game.state.towns) {
    const button = el('towns').querySelector<HTMLButtonElement>(`[data-town="${t.id}"]`)!;
    button.setAttribute('aria-pressed', String(selected === t.id));
    const actions = game.report?.towns[t.id]?.autonomy?.actions;
    const expanded = actions?.some(a => ['housing', 'food-capacity', 'storage'].includes(a.kind));
    const adjusted = actions?.filter(a => a.kind !== 'steady').length ?? 0;
    const activity = expanded ? 'Se amplió este turno' : adjusted ? `${adjusted} ${adjusted === 1 ? 'ajuste propio' : 'ajustes propios'} este turno` : actions ? 'Sin ajustes este turno' : 'Decisiones aún sin medir';
    button.innerHTML = `<span>${esc(t.name)}</span><small>${t.id === 'valley' ? 'Tu ciudad' : 'Socio externo · autosuficiente'}</small><strong>${t.village.population} habitantes</strong><small>Pan consumido: ${pct(game.report?.towns[t.id]?.local.coverage.bread)}</small>${t.relation ? `<small class="partner-affinity">${RELATION_LABELS[t.relation.tier]} · ${fmt(t.relation.score)}/100${game.state.tick < t.relation.agreementUntilTick ? ' · Acuerdo preferente activo' : ''}</small>` : ''}${t.autonomous ? `<small class="partner-activity">${activity}</small>` : ''}`;
  }
  const t = game.state.towns.find(t => t.id === selected)!, v = t.village, r = game.report?.towns[t.id], d = r?.local.demography;
  const reserved = game.state.cargo.filter(c => c.to === t.id).reduce((sum, c) => sum + goods.reduce((a, g) => a + c.stock[g], 0), 0);
  let available = v.population;
  const assignments = [...v.buildings].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id)).map(b => { const workers = Math.min(available, b.jobs); available -= workers; return { b, workers }; });
  const focusedInspectorId = inspectorTown === selected && el('inspector').contains(document.activeElement) ? document.activeElement?.id : undefined;
  const previousTables = [...el('inspector').querySelectorAll<HTMLDivElement>('.table-wrap')];
  const scroll = inspectorTown === selected ? previousTables.map(table => table.scrollLeft) : [];
  const focusedTable = inspectorTown === selected ? previousTables.findIndex(table => table === document.activeElement) : -1;
  el('inspector').innerHTML = `<h2>${esc(t.name)} <small>${t.id === 'valley' ? 'Tu ciudad' : 'Socio externo · gestión autónoma · solo consulta'}</small></h2><div class="stats"><p>Habitantes / viviendas<strong>${v.population} / ${v.housing}</strong></p><p>Tesorería<strong>${fmt(t.cash)} monedas</strong></p><p>Almacén / capacidad<strong>${fmt(goods.reduce((a, g) => a + v.stock[g], 0))} / ${fmt(v.capacity)}</strong></p><p>Espacio reservado a llegadas<strong>${fmt(reserved)}</strong></p></div>
  <p>Pan del último turno: <b>${pct(r?.local.coverage.bread)}</b> · Cobertura acumulada de ${d?.samples ?? 0}/${v.demography.window} turnos: <b>${pct(d?.coverage.bread)}</b></p><p>${d ? esc(reasons[d.reason] ?? d.reason) : 'Avanza un turno para medir el consumo real.'} Plazas de vivienda libres: ${Math.max(0, v.housing - v.population)}.</p>
  ${relationSection(t, r)}
  ${neighborDecisions(t, r)}
  <div class="table-wrap"><table><caption>Cobertura de necesidades</caption><thead><tr><th>Necesidad</th><th>Último turno</th><th>Ventana de consumo</th></tr></thead><tbody>${(['bread', 'salt', 'tools'] as const).map(g => `<tr><th>${names[g]}</th><td>${pct(r?.local.coverage[g])}</td><td>${pct(d?.coverage[g])}</td></tr>`).join('')}</tbody></table></div>
  <div class="table-wrap"><table><caption>Bienes · flujos del último turno</caption><thead><tr><th>Bien</th><th>Stock</th><th>Cotización</th><th>Producción</th><th>Insumos</th><th>Consumo</th></tr></thead><tbody>${goods.map(g => `<tr><th>${names[g]}</th><td>${fmt(v.stock[g])}</td><td>${game.report ? fmt(game.report.quotes[t.id]![g]) : '—'}</td><td>${r ? fmt(r.local.produced[g]) : '—'}</td><td>${r ? fmt(r.local.inputs[g]) : '—'}</td><td>${r ? fmt(r.local.consumed[g]) : '—'}</td></tr>`).join('')}</tbody></table></div>
  <p class="small">Cotizaciones al inicio del último turno, en monedas por unidad. Compras: ${r ? fmt(r.cash.purchases) : '—'} · Ventas: ${r ? fmt(r.cash.sales) : '—'}.</p>
  <h3>Asignación para el próximo turno</h3>${assignments.map(({ b, workers }) => `<p>${esc(buildingName(b.id))}: <b>${workers}/${b.jobs}</b> puestos · prioridad ${b.priority}</p>`).join('')}<p>Sin asignar: ${available} habitantes.</p>
  <h3>Resultado de producción</h3>${r ? r.local.production.map(p => `<p>${esc(buildingName(p.id))}: ${p.workers} asignados, ${p.batches} tandas. ${p.stopped ? stopped[p.stopped] : 'Producción completa'}.</p>`).join('') : '<p>Sin medir.</p>'}
  ${r && Object.keys(r.failed).length ? `<h3>Compras pendientes</h3>${goods.filter(g => r.failed[g]).map(g => `<p>${names[g]}: ${failures[r.failed[g]!]}</p>`).join('')}` : ''}`;
  el('inspector').querySelectorAll<HTMLDivElement>('.table-wrap').forEach((table, i) => { table.tabIndex = 0; table.scrollLeft = scroll[i] ?? 0; if (i === focusedTable) table.focus({ preventScroll: true }); });
  if (focusedInspectorId) document.getElementById(focusedInspectorId)?.focus({ preventScroll: true });
  inspectorTown = selected;
  el('cargo').innerHTML = game.state.cargo.length ? `<ul>${game.state.cargo.map(c => `<li class="${c.kind === 'gift' ? 'gift-cargo' : 'trade-cargo'}"><b>${c.kind === 'gift' ? 'Envío solidario · ' : 'Comercio · '}${esc(game.state.towns.find(t => t.id === c.from)!.name)} → ${esc(game.state.towns.find(t => t.id === c.to)!.name)}</b>: ${goods.filter(g => c.stock[g] > 0).map(g => `${names[g]} ${fmt(c.stock[g])}`).join(', ')} · llegada turno ${c.eta} (en ${c.eta - game.state.tick})</li>`).join('')}</ul>` : '<p>No hay cargas en tránsito.</p>';
  el('cargo').innerHTML += `<div class="routes">${game.state.routes.map(route => `<p>${esc(game.state.towns.find(t => t.id === route.a)!.name)} ↔ ${esc(game.state.towns.find(t => t.id === route.b)!.name)}: ${route.capacity} unidades por dirección y turno · viaje ${route.delay} turno.</p>`).join('')}</div>`;
  el('log').innerHTML = game.log.map(s => `<li>${esc(s)}</li>`).join('');
  document.querySelectorAll<HTMLElement>('.table-wrap').forEach(wrap => { wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); if (!wrap.hasAttribute('aria-label')) wrap.setAttribute('aria-label', `${wrap.querySelector('caption')?.textContent ?? 'Datos'}, tabla desplazable`); });
}
function act(fn: () => void, errorId: 'error' | 'plot-error' = 'error') {
  el('error').textContent = '';
  el('plot-error').textContent = '';
  let failed = false;
  try { fn(); } catch (e) { failed = true; game.playing = false; el(errorId).textContent = e instanceof Error ? e.message : 'No se pudo completar la acción.'; }
  render();
  if (failed) el(errorId).scrollIntoView({ block: 'nearest' });
}
el('build-tools').addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-tool]');
  if (button) { selectedTool = button.dataset.tool as Tool; el('plot-error').textContent = ''; render(); }
});
el('trade-policy').addEventListener('change', syncExportFields);
el('trade-policy').addEventListener('input', renderReserveNote);
el('workshops').addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-production]');
  if (button) {
    const id = button.dataset.production!;
    act(() => { game.toggleProduction(id); syncFields(true, false, { preserveWorkDrafts: true, resetWorkJobsIds: new Set([id]) }); }, 'plot-error');
  }
});
el('plots').addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-plot]');
  if (button) act(() => game.place(Number(button.dataset.plot), selectedTool), 'plot-error');
});
el('policy').addEventListener('submit', event => {
  event.preventDefault();
  act(() => {
    game.applyWorkPolicies(game.workPolicies().map((e, i) => ({ id: e.id, jobs: el<HTMLInputElement>(`jobs-${i}`).valueAsNumber, priority: el<HTMLInputElement>(`priority-${i}`).valueAsNumber })));
    syncFields(true, false);
    el('policy-status').textContent = 'Trabajo aplicado. Se usará en el próximo turno.';
  });
});
el('trade-policy').addEventListener('submit', event => {
  event.preventDefault();
  act(() => {
    const input = game.tradePolicies();
    input.breadReserveTicks = el<HTMLInputElement>('bread-reserve').valueAsNumber;
    for (const g of goods) {
      input.goods[g] = { target: el<HTMLInputElement>(`${g}-target`).valueAsNumber, reserve: g === 'bread' ? 0 : el<HTMLInputElement>(`${g}-reserve`).valueAsNumber,
        maxBuy: el<HTMLInputElement>(`${g}-maxBuy`).valueAsNumber, allowExport: el<HTMLInputElement>(`${g}-export`).checked, minSell: el<HTMLInputElement>(`${g}-minSell`).valueAsNumber };
    }
    game.applyTradePolicies(input); syncFields(false, true);
    el('trade-status').textContent = 'Comercio aplicado. Se usará en el próximo turno.';
  });
});
el('inspector').addEventListener('click', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!button || button.disabled) return;
  const action = button.dataset.friendly as FriendlyActionKind | undefined;
  const confirm = button.dataset.confirmFriendly as FriendlyActionKind | undefined;
  const cancel = button.dataset.cancelFriendly as FriendlyActionKind | undefined;
  if (action) {
    pendingFriendly = action; friendlyMessage = ''; friendlyError = false;
    render(); el(`friendly-confirm-${action}`).focus({ preventScroll: true });
  } else if (confirm && pendingFriendly === confirm) {
    try { friendlyMessage = game.friendlyAction(selected, confirm).message; friendlyError = false; }
    catch (error) { friendlyMessage = error instanceof Error ? error.message : 'No se pudo completar la acción.'; friendlyError = true; }
    pendingFriendly = undefined; render(); el('friendly-status').focus({ preventScroll: true });
  } else if (cancel) {
    pendingFriendly = undefined; render(); el(`friendly-${cancel}`).focus({ preventScroll: true });
  }
});
el('towns').addEventListener('click', event => { const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-town]'); if (button) { selected = button.dataset.town!; pendingFriendly = undefined; friendlyMessage = ''; friendlyError = false; render(); el('towns').querySelector<HTMLButtonElement>(`[data-town="${selected}"]`)?.focus(); } });
let elapsed = 0;
function refreshLocalSave() {
  const load = el<HTMLButtonElement>('load-local');
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    load.disabled = raw === null;
    if (raw === null) el('local-save-status').textContent = 'Todavía no hay una partida guardada en este navegador.';
    else {
      try { el('local-save-status').textContent = `Guardado disponible · turno ${parseSnapshot(raw).state.tick}.`; }
      catch { el('local-save-status').textContent = 'Hay un guardado ilegible. Puedes intentar cargarlo o sustituirlo guardando la partida actual.'; }
    }
  } catch {
    load.disabled = true;
    el('local-save-status').textContent = 'El almacenamiento del navegador no está disponible. Puedes exportar e importar JSON.';
  }
}
function restore(raw: string) {
  game.loadSnapshot(raw);
  elapsed = 0; selected = 'valley'; pendingFriendly = undefined; friendlyMessage = ''; friendlyError = false;
  el<HTMLSelectElement>('scenario').value = game.scenario;
  el<HTMLSelectElement>('speed').value = String(game.speed);
  syncFields();
  for (const id of ['error', 'plot-error', 'policy-status', 'trade-status']) el(id).textContent = '';
  el('save-status').textContent = `Partida cargada · turno ${game.state.tick}. Reloj pausado.`;
}
// Persistence failures must not pause or otherwise change the current game.
function saveAction(action: () => void) {
  el('save-status').textContent = ''; el('save-error').textContent = '';
  try { action(); } catch (error) { el('save-error').textContent = error instanceof Error ? error.message : 'No se pudo completar la operación. La partida actual se conserva.'; }
  refreshLocalSave(); render();
}
el('save-local').onclick = () => saveAction(() => {
  try { localStorage.setItem(SAVE_KEY, game.serialize()); }
  catch { throw new Error('No se pudo guardar en el navegador (acceso bloqueado o cuota agotada). Exporta el JSON para conservar tu partida.'); }
  el('save-status').textContent = `Guardado en navegador · turno ${game.state.tick} · ${new Date().toLocaleString('es')}.`;
});
el('load-local').onclick = () => saveAction(() => {
  let raw: string | null;
  try { raw = localStorage.getItem(SAVE_KEY); }
  catch { throw new Error('No se pudo acceder al guardado del navegador. La partida actual se conserva.'); }
  if (raw === null) throw new Error('No hay una partida guardada en este navegador.');
  restore(raw);
});
el('export-json').onclick = () => saveAction(() => {
  const raw = game.serialize();
  el<HTMLTextAreaElement>('snapshot-json').value = raw;
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = `valle-verde-${game.scenario}-turno-${game.state.tick}.json`;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  el('save-status').textContent = `JSON exportado · turno ${game.state.tick}. También puedes verlo y copiarlo en el campo JSON.`;
});
el('import-json').onclick = () => saveAction(() => restore(el<HTMLTextAreaElement>('snapshot-json').value));
el<HTMLInputElement>('import-file').onchange = async () => {
  const input = el<HTMLInputElement>('import-file'), file = input.files?.[0];
  if (!file) return;
  try { const raw = await file.text(); saveAction(() => restore(raw)); }
  catch { saveAction(() => { throw new Error('No se pudo leer el archivo JSON. La partida actual se conserva.'); }); }
  input.value = '';
};
el('play').onclick = () => act(() => { game.playing = !game.playing; pendingFriendly = undefined; elapsed = 0; });
el('one').onclick = () => act(() => game.step());
el('five').onclick = () => act(() => game.step(5));
el('speed').onchange = () => { game.speed = Number(el<HTMLSelectElement>('speed').value) as 1 | 2 | 4; elapsed = 0; };
function reset() { act(() => { game.reset(el<HTMLSelectElement>('scenario').value as Scenario); selected = 'valley'; pendingFriendly = undefined; friendlyMessage = ''; friendlyError = false; elapsed = 0; syncFields(); el('policy-status').textContent = ''; el('trade-status').textContent = ''; }); }
el('reset').onclick = reset;
el('scenario').onchange = reset;
setInterval(() => { if (game.playing) { elapsed += 100; if (elapsed >= 1000 / game.speed) { elapsed -= 1000 / game.speed; act(() => game.step()); } } }, 100);
syncFields(); refreshLocalSave(); render();
