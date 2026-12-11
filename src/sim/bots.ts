// Bots: swimming, batteries, and running their program one block at a time.
import { BATTERY_MAX, BOT_SPEED, CHARGE_RATE, DRAIN_MOVE, DRAIN_WAIT, DRAIN_WORK, SINK_TICKS, SUB, W } from './constants';
import { completeAction, planAction, stillValid, workTicks } from './actions';
import { evaluate } from './conditions';
import { centreX, centreY, findPath, isWater, tileAt } from './grid';
import { blockById, blockText, startBlock } from './program';
import { dockSlotFor, releaseDock } from './structures';
import { addNews, addTrace, newId, structureById } from './world';
import type { Block, Bot, Program, World } from './types';

const NAMES = ['Bolt', 'Pip', 'Rivet', 'Sprocket', 'Widget', 'Gizmo', 'Nubbin', 'Cog', 'Dynamo', 'Fuse', 'Gasket', 'Ratchet'];

export function botName(n: number): string {
  const base = NAMES[n % NAMES.length];
  return n < NAMES.length ? base : `${base} ${Math.floor(n / NAMES.length) + 1}`;
}

export function makeBot(w: World, tile: number, program: number, dock: number): Bot {
  const bot: Bot = {
    id: newId(w),
    name: botName(w.bots.length),
    x: centreX(tile),
    y: centreY(tile),
    battery: BATTERY_MAX,
    cargo: null,
    program,
    dock,
    zone: -1,
    nursery: -1,
    block: -1,
    phase: 'idle',
    target: -1,
    targetId: -1,
    path: [],
    work: 0,
    waited: 0,
    waitReason: '',
    facing: 1,
    trace: [],
    laps: 0,
  };
  w.bots.push(bot);
  return bot;
}

export function programOf(w: World, bot: Bot): Program | undefined {
  return w.programs.find((p) => p.id === bot.program);
}

/** Puts a bot back at the top of its program (used when its program changes). */
export function resetBot(w: World, bot: Bot): void {
  if (bot.phase === 'flat') return;
  releaseDock(w, bot.id);
  bot.block = -1;
  bot.phase = 'idle';
  bot.target = -1;
  bot.targetId = -1;
  bot.path = [];
  bot.work = 0;
  bot.waited = 0;
  bot.waitReason = '';
}

function drain(bot: Bot, amount: number): void {
  bot.battery = Math.max(0, bot.battery - amount);
}

function goFlat(w: World, bot: Bot): void {
  releaseDock(w, bot.id);
  bot.phase = 'flat';
  bot.path = [];
  bot.work = 0;
  addTrace(w, bot, 'Battery flat: needs a rescue');
  addNews(w, `${bot.name} ran out of battery.`, 'bad');
}

/** Moves one tick along the bot's path. Returns true once it has arrived. */
function swim(w: World, bot: Bot): boolean {
  let budget = BOT_SPEED;
  while (budget > 0 && bot.path.length > 0) {
    const next = bot.path[0];
    if (!isWater(w, next)) {
      bot.path = [];
      return false;
    }
    const tx = centreX(next);
    const ty = centreY(next);
    const dx = tx - bot.x;
    const dy = ty - bot.y;
    if (dx !== 0) bot.facing = dx > 0 ? 1 : -1;
    const sx = Math.min(Math.abs(dx), budget);
    bot.x += Math.sign(dx) * sx;
    budget -= sx;
    const sy = Math.min(Math.abs(dy), budget);
    bot.y += Math.sign(dy) * sy;
    budget -= sy;
    if (bot.x === tx && bot.y === ty) bot.path.shift();
  }
  drain(bot, DRAIN_MOVE);
  return bot.path.length === 0;
}

function sink(w: World, bot: Bot): void {
  const t = tileAt(bot.x, bot.y);
  const below = t + W;
  if (below < w.terrain.length && isWater(w, below)) {
    bot.y += (SUB / SINK_TICKS) | 0;
    const t2 = tileAt(bot.x, bot.y);
    if (!isWater(w, t2 + W)) bot.y = centreY(t2);
  }
}

function wait(w: World, bot: Bot, reason: string): void {
  if (bot.phase !== 'waiting' || bot.waitReason !== reason) addTrace(w, bot, `Waiting: ${reason}`);
  bot.phase = 'waiting';
  bot.waitReason = reason;
  bot.waited++;
  bot.target = -1;
  bot.targetId = -1;
  if (w.tick % 3 === 0) drain(bot, DRAIN_WAIT);
}

/** Leaves the current block and goes on to `next` (-1 means start over). */
function moveOn(w: World, bot: Bot, next: number): void {
  bot.block = next;
  bot.phase = 'idle';
  bot.target = -1;
  bot.targetId = -1;
  bot.path = [];
  bot.work = 0;
  bot.waited = 0;
  bot.waitReason = '';
  if (next === -1) {
    bot.laps++;
    addTrace(w, bot, 'End: start over');
  }
}

