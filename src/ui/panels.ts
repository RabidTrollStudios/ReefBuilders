// Side panels: bot settings and trace, animal inspector, structure info, lagoon overview,
// the separate "Waiting now" drawer, and the news feed.
import { BATTERY_MAX, DAY, FRAGMENT_GROW } from '../sim/constants';
import { SPECIES_INFO } from '../sim/animals';
import { BOT_COST } from '../sim/commands';
import { batteryPercent } from '../sim/conditions';
import { healthParts } from '../sim/health';
import { dayOf, isNight, seasonOf } from '../sim/ocean';
import { ITEM_LABEL } from '../sim/program';
import { PLACEABLE, STRUCTURE_LABEL, buildNeed } from '../sim/structures';
import { waitingReport } from '../sim/waiting';
import { SEASONS } from '../sim/constants';
import { DEPOT_KINDS } from '../sim/items';
import type { Animal, Bot, ItemKind, Structure, World } from '../sim/types';

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function bar(value: number, max: number, colour: string, testid = ''): string {
  const pct = Math.max(0, Math.min(100, Math.round((value * 100) / Math.max(1, max))));
  return `<span class="bar"${testid ? ` data-testid="${testid}"` : ''}><span style="width:${pct}%;background:${colour}"></span></span>`;
}

export function clockText(w: World): string {
  const t = w.tick % DAY;
  const minutes = Math.floor((t * 24 * 60) / DAY) + 6 * 60;
  const hh = Math.floor(minutes / 60) % 24;
  const mm = minutes % 60;
  return `Day ${dayOf(w.tick) + 1}, ${SEASONS[seasonOf(w.tick)]} · ${String(hh).padStart(2, '0')}:${String(mm - (mm % 10)).padStart(2, '0')}${isNight(w.tick) ? ' · night' : ''}`;
}

/** The header's numbers: clock, reef health and depot stock. */
export function headerHtml(w: World): string {
  const stock = (['limestone', 'plastic', 'battery', 'food', 'shell'] as ItemKind[])
    .map((k) => `<span class="stock" data-testid="stock-${k}" title="${esc(ITEM_LABEL[k])} in the depot"><i class="ico ico-${k}"></i>${w.stock[k]}</span>`)
    .join('');
  const colour = w.health >= 75 ? '#2fbf71' : w.health >= 45 ? '#e0a800' : '#d9534f';
  return `<span class="clock" data-testid="clock">${esc(clockText(w))}</span>
    <span class="health" data-testid="health" title="Health of the damaged reef">Reef health ${bar(w.health, 100, colour)} <b>${w.health}</b>${w.healed ? ' <em class="healed">Healed!</em>' : ''}</span>
    <span class="stocks">${stock}</span>`;
}

export function settingsHtml(w: World, bot: Bot): string {
  const docks = w.structures.filter((s) => s.kind === 'dock');
  const nurseries = w.structures.filter((s) => s.kind === 'nursery' && s.built);
  const opt = (value: number, label: string, current: number): string =>
    `<option value="${value}"${value === current ? ' selected' : ''}>${esc(label)}</option>`;
  const status =
    bot.phase === 'flat'
      ? 'Flat battery: drop a battery on it, or send a bot with a Rescue step.'
      : bot.phase === 'waiting'
        ? `Waiting: ${bot.waitReason}`
        : bot.phase === 'charging'
          ? 'Charging at the dock'
          : bot.phase === 'moving'
            ? 'On its way'
            : bot.phase === 'working'
              ? 'Working'
              : 'Thinking';
  return `<div class="card" data-testid="bot-settings">
    <h3>${esc(bot.name)} <small>settings</small></h3>
    <label>Home dock <select data-setting="dock">${opt(-1, 'nearest free', bot.dock)}${docks.map((d, i) => opt(d.id, `Dock ${String.fromCharCode(65 + i)}`, bot.dock)).join('')}</select></label>
    <label>Work zone <select data-setting="zone">${opt(-1, 'anywhere', bot.zone)}${w.zones.map((z) => opt(z.id, z.name, bot.zone)).join('')}</select></label>
    <label>Nursery <select data-setting="nursery">${opt(-1, 'nearest', bot.nursery)}${nurseries.map((n, i) => opt(n.id, `Nursery ${i + 1}`, bot.nursery)).join('')}</select></label>
    <label>Battery ${bar(bot.battery, BATTERY_MAX, bot.battery < BATTERY_MAX / 4 ? '#d9534f' : '#2fbf71', 'bot-battery')} <b>${batteryPercent(bot)}%</b></label>
    <label>Carrying <b>${bot.cargo ? esc(ITEM_LABEL[bot.cargo]) : 'nothing'}</b></label>
    <p class="status" data-testid="bot-status">${esc(status)}</p>
  </div>`;
}

export function traceHtml(w: World, bot: Bot): string {
  const lines = [...bot.trace]
    .reverse()
    .map((t, i) => `<li class="${i === 0 ? 'latest' : ''}"><code>${t.tick}</code> ${esc(t.text)}</li>`)
    .join('');
  return `<div class="card" data-testid="bot-trace">
    <h3>Trace <small>${esc(bot.name)}, newest first</small></h3>
    <ul class="trace">${lines || '<li>Nothing yet.</li>'}</ul>
    <p class="hint">Laps finished: ${bot.laps} · tick ${w.tick}</p>
  </div>`;
}

