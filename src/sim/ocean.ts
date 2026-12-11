// Water values per tile: temperature, light, oxygen, nutrients and murk, plus the current field.
import { DAY, H, MAX_VALUE, NIGHT_START, SEASON_DAYS, SURFACE, W } from './constants';
import { blockedByStructure, idx, tileX, tileY } from './grid';
import { WATER, type World, type WaterValue } from './types';

const SEASON_TEMP = [520, 640, 540, 430];

export function dayOf(tick: number): number {
  return (tick / DAY) | 0;
}

export function seasonOf(tick: number): number {
  return ((dayOf(tick) / SEASON_DAYS) | 0) % 4;
}

export function isNight(tick: number): boolean {
  return tick % DAY >= NIGHT_START;
}

/** Sunlight at the surface, 0..1000: rises at dawn, falls before night. */
export function sunlight(tick: number): number {
  const t = tick % DAY;
  if (t >= NIGHT_START) return 0;
  const ramp = 300;
  if (t < ramp) return 200 + ((800 * t) / ramp) | 0;
  if (t > NIGHT_START - ramp) return 200 + ((800 * (NIGHT_START - t)) / ramp) | 0;
  return MAX_VALUE;
}

export function eventActive(w: World, kind: string): boolean {
  for (const e of w.events) if (e.kind === kind && w.tick >= e.start && w.tick < e.end) return true;
  return false;
}

/** Builds the resting current field: drift right near the surface, a slower return along the floor. */
export function computeFlow(w: World): void {
  w.flowX.fill(0);
  w.flowY.fill(0);
  for (let x = 0; x < W; x++) {
    const floorRow = w.floor[x];
    const depth = floorRow - SURFACE;
    for (let y = SURFACE; y < floorRow; y++) {
      const t = idx(x, y);
      if (w.terrain[t] !== WATER || blockedByStructure(w, t)) continue;
      const rel = ((y - SURFACE) * 100) / Math.max(1, depth);
      let fx = rel < 45 ? 3 : rel < 60 ? 1 : -2;
      let fy = 0;
      if (x < 3) fy = rel < 50 ? 1 : 0;
      if (x > W - 4) fy = rel < 50 ? 1 : -1;
      if (x > W - 4 && rel >= 50) fx = -1;
      w.flowX[t] = fx;
      w.flowY[t] = fy;
    }
  }
  // Built baffles shelter the tiles downstream of them.
  for (const s of w.structures) {
    if (s.kind !== 'baffle' || !s.built) continue;
    const bx = tileX(s.tile);
    const by = tileY(s.tile);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = 1; dx <= 4; dx++) {
        for (const sx of [bx + dx, bx - dx]) {
          const y = by + dy;
          if (sx < 0 || sx >= W || y < 0 || y >= H) continue;
          const t = idx(sx, y);
          w.flowX[t] = (w.flowX[t] / 3) | 0;
          w.flowY[t] = 0;
        }
      }
    }
  }
}

function baseTemp(w: World, y: number): number {
  let t = SEASON_TEMP[seasonOf(w.tick)] - (y - SURFACE) * 2;
  if (eventActive(w, 'heatwave')) t += 300;
  return t;
}

const scratch = new Int16Array(W * H);

