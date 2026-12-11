// Canvas drawings for bots, animals, items and thought bubbles, in the concept-sheet style:
// solid colours with a dark outline, seen from the side. Shapes are drawn in "art units" and scaled.
import type { ItemKind, Species } from '../sim/types';

type Ctx = CanvasRenderingContext2D;

export const INK = '#23313d';
const YELLOW = '#ffd24a';
const GREY = '#9aa7b3';
const FAR = '#6f7c88';
const GLASS = '#bfefff';
const BLUSH = 'rgba(255,159,183,0.85)';

function begin(ctx: Ctx, x: number, y: number, s: number, facing: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing * s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
}

function fillStroke(ctx: Ctx, fill: string, width = 3): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = width;
  ctx.stroke();
}

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, width = 3): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  fillStroke(ctx, fill, width);
}

function circle(ctx: Ctx, x: number, y: number, r: number, fill: string, width = 2.5): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  fillStroke(ctx, fill, width);
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string, width = 2.5, rot = 0): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  fillStroke(ctx, fill, width);
}

function dot(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A limb: thick dark stroke with a coloured stroke on top. */
function limb(ctx: Ctx, pts: [number, number][], fill: string, w = 10): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const [px, py] of pts.slice(1)) ctx.lineTo(px, py);
  ctx.lineWidth = w;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = w / 2;
  ctx.strokeStyle = fill;
  ctx.stroke();
  ctx.strokeStyle = INK;
}

export interface BotLook {
  /** Seconds, for the propeller and bobbing. */
  time: number;
  flat: boolean;
  moving: boolean;
  working: boolean;
  cargo: ItemKind | null;
  id: number;
}