export function inspectorHtml(a: Animal): string {
  const info = SPECIES_INFO[a.species];
  const states = info.states
    .map(
      (s) => `<li class="state${s.name === a.state ? ' current' : ''}">
        <b>${esc(s.name)}</b> <span>${esc(s.does)}</span>
        ${s.exits.length ? `<ul>${s.exits.map((x) => `<li>→ <b>${esc(x.to)}</b> when ${esc(x.when)}</li>`).join('')}</ul>` : ''}
      </li>`,
    )
    .join('');
  return `<div class="card" data-testid="animal-inspector">
    <h3>${esc(info.label)} <small>a fixed state machine: read it, plan around it</small></h3>
    <p>${esc(info.job)}</p>
    <label>Fed ${bar(a.fed, 1000, '#2fbf71')}</label>
    ${a.species === 'crab' ? `<label>Shell size <b>${a.shell} of 4</b></label>` : ''}
    ${a.wants ? `<p class="status">Waiting for ${esc(a.wants)}</p>` : ''}
    <ol class="machine">${states}</ol>
  </div>`;
}

export function structureHtml(w: World, s: Structure): string {
  const parts: string[] = [`<h3>${esc(STRUCTURE_LABEL[s.kind])}${s.built ? '' : ' <small>blueprint</small>'}</h3>`];
  if (!s.built) parts.push(`<p>Needs <b>${buildNeed(s)}</b> more limestone. Bots with a Build step bring it, or drop limestone here with the hand.</p>`);
  switch (s.kind) {
    case 'nursery':
      parts.push(
        `<p>Fragments grow here in clear, bright water.</p><div class="slots">${s.slots
          .map((g) => `<span class="slot">${bar(Math.max(0, g), FRAGMENT_GROW, g >= FRAGMENT_GROW ? '#ff7aa8' : '#ffd0de')}</span>`)
          .join('')}</div>`,
      );
      break;
    case 'dock':
      parts.push(`<p>${s.slots.filter((x) => x >= 0).length} of ${s.slots.length} charging slots in use.</p>`);
      break;
    case 'depot': {
      const rows = DEPOT_KINDS.map(
        (k) => `<tr><td><i class="ico ico-${k}"></i> ${esc(ITEM_LABEL[k])}</td><td><b>${w.stock[k]}</b></td><td><button class="btn" data-take="${k}" ${w.stock[k] > 0 && !w.hand.item ? '' : 'disabled'}>Take one</button></td></tr>`,
      ).join('');
      parts.push(`<table class="depot">${rows}</table>`);
      const can = w.stock.plastic >= BOT_COST.plastic && w.stock.limestone >= BOT_COST.limestone;
      parts.push(
        `<p><button class="btn primary" data-testid="new-bot" data-newbot ${can ? '' : 'disabled'}>Build a new bot</button> <small>${BOT_COST.plastic} plastic + ${BOT_COST.limestone} limestone</small></p>`,
      );
      break;
    }
    case 'lure':
      parts.push(`<p>Food left: <b>${s.stock}</b>. Parrotfish and passing turtles come to eat.</p>`);
      break;
    case 'shellRack':
      parts.push(`<p>Spare shells: <b>${s.stock}</b>. Hermit crabs that outgrow their shell come here.</p>`);
      break;
    case 'station':
      parts.push('<p>A cleaner shrimp moves in once it is built. Fish cleaned here stay healthy and stick around.</p>');
      break;
    case 'oysterBed':
      parts.push('<p>Young oysters settle here when the water is clear enough, then filter it clearer.</p>');
      break;
    case 'spot':
      parts.push(`<p>${w.coral.health[s.tile] > 0 ? 'Coral is growing here.' : 'Open: a gardener can plant a fragment here.'}</p>`);
      break;
    case 'baffle':
      parts.push('<p>Breaks the current, sheltering the water behind it.</p>');
      break;
  }
  if (PLACEABLE.includes(s.kind)) parts.push(`<p><button class="btn danger" data-remove="${s.id}">Remove</button></p>`);
  return `<div class="card" data-testid="structure-info">${parts.join('')}</div>`;
}

export function overviewHtml(w: World): string {
  const h = healthParts(w);
  const row = (label: string, value: number, max: number): string =>
    `<tr><td>${label}</td><td>${value > 0 ? '+' : ''}${value}</td><td class="hint">of ${max}</td></tr>`;
  return `<div class="card" data-testid="overview">
    <h3>The lagoon</h3>
    <p>Heal the damaged reef: plant coral, clear ghost nets, keep the water clean, and bring life back. Click a bot to program it.</p>
    <table class="parts">
      ${row('Living coral', h.coral, 55)}${row('Water quality', h.water, 20)}${row('Algae and dead coral', h.algae, 0)}${row('Ghost nets', h.trash, 0)}${row('Animal life', h.life, 15)}
      <tr><td>Base</td><td>+10</td><td></td></tr>
      <tr class="total"><td>Reef health</td><td>${h.total}</td><td class="hint">healed at 75</td></tr>
    </table>
    <h3>Programs</h3>
    <ul class="programs">${w.programs.map((p) => `<li><b>${esc(p.name)}</b> · ${w.bots.filter((b) => b.program === p.id).length} bots</li>`).join('')}</ul>
  </div>`;
}

export function waitingHtml(w: World): string {
  const lines = waitingReport(w);
  if (lines.length === 0) return '<p class="hint">Nobody is waiting.</p>';
  return `<ul class="waiting">${lines
    .map((l) => `<li class="${l.tone}"><span class="dot"></span><b>${esc(l.who)}</b> <span>${l.tone === 'ok' ? esc(l.reason) : `${l.count} · ${esc(l.reason)}`}</span></li>`)
    .join('')}</ul>`;
}

export function newsHtml(w: World): string {
  return w.news
    .slice(-6)
    .reverse()
    .map((n) => `<li class="${n.tone}">${esc(n.text)}</li>`)
    .join('');
}
