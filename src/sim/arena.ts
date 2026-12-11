// Builds a lagoon from a seed: sea floor, rocks, the old reef, the damaged reef, and the starting crew.
import { FRAGMENT_GROW, H, SURFACE, W } from './constants';
import { makeAnimal } from './animals';
import { makeBot } from './bots';
import { floorTile, idx, onFloor, tileX } from './grid';
import { addItem } from './items';
import { updateHealth } from './health';
import { computeFlow, updateLight, updateOcean } from './ocean';
import { starterPrograms } from './program';
import { between, chance, mixSeed, roll } from './rng';
import { addStructure } from './structures';
import { emptyWorld, newId } from './world';
import { AIR, ROCK, SAND, WATER, type World } from './types';

/** Columns of the old, still-healthy reef and of the damaged reef the player restores. */
export const OLD_REEF = { x0: 0, x1: 33 };
export const DAMAGED_REEF = { x0: 36, x1: W - 1 };

function shapeFloor(w: World): void {
  let depth = 27;
  for (let x = 0; x < W; x++) {
    if (chance(w, 1, 3)) depth += roll(w, 3) - 1;
    // A shallower shelf under the middle of the lagoon, where most coral lives.
    const shelf = x > 28 && x < 70 ? -3 : 0;
    depth = Math.min(30, Math.max(24, depth));
    w.floor[x] = depth + shelf;
  }
  // Smooth the profile so the floor reads as a gentle slope.
  const copy = Array.from(w.floor);
  for (let x = 1; x < W - 1; x++) w.floor[x] = Math.round((copy[x - 1] + copy[x] * 2 + copy[x + 1]) / 4);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      const t = idx(x, y);
      if (y < SURFACE) w.terrain[t] = AIR;
      else if (y < w.floor[x]) w.terrain[t] = WATER;
      else w.terrain[t] = y > w.floor[x] + 4 && chance(w, 1, 12) ? ROCK : SAND;
    }
  }
}

/** Raises a rock mound; returns the floor tile just beside it (a good octopus den). */
function rockMound(w: World, cx: number, width: number, height: number): number {
  for (let x = cx; x < cx + width && x < W; x++) {
    const rise = x === cx || x === cx + width - 1 ? height - 1 : height;
    for (let y = w.floor[x] - rise; y < w.floor[x]; y++) w.terrain[idx(x, y)] = ROCK;
    w.floor[x] -= rise;
  }
  return floorTile(w, Math.max(0, cx - 1));
}

function seedOldReef(w: World): void {
  const c = w.coral;
  for (let x = OLD_REEF.x0 + 3; x <= OLD_REEF.x1; x++) {
    const t = floorTile(w, x);
    if (!onFloor(w, t) || !chance(w, 1, 2)) continue;
    c.health[t] = between(w, 750, 1000);
    c.growth[t] = between(w, 550, 1000);
    c.stock[t] = between(w, 250, 650);
    c.kind[t] = roll(w, 3);
  }
}

function seedDamagedReef(w: World): void {
  const c = w.coral;
  for (let x = DAMAGED_REEF.x0; x <= DAMAGED_REEF.x1; x++) {
    const t = floorTile(w, x);
    if (!onFloor(w, t)) continue;
    const r = roll(w, 10);
    if (r < 5) {
      c.dead[t] = 1;
      c.growth[t] = between(w, 300, 800);
      c.algae[t] = between(w, 350, 850);
    } else if (r < 7) {
      c.health[t] = between(w, 180, 420);
      c.growth[t] = between(w, 250, 600);
      c.kind[t] = roll(w, 3);
      c.algae[t] = between(w, 100, 400);
    } else {
      c.algae[t] = between(w, 200, 600);
    }
  }
}

function initWater(w: World): void {
  const { temp, oxygen, nutrients, murk } = w.water;
  for (let t = 0; t < w.terrain.length; t++) {
    if (w.terrain[t] !== WATER) continue;
    const damaged = tileX(t) >= DAMAGED_REEF.x0;
    temp[t] = 540;
    oxygen[t] = damaged ? 620 : 820;
    nutrients[t] = damaged ? 420 : 250;
    murk[t] = damaged ? 430 : 220;
  }
}

/** Floor tiles in a column range that have nothing on them yet. */
function freeFloor(w: World, x0: number, x1: number): number[] {
  const out: number[] = [];
  for (let x = x0; x <= x1; x++) {
    const t = floorTile(w, x);
    if (onFloor(w, t) && !w.structures.some((s) => s.tile === t)) out.push(t);
  }
  return out;
}