/** The Boxy diver: square head with one visor eye, claw hands, legs, and a propeller behind its backpack. */
export function drawBot(ctx: Ctx, x: number, y: number, s: number, facing: number, look: BotLook): void {
  const bob = look.flat ? 0 : Math.sin(look.time * 3 + look.id) * 1.5;
  begin(ctx, x, y + bob * s * 4, s, facing);
  if (look.flat) ctx.rotate(0.45);
  const stride = look.moving ? Math.sin(look.time * 10) * 4 : 0;
  // Far leg and arm.
  limb(ctx, [[4, 16], [6 - stride, 44]], FAR);
  rect(ctx, 0 - stride, 41, 15, 8, 4, FAR, 2.5);
  limb(ctx, [[2, -14], [-8, 2], [-4, 12]], FAR);
  // Propeller: blades squash as they spin.
  const spin = look.flat ? 1 : Math.abs(Math.cos(look.time * (look.moving ? 30 : 8)));
  rect(ctx, -50, -18, 14, 6, 1, GREY, 2.5);
  ellipse(ctx, -53, -15 - 13 * spin, 5.5, 11 * Math.max(0.25, spin), '#ff8a3d');
  ellipse(ctx, -53, -15 + 13 * spin, 5.5, 11 * Math.max(0.25, spin), '#ff8a3d');
  circle(ctx, -52, -15, 5, GREY);
  // Backpack, body, chest panel.
  rect(ctx, -40, -32, 17, 36, 5, GREY, 2.5);
  rect(ctx, -26, -30, 50, 48, 10, look.flat ? '#d9c98a' : YELLOW);
  rect(ctx, -9, -17, 22, 18, 4, '#ffe58a', 2);
  dot(ctx, 7, -8, 2.5, look.flat ? '#d9534f' : '#2fbf71');
  // Neck, antenna, head and visor.
  rect(ctx, -5, -37, 11, 9, 0, GREY, 2.5);
  ctx.beginPath();
  ctx.moveTo(-6, -62);
  ctx.lineTo(-9, -73);
  ctx.lineWidth = 2.5;
  ctx.stroke();
  circle(ctx, -9, -76, 4, '#ff7aa8', 2);
  rect(ctx, -18, -63, 42, 28, 10, look.flat ? '#d9c98a' : YELLOW);
  rect(ctx, 4, -57, 18, 16, 6, GLASS, 2.5);
  if (look.flat) {
    ctx.beginPath();
    ctx.moveTo(10, -53);
    ctx.lineTo(17, -45);
    ctx.moveTo(17, -53);
    ctx.lineTo(10, -45);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else {
    dot(ctx, 14, -49, 3.4, INK);
    dot(ctx, 13, -50.5, 1.1, '#fff');
  }
  dot(ctx, -2, -44, 3, BLUSH);
  // Near leg and arm with claw.
  limb(ctx, [[-11, 16], [-13 + stride, 44]], GREY);
  rect(ctx, -21 + stride, 41, 17, 8, 4, GREY, 2.5);
  const reach = look.working ? Math.sin(look.time * 12) * 5 : 0;
  limb(ctx, [[12, -14], [26, -2 + reach], [35, -11 + reach]], GREY);
  circle(ctx, 12, -14, 5, GREY);
  ctx.beginPath();
  ctx.moveTo(35, -11 + reach);
  ctx.lineTo(40, -18 + reach);
  ctx.moveTo(35, -11 + reach);
  ctx.lineTo(43, -9 + reach);
  ctx.lineWidth = 3.5;
  ctx.stroke();
  if (look.cargo) drawItemArt(ctx, 44, -6 + reach, 0.9, look.cargo);
  ctx.restore();
}

/** Item icons in art units (about 20 units across), drawn around (x, y). */
function drawItemArt(ctx: Ctx, x: number, y: number, k: number, kind: ItemKind): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  switch (kind) {
    case 'fragment':
      limb(ctx, [[0, 8], [0, -2]], '#ff7aa8', 7);
      limb(ctx, [[0, 2], [6, -6]], '#ff7aa8', 6);
      break;
    case 'net':
      ctx.beginPath();
      ctx.moveTo(-10, -8);
      ctx.lineTo(10, -6);
      ctx.lineTo(8, 9);
      ctx.lineTo(-9, 8);
      ctx.closePath();
      ctx.moveTo(-10, -8);
      ctx.lineTo(8, 9);
      ctx.moveTo(10, -6);
      ctx.lineTo(-9, 8);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#5f6b4e';
      ctx.stroke();
      ctx.strokeStyle = INK;
      break;
    case 'plastic':
      rect(ctx, -5, -8, 10, 16, 4, '#9fd8f0', 2);
      rect(ctx, -2.5, -12, 5, 5, 1, '#3a7bd5', 1.5);
      break;
    case 'limestone':
      ctx.beginPath();
      ctx.moveTo(-9, 6);
      ctx.lineTo(-7, -5);
      ctx.lineTo(2, -9);
      ctx.lineTo(9, -2);
      ctx.lineTo(8, 7);
      ctx.closePath();
      fillStroke(ctx, '#f4f1e6', 2);
      break;
    case 'shell':
      ellipse(ctx, 0, 0, 9, 7, '#ffb380', 2);
      ctx.beginPath();
      ctx.arc(1, 0, 3.5, 0, Math.PI * 1.6);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#c97a3a';
      ctx.stroke();
      ctx.strokeStyle = INK;
      break;
    case 'battery':
      rect(ctx, -9, -6, 18, 12, 2, '#2fbf71', 2);
      rect(ctx, 9, -3, 3, 6, 1, GREY, 1.5);
      break;
    case 'food':
      for (const [dx, dy] of [[-4, 2], [3, 3], [0, -3], [6, -2]]) circle(ctx, dx, dy, 3.2, '#b0743a', 1.5);
      break;
  }
  ctx.restore();
}

/** An item lying on the floor, drawn at a screen position with a pixel scale. */
export function drawItem(ctx: Ctx, x: number, y: number, s: number, kind: ItemKind): void {
  begin(ctx, x, y, s, 1);
  drawItemArt(ctx, 0, 0, kind === 'net' ? 1.6 : 1, kind);
  ctx.restore();
}

export type BubbleIcon = 'move' | 'wait' | 'charge' | 'flat' | 'work' | 'plant' | 'clean' | 'harvest' | 'build' | ItemKind;

