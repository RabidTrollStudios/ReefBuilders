// The program editor for the selected bot: blocks on a grid, Start/End, If blocks with Yes/No exits.
// Lines only run down or across; the loop back to Start is implied by End.
import { encodeProgram } from '../sim/commands';
import { ACTION_LABEL, ITEM_LABEL, addBlock, blockAt, blockById, blockText, link, moveBlock, portsOf, programProblems, removeBlock, unlink, type Port } from '../sim/program';
import { SPECIES_INFO } from '../sim/animals';
import {
  ACTION_KINDS,
  CHANNELS,
  COND_KINDS,
  ITEM_KINDS,
  SPECIES,
  WATER_VALUES,
  type ActionKind,
  type Block,
  type Bot,
  type CondKind,
  type Condition,
  type Program,
  type World,
} from '../sim/types';

const COL_W = 224;
const ROW_H = 72;
const BLOCK_W = 172;
const BLOCK_H = 44;
const PAD = 18;

const COND_LABEL: Record<CondKind, string> = {
  battery: 'Battery level',
  carrying: 'Carrying…',
  available: 'Item ready to pick up',
  count: 'How many in zone',
  water: 'Water reading here',
  night: 'Night time',
  signal: 'Heard a signal',
};

export interface EditorHost {
  world(): World;
  bot(): Bot | undefined;
  apply(cmd: string): string;
  toast(text: string): void;
  breakpoints: Set<string>;
  changed(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function options(select: HTMLSelectElement, items: [string, string][], value: string): void {
  select.innerHTML = '';
  for (const [v, label] of items) {
    const o = el('option', '', label);
    o.value = v;
    select.append(o);
  }
  select.value = value;
}

export function blockLeft(b: Block): number {
  return PAD + b.col * COL_W;
}

export function blockTop(b: Block): number {
  return PAD + b.row * ROW_H;
}

type Side = 'right' | 'bottom';

/**
 * Which side of the block an exit leaves from. Next leaves the bottom. An If puts whichever exit
 * leads right on its right side, so Yes and No lines never cross.
 */
function sideOf(p: Program, b: Block, port: Port): Side {
  if (port === 'next') return 'bottom';
  const goesRight = (q: Port): boolean => {
    const t = b[q] === -1 ? undefined : blockById(p, b[q]);
    return !!t && t.col > b.col;
  };
  const yesSide: Side = goesRight('no') && !goesRight('yes') ? 'bottom' : 'right';
  if (port === 'yes') return yesSide;
  return yesSide === 'right' ? 'bottom' : 'right';
}

/** Screen-space point where an exit's line starts. */
function portPoint(b: Block, side: Side): [number, number] {
  if (side === 'right') return [blockLeft(b) + BLOCK_W, blockTop(b) + BLOCK_H / 2];
  return [blockLeft(b) + BLOCK_W / 2, blockTop(b) + BLOCK_H];
}

function linePath(from: Block, side: Side, to: Block): string {
  const [px, py] = portPoint(from, side);
  const left = blockLeft(to);
  const top = blockTop(to);
  const cx = left + BLOCK_W / 2;
  const midY = top + BLOCK_H / 2;
  if (side === 'right') {
    if (to.row === from.row) return `M${px} ${py} H${left - 4}`;
    if (cx > px + 14) return `M${px} ${py} H${cx} V${top - 4}`;
    return `M${px} ${py} H${px + 14} V${top - 14} H${cx} V${top - 4}`;
  }
  if (to.row === from.row) return `M${px} ${py} V${py + 12} H${left - 14} V${midY} H${left - 4}`;
  const mid = py + (top - py) / 2;
  return `M${px} ${py} V${mid} H${cx} V${top - 4}`;
}

export class Editor {
  readonly root: HTMLElement;
  private host: EditorHost;
  private selectedBlock = -1;
  private linking: { from: number; port: Port } | null = null;
  private drag: { id: number; dx: number; dy: number; el: HTMLElement } | null = null;
  private key = '';
  private canvas!: HTMLDivElement;
  private inspector!: HTMLDivElement;

  constructor(root: HTMLElement, host: EditorHost) {
    this.root = root;
    this.host = host;
    window.addEventListener('keydown', (e) => {
      if (!this.root.isConnected || this.root.offsetParent === null) return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape' && this.linking) {
        this.linking = null;
        this.refresh(true);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedBlock >= 0) {
        this.edit((p) => (removeBlock(p, this.selectedBlock) ? '' : "Start can't be deleted."));
        this.selectedBlock = -1;
      }
    });
  }

  private program(): Program | undefined {
    const bot = this.host.bot();
    if (!bot) return undefined;
    return this.host.world().programs.find((p) => p.id === bot.program);
  }

  /** Runs an edit on a copy of the program and commits it as a command. */
  private edit(change: (p: Program) => string): void {
    const p = this.program();
    if (!p) return;
    const copy: Program = JSON.parse(JSON.stringify(p));
    const err = change(copy);
    if (err) {
      this.host.toast(err);
      this.refresh(true);
      return;
    }
    const applied = this.host.apply(`prog:set:${encodeProgram(copy)}`);
    if (applied) this.host.toast(applied);
    this.host.changed();
    this.refresh(true);
  }

  /** Rebuilds the DOM when the program or selection changed; otherwise just updates live highlights. */
  refresh(force = false): void {
    const bot = this.host.bot();
    const p = this.program();
    const key = JSON.stringify([bot?.id, bot?.program, p, this.selectedBlock, this.linking, this.host.world().programs.map((x) => x.name)]);
    if (force || key !== this.key) {
      this.key = key;
      this.build(bot, p);
    }
    this.live(bot, p);
  }

  private build(bot: Bot | undefined, p: Program | undefined): void {
    this.root.innerHTML = '';
    if (!bot) return;
    this.root.append(this.header(bot, p));
    if (!p) {
      this.root.append(el('p', 'ed-empty', `${bot.name} has no program yet. Pick one above, or make a new one.`));
      return;
    }
    const wrap = el('div', 'ed-scroll');
    this.canvas = el('div', 'ed-canvas');
    this.canvas.dataset.testid = 'editor-canvas';
    const rows = Math.max(...p.blocks.map((b) => b.row)) + 2;
    const cols = Math.max(...p.blocks.map((b) => b.col)) + 2;
    this.canvas.style.width = `${PAD * 2 + cols * COL_W}px`;
    this.canvas.style.height = `${PAD * 2 + rows * ROW_H}px`;
    this.canvas.append(this.lines(p));
    for (const b of p.blocks) this.canvas.append(this.blockEl(p, b));
    this.canvas.addEventListener('click', (e) => {
      if (e.target === this.canvas && this.linking) {
        this.linking = null;
        this.refresh(true);
      }
    });
    wrap.append(this.canvas);
    this.root.append(wrap);
    this.inspector = el('div', 'ed-inspector');
    this.inspector.dataset.testid = 'block-inspector';
    this.fillInspector(p);
    this.root.append(this.inspector);
    this.root.append(this.palette());
    const problems = programProblems(p);
    if (problems.length) {
      const list = el('ul', 'ed-problems');
      for (const text of problems) list.append(el('li', '', text));
      this.root.append(list);
    }
  }

  private header(bot: Bot, p: Program | undefined): HTMLElement {
    const w = this.host.world();
    const head = el('div', 'ed-head');
    const select = el('select');
    select.dataset.testid = 'program-select';
    options(select, [['-1', '(no program)'], ...w.programs.map((x) => [String(x.id), x.name] as [string, string])], String(bot.program));
    select.addEventListener('change', () => {
      const err = this.host.apply(`bot:${bot.id}:program:${select.value}`);
      if (err) this.host.toast(err);
      this.selectedBlock = -1;
      this.host.changed();
      this.refresh(true);
    });
    head.append(el('span', 'ed-label', 'Program'), select);
    if (p) {
      const name = el('input', 'ed-name');
      name.value = p.name;
      name.dataset.testid = 'program-name';
      name.addEventListener('change', () => {
        this.host.apply(`prog:rename:${p.id}:${encodeURIComponent(name.value)}`);
        this.refresh(true);
      });
      head.append(name);
      const users = w.bots.filter((b) => b.program === p.id).length;
      head.append(el('span', 'ed-users', users === 1 ? 'only this bot' : `${users} bots`));
    }
    const fresh = el('button', 'btn', 'New');
    fresh.dataset.testid = 'program-new';
    fresh.title = 'Start a new empty program for this bot';
    fresh.addEventListener('click', () => {
      this.host.apply(`prog:new:${encodeURIComponent(`${bot.name}'s program`)}`);
      const made = w.programs[w.programs.length - 1];
      this.host.apply(`bot:${bot.id}:program:${made.id}`);
      this.host.changed();
      this.refresh(true);
    });
    head.append(fresh);
    if (p) {
      const copy = el('button', 'btn', 'Copy');
      copy.dataset.testid = 'program-copy';
      copy.title = 'Give this bot its own copy, so edits only change it';
      copy.addEventListener('click', () => {
        this.host.apply(`prog:copy:${p.id}`);
        const made = w.programs[w.programs.length - 1];
        this.host.apply(`bot:${bot.id}:program:${made.id}`);
        this.host.changed();
        this.refresh(true);
      });
      head.append(copy);
    }
    return head;
  }

  private lines(p: Program): SVGSVGElement {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.classList.add('ed-lines');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', '100%');
    svg.innerHTML =
      '<defs><marker id="ed-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#23313d"/></marker></defs>';
    for (const b of p.blocks) {
      for (const port of portsOf(b)) {
        const to = b[port] === -1 ? undefined : blockById(p, b[port]);
        if (!to) continue;
        const side = sideOf(p, b, port);
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', linePath(b, side, to));
        path.setAttribute('class', `ed-line ed-line-${port}`);
        path.setAttribute('marker-end', 'url(#ed-arrow)');
        svg.append(path);
        if (port !== 'next') {
          const [px, py] = portPoint(b, side);
          const label = document.createElementNS(ns, 'text');
          label.textContent = port === 'yes' ? 'Yes' : 'No';
          label.setAttribute('x', String(side === 'right' ? px + 6 : px - 24));
          label.setAttribute('y', String(side === 'right' ? py - 6 : py + 15));
          label.setAttribute('class', `ed-port-label ed-${port}`);
          svg.append(label);
        }
      }
    }
    return svg;
  }

  private blockEl(p: Program, b: Block): HTMLElement {
    const div = el('div', `ed-block ed-${b.kind}${b.id === this.selectedBlock ? ' selected' : ''}`);
    div.dataset.testid = `block-${b.id}`;
    div.dataset.block = String(b.id);
    div.style.left = `${blockLeft(b)}px`;
    div.style.top = `${blockTop(b)}px`;
    if (b.kind !== 'start' && b.kind !== 'end') div.append(el('span', `ed-icon ed-icon-${b.kind === 'if' ? 'if' : b.action}`));
    div.append(el('span', 'ed-text', blockText(b)));
    div.append(el('span', 'ed-bp'));
    for (const port of portsOf(b)) {
      const dotEl = el('button', `ed-port ed-port-${port} ed-side-${sideOf(p, b, port)}${this.linking?.from === b.id && this.linking.port === port ? ' active' : ''}`);
      dotEl.title = port === 'next' ? 'Drag a line to the next block' : `Where to go on ${port === 'yes' ? 'Yes' : 'No'}`;
      dotEl.dataset.testid = `port-${b.id}-${port}`;
      dotEl.addEventListener('click', (e) => {
        e.stopPropagation();
        this.linking = this.linking?.from === b.id && this.linking.port === port ? null : { from: b.id, port };
        this.refresh(true);
      });
      div.append(dotEl);
    }
    div.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.linking) {
        const { from, port } = this.linking;
        this.linking = null;
        if (from !== b.id) this.edit((copy) => link(copy, from, port, b.id));
        else this.refresh(true);
        return;
      }
      this.selectedBlock = b.id;
      this.refresh(true);
    });
    div.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).classList.contains('ed-port') || e.button !== 0) return;
      const rect = div.getBoundingClientRect();
      this.drag = { id: b.id, dx: e.clientX - rect.left, dy: e.clientY - rect.top, el: div };
      div.setPointerCapture(e.pointerId);
    });
    div.addEventListener('pointermove', (e) => {
      if (!this.drag || this.drag.id !== b.id) return;
      const base = this.canvas.getBoundingClientRect();
      div.style.left = `${e.clientX - base.left - this.drag.dx}px`;
      div.style.top = `${e.clientY - base.top - this.drag.dy}px`;
      div.classList.add('dragging');
    });
    div.addEventListener('pointerup', (e) => {
      if (!this.drag || this.drag.id !== b.id) return;
      const moved = div.classList.contains('dragging');
      this.drag = null;
      if (!moved) return;
      const base = this.canvas.getBoundingClientRect();
      const col = Math.max(0, Math.round((e.clientX - base.left - PAD - BLOCK_W / 2) / COL_W));
      const row = Math.max(0, Math.round((e.clientY - base.top - PAD - BLOCK_H / 2) / ROW_H));
      this.edit((copy) => moveBlock(copy, b.id, row, col));
    });
    return div;
  }

  /** Live state of the selected bot: where it is in the program, and breakpoints. */
  private live(bot: Bot | undefined, p: Program | undefined): void {
    if (!bot || !p || !this.canvas) return;
    for (const div of this.canvas.querySelectorAll<HTMLElement>('.ed-block')) {
      const id = Number(div.dataset.block);
      const here = bot.block === id;
      div.classList.toggle('active', here);
      div.classList.toggle('waiting', here && bot.phase === 'waiting');
      div.classList.toggle('breakpoint', this.host.breakpoints.has(`${p.id}:${id}`));
      let badge = div.querySelector<HTMLElement>('.ed-here');
      if (here) {
        if (!badge) {
          badge = el('span', 'ed-here');
          div.append(badge);
        }
        const text = bot.phase === 'waiting' ? `${bot.name} waits: ${bot.waitReason}` : bot.phase === 'flat' ? `${bot.name} is flat here` : `${bot.name} is here`;
        if (badge.textContent !== text) badge.textContent = text;
      } else badge?.remove();
    }
  }

  private fillInspector(p: Program): void {
    const box = this.inspector;
    box.innerHTML = '';
    const b = this.selectedBlock >= 0 ? blockById(p, this.selectedBlock) : undefined;
    if (this.linking) {
      box.append(el('p', 'ed-hint', 'Click the block this line should go to (it must be lower down, or to the right on the same row). Esc cancels.'));
      return;
    }
    if (!b) {
      box.append(el('p', 'ed-hint', 'Click a block to change it. Click a dot on a block, then another block, to draw a line. Drag blocks to move them.'));
      return;
    }
    const row = el('div', 'ed-row');
    if (b.kind === 'start') row.append(el('span', 'ed-hint', 'Start: the program begins here, and again after every End.'));
    if (b.kind === 'end') row.append(el('span', 'ed-hint', 'End: the bot starts over from Start.'));
    if (b.kind === 'action') this.actionControls(row, b);
    if (b.kind === 'if' && b.cond) this.condControls(row, b, b.cond);
    box.append(row);
    const tools = el('div', 'ed-row');
    if (b.kind !== 'start') {
      const del = el('button', 'btn danger', 'Delete block');
      del.dataset.testid = 'block-delete';
      del.addEventListener('click', () => {
        this.edit((copy) => (removeBlock(copy, b.id) ? '' : "Start can't be deleted."));
        this.selectedBlock = -1;
      });
      tools.append(del);
    }
    if (portsOf(b).length) {
      const cut = el('button', 'btn', 'Remove its lines');
      cut.addEventListener('click', () =>
        this.edit((copy) => {
          for (const port of portsOf(b)) unlink(copy, b.id, port);
          return '';
        }),
      );
      tools.append(cut);
    }
    const key = `${p.id}:${b.id}`;
    const bp = el('button', `btn${this.host.breakpoints.has(key) ? ' on' : ''}`, this.host.breakpoints.has(key) ? '● Breakpoint on' : '○ Pause when reached');
    bp.dataset.testid = 'block-breakpoint';
    bp.addEventListener('click', () => {
      if (this.host.breakpoints.has(key)) this.host.breakpoints.delete(key);
      else this.host.breakpoints.add(key);
      this.refresh(true);
    });
    tools.append(bp);
    box.append(tools);
  }

  private setBlock(b: Block, change: (x: Block) => void): void {
    this.edit((copy) => {
      const target = blockById(copy, b.id);
      if (target) change(target);
      return '';
    });
  }

  private actionControls(row: HTMLElement, b: Block): void {
    const kind = el('select');
    kind.dataset.testid = 'action-select';
    options(kind, ACTION_KINDS.map((a) => [a, ACTION_LABEL[a]]), b.action ?? 'wait');
    kind.addEventListener('change', () => this.setBlock(b, (x) => (x.action = kind.value as ActionKind)));
    row.append(kind);
    if (b.action === 'pickUp' || b.action === 'drop') {
      const item = el('select');
      const list: [string, string][] = ITEM_KINDS.map((k) => [k, ITEM_LABEL[k]]);
      if (b.action === 'drop') list.unshift(['', 'whatever it carries']);
      options(item, list, b.item ?? (b.action === 'drop' ? '' : 'fragment'));
      item.addEventListener('change', () => this.setBlock(b, (x) => (x.item = (item.value || undefined) as Block['item'])));
      row.append(item);
    }
    if (b.action === 'signal') {
      const ch = el('select');
      options(ch, CHANNELS.map((c) => [c, c]), b.channel ?? 'red');
      ch.addEventListener('change', () => this.setBlock(b, (x) => (x.channel = ch.value as Block['channel'])));
      row.append(ch);
    }
    if (b.action === 'wait') {
      const secs = el('input');
      secs.type = 'number';
      secs.min = '1';
      secs.max = '120';
      secs.value = String(Math.round((b.ticks ?? 30) / 10));
      secs.addEventListener('change', () => this.setBlock(b, (x) => (x.ticks = Math.max(1, Math.min(120, Number(secs.value) || 3)) * 10)));
      row.append(secs, el('span', 'ed-unit', 'seconds'));
    }
  }

  private condControls(row: HTMLElement, b: Block, c: Condition): void {
    const kind = el('select');
    kind.dataset.testid = 'condition-select';
    options(kind, COND_KINDS.map((k) => [k, COND_LABEL[k]]), c.kind);
    kind.addEventListener('change', () => this.setBlock(b, (x) => (x.cond = defaultCondition(kind.value as CondKind))));
    row.append(kind);
    const set = (change: (x: Condition) => void): void => this.setBlock(b, (x) => x.cond && change(x.cond));
    const opSelect = (above: string, below: string): HTMLSelectElement => {
      const op = el('select');
      options(op, [['>', above], ['<', below]], c.op ?? '>');
      op.addEventListener('change', () => set((x) => (x.op = op.value as '<' | '>')));
      return op;
    };
    const number = (min: number, max: number): HTMLInputElement => {
      const n = el('input');
      n.type = 'number';
      n.min = String(min);
      n.max = String(max);
      n.value = String(c.n ?? 0);
      n.addEventListener('change', () => set((x) => (x.n = Math.max(min, Math.min(max, Number(n.value) || 0)))));
      return n;
    };
    const itemSelect = (extra: [string, string][]): HTMLSelectElement => {
      const item = el('select');
      options(item, [...extra, ...ITEM_KINDS.map((k) => [k, ITEM_LABEL[k]] as [string, string])], c.item ?? extra[0]?.[0] ?? 'fragment');
      item.addEventListener('change', () => set((x) => (x.item = item.value as Condition['item'])));
      return item;
    };
    switch (c.kind) {
      case 'battery':
        row.append(opSelect('above', 'below'), number(0, 100), el('span', 'ed-unit', '%'));
        break;
      case 'carrying':
        row.append(itemSelect([['nothing', 'nothing'], ['anything', 'anything']]));
        break;
      case 'available':
        row.append(itemSelect([]));
        break;
      case 'count': {
        const what = el('select');
        options(
          what,
          [
            ['bots', 'other bots'],
            ['flatBots', 'flat bots (anywhere)'],
            ['nets', 'ghost nets'],
            ['algae', 'algae patches'],
            ...SPECIES.map((s) => [s, SPECIES_INFO[s].label] as [string, string]),
          ],
          c.what ?? 'bots',
        );
        what.addEventListener('change', () => set((x) => (x.what = what.value as Condition['what'])));
        row.append(what, opSelect('more than', 'fewer than'), number(0, 99));
        break;
      }
      case 'water': {
        const value = el('select');
        options(value, WATER_VALUES.map((v) => [v, v]), c.value ?? 'murk');
        value.addEventListener('change', () => set((x) => (x.value = value.value as Condition['value'])));
        row.append(value, opSelect('above', 'below'), number(0, 1000));
        break;
      }
      case 'signal': {
        const ch = el('select');
        options(ch, CHANNELS.map((x) => [x, x]), c.channel ?? 'red');
        ch.addEventListener('change', () => set((x) => (x.channel = ch.value as Condition['channel'])));
        row.append(ch);
        break;
      }
      case 'night':
        break;
    }
  }

  private palette(): HTMLElement {
    const bar = el('div', 'ed-palette');
    bar.append(el('span', 'ed-label', 'Add'));
    const chip = (label: string, cls: string, make: (copy: Program, row: number, col: number) => Block | undefined): void => {
      const b = el('button', `chip ${cls}`, label);
      b.dataset.testid = `add-${label.toLowerCase().replace(/\s+/g, '-')}`;
      b.addEventListener('click', () => this.add(make));
      bar.append(b);
    };
    for (const a of ACTION_KINDS) {
      chip(ACTION_LABEL[a], '', (copy, row, col) => {
        const b = addBlock(copy, 'action', row, col);
        if (b) b.action = a;
        if (b && a === 'pickUp') b.item = 'fragment';
        return b;
      });
    }
    chip('If', 'chip-if', (copy, row, col) => addBlock(copy, 'if', row, col));
    chip('End', 'chip-end', (copy, row, col) => addBlock(copy, 'end', row, col));
    return bar;
  }

  /** Adds a block under the selected one (or at the bottom), and draws a line to it when it can. */
  private add(make: (copy: Program, row: number, col: number) => Block | undefined): void {
    let made = -1;
    this.edit((copy) => {
      const anchor = this.selectedBlock >= 0 ? blockById(copy, this.selectedBlock) : undefined;
      const row = anchor ? anchor.row + 1 : Math.max(...copy.blocks.map((b) => b.row)) + 1;
      let col = anchor ? anchor.col : 0;
      while (blockAt(copy, row, col)) col++;
      const b = make(copy, row, col);
      if (!b) return 'There is no room there.';
      made = b.id;
      if (anchor) {
        const free = portsOf(anchor).find((port) => anchor[port] === -1);
        if (free) link(copy, anchor.id, free, b.id);
      }
      return '';
    });
    if (made >= 0) {
      this.selectedBlock = made;
      this.refresh(true);
    }
  }
}

export function defaultCondition(kind: CondKind): Condition {
  switch (kind) {
    case 'battery':
      return { kind, op: '<', n: 40 };
    case 'carrying':
      return { kind, item: 'nothing' };
    case 'available':
      return { kind, item: 'fragment' };
    case 'count':
      return { kind, what: 'nets', op: '>', n: 0 };
    case 'water':
      return { kind, value: 'murk', op: '>', n: 500 };
    case 'night':
      return { kind };
    case 'signal':
      return { kind, channel: 'red' };
  }
}
