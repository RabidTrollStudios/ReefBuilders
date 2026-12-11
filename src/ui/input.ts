// Mouse and keyboard on the reef: selecting, the hand tools, placing blueprints, panning and zooming.
import { STRUCTURE_LABEL } from '../sim/structures';
import { ITEM_LABEL } from '../sim/program';
import type { StructureKind } from '../sim/types';
import { pick, type Tool } from './render';
import type { App } from './main';

interface ToolButton {
  id: string;
  label: string;
  tool: Tool;
  key: string;
  tip: string;
}

const PLACE_TOOLS: StructureKind[] = ['spot', 'lure', 'nursery', 'station', 'oysterBed', 'shellRack', 'baffle'];

export const TOOL_BUTTONS: ToolButton[] = [
  { id: 'select', label: 'Select', tool: { kind: 'select' }, key: '1', tip: 'Click bots, animals and structures to look at them' },
  { id: 'hand', label: 'Hand', tool: { kind: 'hand' }, key: '2', tip: 'Pick things up and put them down, like a bot would' },
  { id: 'harvest', label: 'Harvest', tool: { kind: 'harvest' }, key: '3', tip: 'Break off limestone from grown coral' },
  { id: 'scare', label: 'Scare', tool: { kind: 'scare' }, key: '4', tip: 'Shoo urchins away' },
  ...PLACE_TOOLS.map((k, i) => ({
    id: `place-${k}`,
    label: STRUCTURE_LABEL[k],
    tool: { kind: 'place', structure: k } as Tool,
    key: i + 5 <= 9 ? String(i + 5) : i + 5 === 10 ? '0' : '-',
    tip: `Place a ${STRUCTURE_LABEL[k].toLowerCase()} blueprint`,
  })),
];

function sameTool(a: Tool, b: Tool): boolean {
  return a.kind === b.kind && (a.kind !== 'place' || (b.kind === 'place' && a.structure === b.structure));
}

export function toolbarHtml(app: App): string {
  const hand = app.world.hand.item ? `Holding: <b>${ITEM_LABEL[app.world.hand.item]}</b>` : 'Hand empty';
  return `${TOOL_BUTTONS.map(
    (t) =>
      `<button class="tool${sameTool(t.tool, app.tool) ? ' on' : ''}" data-tool="${t.id}" data-testid="tool-${t.id}" title="${t.tip} (key ${t.key})">${t.label}</button>`,
  ).join('')}<span class="handstate" data-testid="hand-state">${hand}</span>`;
}

/** Applies the current tool to a clicked tile. */
function useTool(app: App, tile: number, sx: number, sy: number): void {
  const w = app.world;
  const tool = app.tool;
  switch (tool.kind) {
    case 'select': {
      app.selected = pick(app.renderState(), sx, sy);
      app.refreshPanels(true);
      return;
    }
    case 'hand': {
      const err = app.apply(w.hand.item ? `drop:${tile}` : `grab:${tile}`);
      if (err) app.toast(err);
      return;
    }
    case 'harvest': {
      const err = app.apply(`harvest:${tile}`);
      if (err) app.toast(err);
      return;
    }
    case 'scare': {
      const err = app.apply(`scare:${tile}`);
      if (err) app.toast(err);
      return;
    }
    case 'place': {
      const err = app.apply(`place:${tool.structure}:${tile}`);
      if (err) app.toast(err);
      else app.toast(`${STRUCTURE_LABEL[tool.structure]} placed${tool.structure === 'spot' || tool.structure === 'lure' ? '' : ': bots with a Build step will bring limestone'}.`);
    }
  }
}

export function attachInput(app: App, canvas: HTMLCanvasElement, toolbar: HTMLElement): void {
  let dragging: { x: number; y: number; moved: boolean } | null = null;
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    dragging = { x: e.clientX, y: e.clientY, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    app.hover = app.cam.tileAt(e.clientX - rect.left, e.clientY - rect.top);
    if (!dragging) return;
    const dx = e.clientX - dragging.x;
    const dy = e.clientY - dragging.y;
    if (dragging.moved || Math.abs(dx) + Math.abs(dy) > 6) {
      dragging.moved = true;
      app.cam.pan(dx, dy);
      dragging.x = e.clientX;
      dragging.y = e.clientY;
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    const wasDrag = dragging?.moved;
    dragging = null;
    if (wasDrag) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    if (e.button === 2) {
      app.tool = { kind: 'select' };
      app.refreshPanels(true);
      return;
    }
    const tile = app.cam.tileAt(sx, sy);
    if (tile >= 0) useTool(app, tile, sx, sy);
  });
  canvas.addEventListener('pointerleave', () => (app.hover = -1));
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      app.cam.zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - rect.left, e.clientY - rect.top);
    },
    { passive: false },
  );
  toolbar.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tool]');
    if (!b) return;
    const t = TOOL_BUTTONS.find((x) => x.id === b.dataset.tool);
    if (t) app.tool = t.tool;
    app.refreshPanels(true);
  });
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA') return;
    const t = TOOL_BUTTONS.find((x) => x.key === e.key);
    if (t) {
      app.tool = t.tool;
      app.refreshPanels(true);
      return;
    }
    const step = 40;
    if (e.key === 'ArrowLeft' || e.key === 'a') app.cam.pan(step, 0);
    if (e.key === 'ArrowRight' || e.key === 'd') app.cam.pan(-step, 0);
    if (e.key === 'ArrowUp' || e.key === 'w') app.cam.pan(0, step);
    if (e.key === 'ArrowDown' || e.key === 's') app.cam.pan(0, -step);
    if (e.key === ' ') {
      e.preventDefault();
      app.setSpeed(app.paused ? app.lastSpeed : 0);
    }
    if (e.key === '.') app.stepOnce();
    if (e.key === 'Escape') {
      app.tool = { kind: 'select' };
      app.selected = null;
      app.refreshPanels(true);
    }
  });
}
