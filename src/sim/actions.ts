// Action blocks: where each action goes, what it needs, and what it does when the work is done.
// An action that can't start yet keeps trying, so the bot waits on that block.
import { BATTERY_MAX, WORK_TICKS } from './constants';
import { harvestCoral, harvestable, plantCoral } from './coral';
import { nearestBy, reach, tileAt } from './grid';
import { countItems, findSource, store, takeFrom, type Source } from './items';
import { ITEM_LABEL } from './program';
import { buildNeed, countReadyFragments, deliverLimestone, dockSlotFor, openSpot } from './structures';
import { addNews, inZone, structureById, structuresOf, zoneById } from './world';
import type { Block, Bot, ItemKind, Structure, World } from './types';

export interface Plan {
  tile: number;
  id: number;
}

/** Ids other bots are already heading for or working on, so two bots don't chase the same thing. */
function claimedByOthers(w: World, bot: Bot, id: number): number {
  let n = 0;
  for (const b of w.bots) if (b !== bot && b.targetId === id && (b.phase === 'moving' || b.phase === 'working')) n++;
  return n;
}

function claimedTile(w: World, bot: Bot, tile: number): boolean {
  return w.bots.some((b) => b !== bot && b.target === tile && (b.phase === 'moving' || b.phase === 'working'));
}

function here(bot: Bot): number {
  return tileAt(bot.x, bot.y);
}

function sourceSkip(w: World, bot: Bot): (src: Source) => boolean {
  return (src) => {
    if (src.from === 'floor') return claimedByOthers(w, bot, src.id) > 0;
    if (src.from === 'nursery') {
      const s = structureById(w, src.id);
      return claimedByOthers(w, bot, src.id) >= (s ? countReadyFragments(s) : 0);
    }
    return false;
  };
}

function nearestStructure(w: World, bot: Bot, list: Structure[], ok: (s: Structure) => boolean): Structure | undefined {
  const zone = zoneById(w, bot.zone);
  const byTile = new Map<number, Structure>();
  for (const s of list) if (ok(s) && inZone(zone, s.tile) && !byTile.has(s.tile)) byTile.set(s.tile, s);
  if (byTile.size === 0) return undefined;
  const t = nearestBy(w, here(bot), (x) => byTile.has(x));
  return t >= 0 ? byTile.get(t) : undefined;
}

function homeDock(w: World, bot: Bot): Structure | undefined {
  const mine = structureById(w, bot.dock);
  if (mine && mine.kind === 'dock' && dockSlotFor(mine, bot.id) >= 0) return mine;
  const docks = structuresOf(w, 'dock').filter((d) => dockSlotFor(d, bot.id) >= 0);
  const byTile = new Map(docks.map((d) => [d.tile, d] as const));
  const t = nearestBy(w, here(bot), (x) => byTile.has(x));
  return t >= 0 ? byTile.get(t) : undefined;
}

function nearestFlatBot(w: World, bot: Bot): Bot | undefined {
  const flat = w.bots.filter((b) => b !== bot && b.phase === 'flat' && claimedByOthers(w, bot, b.id) === 0);
  if (flat.length === 0) return undefined;
  const byTile = new Map<number, Bot>();
  for (const b of flat) {
    const t = tileAt(b.x, b.y);
    if (!byTile.has(t)) byTile.set(t, b);
  }
  const t = nearestBy(w, here(bot), (x) => byTile.has(x));
  return t >= 0 ? byTile.get(t) : undefined;
}