/** Runs one action block for one tick. Returns true when the block is finished. */
function runAction(w: World, bot: Bot, b: Block): boolean {
  const action = b.action ?? 'wait';
  if (bot.phase === 'idle' || bot.phase === 'waiting') {
    const plan = planAction(w, bot, b);
    if (typeof plan === 'string') {
      wait(w, bot, plan);
      return false;
    }
    if (plan.id === -2) return true;
    const from = tileAt(bot.x, bot.y);
    const path = findPath(w, from, plan.tile);
    if (path === null) {
      wait(w, bot, "Can't find a way there");
      return false;
    }
    bot.target = plan.tile;
    bot.targetId = plan.id;
    bot.path = path;
    bot.phase = 'moving';
    bot.waited = 0;
    bot.waitReason = '';
  }
  if (bot.phase === 'moving') {
    if (!stillValid(w, bot, b)) {
      addTrace(w, bot, `${blockText(b)}: target gone, looking again`);
      bot.phase = 'idle';
      return false;
    }
    if (!swim(w, bot)) return false;
    bot.x = centreX(bot.target);
    bot.y = centreY(bot.target);
    if (action === 'recharge') {
      const dock = structureById(w, bot.targetId);
      const slot = dock ? dockSlotFor(dock, bot.id) : -1;
      if (!dock || slot < 0) {
        wait(w, bot, 'Dock full');
        return false;
      }
      dock.slots[slot] = bot.id;
      bot.phase = 'charging';
      return false;
    }
    bot.phase = 'working';
    bot.work = workTicks(b);
  }
  if (bot.phase === 'charging') {
    bot.battery = Math.min(BATTERY_MAX, bot.battery + CHARGE_RATE);
    if (bot.battery < BATTERY_MAX) return false;
    releaseDock(w, bot.id);
    addTrace(w, bot, 'Recharge: full');
    return true;
  }
  if (bot.phase === 'working') {
    if (!stillValid(w, bot, b)) {
      addTrace(w, bot, `${blockText(b)}: target gone, looking again`);
      bot.phase = 'idle';
      return false;
    }
    if (bot.work > 0) {
      bot.work--;
      drain(bot, DRAIN_WORK);
      if (bot.work > 0) return false;
    }
    const outcome = completeAction(w, bot, b);
    if (outcome === 'fail') {
      addTrace(w, bot, `${blockText(b)}: missed it, trying again`);
      bot.phase = 'idle';
      return false;
    }
    if (outcome === 'again') {
      bot.phase = 'idle';
      return false;
    }
    addTrace(w, bot, `${blockText(b)}: done`);
    return true;
  }
  return false;
}

/** Up to this many Start/If steps happen in one tick before the bot has to act. */
const INSTANT_STEPS = 16;

export function stepBot(w: World, bot: Bot): void {
  if (bot.phase === 'flat') {
    sink(w, bot);
    return;
  }
  if (bot.battery <= 0) {
    goFlat(w, bot);
    return;
  }
  const program = programOf(w, bot);
  const start = program ? startBlock(program) : undefined;
  if (!program || !start) {
    bot.phase = 'idle';
    return;
  }
  for (let i = 0; i < INSTANT_STEPS; i++) {
    if (bot.block === -1) {
      bot.block = start.id;
      continue;
    }
    const b = blockById(program, bot.block);
    if (!b) {
      moveOn(w, bot, -1);
      return;
    }
    if (b.kind === 'start') {
      if (b.next === -1) {
        moveOn(w, bot, -1);
        return;
      }
      bot.block = b.next;
      continue;
    }
    if (b.kind === 'end') {
      moveOn(w, bot, -1);
      return;
    }
    if (b.kind === 'if') {
      const yes = b.cond ? evaluate(w, bot, b.cond) : false;
      addTrace(w, bot, `${blockText(b)} ${yes ? 'Yes' : 'No'}`);
      const next = yes ? b.yes : b.no;
      if (next === -1) {
        moveOn(w, bot, -1);
        return;
      }
      bot.block = next;
      bot.phase = 'idle';
      continue;
    }
    if (runAction(w, bot, b)) moveOn(w, bot, b.next);
    return;
  }
}

export function stepBots(w: World): void {
  for (const bot of w.bots) stepBot(w, bot);
}

/** Program blocks bots are currently waiting on, with how many bots wait there. */
export function waitingOnBlocks(w: World, program: Program): Map<number, number> {
  const out = new Map<number, number>();
  for (const b of w.bots) {
    if (b.program !== program.id || b.phase !== 'waiting') continue;
    out.set(b.block, (out.get(b.block) ?? 0) + 1);
  }
  return out;
}