/** A thought bubble above a bot or animal. */
export function drawBubble(ctx: Ctx, x: number, y: number, s: number, icon: BubbleIcon, time: number): void {
  begin(ctx, x, y, s, 1);
  circle(ctx, -14, 20, 3, '#fff', 1.5);
  circle(ctx, -8, 12, 4.5, '#fff', 1.5);
  circle(ctx, 0, 0, 15, '#fff', 2);
  ctx.lineWidth = 3;
  switch (icon) {
    case 'move':
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.moveTo(2, -5);
      ctx.lineTo(7, 0);
      ctx.lineTo(2, 5);
      ctx.strokeStyle = '#2a6fb0';
      ctx.stroke();
      break;
    case 'wait': {
      const phase = Math.floor(time * 3) % 3;
      for (let i = 0; i < 3; i++) dot(ctx, -6 + i * 6, 0, i === phase ? 3 : 2.3, '#8c7b5c');
      break;
    }
    case 'charge':
    case 'flat':
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.lineTo(-6, 2);
      ctx.lineTo(0, 2);
      ctx.lineTo(-3, 10);
      ctx.lineTo(7, -3);
      ctx.lineTo(1, -3);
      ctx.closePath();
      fillStroke(ctx, icon === 'flat' ? '#cccccc' : '#ffd24a', 1.5);
      if (icon === 'flat') {
        ctx.beginPath();
        ctx.moveTo(-9, -9);
        ctx.lineTo(9, 9);
        ctx.strokeStyle = '#d9534f';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      break;
    case 'clean':
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.lineTo(6, 6);
      ctx.moveTo(6, -6);
      ctx.lineTo(-6, 6);
      ctx.strokeStyle = '#5f6b4e';
      ctx.stroke();
      break;
    case 'plant':
      limb(ctx, [[0, 8], [0, -2]], '#2fbf71', 5);
      circle(ctx, 2, -6, 4, '#ff7aa8', 1.5);
      break;
    case 'harvest':
      drawItemArt(ctx, 0, 0, 0.7, 'limestone');
      break;
    case 'build':
      rect(ctx, -8, -2, 16, 9, 1, '#c8925a', 1.5);
      rect(ctx, -5, -9, 10, 7, 1, '#c8925a', 1.5);
      break;
    case 'work':
      circle(ctx, 0, 0, 6, GREY, 2);
      dot(ctx, 0, 0, 2, INK);
      break;
    default:
      drawItemArt(ctx, 0, 0, 0.75, icon);
  }
  ctx.restore();
}

// ---- animals ----

function eye(ctx: Ctx, x: number, y: number, r: number): void {
  circle(ctx, x, y, r, '#fff', 1.4);
  dot(ctx, x + r * 0.25, y, r * 0.5, INK);
  dot(ctx, x, y - r * 0.3, r * 0.2, '#fff');
}

function parrotfish(ctx: Ctx, t: number): void {
  const wag = Math.sin(t * 8) * 3;
  ctx.beginPath();
  ctx.moveTo(-28, 0);
  ctx.lineTo(-48, -16 + wag);
  ctx.quadraticCurveTo(-42, 0, -48, 16 + wag);
  ctx.closePath();
  fillStroke(ctx, '#3aa89a', 2.2);
  ctx.beginPath();
  ctx.moveTo(-18, -15);
  ctx.quadraticCurveTo(-4, -31, 14, -16);
  ctx.closePath();
  fillStroke(ctx, '#3aa89a', 2.2);
  ellipse(ctx, 0, 0, 31, 18, '#49c6b6', 2.2);
  ctx.beginPath();
  ctx.moveTo(25, -7);
  ctx.quadraticCurveTo(37, -4, 35, 1);
  ctx.quadraticCurveTo(37, 7, 25, 8);
  ctx.closePath();
  fillStroke(ctx, '#f5e6b8', 2);
  eye(ctx, 15, -6, 5);
  dot(ctx, 9, 5, 3.5, BLUSH);
}

function urchin(ctx: Ctx, t: number): void {
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#3b2350';
  ctx.beginPath();
  for (let i = 0; i < 15; i++) {
    const a = Math.PI + (i * Math.PI) / 14 + Math.sin(t * 2 + i) * 0.05;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 30, Math.sin(a) * 30);
  }
  ctx.stroke();
  ctx.strokeStyle = INK;
  circle(ctx, 0, 0, 16, '#7a4aa0', 2.2);
  eye(ctx, -5, -3, 4.2);
  eye(ctx, 5, -3, 4.2);
  dot(ctx, -9, 4, 2.4, BLUSH);
  dot(ctx, 9, 4, 2.4, BLUSH);
}

