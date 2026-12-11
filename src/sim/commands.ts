// Everything the player does goes through a command, so a lagoon can be replayed from its seed and log.
import { BATTERY_MAX, HAND_COOLDOWN, W } from './constants';
import { reviveBot } from './actions';
import { generateLagoon } from './arena';
import { makeBot, resetBot } from './bots';
import { harvestCoral, harvestable, plantCoral } from './coral';
import { centreX, isWater, onFloor, reach, tileAt } from './grid';
import { addItem, itemsAt, removeItem, store } from './items';
import { cloneProgram, newProgram } from './program';
import {
  PLACEABLE,
  addStructure,
  buildNeed,
  deliverLimestone,
  placementProblem,
  readyFragment,
  removeStructure,
} from './structures';
import { tick } from './sim';
import { addNews, botById, newId, structureAt, structuresOf } from './world';
import { ITEM_KINDS, type ItemKind, type Program, type StructureKind, type World } from './types';

/** Parts for a new bot, taken from the depot. */
export const BOT_COST = { plastic: 4, limestone: 2 } as const;

function handBusy(w: World): string {
  return w.hand.cooldown > 0 ? 'Your hand is still busy.' : '';
}

function handGrab(w: World, tile: number): string {
  if (handBusy(w)) return handBusy(w);
  if (w.hand.item) return 'Your hand is full. Drop it first.';
  const loose = itemsAt(w, tile)[0];
  if (loose) {
    removeItem(w, loose.id);
    w.hand.item = loose.kind;
  } else {
    const s = structureAt(w, tile);
    const slot = s ? readyFragment(s) : -1;
    if (s && slot >= 0) {
      s.slots[slot] = 0;
      w.hand.item = 'fragment';
    } else return 'Nothing to pick up there.';
  }
  w.hand.cooldown = HAND_COOLDOWN;
  return '';
}

function handTake(w: World, kind: ItemKind): string {
  if (handBusy(w)) return handBusy(w);
  if (w.hand.item) return 'Your hand is full. Drop it first.';
  if (w.stock[kind] <= 0) return 'The depot has none of that.';
  w.stock[kind]--;
  w.hand.item = kind;
  w.hand.cooldown = HAND_COOLDOWN;
  return '';
}

function handDrop(w: World, tile: number): string {
  if (handBusy(w)) return handBusy(w);
  const item = w.hand.item;
  if (!item) return 'Your hand is empty.';
  const s = structureAt(w, tile);
  const flat = w.bots.find((b) => b.phase === 'flat' && reach(tileAt(b.x, b.y), tile) <= 1);
  if (item === 'battery' && flat) {
    reviveBot(w, flat, BATTERY_MAX);
    addNews(w, `You swapped ${flat.name}'s battery.`, 'good');
  } else if (s && s.kind === 'depot') {
    store(w, item);
  } else if (item === 'fragment' && onFloor(w, tile) && w.coral.health[tile] === 0) {
    plantCoral(w, tile);
  } else if (item === 'limestone' && s && buildNeed(s) > 0) {
    deliverLimestone(w, s);
  } else if (item === 'food' && s && s.kind === 'lure') {
    s.stock += 3;
  } else if (item === 'shell' && s && s.kind === 'shellRack') {
    s.stock++;
  } else if (isWater(w, tile)) {
    addItem(w, item, tile);
  } else return "You can't put that there.";
  w.hand.item = null;
  w.hand.cooldown = HAND_COOLDOWN;
  return '';
}

function handHarvest(w: World, tile: number): string {
  if (handBusy(w)) return handBusy(w);
  if (w.hand.item) return 'Your hand is full. Drop it first.';
  if (!harvestable(w, tile) || !harvestCoral(w, tile)) return 'That coral is too small to harvest.';
  w.hand.item = 'limestone';
  w.hand.cooldown = HAND_COOLDOWN * 3;
  return '';
}

function handScare(w: World, tile: number): string {
  if (handBusy(w)) return handBusy(w);
  let n = 0;
  for (const a of w.animals) {
    if (a.species === 'urchin' && reach(tileAt(a.x, a.y), tile) <= 3) {
      a.state = 'flee';
      a.timer = 120;
      a.facing = a.x < centreX(tile) ? -1 : 1;
      n++;
    }
  }
  w.hand.cooldown = HAND_COOLDOWN;
  return n > 0 ? '' : 'No urchins there.';
}

function newBot(w: World): string {
  if (w.stock.plastic < BOT_COST.plastic || w.stock.limestone < BOT_COST.limestone) {
    return `A new bot needs ${BOT_COST.plastic} plastic and ${BOT_COST.limestone} limestone in the depot.`;
  }
  const dock = structuresOf(w, 'dock')[0];
  if (!dock) return 'There is no dock.';
  w.stock.plastic -= BOT_COST.plastic;
  w.stock.limestone -= BOT_COST.limestone;
  const bot = makeBot(w, dock.tile - 2 * W, -1, dock.id);
  addNews(w, `${bot.name} rolled off the workbench.`, 'good');
  return '';
}

