// Reef health (0..100) for the damaged area, and the healed status that follows it.
import { HEALED_AT, HEALED_HOLD, HEALTH_EVERY, UNHEALED_BELOW } from './constants';
import { speciesPresent } from './animals';
import { coralCounts } from './coral';
import { floorTiles } from './grid';
import { average } from './ocean';
import { addNews, inTarget } from './world';
import type { World } from './types';

export interface HealthParts {
  coral: number;
  water: number;
  algae: number;
  trash: number;
  life: number;
  total: number;
}

function clampTo(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

/** The pieces that make up reef health, so the player can see what is dragging it down. */
export function healthParts(w: World): HealthParts {
  const tiles = floorTiles(w).filter((t) => inTarget(w, t));
  const n = Math.max(1, tiles.length);
  const c = coralCounts(w, tiles);
  const coral = clampTo(((c.healthy * 55) / n + ((c.alive - c.healthy) * 25) / n) | 0, 0, 55);
  const murk = average(w, 'murk', tiles);
  const oxygen = average(w, 'oxygen', tiles);
  const temp = average(w, 'temp', tiles);
  let water = 20;
  water -= clampTo(((murk - 250) / 40) | 0, 0, 8);
  water -= clampTo(((550 - oxygen) / 40) | 0, 0, 7);
  water -= clampTo(((temp - 680) / 15) | 0, 0, 8);
  water = Math.max(0, water);
  const algae = -clampTo(((c.algae * 15) / n + (c.dead * 10) / n) | 0, 0, 20);
  const nets = w.items.filter((it) => it.kind === 'net' && inTarget(w, it.tile)).length;
  const trash = -clampTo(nets * 2, 0, 10);
  const life = clampTo(speciesPresent(w).size * 3, 0, 15);
  const total = clampTo(coral + water + algae + trash + life + 10, 0, 100);
  return { coral, water, algae, trash, life, total };
}

export function updateHealth(w: World): void {
  w.health = healthParts(w).total;
  if (w.health >= HEALED_AT) {
    w.healthyTicks += HEALTH_EVERY;
    if (!w.healed && w.healthyTicks >= HEALED_HOLD) {
      w.healed = true;
      addNews(w, 'The lagoon is healed! It can look after itself now.', 'good');
    }
  } else {
    w.healthyTicks = 0;
    if (w.healed && w.health < UNHEALED_BELOW) {
      w.healed = false;
      addNews(w, 'The lagoon is slipping. Ease off harvesting and send bots back.', 'bad');
    }
  }
}
