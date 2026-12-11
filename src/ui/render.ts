// Draws the lagoon cross-section: water, sea floor, coral, structures, items, animals and bots.
import { BATTERY_MAX, FRAGMENT_GROW, H, MAX_VALUE, SURFACE, W } from '../sim/constants';
import { SPECIES_INFO } from '../sim/animals';
import { programOf } from '../sim/bots';
import { idx, isSolid, onFloor, tileX, tileY } from '../sim/grid';
import { sunlight } from '../sim/ocean';
import { blockById } from '../sim/program';
import { buildNeed, placementProblem } from '../sim/structures';
import { zoneById } from '../sim/world';
import { ROCK, SAND, WATER, type Bot, type Structure, type StructureKind, type WaterValue, type World, type Zone } from '../sim/types';
import { ANIMAL_SCALE, INK, drawAnimal, drawBot, drawBubble, drawItem, type BubbleIcon } from './art';
import { Camera, TILE } from './view';

export type Overlay = 'none' | WaterValue | 'current';

export type Selection =
  | { kind: 'bot'; id: number }
  | { kind: 'animal'; id: number }
  | { kind: 'structure'; id: number }
  | null;

export type Tool =
  | { kind: 'select' }
  | { kind: 'hand' }
  | { kind: 'harvest' }
  | { kind: 'scare' }
  | { kind: 'place'; structure: StructureKind };

export interface RenderState {
  world: World;
  cam: Camera;
  /** Real seconds, for animation only. */
  time: number;
  selected: Selection;
  hover: number;
  tool: Tool;
  overlay: Overlay;
}

type Ctx = CanvasRenderingContext2D;

const OVERLAY_COLOUR: Record<WaterValue, [number, number, number]> = {
  temp: [235, 80, 60],
  light: [255, 230, 90],
  oxygen: [70, 200, 255],
  nutrients: [120, 200, 70],
  murk: [120, 90, 50],
};

function visibleRange(cam: Camera): { x0: number; x1: number; y0: number; y1: number } {
  return {
    x0: Math.max(0, Math.floor(cam.x / TILE)),
    x1: Math.min(W - 1, Math.ceil((cam.x + cam.width / cam.zoom) / TILE)),
    y0: Math.max(0, Math.floor(cam.y / TILE)),
    y1: Math.min(H - 1, Math.ceil((cam.y + cam.height / cam.zoom) / TILE)),
  };
}

function tileLeft(cam: Camera, t: number): number {
  return cam.sx(tileX(t) * TILE);
}

function tileTop(cam: Camera, t: number): number {
  return cam.sy(tileY(t) * TILE);
}

/** Screen point at the bottom-middle of a tile: where things standing on the floor sit. */
function foot(cam: Camera, t: number): [number, number] {
  return [cam.sx(tileX(t) * TILE + TILE / 2), cam.sy((tileY(t) + 1) * TILE)];
}