function shrimp(ctx: Ctx, t: number): void {
  const wave = Math.sin(t * 4) * 4;
  limb(ctx, [[32, -10], [52, -34 + wave], [70, -24 + wave]], '#ffffff', 4.4);
  limb(ctx, [[-14, 8], [-17, 20]], '#ffffff', 5);
  limb(ctx, [[4, 8], [4, 20]], '#ffffff', 5);
  limb(ctx, [[21, 5], [23, 17]], '#ffffff', 5);
  ctx.beginPath();
  ctx.moveTo(-28, 6);
  ctx.lineTo(-46, -4);
  ctx.lineTo(-42, 10);
  ctx.lineTo(-46, 22);
  ctx.lineTo(-28, 16);
  ctx.closePath();
  fillStroke(ctx, '#ffffff', 2.2);
  ctx.beginPath();
  ctx.moveTo(-30, 12);
  ctx.quadraticCurveTo(-28, -18, 2, -18);
  ctx.quadraticCurveTo(28, -18, 36, -6);
  ctx.quadraticCurveTo(30, 8, 4, 8);
  ctx.quadraticCurveTo(-16, 9, -24, 18);
  ctx.closePath();
  fillStroke(ctx, '#ffffff', 2.2);
  ctx.beginPath();
  ctx.moveTo(-27, 4);
  ctx.quadraticCurveTo(-24, -14, 2, -14);
  ctx.quadraticCurveTo(24, -14, 32, -6);
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = '#e0413b';
  ctx.stroke();
  ctx.strokeStyle = INK;
  eye(ctx, 27, -24, 6.5);
  dot(ctx, 19, -4, 3, BLUSH);
}

function oyster(ctx: Ctx, t: number, open: boolean): void {
  ctx.beginPath();
  ctx.moveTo(-36, 6);
  ctx.quadraticCurveTo(-30, 26, 0, 26);
  ctx.quadraticCurveTo(30, 26, 36, 6);
  ctx.closePath();
  fillStroke(ctx, '#b9a58c', 2.2);
  if (open) {
    ellipse(ctx, 6, 4, 30, 9, '#f6c7c9', 2.2);
    eye(ctx, 6, -1, 5);
    eye(ctx, 19, -2, 5);
    dot(ctx, 0, 5, 2.6, BLUSH);
    dot(ctx, 26, 4, 2.6, BLUSH);
  }
  ctx.save();
  ctx.translate(-36, 4);
  ctx.rotate(open ? -0.3 - Math.sin(t * 2) * 0.05 : 0);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(6, -26, 36, -26);
  ctx.quadraticCurveTo(64, -26, 73, -5);
  ctx.quadraticCurveTo(40, -2, 0, 0);
  ctx.closePath();
  fillStroke(ctx, '#cbb79c', 2.2);
  ctx.restore();
}

function crab(ctx: Ctx, t: number, shell: number): void {
  const k = 0.7 + shell * 0.15;
  const step = Math.sin(t * 10) * 2;
  limb(ctx, [[10, 14], [5 + step, 25]], '#e8584e', 5);
  limb(ctx, [[22, 14], [25 - step, 25]], '#e8584e', 5);
  ellipse(ctx, 16, 8, 12, 9, '#e8584e', 2.2);
  ctx.save();
  ctx.scale(k, k);
  circle(ctx, -10, -6, 26, '#ffb380', 2.2);
  ctx.beginPath();
  for (let r = 4; r <= 17; r += 4.5) ctx.arc(-10, -6, r, 0, Math.PI * 1.5);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#c97a3a';
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.restore();
  limb(ctx, [[18, 1], [19, -13]], '#e8584e', 3);
  dot(ctx, 19, -15, 3.6, INK);
  limb(ctx, [[24, 1], [28, -11]], '#e8584e', 3);
  dot(ctx, 28.5, -13, 3.6, INK);
  ellipse(ctx, 35, 11, 9, 7, '#e8584e', 2.2);
}

function turtle(ctx: Ctx, t: number): void {
  const paddle = Math.sin(t * 3) * 0.25;
  ctx.save();
  ctx.translate(18, 6);
  ctx.rotate(paddle);
  ctx.beginPath();
  ctx.moveTo(-6, 0);
  ctx.quadraticCurveTo(4, 24, 26, 26);
  ctx.quadraticCurveTo(16, 8, 6, -1);
  ctx.closePath();
  fillStroke(ctx, '#7cc47a', 2.2);
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-34, 6);
  ctx.quadraticCurveTo(-54, 16, -48, 25);
  ctx.quadraticCurveTo(-34, 19, -26, 10);
  ctx.closePath();
  fillStroke(ctx, '#7cc47a', 2.2);
  ellipse(ctx, 51, -3, 13, 10, '#7cc47a', 2.2);
  eye(ctx, 55, -6, 3.5);
  ctx.beginPath();
  ctx.moveTo(-42, 6);
  ctx.quadraticCurveTo(-38, -36, 0, -36);
  ctx.quadraticCurveTo(36, -36, 40, 6);
  ctx.closePath();
  fillStroke(ctx, '#4f9a52', 2.2);
  ctx.beginPath();
  ctx.moveTo(-43, 6);
  ctx.lineTo(41, 6);
  ctx.quadraticCurveTo(0, 17, -43, 6);
  ctx.closePath();
  fillStroke(ctx, '#e9d88f', 2.2);
  rect(ctx, -15, -53, 30, 19, 2, '#c8925a', 2.2);
}