function spread(w: World, key: WaterValue, keepRate: number): void {
  const v = w.water[key];
  scratch.set(v);
  for (let y = SURFACE; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = y * W + x;
      if (w.terrain[t] !== WATER) continue;
      let sum = 0;
      let n = 0;
      if (x > 0 && w.terrain[t - 1] === WATER) {
        sum += v[t - 1];
        n++;
      }
      if (x < W - 1 && w.terrain[t + 1] === WATER) {
        sum += v[t + 1];
        n++;
      }
      if (y > SURFACE && w.terrain[t - W] === WATER) {
        sum += v[t - W];
        n++;
      }
      if (y < H - 1 && w.terrain[t + W] === WATER) {
        sum += v[t + W];
        n++;
      }
      let next = v[t];
      if (n > 0) next += (((sum / n) | 0) - v[t]) >> keepRate;
      const fx = w.flowX[t];
      const fy = w.flowY[t];
      if (fx !== 0) {
        const up = fx > 0 ? t - 1 : t + 1;
        const ux = fx > 0 ? x - 1 : x + 1;
        if (ux >= 0 && ux < W && w.terrain[up] === WATER) next += ((v[up] - v[t]) * Math.abs(fx)) >> 4;
      }
      if (fy !== 0) {
        const up = fy > 0 ? t - W : t + W;
        const uy = fy > 0 ? y - 1 : y + 1;
        if (uy >= SURFACE && uy < H && w.terrain[up] === WATER) next += ((v[up] - v[t]) * Math.abs(fy)) >> 4;
      }
      scratch[t] = clamp(next);
    }
  }
  v.set(scratch);
}

export function clamp(n: number): number {
  return n < 0 ? 0 : n > MAX_VALUE ? MAX_VALUE : n;
}

/** Light reaching each tile: sunlight dimmed by depth and murk. */
export function updateLight(w: World): void {
  const sun = sunlight(w.tick);
  const light = w.water.light;
  const murk = w.water.murk;
  for (let x = 0; x < W; x++) {
    let carried = sun;
    for (let y = SURFACE; y < H; y++) {
      const t = idx(x, y);
      if (w.terrain[t] !== WATER) {
        light[t] = 0;
        carried = 0;
        continue;
      }
      carried = (carried * (985 - ((murk[t] * 60) / MAX_VALUE) | 0)) / 1000 | 0;
      light[t] = clamp(carried);
    }
  }
}

/** One ocean step: drift toward resting values, then spread and carry along the currents. */
export function updateOcean(w: World): void {
  const { temp, oxygen, nutrients, murk } = w.water;
  const storm = eventActive(w, 'storm');
  const runoff = eventActive(w, 'runoff');
  const night = isNight(w.tick);
  for (let y = SURFACE; y < H; y++) {
    const restTemp = baseTemp(w, y);
    for (let x = 0; x < W; x++) {
      const t = idx(x, y);
      if (w.terrain[t] !== WATER) continue;
      temp[t] = clamp(temp[t] + ((restTemp - temp[t]) >> 4));
      if (y === SURFACE) oxygen[t] = clamp(oxygen[t] + ((MAX_VALUE - oxygen[t]) >> 2));
      // Decay of excess nutrients uses oxygen, mostly at night.
      const use = (nutrients[t] >> 7) + (night ? 2 : 0);
      oxygen[t] = clamp(oxygen[t] - use);
      murk[t] = clamp(murk[t] - 2 - (murk[t] >> 7));
      if (storm && y < SURFACE + 6) murk[t] = clamp(murk[t] + 12);
      nutrients[t] = clamp(nutrients[t] - 1);
    }
  }
  if (runoff) {
    const rx = tileX(w.runoffTile);
    const ry = tileY(w.runoffTile);
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        const x = rx + dx;
        const y = ry + dy;
        if (x >= W || y >= H) continue;
        const t = idx(x, y);
        if (w.terrain[t] !== WATER) continue;
        nutrients[t] = clamp(nutrients[t] + 60);
        murk[t] = clamp(murk[t] + 70);
      }
    }
  }
  spread(w, 'temp', 2);
  spread(w, 'oxygen', 2);
  spread(w, 'nutrients', 2);
  spread(w, 'murk', 2);
  updateLight(w);
}

/** Average of one value over a set of tiles (0 for an empty set). */
export function average(w: World, key: WaterValue, tiles: readonly number[]): number {
  if (tiles.length === 0) return 0;
  let sum = 0;
  for (const t of tiles) sum += w.water[key][t];
  return (sum / tiles.length) | 0;
}
