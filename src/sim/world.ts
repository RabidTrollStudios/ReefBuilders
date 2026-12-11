// The World: creation, small shared helpers and the state hash used by determinism tests.
import { H, TRACE_LINES, W } from './constants';
import { tileX, tileY } from './grid';
import {
  ITEM_KINDS,
  WATER_VALUES,
  type Bot,
  type ItemKind,
  type NewsEntry,
  type Structure,
  type StructureKind,
  type World,
  type Zone,
} from './types';

export function emptyWorld(seed: number): World {
  const n = W * H;
  const stock = {} as Record<ItemKind, number>;
  for (const k of ITEM_KINDS) stock[k] = 0;
  return {
    seed,
    tick: 0,
    rng: seed | 0,
    terrain: new Uint8Array(n),
    floor: new Int16Array(W),
    water: {
      temp: new Int16Array(n),
      light: new Int16Array(n),
      oxygen: new Int16Array(n),
      nutrients: new Int16Array(n),
      murk: new Int16Array(n),
    },
    flowX: new Int8Array(n),
    flowY: new Int8Array(n),
    coral: {
      health: new Int16Array(n),
      growth: new Int16Array(n),
      dead: new Uint8Array(n),
      algae: new Int16Array(n),
      kind: new Uint8Array(n),
      stock: new Int16Array(n),
    },
    items: [],
    structures: [],
    bots: [],
    animals: [],
    programs: [],
    zones: [],
    stock,
    signals: [],
    events: [],
    news: [],
    log: [],
    health: 0,
    healed: false,
    healthyTicks: 0,
    harvestedToday: 0,
    hand: { item: null, cooldown: 0 },
    nextId: 1,
    runoffTile: 0,
    target: { id: 0, name: 'Damaged reef', x0: 0, y0: 0, x1: 0, y1: 0 },
  };
}

export function newId(w: World): number {
  return w.nextId++;
}

export function addNews(w: World, text: string, tone: NewsEntry['tone'] = 'info'): void {
  w.news.push({ tick: w.tick, text, tone });
  if (w.news.length > 40) w.news.shift();
}

export function addTrace(w: World, bot: Bot, text: string): void {
  bot.trace.push({ tick: w.tick, text });
  if (bot.trace.length > TRACE_LINES) bot.trace.shift();
}

export function structureById(w: World, id: number): Structure | undefined {
  return w.structures.find((s) => s.id === id);
}

export function structuresOf(w: World, kind: StructureKind, builtOnly = true): Structure[] {
  return w.structures.filter((s) => s.kind === kind && (!builtOnly || s.built));
}

export function structureAt(w: World, tile: number): Structure | undefined {
  return w.structures.find((s) => s.tile === tile);
}

export function botById(w: World, id: number): Bot | undefined {
  return w.bots.find((b) => b.id === id);
}

export function zoneById(w: World, id: number): Zone | undefined {
  return w.zones.find((z) => z.id === id);
}

export function inZone(z: Zone | undefined, t: number): boolean {
  if (!z) return true;
  const x = tileX(t);
  const y = tileY(t);
  return x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1;
}

export function inTarget(w: World, t: number): boolean {
  return inZone(w.target, t);
}

/** FNV-1a over everything that matters for the simulation (not the news or traces). */
export function hashWorld(w: World): number {
  let h = 0x811c9dc5;
  const mix = (n: number): void => {
    h ^= n & 0xffff;
    h = Math.imul(h, 0x01000193);
    h ^= (n >>> 16) & 0xffff;
    h = Math.imul(h, 0x01000193);
  };
  mix(w.tick);
  mix(w.rng);
  for (const key of WATER_VALUES) for (const v of w.water[key]) mix(v);
  const c = w.coral;
  for (let i = 0; i < c.health.length; i++) {
    mix(c.health[i]);
    mix(c.growth[i]);
    mix(c.algae[i]);
    mix(c.stock[i]);
    mix(c.dead[i]);
  }
  for (const it of w.items) {
    mix(it.id);
    mix(it.tile);
    mix(ITEM_KINDS.indexOf(it.kind));
  }
  for (const s of w.structures) {
    mix(s.id);
    mix(s.tile);
    mix(s.have);
    mix(s.stock);
    mix(s.built ? 1 : 0);
    for (const v of s.slots) mix(v);
  }
  for (const b of w.bots) {
    mix(b.x);
    mix(b.y);
    mix(b.battery);
    mix(b.block);
    mix(b.work);
    mix(b.target);
    mix(b.cargo ? ITEM_KINDS.indexOf(b.cargo) + 1 : 0);
  }
  for (const a of w.animals) {
    mix(a.id);
    mix(a.x);
    mix(a.y);
    mix(a.fed);
    mix(a.timer);
    mix(a.shell);
  }
  for (const k of ITEM_KINDS) mix(w.stock[k]);
  mix(w.health);
  return h >>> 0;
}
