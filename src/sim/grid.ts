// Tile helpers and pathfinding on the side-on grid.
import { H, SUB, W } from './constants';
import { ROCK, SAND, WATER, type World } from './types';

export const idx = (x: number, y: number): number => y * W + x;
export const tileX = (t: number): number => t % W;
export const tileY = (t: number): number => (t / W) | 0;
export const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < W && y < H;

/** Centre of a tile in sub-tile units. */
export const centreX = (t: number): number => tileX(t) * SUB + (SUB >> 1);
export const centreY = (t: number): number => tileY(t) * SUB + (SUB >> 1);

/** Tile under a position given in sub-tile units. */
export function tileAt(x: number, y: number): number {
  const tx = Math.min(W - 1, Math.max(0, (x / SUB) | 0));
  const ty = Math.min(H - 1, Math.max(0, (y / SUB) | 0));
  return idx(tx, ty);
}

export function isWater(w: World, t: number): boolean {
  return w.terrain[t] === WATER && !blockedByStructure(w, t);
}

export function isSolid(w: World, t: number): boolean {
  const k = w.terrain[t];
  return k === SAND || k === ROCK;
}

/** Baffle walls block movement and currents once built. */
export function blockedByStructure(w: World, t: number): boolean {
  for (const s of w.structures) if (s.tile === t && s.kind === 'baffle' && s.built) return true;
  return false;
}

/** Water tile resting on the sea floor in column x (the tile just above the floor). */
export function floorTile(w: World, x: number): number {
  return idx(x, Math.max(0, w.floor[x] - 1));
}

/** True when the tile is water with solid ground directly below. */
export function onFloor(w: World, t: number): boolean {
  const y = tileY(t);
  return w.terrain[t] === WATER && y + 1 < H && isSolid(w, t + W);
}

/** Manhattan distance between two tiles. */
export function dist(a: number, b: number): number {
  return Math.abs(tileX(a) - tileX(b)) + Math.abs(tileY(a) - tileY(b));
}

/** Chebyshev distance, used for "in range" checks. */
export function reach(a: number, b: number): number {
  return Math.max(Math.abs(tileX(a) - tileX(b)), Math.abs(tileY(a) - tileY(b)));
}

const DIRS = [1, -1, W, -W] as const;

/**
 * Breadth-first path through water from `from` to `to`, as a list of tiles after `from`.
 * Returns null when there is no route. Neighbour order is fixed, so ties break the same way every run.
 */
export function findPath(w: World, from: number, to: number): number[] | null {
  if (from === to) return [];
  if (!isWater(w, to)) return null;
  const prev = new Int32Array(W * H).fill(-1);
  prev[from] = from;
  const queue = new Int32Array(W * H);
  let head = 0;
  let tail = 0;
  queue[tail++] = from;
  while (head < tail) {
    const t = queue[head++];
    const x = tileX(t);
    for (const d of DIRS) {
      const n = t + d;
      if (n < 0 || n >= W * H) continue;
      if ((d === 1 && x === W - 1) || (d === -1 && x === 0)) continue;
      if (prev[n] !== -1 || !isWater(w, n)) continue;
      prev[n] = t;
      if (n === to) {
        const path: number[] = [];
        let c = n;
        while (c !== from) {
          path.push(c);
          c = prev[c];
        }
        return path.reverse();
      }
      queue[tail++] = n;
    }
  }
  return null;
}

/**
 * Nearest tile (by path length) satisfying `want`, searching through water from `from`.
 * Ties go to the first found in fixed neighbour order.
 */
export function nearestBy(w: World, from: number, want: (t: number) => boolean, limit = W * H): number {
  const seen = new Uint8Array(W * H);
  const queue = new Int32Array(W * H);
  let head = 0;
  let tail = 0;
  queue[tail++] = from;
  seen[from] = 1;
  while (head < tail && head < limit) {
    const t = queue[head++];
    if (want(t)) return t;
    const x = tileX(t);
    for (const d of DIRS) {
      const n = t + d;
      if (n < 0 || n >= W * H) continue;
      if ((d === 1 && x === W - 1) || (d === -1 && x === 0)) continue;
      if (seen[n] || !isWater(w, n)) continue;
      seen[n] = 1;
      queue[tail++] = n;
    }
  }
  return -1;
}

/** Water tiles with solid ground below, left to right. */
export function floorTiles(w: World): number[] {
  const out: number[] = [];
  for (let x = 0; x < W; x++) {
    const t = floorTile(w, x);
    if (w.terrain[t] === WATER) out.push(t);
  }
  return out;
}

/** Depth below the surface, in tiles (0 at the surface row). */
export function depthOf(t: number, surface: number): number {
  return Math.max(0, tileY(t) - surface);
}