function drawSeaAndSky(ctx: Ctx, st: RenderState): void {
  const { cam, world } = st;
  const sun = sunlight(world.tick) / MAX_VALUE;
  const surfaceY = cam.sy(SURFACE * TILE);
  const sky = ctx.createLinearGradient(0, 0, 0, Math.max(1, surfaceY));
  sky.addColorStop(0, sun > 0.1 ? '#9fe3ff' : '#1b2b4f');
  sky.addColorStop(1, sun > 0.1 ? '#dff7ff' : '#33456e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, cam.width, Math.max(0, surfaceY));
  const sea = ctx.createLinearGradient(0, surfaceY, 0, cam.sy(H * TILE));
  sea.addColorStop(0, '#7fe0e8');
  sea.addColorStop(0.5, '#3aa6c9');
  sea.addColorStop(1, '#1f5f8c');
  ctx.fillStyle = sea;
  ctx.fillRect(0, surfaceY, cam.width, cam.height - surfaceY);
  if (sun > 0.3) {
    ctx.fillStyle = `rgba(255,255,255,${0.07 * sun})`;
    for (let i = 0; i < 6; i++) {
      const x = cam.sx(((i * 17 + 5) % W) * TILE);
      ctx.beginPath();
      ctx.moveTo(x, surfaceY);
      ctx.lineTo(x + 40 * cam.zoom, surfaceY);
      ctx.lineTo(x + 140 * cam.zoom, cam.height);
      ctx.lineTo(x + 70 * cam.zoom, cam.height);
      ctx.fill();
    }
  }
  // Waves along the surface.
  ctx.beginPath();
  const step = 20 * cam.zoom;
  const phase = (st.time * 20 * cam.zoom) % step;
  for (let x = -step + phase; x < cam.width + step; x += step) {
    ctx.moveTo(x, surfaceY);
    ctx.quadraticCurveTo(x + step / 2, surfaceY - 4 * cam.zoom, x + step, surfaceY);
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawOverlay(ctx: Ctx, st: RenderState): void {
  const { cam, world, overlay } = st;
  if (overlay === 'none') return;
  const r = visibleRange(cam);
  const size = TILE * cam.zoom + 0.5;
  if (overlay === 'current') {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.5;
    for (let y = r.y0; y <= r.y1; y += 2) {
      for (let x = r.x0; x <= r.x1; x += 2) {
        const t = idx(x, y);
        const fx = world.flowX[t];
        const fy = world.flowY[t];
        if (world.terrain[t] !== WATER || (fx === 0 && fy === 0)) continue;
        const cx = cam.sx(x * TILE + TILE / 2);
        const cy = cam.sy(y * TILE + TILE / 2);
        const ex = cx + fx * 3 * cam.zoom;
        const ey = cy + fy * 3 * cam.zoom;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(ex, ey);
        ctx.arc(ex, ey, 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    return;
  }
  const [cr, cg, cb] = OVERLAY_COLOUR[overlay];
  const values = world.water[overlay];
  for (let y = Math.max(SURFACE, r.y0); y <= r.y1; y++) {
    for (let x = r.x0; x <= r.x1; x++) {
      const t = idx(x, y);
      if (world.terrain[t] !== WATER) continue;
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${(values[t] / MAX_VALUE) * 0.75})`;
      ctx.fillRect(tileLeft(cam, t), tileTop(cam, t), size, size);
    }
  }
}

function drawTerrain(ctx: Ctx, st: RenderState): void {
  const { cam, world } = st;
  const r = visibleRange(cam);
  const size = TILE * cam.zoom + 0.5;
  for (let y = r.y0; y <= r.y1; y++) {
    for (let x = r.x0; x <= r.x1; x++) {
      const t = idx(x, y);
      const k = world.terrain[t];
      if (k === SAND) ctx.fillStyle = (x + y) % 7 === 0 ? '#e8c98d' : '#f1d39a';
      else if (k === ROCK) ctx.fillStyle = (x * 3 + y) % 5 === 0 ? '#7d8a99' : '#8a97a6';
      else continue;
      ctx.fillRect(tileLeft(cam, t), tileTop(cam, t), size, size);
    }
  }
  // Dark outline along the top of the sea floor.
  ctx.beginPath();
  for (let x = Math.max(0, r.x0 - 1); x <= Math.min(W - 1, r.x1 + 1); x++) {
    const y = world.floor[x];
    const sx = cam.sx(x * TILE);
    const sy = cam.sy(y * TILE);
    if (x === r.x0 || x === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
    ctx.lineTo(sx + TILE * cam.zoom, sy);
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1.5, 2.5 * cam.zoom);
  ctx.stroke();
}

const CORAL_COLOURS = ['#ff7aa8', '#ffb347', '#b07ae0'];

function drawCoral(ctx: Ctx, st: RenderState): void {
  const { cam, world } = st;
  const c = world.coral;
  const r = visibleRange(cam);
  const z = cam.zoom;
  for (let x = r.x0; x <= r.x1; x++) {
    const t = idx(x, Math.max(0, world.floor[x] - 1));
    if (!onFloor(world, t)) continue;
    const [fx, fy] = foot(cam, t);
    const alive = c.health[t] > 0;
    if (alive || c.dead[t]) {
      const size = (5 + (c.growth[t] / MAX_VALUE) * 15) * z;
      const colour = !alive ? '#cfc8bb' : c.health[t] < 350 ? '#f4f1ec' : CORAL_COLOURS[c.kind[t]];
      drawCoralShape(ctx, fx, fy, size, alive ? c.kind[t] : 0, colour, z);
    }
    const algae = c.algae[t];
    if (algae > 120) {
      ctx.strokeStyle = `rgba(70,170,80,${Math.min(0.95, algae / MAX_VALUE + 0.25)})`;
      ctx.lineWidth = Math.max(1, 2 * z);
      ctx.beginPath();
      const tufts = 1 + Math.floor(algae / 250);
      for (let i = 0; i < tufts; i++) {
        const ax = fx - 6 * z + i * 4 * z;
        ctx.moveTo(ax, fy);
        ctx.quadraticCurveTo(ax - 2 * z, fy - 4 * z, ax + Math.sin(st.time * 2 + i + x) * 2 * z, fy - (4 + algae / 120) * z);
      }
      ctx.stroke();
    }
  }
}

function drawCoralShape(ctx: Ctx, x: number, y: number, size: number, kind: number, colour: string, z: number): void {
  ctx.lineCap = 'round';
  if (kind === 1) {
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.6, size * 0.45, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, 1.8 * z);
    ctx.stroke();
    return;
  }
  const branches: [number, number][] =
    kind === 2
      ? [[-0.5, -0.8], [-0.2, -1], [0.2, -1], [0.5, -0.8]]
      : [[-0.35, -0.9], [0.1, -1], [0.45, -0.75]];
  for (const pass of [0, 1]) {
    ctx.beginPath();
    for (const [dx, dy] of branches) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx * size, y + dy * size);
    }
    ctx.strokeStyle = pass === 0 ? INK : colour;
    ctx.lineWidth = Math.max(1, (pass === 0 ? 5 : 3) * z);
    ctx.stroke();
  }
}

function drawZone(ctx: Ctx, cam: Camera, z: Zone, colour: string, label: string): void {
  const x = cam.sx(z.x0 * TILE);
  const y = cam.sy(Math.max(z.y0, SURFACE) * TILE);
  const w = (z.x1 - z.x0 + 1) * TILE * cam.zoom;
  const h = (Math.min(z.y1, H - 1) - Math.max(z.y0, SURFACE) + 1) * TILE * cam.zoom;
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.setLineDash([]);
  ctx.fillStyle = colour;
  ctx.font = `700 ${Math.max(10, 12 * cam.zoom)}px Nunito, "Segoe UI", sans-serif`;
  ctx.fillText(label, x + 6, y + 16 * cam.zoom + 4);
}

function drawStructure(ctx: Ctx, st: RenderState, s: Structure): void {
  const { cam, world } = st;
  const z = cam.zoom;
  const [x, y] = foot(cam, s.tile);
  ctx.save();
  if (!s.built) ctx.globalAlpha = 0.5;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, 2 * z);
  const box = (bx: number, by: number, bw: number, bh: number, fill: string, r = 3): void => {
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, r * z);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  switch (s.kind) {
    case 'dock': {
      box(x - 2 * z, y - 18 * z, 4 * z, 18 * z, '#6f7c88', 1);
      box(x - 16 * z, y - 22 * z, 32 * z, 6 * z, '#c9d3dc');
      s.slots.forEach((id, i) => {
        ctx.beginPath();
        ctx.arc(x - 12 * z + i * 8 * z, y - 19 * z, 1.8 * z, 0, Math.PI * 2);
        ctx.fillStyle = id >= 0 ? '#ffd24a' : '#2fbf71';
        ctx.fill();
      });
      break;
    }
    case 'depot': {
      box(x - 14 * z, y - 20 * z, 28 * z, 20 * z, '#c8925a');
      ctx.beginPath();
      ctx.moveTo(x - 14 * z, y - 10 * z);
      ctx.lineTo(x + 14 * z, y - 10 * z);
      ctx.moveTo(x, y - 20 * z);
      ctx.lineTo(x, y);
      ctx.strokeStyle = '#8a5a32';
      ctx.stroke();
      break;
    }
    case 'nursery': {
      box(x - 2 * z, y - 46 * z, 4 * z, 46 * z, '#b9c3cc', 1);
      for (let row = 0; row < 3; row++) {
        const by = y - 40 * z + row * 14 * z;
        box(x - 13 * z, by - 1.5 * z, 26 * z, 3 * z, '#b9c3cc', 1);
        for (let side = 0; side < 2; side++) {
          const g = s.slots[row * 2 + side] ?? -1;
          if (g <= 0) continue;
          const ready = g >= FRAGMENT_GROW;
          ctx.beginPath();
          ctx.arc(x + (side === 0 ? -11 : 11) * z, by + 4 * z, (1.5 + (g / FRAGMENT_GROW) * 3) * z, 0, Math.PI * 2);
          ctx.fillStyle = ready ? '#ff7aa8' : '#ffd0de';
          ctx.fill();
          ctx.stroke();
        }
      }
      break;
    }
    case 'spot': {
      ctx.setLineDash([3 * z, 3 * z]);
      ctx.beginPath();
      ctx.ellipse(x, y - 3 * z, 7 * z, 3 * z, 0, 0, Math.PI * 2);
      ctx.strokeStyle = world.coral.health[s.tile] > 0 ? 'rgba(31,138,82,0.35)' : '#1f8a52';
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }
    case 'lure': {
      ctx.beginPath();
      ctx.ellipse(x, y - 3 * z, 9 * z, 4 * z, 0, 0, Math.PI);
      ctx.fillStyle = '#9aa7b3';
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < Math.min(6, s.stock); i++) {
        ctx.beginPath();
        ctx.arc(x - 5 * z + i * 2 * z, y - 4 * z, 1.6 * z, 0, Math.PI * 2);
        ctx.fillStyle = '#b0743a';
        ctx.fill();
      }
      break;
    }
    case 'station': {
      ctx.beginPath();
      ctx.arc(x, y, 12 * z, Math.PI, 0);
      ctx.lineWidth = 5 * z;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.lineWidth = 3 * z;
      ctx.strokeStyle = '#e0413b';
      ctx.setLineDash([3 * z, 3 * z]);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    }
    case 'oysterBed': {
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(x - 10 * z + i * 5 * z, y - 2 * z, 3 * z, Math.PI, 0);
        ctx.fillStyle = '#cbb79c';
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case 'shellRack': {
      box(x - 12 * z, y - 14 * z, 24 * z, 3 * z, '#c8925a', 1);
      box(x - 11 * z, y - 14 * z, 3 * z, 14 * z, '#c8925a', 1);
      box(x + 8 * z, y - 14 * z, 3 * z, 14 * z, '#c8925a', 1);
      for (let i = 0; i < Math.min(4, s.stock); i++) drawItem(ctx, x - 6 * z + i * 4 * z, y - 7 * z, 0.35 * z, 'shell');
      break;
    }
    case 'baffle': {
      const left = tileLeft(cam, s.tile);
      const top = tileTop(cam, s.tile);
      box(left, top, TILE * z, TILE * z, '#a8b1bb', 2);
      ctx.beginPath();
      ctx.moveTo(left, top + (TILE * z) / 2);
      ctx.lineTo(left + TILE * z, top + (TILE * z) / 2);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
  if (!s.built) {
    ctx.font = `800 ${Math.max(9, 11 * z)}px Nunito, "Segoe UI", sans-serif`;
    ctx.fillStyle = '#7a4b2a';
    ctx.textAlign = 'center';
    ctx.fillText(`needs ${buildNeed(s)}`, x, y - 28 * z);
    ctx.textAlign = 'left';
  }
}

function bubbleFor(w: World, bot: Bot): BubbleIcon {
  if (bot.phase === 'flat') return 'flat';
  if (bot.phase === 'charging') return 'charge';
  if (bot.phase === 'waiting') return 'wait';
  if (bot.phase === 'moving') return 'move';
  const p = programOf(w, bot);
  const b = p ? blockById(p, bot.block) : undefined;
  switch (b?.action) {
    case 'plant':
      return 'plant';
    case 'clean':
      return 'clean';
    case 'harvest':
      return 'harvest';
    case 'build':
      return 'build';
    case 'pickUp':
      return b.item ?? 'work';
    case 'drop':
      return bot.cargo ?? 'work';
    case 'rescue':
      return 'battery';
    case 'lure':
      return 'food';
    default:
      return 'work';
  }
}

function drawBots(ctx: Ctx, st: RenderState): void {
  const { cam, world } = st;
  const s = cam.zoom * 0.2;
  for (const bot of world.bots) {
    const x = cam.simX(bot.x);
    const y = cam.simY(bot.y) - 2 * cam.zoom;
    if (x < -60 || y < -60 || x > cam.width + 60 || y > cam.height + 60) continue;
    if (st.selected?.kind === 'bot' && st.selected.id === bot.id) {
      ctx.beginPath();
      ctx.arc(x, y - 4 * cam.zoom, 20 * cam.zoom, 0, Math.PI * 2);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#ffd24a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    drawBot(ctx, x, y, s, bot.facing, {
      time: st.time,
      flat: bot.phase === 'flat',
      moving: bot.phase === 'moving',
      working: bot.phase === 'working',
      cargo: bot.cargo,
      id: bot.id,
    });
    drawBubble(ctx, x + 10 * cam.zoom, y - 30 * cam.zoom, cam.zoom * 0.42, bubbleFor(world, bot), st.time);
    if (bot.battery < BATTERY_MAX / 4 && bot.phase !== 'flat') {
      ctx.fillStyle = '#d9534f';
      ctx.fillRect(x - 8 * cam.zoom, y + 13 * cam.zoom, (16 * cam.zoom * bot.battery) / (BATTERY_MAX / 4), 2 * cam.zoom);
    }
  }
}

function drawAnimals(ctx: Ctx, st: RenderState): void {
  const { cam, world } = st;
  for (const a of world.animals) {
    const x = cam.simX(a.x);
    let y = cam.simY(a.y);
    if (SPECIES_INFO[a.species].floor) y += 2 * cam.zoom;
    if (x < -80 || y < -80 || x > cam.width + 80 || y > cam.height + 80) continue;
    const s = cam.zoom * 0.28 * ANIMAL_SCALE[a.species];
    drawAnimal(ctx, a.species, x, y, s, a.facing, { time: st.time + a.id, state: a.state, shell: a.shell, carrying: a.carrying });
    if (st.selected?.kind === 'animal' && st.selected.id === a.id) {
      ctx.beginPath();
      ctx.arc(x, y, 18 * cam.zoom, 0, Math.PI * 2);
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (a.wants && a.species !== 'oyster') drawBubble(ctx, x + 8 * cam.zoom, y - 18 * cam.zoom, cam.zoom * 0.32, 'wait', st.time);
  }
}

function drawSignals(ctx: Ctx, st: RenderState): void {
  const { cam, world } = st;
  for (const sig of world.signals) {
    const age = world.tick - sig.tick;
    const x = cam.sx(tileX(sig.tile) * TILE + TILE / 2);
    const y = cam.sy(tileY(sig.tile) * TILE + TILE / 2);
    ctx.beginPath();
    ctx.arc(x, y, (6 + age * 2) * cam.zoom, 0, Math.PI * 2);
    ctx.strokeStyle = sig.channel;
    ctx.globalAlpha = Math.max(0, 1 - age / 60);
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

function drawHover(ctx: Ctx, st: RenderState): void {
  const { cam, world, hover, tool } = st;
  if (hover < 0) return;
  const x = tileLeft(cam, hover);
  const y = tileTop(cam, hover);
  const size = TILE * cam.zoom;
  let ok = true;
  if (tool.kind === 'place') ok = placementProblem(world, tool.structure, hover) === '';
  if (tool.kind === 'harvest') ok = world.coral.health[hover] > 0;
  ctx.strokeStyle = ok ? 'rgba(255,255,255,0.9)' : 'rgba(217,83,79,0.95)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
  if (isSolid(world, hover)) return;
}

export function render(ctx: Ctx, st: RenderState): void {
  const { cam, world } = st;
  ctx.clearRect(0, 0, cam.width, cam.height);
  drawSeaAndSky(ctx, st);
  drawOverlay(ctx, st);
  drawTerrain(ctx, st);
  drawCoral(ctx, st);
  drawZone(ctx, cam, world.target, world.healed ? '#2fbf71' : 'rgba(217,83,79,0.8)', world.healed ? 'Healed reef' : 'Damaged reef');
  if (st.selected?.kind === 'bot') {
    const bot = world.bots.find((b) => b.id === st.selected!.id);
    const zone = bot ? zoneById(world, bot.zone) : undefined;
    if (zone && zone.id !== world.target.id) drawZone(ctx, cam, zone, '#ffd24a', `Work zone: ${zone.name}`);
  }
  for (const s of world.structures) drawStructure(ctx, st, s);
  for (const it of world.items) {
    const [x, y] = foot(cam, it.tile);
    drawItem(ctx, x, y - 4 * cam.zoom, cam.zoom * (it.kind === 'net' ? 0.5 : 0.45), it.kind);
  }
  drawAnimals(ctx, st);
  drawBots(ctx, st);
  drawSignals(ctx, st);
  drawHover(ctx, st);
  const dark = 1 - sunlight(world.tick) / MAX_VALUE;
  if (dark > 0.05) {
    ctx.fillStyle = `rgba(10,20,60,${dark * 0.35})`;
    ctx.fillRect(0, 0, cam.width, cam.height);
  }
}

/** What is under a screen point: a bot, an animal, or a structure (in that order). */
export function pick(st: RenderState, sx: number, sy: number): Selection {
  const { cam, world } = st;
  let best: Selection = null;
  let bestDist = 22 * cam.zoom;
  for (const b of world.bots) {
    const d = Math.hypot(cam.simX(b.x) - sx, cam.simY(b.y) - 6 * cam.zoom - sy);
    if (d < bestDist) {
      bestDist = d;
      best = { kind: 'bot', id: b.id };
    }
  }
  if (best) return best;
  bestDist = 16 * cam.zoom;
  for (const a of world.animals) {
    const d = Math.hypot(cam.simX(a.x) - sx, cam.simY(a.y) - sy);
    if (d < bestDist) {
      bestDist = d;
      best = { kind: 'animal', id: a.id };
    }
  }
  if (best) return best;
  const t = cam.tileAt(sx, sy);
  if (t < 0) return null;
  const s = world.structures.find((x) => x.tile === t || x.tile === t + W || (x.kind === 'nursery' && tileX(x.tile) === tileX(t) && tileY(x.tile) - tileY(t) <= 3 && tileY(x.tile) >= tileY(t)));
  return s ? { kind: 'structure', id: s.id } : null;
}