/** Decides where the action happens. Returns a reason string when it can't start yet. */
export function planAction(w: World, bot: Bot, b: Block): Plan | string {
  const action = b.action ?? 'wait';
  const zone = zoneById(w, bot.zone);
  switch (action) {
    case 'pickUp': {
      const item: ItemKind = b.item ?? 'fragment';
      if (bot.cargo) return `Hands full (${ITEM_LABEL[bot.cargo]})`;
      const src = findSource(w, item, here(bot), bot, sourceSkip(w, bot));
      if (!src) return `Waiting for ${ITEM_LABEL[item]}`;
      return { tile: src.tile, id: src.id };
    }
    case 'drop': {
      if (!bot.cargo) return 'Nothing to drop off';
      if (b.item && bot.cargo !== b.item) return `Not carrying ${ITEM_LABEL[b.item]}`;
      const depot = nearestStructure(w, { ...bot, zone: -1 }, structuresOf(w, 'depot'), () => true);
      if (!depot) return 'No depot to drop off at';
      return { tile: depot.tile, id: depot.id };
    }
    case 'plant': {
      if (bot.cargo !== 'fragment') return 'Needs a coral fragment';
      const spot = nearestStructure(w, bot, w.structures, (s) => openSpot(w, s) && claimedByOthers(w, bot, s.id) === 0);
      if (!spot) return 'Waiting for an open planting spot';
      return { tile: spot.tile, id: spot.id };
    }
    case 'harvest': {
      if (bot.cargo) return `Hands full (${ITEM_LABEL[bot.cargo]})`;
      const t = nearestBy(w, here(bot), (x) => harvestable(w, x) && inZone(zone, x) && !claimedTile(w, bot, x));
      if (t < 0) return 'Waiting for coral big enough to harvest';
      return { tile: t, id: -1 };
    }
    case 'clean': {
      if (bot.cargo) return `Hands full (${ITEM_LABEL[bot.cargo]})`;
      const nets = w.items.filter((it) => it.kind === 'net' && inZone(zone, it.tile) && claimedByOthers(w, bot, it.id) === 0);
      if (nets.length === 0) return 'No ghost nets left to clean';
      const byTile = new Map(nets.map((n) => [n.tile, n] as const));
      const t = nearestBy(w, here(bot), (x) => byTile.has(x));
      if (t < 0) return "Can't reach any ghost net";
      return { tile: t, id: byTile.get(t)!.id };
    }
    case 'build': {
      if (bot.cargo !== 'limestone') return 'Needs limestone';
      const site = nearestStructure(w, bot, w.structures, (s) => buildNeed(s) > claimedByOthers(w, bot, s.id));
      if (!site) return 'Waiting for a blueprint to build';
      return { tile: site.tile, id: site.id };
    }
    case 'recharge': {
      if (bot.battery >= BATTERY_MAX) return { tile: here(bot), id: -2 };
      const dock = homeDock(w, bot);
      if (!dock) return 'Every dock is full';
      return { tile: dock.tile, id: dock.id };
    }
    case 'lure': {
      if (bot.cargo !== 'food') return 'Needs fish food';
      const lure = nearestStructure(w, bot, structuresOf(w, 'lure'), () => true);
      if (!lure) return 'No feeding spot placed';
      return { tile: lure.tile, id: lure.id };
    }
    case 'scare': {
      const urchins = w.animals.filter((a) => a.species === 'urchin' && a.state !== 'flee' && inZone(zone, tileAt(a.x, a.y)));
      if (urchins.length === 0) return 'No urchins to scare';
      const byTile = new Map(urchins.map((a) => [tileAt(a.x, a.y), a] as const));
      const t = nearestBy(w, here(bot), (x) => byTile.has(x));
      if (t < 0) return "Can't reach the urchins";
      return { tile: t, id: byTile.get(t)!.id };
    }
    case 'signal':
    case 'wait':
      return { tile: here(bot), id: -1 };
    case 'rescue': {
      if (bot.cargo !== null && bot.cargo !== 'battery') return `Hands full (${ITEM_LABEL[bot.cargo]})`;
      const flat = nearestFlatBot(w, bot);
      if (!flat) return 'No flat bots to rescue';
      if (bot.cargo !== 'battery') {
        const src = findSource(w, 'battery', here(bot), { ...bot, zone: -1 }, sourceSkip(w, bot));
        if (!src) return 'Waiting for a spare battery';
        return { tile: src.tile, id: src.id };
      }
      return { tile: tileAt(flat.x, flat.y), id: flat.id };
    }
  }
}

export function workTicks(b: Block): number {
  const action = b.action ?? 'wait';
  if (action === 'wait') return Math.max(1, b.ticks ?? 30);
  return WORK_TICKS[action];
}

export type Outcome = 'done' | 'again' | 'fail';

