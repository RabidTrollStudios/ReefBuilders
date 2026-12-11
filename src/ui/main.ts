// Starts the game: builds the page, runs the fixed-rate sim loop, draws frames and keeps panels fresh.
import './style.css';
import { TICKS_PER_SECOND, W } from '../sim/constants';
import { generateLagoon } from '../sim/arena';
import { programOf } from '../sim/bots';
import { apply, replay } from '../sim/commands';
import { blockText, blockById } from '../sim/program';
import { fromSave, toSave } from '../sim/save';
import { tick } from '../sim/sim';
import { hashWorld } from '../sim/world';
import { waitingReport } from '../sim/waiting';
import { WATER_VALUES, type World } from '../sim/types';
import { Editor } from './editor';
import { attachInput, toolbarHtml } from './input';
import {
  headerHtml,
  inspectorHtml,
  newsHtml,
  overviewHtml,
  settingsHtml,
  structureHtml,
  traceHtml,
  waitingHtml,
} from './panels';
import { render, type Overlay, type RenderState, type Selection, type Tool } from './render';
import { Camera } from './view';

const SAVE_KEY = 'reef-builders-save';
const SPEEDS = [0, 1, 2, 4, 8];

function $(id: string): HTMLElement {
  return document.getElementById(id)!;
}

export class App {
  world: World;
  cam = new Camera();
  time = 0;
  selected: Selection = null;
  hover = -1;
  tool: Tool = { kind: 'select' };
  overlay: Overlay = 'none';
  speed = 1;
  lastSpeed = 1;
  breakpoints = new Set<string>();
  waitingOpen = false;
  /** Freezes animation (not the sim) so screenshots are stable. */
  still = false;
  private acc = 0;
  private lastBlocks = new Map<number, number>();
  private panelKey = '';
  private toastTimer = 0;
  readonly editor: Editor;
  private ctx: CanvasRenderingContext2D;

  constructor(world: World) {
    this.world = world;
    const canvas = $('reef') as HTMLCanvasElement;
    this.ctx = canvas.getContext('2d')!;
    this.editor = new Editor($('editor'), {
      world: () => this.world,
      bot: () => this.selectedBot(),
      apply: (cmd) => this.apply(cmd),
      toast: (t) => this.toast(t),
      breakpoints: this.breakpoints,
      changed: () => this.refreshPanels(true),
    });
    attachInput(this, canvas, $('toolbar'));
    this.wireHeader();
    this.wireDetails();
    new ResizeObserver(() => this.resize()).observe($('stage'));
    this.resize();
    this.cam.fit(Math.max(...this.world.floor));
  }

  get paused(): boolean {
    return this.speed === 0;
  }

  selectedBot() {
    const sel = this.selected;
    return sel?.kind === 'bot' ? this.world.bots.find((b) => b.id === sel.id) : undefined;
  }

  renderState(): RenderState {
    return { world: this.world, cam: this.cam, time: this.time, selected: this.selected, hover: this.hover, tool: this.tool, overlay: this.overlay };
  }

  apply(cmd: string): string {
    const err = apply(this.world, cmd);
    this.refreshPanels(true);
    return err;
  }

