// Coral and algae on the sea floor: growth, bleaching, smothering, spreading and harvesting.
import { H, MAX_VALUE, SURFACE, W } from './constants';
import { idx, isSolid, onFloor } from './grid';
import { clamp, isNight } from './ocean';
import { chance, roll } from './rng';
import { addNews } from './world';
import { WATER, type World } from './types';

/** Limestone stock one harvest takes. */
export const HARVEST_TAKE = 150;

export function hasCoral(w: World, t: number): boolean {
  return w.coral.health[t] > 0;
}

/** Coral planted from a nursery fragment starts small but healthy. */
export function plantCoral(w: World, t: number): void {
  const c = w.coral;
  c.health[t] = 700;
  c.growth[t] = 80;
  c.dead[t] = 0;
  c.algae[t] = 0;
  c.stock[t] = 0;
  c.kind[t] = roll(w, 3);
}

/** Can a bot harvest limestone here? Grown, living coral only. */
export function harvestable(w: World, t: number): boolean {
  const c = w.coral;
  return c.health[t] > 400 && c.growth[t] > 500;
}

/**
 * Takes one limestone. Within the coral's regrowing stock this costs nothing; past it, the coral
 * itself is cut back and stressed (gradual, and it recovers once harvesting eases off).
 */
export function harvestCoral(w: World, t: number): boolean {
  const c = w.coral;
  if (!harvestable(w, t)) return false;
  if (c.stock[t] >= HARVEST_TAKE) {
    c.stock[t] -= HARVEST_TAKE;
  } else {
    c.stock[t] = 0;
    c.growth[t] = Math.max(100, c.growth[t] - 160);
    c.health[t] = Math.max(1, c.health[t] - 140);
  }
  w.harvestedToday++;
  if (w.harvestedToday === 25) addNews(w, 'Heavy harvesting today: the corals are being cut back.', 'bad');
  return true;
}

const BLEACH_NEWS = 'The water is too warm: coral is bleaching.';

/** One coral step for every floor tile. */
export function updateCoral(w: World): void {
  const c = w.coral;
  const { temp, light, murk, oxygen, nutrients } = w.water;
  const night = isNight(w.tick);
  let newlyDead = 0;
  let bleaching = 0;
  for (let y = SURFACE; y < H - 1; y++) {
    for (let x = 0; x < W; x++) {
      const t = idx(x, y);
      if (w.terrain[t] !== WATER || !isSolid(w, t + W)) continue;
      if (c.health[t] > 0) {
        let delta = 8;
        if (temp[t] > 720) {
          delta -= ((temp[t] - 720) >> 3) + 4;
          bleaching++;
        }
        if (murk[t] > 500) delta -= (murk[t] - 500) >> 5;
        if (light[t] < 90 && !night) delta -= 4;
        if (oxygen[t] < 300) delta -= 8;
        if (c.algae[t] > 600) delta -= 10;
        c.health[t] = Math.min(MAX_VALUE, c.health[t] + delta);
        if (c.health[t] <= 0) {
          c.health[t] = 0;
          c.dead[t] = 1;
          c.stock[t] = 0;
          newlyDead++;
        } else {
          if (c.health[t] > 600 && light[t] > 150) c.growth[t] = Math.min(MAX_VALUE, c.growth[t] + 8);
          if (c.growth[t] > 300 && c.health[t] > 500) {
            const s = c.stock[t];
            c.stock[t] = Math.min(MAX_VALUE, s + Math.max(2, ((s * (MAX_VALUE - s)) / 25000) | 0));
          }
          if (!night) oxygen[t] = clamp(oxygen[t] + (light[t] >> 6));
          // Healthy, full-grown coral occasionally seeds a bare neighbour.
          if (c.health[t] > 850 && c.growth[t] > 850 && chance(w, 1, 40)) seedNeighbour(w, t);
        }
      }
      // Algae grows on dead skeletons and bare floor where there is light and food for it.
      const food = nutrients[t];
      let grow = 0;
      if (c.dead[t]) grow += 6;
      else if (c.health[t] === 0) grow += 1;
      if (light[t] > 200) grow += 2;
      grow += food >> 7;
      if (c.health[t] > 700) grow -= 4;
      c.algae[t] = clamp(c.algae[t] + grow - 2);
      if (c.algae[t] > 0) {
        nutrients[t] = clamp(nutrients[t] - (c.algae[t] >> 8));
        if (night) oxygen[t] = clamp(oxygen[t] - (c.algae[t] >> 7));
      }
    }
  }
  if (newlyDead > 0) addNews(w, newlyDead === 1 ? 'A coral died.' : `${newlyDead} corals died.`, 'bad');
  if (bleaching > 8 && !w.news.some((n) => n.text === BLEACH_NEWS && w.tick - n.tick < 1200)) {
    addNews(w, BLEACH_NEWS, 'bad');
  }
}

function seedNeighbour(w: World, t: number): void {
  const options = [t - 1, t + 1, t - 2, t + 2].filter(
    (n) => n >= 0 && n < W * H && onFloor(w, n) && w.coral.health[n] === 0 && w.coral.dead[n] === 0 && w.coral.algae[n] < 300,
  );
  if (options.length === 0) return;
  const n = options[roll(w, options.length)];
  plantCoral(w, n);
  w.coral.health[n] = 500;
  w.coral.growth[n] = 40;
}

/** Grazing removes algae (and, for parrotfish, crumbles dead skeletons into sand). Returns food eaten. */
export function graze(w: World, t: number, amount: number, eatsSkeleton: boolean): number {
  const c = w.coral;
  const eaten = Math.min(c.algae[t], amount);
  c.algae[t] -= eaten;
  if (eatsSkeleton && c.dead[t] && c.algae[t] < 200) {
    c.dead[t] = 0;
    c.growth[t] = 0;
    return eaten + 40;
  }
  return eaten;
}

/** Urchins with no algae left nibble living coral instead. */
export function nibbleCoral(w: World, t: number): number {
  const c = w.coral;
  if (c.health[t] <= 0) return 0;
  c.health[t] = Math.max(1, c.health[t] - 30);
  c.growth[t] = Math.max(0, c.growth[t] - 10);
  return 25;
}

/** Counts used by reef health: living coral, dead skeletons and heavy algae inside an area. */
export function coralCounts(w: World, tiles: readonly number[]): { alive: number; healthy: number; dead: number; algae: number } {
  let alive = 0;
  let healthy = 0;
  let dead = 0;
  let algae = 0;
  for (const t of tiles) {
    if (w.coral.health[t] > 0) alive++;
    if (w.coral.health[t] > 600) healthy++;
    if (w.coral.dead[t]) dead++;
    if (w.coral.algae[t] > 500) algae++;
  }
  return { alive, healthy, dead, algae };
}