/** Finishes the action at the target. 'again' means a two-part action has more to do. */
export function completeAction(w: World, bot: Bot, b: Block): Outcome {
  const action = b.action ?? 'wait';
  const t = here(bot);
  switch (action) {
    case 'pickUp': {
      const item = b.item ?? 'fragment';
      const src = findSource(w, item, t, bot);
      if (!src || src.tile !== t || !takeFrom(w, src, item)) return 'fail';
      bot.cargo = item;
      return 'done';
    }
    case 'drop': {
      if (!bot.cargo) return 'done';
      store(w, bot.cargo);
      bot.cargo = null;
      return 'done';
    }
    case 'plant': {
      const spot = structureById(w, bot.targetId);
      if (!spot || !openSpot(w, spot) || bot.cargo !== 'fragment') return 'fail';
      plantCoral(w, spot.tile);
      bot.cargo = null;
      return 'done';
    }
    case 'harvest': {
      if (!harvestCoral(w, bot.target)) return 'fail';
      bot.cargo = 'limestone';
      return 'done';
    }
    case 'clean': {
      const i = w.items.findIndex((it) => it.id === bot.targetId);
      if (i < 0) return 'fail';
      w.items.splice(i, 1);
      bot.cargo = 'plastic';
      if (countItems(w, 'net') === 0) addNews(w, 'Every ghost net is cleaned up!', 'good');
      return 'done';
    }
    case 'build': {
      const site = structureById(w, bot.targetId);
      if (!site || buildNeed(site) === 0 || bot.cargo !== 'limestone') return 'fail';
      deliverLimestone(w, site);
      bot.cargo = null;
      return 'done';
    }
    case 'recharge':
      return 'done';
    case 'lure': {
      const lure = structureById(w, bot.targetId);
      if (!lure || bot.cargo !== 'food') return 'fail';
      lure.stock += 3;
      bot.cargo = null;
      return 'done';
    }
    case 'scare': {
      for (const a of w.animals) {
        if (a.species === 'urchin' && reach(tileAt(a.x, a.y), t) <= 4) {
          a.state = 'flee';
          a.timer = 120;
          a.facing = a.x < bot.x ? -1 : 1;
        }
      }
      return 'done';
    }
    case 'signal':
      w.signals.push({ channel: b.channel ?? 'red', tile: t, tick: w.tick });
      return 'done';
    case 'wait':
      return 'done';
    case 'rescue': {
      if (bot.cargo !== 'battery') {
        const src = findSource(w, 'battery', t, { ...bot, zone: -1 });
        if (!src || src.tile !== t || !takeFrom(w, src, 'battery')) return 'fail';
        bot.cargo = 'battery';
        return 'again';
      }
      const flat = w.bots.find((x) => x.id === bot.targetId);
      if (!flat || flat.phase !== 'flat') return 'fail';
      reviveBot(w, flat, (BATTERY_MAX * 6) / 10);
      bot.cargo = null;
      addNews(w, `${bot.name} rescued ${flat.name}.`, 'good');
      return 'done';
    }
  }
}

/** A fresh battery gets a flat bot going again, on the same block it stopped at. */
export function reviveBot(w: World, flat: Bot, charge: number): void {
  flat.battery = Math.min(BATTERY_MAX, charge);
  flat.phase = 'idle';
  flat.path = [];
  flat.trace.push({ tick: w.tick, text: 'Battery swapped: back to work' });
}

/** Is the target still there? Checked while moving and working so bots notice when it is gone. */
export function stillValid(w: World, bot: Bot, b: Block): boolean {
  const action = b.action ?? 'wait';
  switch (action) {
    case 'pickUp': {
      const item = b.item ?? 'fragment';
      const src = findSource(w, item, bot.target, bot);
      return src !== null && src.tile === bot.target;
    }
    case 'plant': {
      const spot = structureById(w, bot.targetId);
      return !!spot && openSpot(w, spot);
    }
    case 'harvest':
      return harvestable(w, bot.target);
    case 'clean':
      return w.items.some((it) => it.id === bot.targetId);
    case 'build': {
      const site = structureById(w, bot.targetId);
      return !!site && buildNeed(site) > 0;
    }
    case 'rescue':
      if (bot.cargo !== 'battery') return true;
      return w.bots.some((x) => x.id === bot.targetId && x.phase === 'flat');
    default:
      return true;
  }
}
