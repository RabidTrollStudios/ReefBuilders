// Loose items on the sea floor, the depot's stock, and where a bot can find each kind of item.
import { nearestBy } from './grid';
import { countReadyFragments, readyFragment } from './structures';
import { inZone, newId, structuresOf, zoneById } from './world';
import type { Bot, FloorItem, ItemKind, Structure, World } from './types';

export function addItem(w: World, kind: ItemKind, tile: number): FloorItem {
  const it: FloorItem = { id: newId(w), kind, tile };
  w.items.push(it);
  return it;
}

export function removeItem(w: World, id: number): FloorItem | undefined {
  const i = w.items.findIndex((x) => x.id === id);
  if (i < 0) return undefined;
  return w.items.splice(i, 1)[0];
}

export function itemsAt(w: World, tile: number): FloorItem[] {
  return w.items.filter((x) => x.tile === tile);
}

export function countItems(w: World, kind: ItemKind): number {
  let n = 0;
  for (const it of w.items) if (it.kind === kind) n++;
  return n;
}

/** Where an item can be picked up from. */
export interface Source {
  tile: number;
  from: 'nursery' | 'floor' | 'depot';
  /** Nursery: structure id. Floor: item id. Depot: structure id. */
  id: number;
}

/** Things kept in the depot rather than left on the floor. */
export const DEPOT_KINDS: readonly ItemKind[] = ['limestone', 'plastic', 'shell', 'battery', 'food', 'fragment'];

function nurseriesFor(w: World, bot: Bot | null): Structure[] {
  const all = structuresOf(w, 'nursery');
  if (bot && bot.nursery >= 0) {
    const mine = all.filter((s) => s.id === bot.nursery);
    if (mine.length) return mine;
  }
  return all;
}

/** True when at least one source of this item exists anywhere a bot could reach. */
export function anyAvailable(w: World, kind: ItemKind, bot: Bot | null): boolean {
  if (kind === 'fragment' && nurseriesFor(w, bot).some((s) => countReadyFragments(s) > 0)) return true;
  if (DEPOT_KINDS.includes(kind) && w.stock[kind] > 0 && structuresOf(w, 'depot').length > 0) return true;
  const zone = bot ? zoneById(w, bot.zone) : undefined;
  return w.items.some((it) => it.kind === kind && inZone(zone, it.tile));
}

/** Nearest source of an item for a bot, searching through water from `from`. */
export function findSource(
  w: World,
  kind: ItemKind,
  from: number,
  bot: Bot | null,
  skip: (src: Source) => boolean = () => false,
): Source | null {
  const zone = bot ? zoneById(w, bot.zone) : undefined;
  const candidates = new Map<number, Source>();
  const offer = (src: Source): void => {
    if (!candidates.has(src.tile) && !skip(src)) candidates.set(src.tile, src);
  };
  if (kind === 'fragment') {
    for (const s of nurseriesFor(w, bot)) if (readyFragment(s) >= 0) offer({ tile: s.tile, from: 'nursery', id: s.id });
  }
  for (const it of w.items) {
    if (it.kind === kind && inZone(zone, it.tile)) offer({ tile: it.tile, from: 'floor', id: it.id });
  }
  if (DEPOT_KINDS.includes(kind) && w.stock[kind] > 0) {
    for (const d of structuresOf(w, 'depot')) offer({ tile: d.tile, from: 'depot', id: d.id });
  }
  if (candidates.size === 0) return null;
  const t = nearestBy(w, from, (x) => candidates.has(x));
  return t >= 0 ? candidates.get(t)! : null;
}

/** Takes the item from its source. Returns false when it has gone since the bot set off. */
export function takeFrom(w: World, src: Source, kind: ItemKind): boolean {
  if (src.from === 'floor') return removeItem(w, src.id) !== undefined;
  if (src.from === 'depot') {
    if (w.stock[kind] <= 0) return false;
    w.stock[kind]--;
    return true;
  }
  const s = w.structures.find((x) => x.id === src.id);
  if (!s) return false;
  const slot = readyFragment(s);
  if (slot < 0) return false;
  s.slots[slot] = 0;
  return true;
}

/** Puts an item into the depot. Nets are cut into plastic when they arrive. */
export function store(w: World, kind: ItemKind): void {
  if (kind === 'net') {
    w.stock.plastic += 2;
    return;
  }
  w.stock[kind]++;
}