/** Program text in commands is JSON, URI-encoded so it never contains the separator. */
export function encodeProgram(p: Program): string {
  return encodeURIComponent(JSON.stringify(p));
}

function decodeProgram(s: string): Program | null {
  try {
    const p = JSON.parse(decodeURIComponent(s)) as Program;
    if (typeof p.id !== 'number' || !Array.isArray(p.blocks)) return null;
    return p;
  } catch {
    return null;
  }
}

function botSetting(w: World, parts: string[]): string {
  const bot = botById(w, Number(parts[1]));
  if (!bot) return 'No such bot.';
  const value = Number(parts[3]);
  switch (parts[2]) {
    case 'program':
      if (value !== -1 && !w.programs.some((p) => p.id === value)) return 'No such program.';
      bot.program = value;
      resetBot(w, bot);
      return '';
    case 'dock':
      bot.dock = value;
      return '';
    case 'zone':
      bot.zone = value;
      return '';
    case 'nursery':
      bot.nursery = value;
      return '';
  }
  return 'Unknown bot setting.';
}

function programCommand(w: World, parts: string[]): string {
  switch (parts[1]) {
    case 'new': {
      const p = newProgram(newId(w), decodeURIComponent(parts[2] ?? 'New program'));
      w.programs.push(p);
      return '';
    }
    case 'copy': {
      const src = w.programs.find((p) => p.id === Number(parts[2]));
      if (!src) return 'No such program.';
      w.programs.push(cloneProgram(src, newId(w), `${src.name} copy`));
      return '';
    }
    case 'rename': {
      const p = w.programs.find((x) => x.id === Number(parts[2]));
      if (!p) return 'No such program.';
      p.name = decodeURIComponent(parts[3] ?? p.name).slice(0, 24) || p.name;
      return '';
    }
    case 'delete': {
      const id = Number(parts[2]);
      if (w.bots.some((b) => b.program === id)) return 'Bots are still running that program.';
      w.programs = w.programs.filter((p) => p.id !== id);
      return '';
    }
    case 'set': {
      const p = decodeProgram(parts[2] ?? '');
      if (!p) return 'Bad program data.';
      const i = w.programs.findIndex((x) => x.id === p.id);
      if (i < 0) return 'No such program.';
      w.programs[i] = p;
      // Bots whose current block vanished start over; the rest carry on where they are.
      for (const b of w.bots) if (b.program === p.id && b.block !== -1 && !p.blocks.some((x) => x.id === b.block)) resetBot(w, b);
      return '';
    }
  }
  return 'Unknown program command.';
}

/** Applies one command now. Returns '' on success or a message saying why not. */
export function apply(w: World, cmd: string): string {
  const parts = cmd.split(':');
  let err = 'Unknown command.';
  switch (parts[0]) {
    case 'grab':
      err = handGrab(w, Number(parts[1]));
      break;
    case 'take':
      err = ITEM_KINDS.includes(parts[1] as ItemKind) ? handTake(w, parts[1] as ItemKind) : 'Unknown item.';
      break;
    case 'drop':
      err = handDrop(w, Number(parts[1]));
      break;
    case 'harvest':
      err = handHarvest(w, Number(parts[1]));
      break;
    case 'scare':
      err = handScare(w, Number(parts[1]));
      break;
    case 'place': {
      const kind = parts[1] as StructureKind;
      const tile = Number(parts[2]);
      if (!PLACEABLE.includes(kind)) err = "You can't place that.";
      else err = placementProblem(w, kind, tile) || (addStructure(w, kind, tile, false), '');
      break;
    }
    case 'remove':
      err = removeStructure(w, Number(parts[1])) ? '' : "That can't be removed.";
      break;
    case 'bot':
      err = parts[1] === 'new' ? newBot(w) : botSetting(w, parts);
      break;
    case 'prog':
      err = programCommand(w, parts);
      break;
  }
  if (err === '') w.log.push(`${w.tick}|${cmd}`);
  return err;
}

/** Rebuilds a lagoon from its seed and command log, up to `untilTick`. */
export function replay(seed: number, log: readonly string[], untilTick: number): World {
  const w = generateLagoon(seed);
  const entries = log.map((line) => {
    const bar = line.indexOf('|');
    return { at: Number(line.slice(0, bar)), cmd: line.slice(bar + 1) };
  });
  let i = 0;
  for (;;) {
    while (i < entries.length && entries[i].at <= w.tick) apply(w, entries[i++].cmd);
    if (w.tick >= untilTick) break;
    tick(w);
  }
  return w;
}

/** Structure id that a tile belongs to, or -1. */
export function structureIdAt(w: World, tile: number): number {
  return structureAt(w, tile)?.id ?? -1;
}

