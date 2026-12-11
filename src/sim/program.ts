// Bot programs: a Start block, action blocks, If blocks with Yes/No exits, and End blocks.
// Lines only run down or across (to a later row, or further right on the same row), so a
// program never draws a loop; reaching End (or a missing exit) starts over from Start.
import type { ActionKind, Block, BlockKind, Condition, ItemKind, Program } from './types';

export const ITEM_LABEL: Record<ItemKind, string> = {
  fragment: 'coral fragment',
  net: 'ghost net',
  plastic: 'plastic',
  limestone: 'limestone',
  shell: 'shell',
  battery: 'battery',
  food: 'fish food',
};

export const ACTION_LABEL: Record<ActionKind, string> = {
  pickUp: 'Pick up',
  drop: 'Drop off',
  plant: 'Plant fragment',
  harvest: 'Harvest limestone',
  clean: 'Clean nearest net',
  build: 'Build',
  recharge: 'Recharge',
  lure: 'Put out food',
  scare: 'Scare urchins',
  signal: 'Signal',
  rescue: 'Rescue flat bot',
  wait: 'Wait',
};

export type Port = 'next' | 'yes' | 'no';

export function blockById(p: Program, id: number): Block | undefined {
  return p.blocks.find((b) => b.id === id);
}

export function startBlock(p: Program): Block | undefined {
  return p.blocks.find((b) => b.kind === 'start');
}

export function blockAt(p: Program, row: number, col: number): Block | undefined {
  return p.blocks.find((b) => b.row === row && b.col === col);
}

/** True when a line from `from` to `to` runs down or across, as the editor requires. */
export function flowsForward(from: Block, to: Block): boolean {
  return to.row > from.row || (to.row === from.row && to.col > from.col);
}

function makeBlock(p: Program, kind: BlockKind, row: number, col: number): Block {
  return { id: p.nextBlockId++, kind, row, col, next: -1, yes: -1, no: -1 };
}

export function newProgram(id: number, name: string): Program {
  const p: Program = { id, name, blocks: [], nextBlockId: 1 };
  const start = makeBlock(p, 'start', 0, 0);
  const end = makeBlock(p, 'end', 1, 0);
  start.next = end.id;
  p.blocks.push(start, end);
  return p;
}

/** Adds a block at a free cell. Returns undefined if the cell is taken or the kind is a second Start. */
export function addBlock(p: Program, kind: BlockKind, row: number, col: number): Block | undefined {
  if (row < 0 || col < 0 || blockAt(p, row, col)) return undefined;
  if (kind === 'start' && startBlock(p)) return undefined;
  const b = makeBlock(p, kind, row, col);
  if (kind === 'action') b.action = 'wait';
  if (kind === 'if') b.cond = { kind: 'battery', op: '<', n: 20 };
  p.blocks.push(b);
  return b;
}

export function portsOf(b: Block): Port[] {
  if (b.kind === 'if') return ['yes', 'no'];
  if (b.kind === 'end') return [];
  return ['next'];
}

/** Links an exit to a block. Returns an error message, or '' on success. */
export function link(p: Program, fromId: number, port: Port, toId: number): string {
  const from = blockById(p, fromId);
  const to = blockById(p, toId);
  if (!from || !to) return 'No such block.';
  if (!portsOf(from).includes(port)) return 'That block has no such exit.';
  if (to.kind === 'start') return 'Nothing can lead back into Start.';
  if (!flowsForward(from, to)) return 'Lines only run down or across.';
  from[port] = to.id;
  return '';
}

export function unlink(p: Program, fromId: number, port: Port): void {
  const from = blockById(p, fromId);
  if (from) from[port] = -1;
}

/** Removes a block and every line into it. Start cannot be removed. */
export function removeBlock(p: Program, id: number): boolean {
  const b = blockById(p, id);
  if (!b || b.kind === 'start') return false;
  p.blocks = p.blocks.filter((x) => x.id !== id);
  for (const x of p.blocks) {
    if (x.next === id) x.next = -1;
    if (x.yes === id) x.yes = -1;
    if (x.no === id) x.no = -1;
  }
  return true;
}

