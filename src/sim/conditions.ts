// If-block conditions. Each is checked once when the bot reaches the block; Ifs never wait.
import { BATTERY_MAX, SIGNAL_LIFE, SIGNAL_RANGE } from './constants';
import { onFloor, reach, tileAt } from './grid';
import { anyAvailable } from './items';
import { isNight } from './ocean';
import { inZone, zoneById } from './world';
import { WATER, type Bot, type Condition, type CountWhat, type World } from './types';

function compare(value: number, op: '<' | '>' | undefined, n: number): boolean {
  return op === '<' ? value < n : value > n;
}

export function batteryPercent(bot: Bot): number {
  return ((bot.battery * 100) / BATTERY_MAX) | 0;
}

/** How many of something are in the bot's work zone (flat bots are counted everywhere). */
export function countFor(w: World, bot: Bot | null, what: CountWhat): number {
  const zone = bot ? zoneById(w, bot.zone) : undefined;
  switch (what) {
    case 'bots':
      return w.bots.filter((b) => b !== bot && inZone(zone, tileAt(b.x, b.y))).length;
    case 'flatBots':
      return w.bots.filter((b) => b.phase === 'flat').length;
    case 'nets':
      return w.items.filter((it) => it.kind === 'net' && inZone(zone, it.tile)).length;
    case 'algae': {
      let n = 0;
      for (let t = 0; t < w.terrain.length; t++) {
        if (w.terrain[t] === WATER && w.coral.algae[t] > 500 && inZone(zone, t) && onFloor(w, t)) n++;
      }
      return n;
    }
    default:
      return w.animals.filter((a) => a.species === what && inZone(zone, tileAt(a.x, a.y))).length;
  }
}

export function heardSignal(w: World, bot: Bot, channel: string): boolean {
  const here = tileAt(bot.x, bot.y);
  return w.signals.some((s) => s.channel === channel && w.tick - s.tick <= SIGNAL_LIFE && reach(s.tile, here) <= SIGNAL_RANGE);
}

export function evaluate(w: World, bot: Bot, c: Condition): boolean {
  switch (c.kind) {
    case 'battery':
      return compare(batteryPercent(bot), c.op ?? '<', c.n ?? 20);
    case 'carrying':
      if (c.item === undefined || c.item === 'nothing') return bot.cargo === null;
      if (c.item === 'anything') return bot.cargo !== null;
      return bot.cargo === c.item;
    case 'available':
      if (c.item === undefined || c.item === 'anything' || c.item === 'nothing') return false;
      return anyAvailable(w, c.item, bot);
    case 'count':
      return compare(countFor(w, bot, c.what ?? 'bots'), c.op ?? '>', c.n ?? 0);
    case 'water':
      return compare(w.water[c.value ?? 'murk'][tileAt(bot.x, bot.y)], c.op ?? '>', c.n ?? 500);
    case 'night':
      return isNight(w.tick);
    case 'signal':
      return heardSignal(w, bot, c.channel ?? 'red');
  }
}
