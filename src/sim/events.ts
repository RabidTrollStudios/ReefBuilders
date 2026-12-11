// Weather and incidents: heatwaves, storms, runoff after rain, and ships dropping ghost nets.
import { DAY, SIGNAL_LIFE } from './constants';
import { floorTiles, tileX } from './grid';
import { addItem } from './items';
import { dayOf, seasonOf } from './ocean';
import { chance, roll } from './rng';
import { addNews, inTarget, structuresOf } from './world';
import type { EventKind, World } from './types';

const EVENT_NEWS: Record<EventKind, string> = {
  heatwave: 'Heatwave! Warm water stresses the coral.',
  storm: 'A storm is churning up the lagoon.',
  runoff: 'Rain is washing runoff in from the river mouth.',
  trash: 'A passing boat lost some fishing nets.',
};

function start(w: World, kind: EventKind, length: number): void {
  w.events.push({ kind, start: w.tick, end: w.tick + length });
  addNews(w, EVENT_NEWS[kind], 'bad');
}

function dropNets(w: World, count: number): void {
  const floor = floorTiles(w).filter((t) => inTarget(w, t) || tileX(t) > 30);
  for (let i = 0; i < count && floor.length > 0; i++) addItem(w, 'net', floor[roll(w, floor.length)]);
}

/** Storms snap the outer branches of shallow coral. */
function stormDamage(w: World): void {
  for (const t of floorTiles(w)) {
    if (w.coral.health[t] > 0 && chance(w, 1, 6)) {
      w.coral.growth[t] = Math.max(60, w.coral.growth[t] - 180);
    }
  }
}

/** Rolls the day's weather at dawn, and keeps the event list tidy. */
export function stepEvents(w: World): void {
  w.events = w.events.filter((e) => e.end > w.tick);
  w.signals = w.signals.filter((s) => w.tick - s.tick <= SIGNAL_LIFE);
  // Spare batteries recharge at the depot, up to three.
  if (w.tick % 600 === 0 && w.stock.battery < 3 && structuresOf(w, 'dock').length > 0) w.stock.battery++;
  if (w.tick % DAY !== 0 || w.tick === 0) return;
  w.harvestedToday = 0;
  const day = dayOf(w.tick);
  const season = seasonOf(w.tick);
  if (day >= 2 && chance(w, 1, season === 1 ? 2 : 8)) start(w, 'heatwave', (DAY * 6) / 10);
  if (day >= 1 && chance(w, 1, season === 2 ? 2 : 6)) {
    start(w, 'storm', 300);
    stormDamage(w);
    if (chance(w, 1, 2)) start(w, 'runoff', 500);
  } else if (day >= 1 && chance(w, 1, season === 0 ? 3 : 8)) {
    start(w, 'runoff', 400);
  }
  if (day >= 1 && chance(w, 1, 4)) {
    start(w, 'trash', 1);
    dropNets(w, 1 + roll(w, 2));
  }
}