/** Moves a block to a free cell, keeping every line pointing down or across. */
export function moveBlock(p: Program, id: number, row: number, col: number): string {
  const b = blockById(p, id);
  if (!b) return 'No such block.';
  if (row < 0 || col < 0) return 'Off the grid.';
  const other = blockAt(p, row, col);
  if (other && other.id !== id) return 'That spot is taken.';
  if (b.kind === 'start' && row !== 0) return 'Start stays on the top row.';
  const oldRow = b.row;
  const oldCol = b.col;
  b.row = row;
  b.col = col;
  const bad = p.blocks.some((x) =>
    (['next', 'yes', 'no'] as Port[]).some((port) => {
      const target = x[port] === -1 ? undefined : blockById(p, x[port]);
      return target !== undefined && (x.id === id || target.id === id) && !flowsForward(x, target);
    }),
  );
  if (bad) {
    b.row = oldRow;
    b.col = oldCol;
    return 'That would make a line run upward.';
  }
  return '';
}

export function conditionText(c: Condition): string {
  switch (c.kind) {
    case 'battery':
      return `Battery ${c.op === '>' ? 'above' : 'below'} ${c.n ?? 20}%?`;
    case 'carrying':
      if (c.item === 'nothing' || c.item === undefined) return 'Hands empty?';
      if (c.item === 'anything') return 'Carrying anything?';
      return `Carrying ${ITEM_LABEL[c.item]}?`;
    case 'available':
      return c.item && c.item !== 'anything' && c.item !== 'nothing' ? `${capital(ITEM_LABEL[c.item])} ready?` : 'Anything ready?';
    case 'count':
      return `${capital(countLabel(c.what ?? 'bots'))} ${c.op === '<' ? 'fewer than' : 'more than'} ${c.n ?? 0}?`;
    case 'water':
      return `${capital(c.value ?? 'murk')} ${c.op === '<' ? 'below' : 'above'} ${c.n ?? 500}?`;
    case 'night':
      return 'Night time?';
    case 'signal':
      return `Heard ${c.channel ?? 'red'} signal?`;
  }
}

export function countLabel(what: string): string {
  switch (what) {
    case 'bots':
      return 'bots in zone';
    case 'flatBots':
      return 'flat bots';
    case 'nets':
      return 'ghost nets in zone';
    case 'algae':
      return 'algae patches in zone';
    default:
      return `${what} in zone`;
  }
}

export function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function blockText(b: Block): string {
  switch (b.kind) {
    case 'start':
      return 'Start';
    case 'end':
      return 'End';
    case 'if':
      return b.cond ? conditionText(b.cond) : '?';
    case 'action': {
      const a = b.action ?? 'wait';
      if (a === 'pickUp') return `Pick up ${ITEM_LABEL[b.item ?? 'fragment']}`;
      if (a === 'drop') return b.item ? `Drop off ${ITEM_LABEL[b.item]}` : 'Drop off cargo';
      if (a === 'signal') return `Signal ${b.channel ?? 'red'}`;
      if (a === 'wait') return `Wait ${Math.round((b.ticks ?? 30) / 10)} s`;
      return ACTION_LABEL[a];
    }
  }
}

export function cloneProgram(p: Program, id: number, name: string): Program {
  return {
    id,
    name,
    nextBlockId: p.nextBlockId,
    blocks: p.blocks.map((b) => ({ ...b, cond: b.cond ? { ...b.cond } : undefined })),
  };
}

/** Plain-language problems the editor shows: unreachable blocks and blocks left unconnected. */
export function programProblems(p: Program): string[] {
  const out: string[] = [];
  const start = startBlock(p);
  if (!start) return ['The program has no Start.'];
  const seen = new Set<number>();
  const stack = [start.id];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const b = blockById(p, id);
    if (!b) continue;
    for (const port of portsOf(b)) if (b[port] !== -1) stack.push(b[port]);
  }
  for (const b of p.blocks) {
    if (!seen.has(b.id)) out.push(`"${blockText(b)}" can't be reached from Start.`);
    if (b.kind === 'if' && (b.yes === -1 || b.no === -1)) out.push(`"${blockText(b)}" has an exit with no line (it acts as End).`);
  }
  return out;
}

// ---- Built-in programs ----

interface Spec {
  kind: BlockKind;
  row: number;
  col: number;
  action?: ActionKind;
  item?: ItemKind;
  cond?: Condition;
  ticks?: number;
}

function build(id: number, name: string, specs: Spec[], links: [number, Port, number][]): Program {
  const p: Program = { id, name, blocks: [], nextBlockId: 1 };
  for (const s of specs) {
    const b = makeBlock(p, s.kind, s.row, s.col);
    if (s.action) b.action = s.action;
    if (s.item) b.item = s.item;
    if (s.cond) b.cond = s.cond;
    if (s.ticks) b.ticks = s.ticks;
    p.blocks.push(b);
  }
  for (const [from, port, to] of links) {
    const err = link(p, p.blocks[from].id, port, p.blocks[to].id);
    if (err) throw new Error(`${name}: ${err}`);
  }
  return p;
}