  toast(text: string): void {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2600);
  }

  setSpeed(s: number): void {
    if (s > 0) this.lastSpeed = s;
    this.speed = s;
    this.refreshPanels(true);
  }

  stepOnce(): void {
    this.setSpeed(0);
    this.advance();
  }

  private resize(): void {
    const stage = $('stage');
    const canvas = $('reef') as HTMLCanvasElement;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(stage.clientWidth * dpr);
    canvas.height = Math.floor(stage.clientHeight * dpr);
    canvas.style.width = `${stage.clientWidth}px`;
    canvas.style.height = `${stage.clientHeight}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cam.resize(stage.clientWidth, stage.clientHeight);
  }

  /** One sim tick, then a check for breakpoints. */
  private advance(): void {
    tick(this.world);
    for (const bot of this.world.bots) {
      const before = this.lastBlocks.get(bot.id);
      this.lastBlocks.set(bot.id, bot.block);
      if (before === bot.block || this.breakpoints.size === 0) continue;
      const key = `${bot.program}:${bot.block}`;
      if (this.breakpoints.has(key)) {
        const p = programOf(this.world, bot);
        const b = p ? blockById(p, bot.block) : undefined;
        this.setSpeed(0);
        this.selected = { kind: 'bot', id: bot.id };
        this.toast(`Paused: ${bot.name} reached "${b ? blockText(b) : '?'}".`);
        return;
      }
    }
  }

  frame(dt: number): void {
    if (!this.still) this.time += dt;
    if (!this.paused) {
      this.acc += dt * this.speed * TICKS_PER_SECOND;
      let steps = 0;
      while (this.acc >= 1 && steps < 400 && !this.paused) {
        this.advance();
        this.acc -= 1;
        steps++;
      }
      if (this.paused) this.acc = 0;
    }
    render(this.ctx, this.renderState());
    this.refreshPanels(false);
  }

  /** Redraws panels when something they show has changed (checked a few times a second). */
  refreshPanels(force: boolean): void {
    const w = this.world;
    if (!force && w.tick % 5 !== 0 && this.panelKey !== '') return;
    $('hud').innerHTML = headerHtml(w);
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) b.classList.toggle('on', Number(b.dataset.speed) === this.speed);
    const waitingCount = waitingReport(w).filter((l) => l.tone !== 'ok').reduce((n, l) => n + l.count, 0);
    $('waiting-toggle').textContent = `Waiting now (${waitingCount})`;
    const waiting = $('waiting');
    waiting.hidden = !this.waitingOpen;
    if (this.waitingOpen) waiting.innerHTML = `<h3>Waiting now</h3>${waitingHtml(w)}`;
    $('toolbar').innerHTML = toolbarHtml(this);
    $('news').innerHTML = newsHtml(w);
    const sel = this.selected;
    const bot = this.selectedBot();
    $('editor').hidden = !bot;
    this.editor.refresh(force);
    let details = '';
    if (bot) details = settingsHtml(w, bot) + traceHtml(w, bot);
    else if (sel?.kind === 'animal') {
      const a = w.animals.find((x) => x.id === sel.id);
      details = a ? inspectorHtml(a) : '';
      if (!a) this.selected = null;
    } else if (sel?.kind === 'structure') {
      const s = w.structures.find((x) => x.id === sel.id);
      details = s ? structureHtml(w, s) : '';
    } else details = overviewHtml(w);
    const key = details;
    if (key !== this.panelKey || force) {
      const box = $('details');
      const focused = document.activeElement;
      if (!(focused instanceof HTMLSelectElement && box.contains(focused))) box.innerHTML = details;
      this.panelKey = key;
    }
  }

  private wireHeader(): void {
    const controls = $('controls');
    controls.innerHTML = `
      <span class="speeds">${SPEEDS.map((s) => `<button class="btn" data-speed="${s}" data-testid="speed-${s}" title="${s === 0 ? 'Pause (space)' : `${s}x speed`}">${s === 0 ? '❚❚' : `${s}×`}</button>`).join('')}
      <button class="btn" data-step data-testid="step" title="One tick (.)">▶❚</button></span>
      <select id="overlay" data-testid="overlay" title="Show a water reading"><option value="none">No overlay</option>${WATER_VALUES.map((v) => `<option value="${v}">${v}</option>`).join('')}<option value="current">currents</option></select>
      <button class="btn" id="waiting-toggle" data-testid="waiting-toggle">Waiting now</button>
      <button class="btn" data-save data-testid="save">Save</button>
      <button class="btn" data-load data-testid="load">Load</button>
      <button class="btn" data-new data-testid="new-lagoon">New lagoon</button>`;
    controls.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const speed = t.closest<HTMLElement>('[data-speed]');
      if (speed) this.setSpeed(Number(speed.dataset.speed));
      if (t.closest('[data-step]')) this.stepOnce();
      if (t.id === 'waiting-toggle') {
        this.waitingOpen = !this.waitingOpen;
        this.refreshPanels(true);
      }
      if (t.closest('[data-save]')) {
        localStorage.setItem(SAVE_KEY, JSON.stringify(toSave(this.world)));
        this.toast('Saved.');
      }
      if (t.closest('[data-load]')) {
        const raw = localStorage.getItem(SAVE_KEY);
        const loaded = raw ? fromSave(JSON.parse(raw)) : null;
        if (loaded) this.swap(loaded, 'Loaded your lagoon.');
        else this.toast('No saved lagoon yet.');
      }
      if (t.closest('[data-new]')) this.swap(generateLagoon((Math.random() * 1e9) | 0), 'A new lagoon.');
    });
    ($('overlay') as HTMLSelectElement).addEventListener('change', (e) => {
      this.overlay = (e.target as HTMLSelectElement).value as Overlay;
    });
  }

  private swap(w: World, message: string): void {
    this.world = w;
    this.selected = null;
    this.lastBlocks.clear();
    this.refreshPanels(true);
    this.toast(message);
  }

  private wireDetails(): void {
    const details = $('details');
    details.addEventListener('change', (e) => {
      const t = e.target as HTMLSelectElement;
      const bot = this.selectedBot();
      if (bot && t.dataset.setting) {
        const err = this.apply(`bot:${bot.id}:${t.dataset.setting}:${t.value}`);
        if (err) this.toast(err);
      }
    });
    details.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!t) return;
      let err = '';
      if (t.dataset.take) err = this.apply(`take:${t.dataset.take}`);
      if (t.dataset.remove) {
        err = this.apply(`remove:${t.dataset.remove}`);
        if (!err) this.selected = null;
      }
      if (t.dataset.newbot !== undefined) err = this.apply('bot:new');
      if (err) this.toast(err);
      else if (t.dataset.take) {
        this.tool = { kind: 'hand' };
        this.toast('In your hand. Click where it should go.');
      }
      this.refreshPanels(true);
    });
  }
}

function parseSelection(text: string | null): Selection {
  if (!text) return null;
  const [kind, id] = text.split(':');
  if ((kind === 'bot' || kind === 'animal' || kind === 'structure') && Number.isFinite(Number(id))) return { kind, id: Number(id) };
  return null;
}

function start(): void {
  const params = new URLSearchParams(location.search);
  const seed = Number(params.get('seed') ?? 1) || 1;
  const until = Number(params.get('tick') ?? 0) || 0;
  const log = params.get('log');
  const world = log ? replay(seed, decodeURIComponent(log).split('~'), until) : generateLagoon(seed);
  if (!log) while (world.tick < until) tick(world);
  const app = new App(world);
  app.selected = parseSelection(params.get('select'));
  app.still = params.get('still') === '1';
  const speed = params.get('speed');
  if (speed !== null) app.setSpeed(Number(speed));
  const overlay = params.get('overlay');
  if (overlay) {
    app.overlay = overlay as Overlay;
    ($('overlay') as HTMLSelectElement).value = overlay;
  }
  if (params.get('zoom')) {
    app.cam.zoom = Number(params.get('zoom'));
    app.cam.clamp();
  }
  if (params.get('x')) {
    app.cam.x = Number(params.get('x')) * 16;
    app.cam.clamp();
  }
  app.refreshPanels(true);
  let last = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    app.frame(dt);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  (window as unknown as { reefBuilders: unknown }).reefBuilders = {
    app,
    world: () => app.world,
    hash: () => hashWorld(app.world),
    run: (n: number) => {
      for (let i = 0; i < n; i++) tick(app.world);
      app.refreshPanels(true);
    },
    select: (kind: 'bot' | 'animal' | 'structure', id: number) => {
      app.selected = { kind, id };
      app.refreshPanels(true);
    },
    apply: (cmd: string) => app.apply(cmd),
    /** Screen position of a bot, for tests that click it. */
    botScreen: (id: number) => {
      const b = app.world.bots.find((x) => x.id === id);
      return b ? { x: app.cam.simX(b.x), y: app.cam.simY(b.y) } : null;
    },
    width: W,
  };
}

start();