function otter(ctx: Ctx, t: number, snack: boolean): void {
  const rock = Math.sin(t * 2) * 0.06;
  ctx.rotate(rock);
  ctx.beginPath();
  ctx.moveTo(-38, 2);
  ctx.quadraticCurveTo(-58, 0, -60, -8);
  ctx.quadraticCurveTo(-50, -2, -38, -6);
  ctx.closePath();
  fillStroke(ctx, '#8a5a3c', 2.2);
  ellipse(ctx, 0, 0, 40, 14, '#8a5a3c', 2.2);
  ellipse(ctx, 2, -4, 28, 7, '#c79a74', 0.01);
  if (snack) urchinMini(ctx, 12, -21);
  ellipse(ctx, 5, -14, 4.5, 3.5, '#6d4530', 2);
  ellipse(ctx, 19, -14, 4.5, 3.5, '#6d4530', 2);
  circle(ctx, 40, -6, 14, '#8a5a3c', 2.2);
  ellipse(ctx, 45, -5, 9.5, 8.5, '#f2dfc4', 0.01);
  ctx.beginPath();
  ctx.moveTo(38, -10);
  ctx.quadraticCurveTo(41, -13, 44, -10);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  dot(ctx, 52, -6, 2.6, INK);
  dot(ctx, 42, -1, 2.4, BLUSH);
}

function urchinMini(ctx: Ctx, x: number, y: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * 11, Math.sin(a) * 11);
  }
  ctx.strokeStyle = '#3b2350';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = INK;
  circle(ctx, 0, 0, 6.5, '#7a4aa0', 1.8);
  ctx.restore();
}

function octopus(ctx: Ctx, t: number, carrying: ItemKind | null): void {
  const curl = Math.sin(t * 3) * 4;
  limb(ctx, [[-20, -10], [-40, 0], [-44 + curl, 16], [-38, 28]], '#ff7a59', 9);
  limb(ctx, [[-14, -8], [-30, 10], [-18 - curl, 22], [-16, 34]], '#ff7a59', 9);
  limb(ctx, [[-4, -6], [-6, 14], [6 + curl, 22], [10, 34]], '#ff7a59', 9);
  limb(ctx, [[6, -8], [22, 4], [30, -2], [34, -16 + curl]], '#ff7a59', 9);
  ellipse(ctx, -6, -28, 21, 23, '#ff7a59', 2.2, -0.3);
  dot(ctx, -16, -38, 3, '#ffb59f');
  dot(ctx, -8, -44, 2.2, '#ffb59f');
  eye(ctx, 8, -22, 6.5);
  ctx.beginPath();
  ctx.moveTo(1, -31);
  ctx.lineTo(13, -30);
  ctx.lineWidth = 2;
  ctx.stroke();
  dot(ctx, 0, -14, 2.6, BLUSH);
  if (carrying) drawItemArt(ctx, 36, -22 + curl, 1, carrying);
}

export interface AnimalLook {
  time: number;
  state: string;
  shell: number;
  carrying: ItemKind | null;
}

/** Draws an animal facing right (facing -1 mirrors it). */
export function drawAnimal(ctx: Ctx, species: Species, x: number, y: number, s: number, facing: number, look: AnimalLook): void {
  begin(ctx, x, y, s, facing);
  switch (species) {
    case 'parrotfish':
      parrotfish(ctx, look.time);
      break;
    case 'urchin':
      urchin(ctx, look.time);
      break;
    case 'shrimp':
      shrimp(ctx, look.time);
      break;
    case 'oyster':
      oyster(ctx, look.time, look.state !== 'closed');
      break;
    case 'crab':
      crab(ctx, look.time, look.shell);
      break;
    case 'turtle':
      turtle(ctx, look.time);
      break;
    case 'otter':
      otter(ctx, look.time, look.state === 'snack');
      break;
    case 'octopus':
      octopus(ctx, look.time, look.carrying);
      break;
  }
  ctx.restore();
}

/** Art-unit size of each species, relative to a bot (which is about 1). */
export const ANIMAL_SCALE: Record<Species, number> = {
  parrotfish: 0.75,
  urchin: 0.55,
  shrimp: 0.45,
  oyster: 0.5,
  crab: 0.5,
  turtle: 1.0,
  otter: 0.9,
  octopus: 0.75,
};