const LOW_BATTERY: Condition = { kind: 'battery', op: '<', n: 40 };

export function gardenerProgram(id: number): Program {
  return build(
    id,
    'Gardener',
    [
      { kind: 'start', row: 0, col: 0 },
      { kind: 'if', row: 1, col: 0, cond: LOW_BATTERY },
      { kind: 'action', row: 1, col: 1, action: 'recharge' },
      { kind: 'if', row: 2, col: 0, cond: { kind: 'available', item: 'fragment' } },
      { kind: 'action', row: 2, col: 1, action: 'clean' },
      { kind: 'action', row: 3, col: 1, action: 'drop' },
      { kind: 'action', row: 3, col: 0, action: 'pickUp', item: 'fragment' },
      { kind: 'action', row: 4, col: 0, action: 'plant' },
      { kind: 'end', row: 5, col: 0 },
      { kind: 'end', row: 4, col: 1 },
    ],
    [
      [0, 'next', 1],
      [1, 'yes', 2],
      [1, 'no', 3],
      [2, 'next', 3],
      [3, 'no', 4],
      [4, 'next', 5],
      [5, 'next', 9],
      [3, 'yes', 6],
      [6, 'next', 7],
      [7, 'next', 8],
    ],
  );
}

export function cleanerProgram(id: number): Program {
  return build(
    id,
    'Cleaner',
    [
      { kind: 'start', row: 0, col: 0 },
      { kind: 'if', row: 1, col: 0, cond: LOW_BATTERY },
      { kind: 'action', row: 1, col: 1, action: 'recharge' },
      { kind: 'action', row: 2, col: 0, action: 'clean' },
      { kind: 'action', row: 3, col: 0, action: 'drop' },
      { kind: 'end', row: 4, col: 0 },
    ],
    [
      [0, 'next', 1],
      [1, 'yes', 2],
      [1, 'no', 3],
      [2, 'next', 3],
      [3, 'next', 4],
      [4, 'next', 5],
    ],
  );
}

export function quarrierProgram(id: number): Program {
  return build(
    id,
    'Quarrier',
    [
      { kind: 'start', row: 0, col: 0 },
      { kind: 'if', row: 1, col: 0, cond: LOW_BATTERY },
      { kind: 'action', row: 1, col: 1, action: 'recharge' },
      { kind: 'action', row: 2, col: 0, action: 'harvest' },
      { kind: 'action', row: 3, col: 0, action: 'drop' },
      { kind: 'end', row: 4, col: 0 },
    ],
    [
      [0, 'next', 1],
      [1, 'yes', 2],
      [1, 'no', 3],
      [2, 'next', 3],
      [3, 'next', 4],
      [4, 'next', 5],
    ],
  );
}

export function builderProgram(id: number): Program {
  return build(
    id,
    'Builder',
    [
      { kind: 'start', row: 0, col: 0 },
      { kind: 'if', row: 1, col: 0, cond: LOW_BATTERY },
      { kind: 'action', row: 1, col: 1, action: 'recharge' },
      { kind: 'if', row: 2, col: 0, cond: { kind: 'count', what: 'flatBots', op: '>', n: 0 } },
      { kind: 'action', row: 2, col: 1, action: 'rescue' },
      { kind: 'end', row: 3, col: 1 },
      { kind: 'action', row: 3, col: 0, action: 'pickUp', item: 'limestone' },
      { kind: 'action', row: 4, col: 0, action: 'build' },
      { kind: 'end', row: 5, col: 0 },
    ],
    [
      [0, 'next', 1],
      [1, 'yes', 2],
      [1, 'no', 3],
      [2, 'next', 3],
      [3, 'yes', 4],
      [4, 'next', 5],
      [3, 'no', 6],
      [6, 'next', 7],
      [7, 'next', 8],
    ],
  );
}

/** The programs a new lagoon starts with, numbered from `firstId`. */
export function starterPrograms(firstId: number): Program[] {
  return [
    gardenerProgram(firstId),
    cleanerProgram(firstId + 1),
    quarrierProgram(firstId + 2),
    builderProgram(firstId + 3),
  ];
}