export function generateLagoon(seed: number): World {
  const w = emptyWorld(mixSeed(seed, 1));
  w.seed = seed;
  shapeFloor(w);
  const den = rockMound(w, 30 + roll(w, 4), 4, 3);
  rockMound(w, 62 + roll(w, 6), 3, 2);
  rockMound(w, 84 + roll(w, 4), 5, 4);
  w.runoffTile = idx(0, SURFACE + 1);
  w.target = { id: newId(w), name: 'Damaged reef', x0: DAMAGED_REEF.x0, y0: SURFACE, x1: DAMAGED_REEF.x1, y1: H - 1 };
  w.zones.push(
    { id: newId(w), name: 'Old reef', x0: OLD_REEF.x0, y0: SURFACE, x1: OLD_REEF.x1, y1: H - 1 },
    { ...w.target },
  );
  initWater(w);
  seedOldReef(w);
  seedDamagedReef(w);

  // Home base on the old reef: a dock, the depot and a nursery.
  const dock = addStructure(w, 'dock', floorTile(w, 17), true);
  addStructure(w, 'depot', floorTile(w, 21), true);
  const nursery = addStructure(w, 'nursery', floorTile(w, 11), true);
  nursery.slots = [6, 5, 4, 3, 2, 1].map((k) => ((FRAGMENT_GROW * k) / 6) | 0);
  for (const t of [floorTile(w, 11), floorTile(w, 17), floorTile(w, 21)]) {
    w.coral.health[t] = 0;
    w.coral.dead[t] = 0;
    w.coral.algae[t] = 0;
  }

  // Planting spots across the damaged reef, plus one blueprint for the builder.
  const free = freeFloor(w, DAMAGED_REEF.x0 + 2, DAMAGED_REEF.x1 - 4);
  for (let i = 0; i < 10 && free.length > 0; i++) {
    const t = free.splice(((i * free.length) / 10) | 0, 1)[0];
    w.coral.health[t] = 0;
    w.coral.dead[t] = 0;
    addStructure(w, 'spot', t, true);
  }
  const stationTile = freeFloor(w, 50, 58)[0];
  if (stationTile !== undefined) addStructure(w, 'station', stationTile, false);

  // Ghost nets snagged on the damaged reef.
  const netTiles = freeFloor(w, DAMAGED_REEF.x0, DAMAGED_REEF.x1);
  for (let i = 0; i < 7 && netTiles.length > 0; i++) addItem(w, 'net', netTiles.splice(roll(w, netTiles.length), 1)[0]);

  w.stock.limestone = 2;
  w.stock.battery = 2;
  w.stock.food = 3;
  w.stock.shell = 1;

  const firstProgram = newId(w);
  w.programs = starterPrograms(firstProgram);
  w.nextId = firstProgram + w.programs.length;
  const [gardener, cleaner, quarrier, builder] = w.programs;
  const oldZone = w.zones[0].id;
  const damagedZone = w.zones[1].id;
  const crew: [number, number][] = [
    [gardener.id, damagedZone],
    [gardener.id, damagedZone],
    [cleaner.id, damagedZone],
    [quarrier.id, oldZone],
    [builder.id, -1],
  ];
  crew.forEach(([program, zone], i) => {
    const bot = makeBot(w, floorTile(w, 14 + i * 2) - W * 2, program, dock.id);
    bot.zone = zone;
  });
  for (const b of w.bots) if (b.program === gardener.id) b.nursery = nursery.id;

  // Starting animals.
  for (let i = 0; i < 6; i++) makeAnimal(w, 'urchin', floorTile(w, DAMAGED_REEF.x0 + 4 + roll(w, 40)));
  for (let i = 0; i < 2; i++) makeAnimal(w, 'parrotfish', idx(10 + roll(w, 20), SURFACE + 8 + roll(w, 6)));
  for (let i = 0; i < 2; i++) makeAnimal(w, 'crab', floorTile(w, 4 + roll(w, 20)));
  makeAnimal(w, 'octopus', den, den).state = 'hide';

  computeFlow(w);
  updateLight(w);
  for (let i = 0; i < 30; i++) updateOcean(w);
  updateHealth(w);
  w.healthyTicks = 0;
  return w;
}
