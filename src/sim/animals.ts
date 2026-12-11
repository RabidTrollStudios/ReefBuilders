// Reef animals. Each species follows a small fixed state machine the player can read but not change.
import { DAY, H, SUB, SURFACE, W } from './constants';
import { graze, nibbleCoral } from './coral';
import { centreX, centreY, floorTile, idx, isWater, nearestBy, onFloor, reach, tileAt, tileX, tileY } from './grid';
import { addItem, removeItem } from './items';
import { isNight } from './ocean';
import { chance, roll } from './rng';
import { addNews, inTarget, newId, structuresOf } from './world';
import type { Animal, Species, Structure, World } from './types';

export interface StateInfo {
  name: string;
  does: string;
  exits: { to: string; when: string }[];
}

export interface SpeciesInfo {
  label: string;
  job: string;
  /** Walks along the sea floor instead of swimming. */
  floor: boolean;
  speed: number;
  states: StateInfo[];
}

export const SPECIES_INFO: Record<Species, SpeciesInfo> = {
  parrotfish: {
    label: 'Parrotfish',
    job: 'Grazes algae and dead coral, and turns the skeletons into sand.',
    floor: false,
    speed: 6,
    states: [
      { name: 'wander', does: 'Swims about the reef.', exits: [{ to: 'graze', when: 'algae or dead coral nearby' }, { to: 'feed', when: 'food at a feeding spot' }, { to: 'visit', when: 'a cleaning station is free and it feels grubby' }, { to: 'leave', when: 'hungry for too long' }] },
      { name: 'graze', does: 'Scrapes algae and crumbles dead coral.', exits: [{ to: 'wander', when: 'full, or the patch is clean' }] },
      { name: 'feed', does: 'Eats from a feeding spot.', exits: [{ to: 'wander', when: 'done eating' }] },
      { name: 'visit', does: 'Waits at a cleaning station for a shrimp.', exits: [{ to: 'wander', when: 'cleaned' }] },
      { name: 'leave', does: 'Swims off the edge of the lagoon.', exits: [] },
    ],
  },
  urchin: {
    label: 'Sea urchin',
    job: 'Eats algae. Too many strip the floor bare and start on the coral.',
    floor: true,
    speed: 2,
    states: [
      { name: 'graze', does: 'Eats algae where it stands.', exits: [{ to: 'wander', when: 'no algae here' }, { to: 'breed', when: 'very well fed' }, { to: 'flee', when: 'scared by a bot' }] },
      { name: 'wander', does: 'Creeps along the floor looking for algae; nibbles coral if none is left.', exits: [{ to: 'graze', when: 'found algae' }, { to: 'flee', when: 'scared by a bot' }] },
      { name: 'breed', does: 'A new urchin appears next to it.', exits: [{ to: 'graze', when: 'straight after' }] },
      { name: 'flee', does: 'Scuttles away from the bot that scared it.', exits: [{ to: 'graze', when: 'calmed down' }, { to: 'leave', when: 'reached the edge' }] },
      { name: 'leave', does: 'Gone from the lagoon.', exits: [] },
    ],
  },
  shrimp: {
    label: 'Cleaner shrimp',
    job: 'Runs a cleaning station: fish that visit stay healthy and stick around.',
    floor: true,
    speed: 3,
    states: [
      { name: 'wait', does: 'Waves its antennae at the station.', exits: [{ to: 'clean', when: 'a fish is visiting' }, { to: 'wander', when: 'no station' }] },
      { name: 'clean', does: 'Picks the fish clean.', exits: [{ to: 'wait', when: 'done' }] },
      { name: 'wander', does: 'Looks for a cleaning station.', exits: [{ to: 'wait', when: 'found a free station' }, { to: 'leave', when: 'searched too long' }] },
      { name: 'leave', does: 'Gone from the lagoon.', exits: [] },
    ],
  },
  oyster: {
    label: 'Oyster',
    job: 'Filters murk and spare nutrients out of the water around it.',
    floor: true,
    speed: 0,
    states: [
      { name: 'filter', does: 'Sieves the water clean.', exits: [{ to: 'closed', when: 'water too warm or too low on oxygen' }, { to: 'spawn', when: 'very well fed and a free bed nearby' }] },
      { name: 'closed', does: 'Shuts tight and waits for better water.', exits: [{ to: 'filter', when: 'water is fine again' }] },
      { name: 'spawn', does: 'Sends a young oyster to a free bed.', exits: [{ to: 'filter', when: 'straight after' }] },
    ],
  },
  crab: {
    label: 'Hermit crab',
    job: 'Tidies algae off the floor. Bigger crabs eat more, but need bigger shells.',
    floor: true,
    speed: 3,
    states: [
      { name: 'forage', does: 'Picks at algae on the floor.', exits: [{ to: 'shop', when: 'outgrown its shell and a spare is about' }, { to: 'leave', when: 'hungry for too long' }] },
      { name: 'shop', does: 'Heads for a spare shell.', exits: [{ to: 'forage', when: 'moved into a bigger shell' }] },
      { name: 'leave', does: 'Gone from the lagoon.', exits: [] },
    ],
  },
  turtle: {
    label: 'Sea turtle',
    job: 'Passes through on its migration. Leaves shells as thanks if fed.',
    floor: false,
    speed: 4,
    states: [
      { name: 'arrive', does: 'Swims in from the open sea.', exits: [{ to: 'feed', when: 'food at a feeding spot' }, { to: 'rest', when: 'reached the middle' }] },
      { name: 'feed', does: 'Eats at a feeding spot and drops a shell.', exits: [{ to: 'rest', when: 'done' }] },
      { name: 'rest', does: 'Dozes near the reef.', exits: [{ to: 'leave', when: 'rested' }] },
      { name: 'leave', does: 'Carries on along its route.', exits: [] },
    ],
  },
  otter: {
    label: 'Sea otter',
    job: 'Arrives when urchins pile up, and carries them off one by one.',
    floor: false,
    speed: 8,
    states: [
      { name: 'float', does: 'Floats on its back at the surface.', exits: [{ to: 'dive', when: 'urchins about' }, { to: 'leave', when: 'urchins are scarce' }] },
      { name: 'dive', does: 'Dives for the nearest urchin.', exits: [{ to: 'snack', when: 'caught one' }] },
      { name: 'snack', does: 'Back at the surface, cracking its catch.', exits: [{ to: 'float', when: 'finished' }] },
      { name: 'leave', does: 'Paddles away.', exits: [] },
    ],
  },
  octopus: {
    label: 'Octopus',
    job: 'Steals anything not nailed down at night and stashes it in its den.',
    floor: false,
    speed: 5,
    states: [
      { name: 'hide', does: 'Sits in its den all day.', exits: [{ to: 'prowl', when: 'night falls' }] },
      { name: 'prowl', does: 'Hunts for loose items or a bot holding one.', exits: [{ to: 'steal', when: 'something within reach' }, { to: 'hide', when: 'morning' }] },
      { name: 'steal', does: 'Grabs it and heads home.', exits: [{ to: 'hide', when: 'stashed in the den' }] },
    ],
  },
};

export function makeAnimal(w: World, species: Species, tile: number, home = -1): Animal {
  const a: Animal = {
    id: newId(w),
    species,
    x: centreX(tile),
    y: centreY(tile),
    state: SPECIES_INFO[species].states[0].name,
    timer: 0,
    target: -1,
    fed: 600,
    shell: species === 'crab' ? 1 + roll(w, 2) : 0,
    facing: roll(w, 2) === 0 ? 1 : -1,
    home,
    carrying: null,
    wants: '',
  };
  w.animals.push(a);
  return a;
}

// ---- movement ----

/** Swims straight toward a point. Returns true on arrival. */
function swimTo(w: World, a: Animal, x: number, y: number, speed: number): boolean {
  const dx = x - a.x;
  const dy = y - a.y;
  if (dx === 0 && dy === 0) return true;
  if (dx !== 0) a.facing = dx > 0 ? 1 : -1;
  const sx = Math.sign(dx) * Math.min(Math.abs(dx), speed);
  const sy = Math.sign(dy) * Math.min(Math.abs(dy), speed);
  const nx = a.x + sx;
  const ny = a.y + sy;
  if (isWater(w, tileAt(nx, ny)) || a.species === 'otter') {
    a.x = nx;
    a.y = ny;
  } else if (isWater(w, tileAt(a.x, a.y - speed))) {
    a.y -= speed;
  }
  return a.x === x && a.y === y;
}

/** Walks along the floor toward a column. Returns true on arrival. */
function walkTo(w: World, a: Animal, tx: number, speed: number): boolean {
  const x = tx * SUB + (SUB >> 1);
  const dx = x - a.x;
  if (dx !== 0) a.facing = dx > 0 ? 1 : -1;
  a.x += Math.sign(dx) * Math.min(Math.abs(dx), speed);
  const col = Math.min(W - 1, Math.max(0, (a.x / SUB) | 0));
  a.y = centreY(floorTile(w, col));
  return a.x === x;
}

function here(a: Animal): number {
  return tileAt(a.x, a.y);
}

function moveToward(w: World, a: Animal, tile: number): boolean {
  const info = SPECIES_INFO[a.species];
  if (info.floor) return walkTo(w, a, tileX(tile), info.speed);
  return swimTo(w, a, centreX(tile), centreY(tile), info.speed);
}

function edgeTile(w: World, a: Animal): number {
  const y = Math.min(tileY(here(a)), w.floor[a.facing > 0 ? W - 1 : 0] - 1);
  return idx(a.facing > 0 ? W - 1 : 0, Math.max(SURFACE, y));
}

function leave(w: World, a: Animal): boolean {
  if (moveToward(w, a, edgeTile(w, a))) {
    a.state = 'gone';
    return true;
  }
  return false;
}

function randomSwimTile(w: World, a: Animal, range: number): number {
  for (let i = 0; i < 6; i++) {
    const x = Math.min(W - 1, Math.max(0, tileX(here(a)) + roll(w, range * 2 + 1) - range));
    const y = Math.min(H - 1, Math.max(SURFACE + 1, tileY(here(a)) + roll(w, 7) - 3));
    const t = idx(x, y);
    if (isWater(w, t)) return t;
  }
  return here(a);
}

// ---- species behaviour ----

function nearestFood(w: World, from: number, eatsSkeleton: boolean, limit: number): number {
  return nearestBy(w, from, (t) => onFloor(w, t) && (w.coral.algae[t] > 150 || (eatsSkeleton && w.coral.dead[t] === 1)), limit);
}

function stationFor(w: World): Structure | undefined {
  return structuresOf(w, 'station').find((s) => w.animals.some((o) => o.species === 'shrimp' && o.home === s.tile));
}

function parrotfish(w: World, a: Animal): void {
  switch (a.state) {
    case 'wander': {
      if (a.fed < 80 && a.timer > 400) {
        a.state = 'leave';
        return;
      }
      const lure = structuresOf(w, 'lure').find((s) => s.stock > 0);
      if (lure && a.fed < 700) {
        a.state = 'feed';
        a.target = lure.tile;
        return;
      }
      const station = stationFor(w);
      if (station && chance(w, 1, 300)) {
        a.state = 'visit';
        a.target = station.tile;
        a.timer = 0;
        return;
      }
      if (a.fed < 800 && w.tick % 10 === a.id % 10) {
        const food = nearestFood(w, here(a), true, 900);
        if (food >= 0) {
          a.state = 'graze';
          a.target = food;
          a.timer = 0;
          a.wants = '';
          return;
        }
        a.wants = a.fed < 300 ? 'algae to graze' : '';
      }
      if (a.target < 0 || moveToward(w, a, a.target)) a.target = randomSwimTile(w, a, 8);
      a.timer++;
      return;
    }
    case 'graze': {
      if (!moveToward(w, a, a.target)) return;
      a.fed = Math.min(1000, a.fed + graze(w, a.target, 12, true));
      a.timer++;
      if (a.timer > 40 || a.fed >= 950 || (w.coral.algae[a.target] === 0 && !w.coral.dead[a.target])) {
        a.state = 'wander';
        a.target = -1;
        a.timer = 0;
      }
      return;
    }
    case 'feed': {
      if (!moveToward(w, a, a.target)) return;
      const lure = structuresOf(w, 'lure').find((s) => s.tile === a.target);
      if (lure && lure.stock > 0) {
        lure.stock--;
        a.fed = 1000;
      }
      a.state = 'wander';
      a.target = -1;
      return;
    }
    case 'visit': {
      a.timer++;
      moveToward(w, a, a.target);
      if (a.timer > 300) {
        a.state = 'wander';
        a.target = -1;
      }
      return;
    }
    case 'leave':
      leave(w, a);
  }
}

function urchin(w: World, a: Animal): void {
  const t = here(a);
  switch (a.state) {
    case 'graze': {
      const eaten = graze(w, t, 3, false);
      a.fed = Math.min(1000, a.fed + eaten);
      if (a.fed > 950 && urchinCount(w) < urchinCap(w) && chance(w, 1, 300)) {
        a.state = 'breed';
        return;
      }
      if (eaten === 0) {
        a.state = 'wander';
        a.target = -1;
      }
      return;
    }
    case 'wander': {
      if (a.target < 0 || walkTo(w, a, tileX(a.target), SPECIES_INFO.urchin.speed)) {
        const food = nearestFood(w, t, false, 400);
        if (food >= 0 && food === t) {
          a.state = 'graze';
          a.wants = '';
          return;
        }
        if (food >= 0) {
          a.target = food;
          a.wants = '';
        } else {
          a.wants = 'algae';
          a.fed = Math.min(1000, a.fed + nibbleCoral(w, t));
          a.target = floorTile(w, Math.min(W - 1, Math.max(0, tileX(t) + roll(w, 9) - 4)));
        }
      }
      return;
    }
    case 'breed': {
      const spot = floorTile(w, Math.min(W - 1, Math.max(0, tileX(t) + (roll(w, 2) === 0 ? -1 : 1))));
      makeAnimal(w, 'urchin', spot);
      a.fed -= 450;
      a.state = 'graze';
      return;
    }
    case 'flee': {
      a.timer--;
      const edge = a.facing > 0 ? W - 1 : 0;
      if (walkTo(w, a, edge, 5)) {
        a.state = 'gone';
        return;
      }
      if (a.timer <= 0) a.state = 'graze';
      return;
    }
  }
}

/** Urchins breed up to a limit set by how much algae there is to eat. */
function urchinCap(w: World): number {
  let algae = 0;
  for (let t = 0; t < w.coral.algae.length; t++) if (w.coral.algae[t] > 300) algae++;
  return 6 + (algae >> 2);
}

function urchinCount(w: World): number {
  return w.animals.filter((x) => x.species === 'urchin').length;
}

function shrimp(w: World, a: Animal): void {
  switch (a.state) {
    case 'wait': {
      const station = structuresOf(w, 'station').find((s) => s.tile === a.home);
      if (!station) {
        a.state = 'wander';
        a.timer = 0;
        return;
      }
      walkTo(w, a, tileX(a.home), SPECIES_INFO.shrimp.speed);
      const client = w.animals.find((o) => (o.species === 'parrotfish' || o.species === 'turtle') && o.state === 'visit' && reach(here(o), a.home) <= 1);
      a.wants = client ? '' : 'fish to clean';
      if (client) {
        a.state = 'clean';
        a.target = client.id;
        a.timer = 40;
      }
      a.fed = Math.max(0, a.fed - 1);
      return;
    }
    case 'clean': {
      a.timer--;
      if (a.timer > 0) return;
      const client = w.animals.find((o) => o.id === a.target);
      if (client) {
        client.fed = Math.min(1000, client.fed + 200);
        client.state = client.species === 'turtle' ? 'rest' : 'wander';
        client.timer = 0;
        client.target = -1;
      }
      a.fed = Math.min(1000, a.fed + 150);
      a.state = 'wait';
      return;
    }
    case 'wander': {
      a.timer++;
      const free = structuresOf(w, 'station').find((s) => !w.animals.some((o) => o !== a && o.species === 'shrimp' && o.home === s.tile));
      if (free) {
        a.home = free.tile;
        a.state = 'wait';
        a.wants = '';
        return;
      }
      a.wants = 'a cleaning station';
      if (a.timer > 600) a.state = 'leave';
      return;
    }
    case 'leave':
      leave(w, a);
  }
}

function oyster(w: World, a: Animal): void {
  const t = a.home >= 0 ? a.home : here(a);
  const { murk, nutrients, temp, oxygen } = w.water;
  switch (a.state) {
    case 'filter': {
      if (temp[t] > 760 || oxygen[t] < 200) {
        a.state = 'closed';
        a.wants = temp[t] > 760 ? 'cooler water' : 'more oxygen';
        return;
      }
      if (w.tick % 5 !== 0) return;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = tileX(t) + dx;
          const y = tileY(t) + dy;
          if (x < 0 || x >= W || y < SURFACE || y >= H) continue;
          const n = idx(x, y);
          const took = Math.min(murk[n], 8);
          murk[n] -= took;
          nutrients[n] = Math.max(0, nutrients[n] - 3);
          a.fed = Math.min(1000, a.fed + (took >> 2));
        }
      }
      if (a.fed > 950 && chance(w, 1, 30)) a.state = 'spawn';
      return;
    }
    case 'closed': {
      if (temp[t] <= 730 && oxygen[t] >= 260) {
        a.state = 'filter';
        a.wants = '';
      }
      return;
    }
    case 'spawn': {
      const bed = freeBed(w);
      if (bed) makeAnimal(w, 'oyster', bed.tile, bed.tile).state = 'filter';
      a.fed -= 500;
      a.state = 'filter';
    }
  }
}

function freeBed(w: World): Structure | undefined {
  return structuresOf(w, 'oysterBed').find((s) => !w.animals.some((o) => o.species === 'oyster' && o.home === s.tile));
}

function crab(w: World, a: Animal): void {
  const t = here(a);
  switch (a.state) {
    case 'forage': {
      a.fed = Math.min(1000, a.fed + graze(w, t, 2 + a.shell, false));
      a.fed = Math.max(0, a.fed - 1);
      if (a.fed < 30) {
        a.timer++;
        if (a.timer > 500) a.state = 'leave';
      }
      if (a.fed > 900 && a.shell < 4) {
        const rack = structuresOf(w, 'shellRack').find((s) => s.stock > 0);
        const loose = w.items.find((it) => it.kind === 'shell' && reach(it.tile, t) <= 20);
        if (rack || loose) {
          a.state = 'shop';
          a.target = rack ? rack.tile : loose!.tile;
          a.wants = '';
          return;
        }
        a.wants = 'a bigger shell';
      }
      if (a.target < 0 || walkTo(w, a, tileX(a.target), SPECIES_INFO.crab.speed)) {
        a.target = floorTile(w, Math.min(W - 1, Math.max(0, tileX(t) + roll(w, 11) - 5)));
      }
      return;
    }
    case 'shop': {
      if (!walkTo(w, a, tileX(a.target), SPECIES_INFO.crab.speed)) return;
      const rack = structuresOf(w, 'shellRack').find((s) => s.tile === a.target && s.stock > 0);
      const loose = w.items.find((it) => it.kind === 'shell' && it.tile === here(a));
      if (rack || loose) {
        if (rack) rack.stock--;
        else removeItem(w, loose!.id);
        // The old shell is left behind for a smaller crab: a vacancy chain.
        if (a.shell >= 1) addItem(w, 'shell', here(a));
        a.shell++;
        a.fed = 500;
      }
      a.state = 'forage';
      a.target = -1;
      return;
    }
    case 'leave':
      leave(w, a);
  }
}

function turtle(w: World, a: Animal): void {
  switch (a.state) {
    case 'arrive': {
      const lure = structuresOf(w, 'lure').find((s) => s.stock > 0);
      if (lure) {
        a.state = 'feed';
        a.target = lure.tile;
        return;
      }
      if (moveToward(w, a, a.target)) {
        a.state = 'rest';
        a.timer = 300;
      }
      return;
    }
    case 'feed': {
      if (!moveToward(w, a, a.target)) return;
      const lure = structuresOf(w, 'lure').find((s) => s.tile === a.target);
      if (lure && lure.stock > 0) {
        lure.stock--;
        addItem(w, 'shell', lure.tile);
        addNews(w, 'A sea turtle ate at the feeding spot and left a shell.', 'good');
      }
      a.state = 'rest';
      a.timer = 300;
      return;
    }
    case 'rest': {
      a.timer--;
      const station = stationFor(w);
      if (station && a.fed < 900 && chance(w, 1, 200)) {
        a.state = 'visit';
        a.target = station.tile;
        a.timer = 0;
        return;
      }
      if (a.timer <= 0) {
        a.state = 'leave';
        a.facing = 1;
      }
      return;
    }
    case 'visit': {
      a.timer++;
      moveToward(w, a, a.target);
      if (a.timer > 300) a.state = 'rest';
      return;
    }
    case 'leave':
      leave(w, a);
  }
}

function otter(w: World, a: Animal): void {
  const surfaceY = SURFACE * SUB + 8;
  switch (a.state) {
    case 'float': {
      a.y = surfaceY;
      a.timer--;
      if (a.timer > 0) return;
      if (urchinCount(w) <= 2) {
        a.state = 'leave';
        return;
      }
      const target = w.animals.find((u) => u.species === 'urchin' && u.state !== 'gone');
      if (target) {
        a.state = 'dive';
        a.target = target.id;
      }
      return;
    }
    case 'dive': {
      const u = w.animals.find((x) => x.id === a.target && x.state !== 'gone');
      if (!u) {
        a.state = 'float';
        a.timer = 30;
        return;
      }
      if (swimTo(w, a, u.x, u.y, SPECIES_INFO.otter.speed)) {
        u.state = 'gone';
        a.state = 'snack';
        a.timer = 150;
      }
      return;
    }
    case 'snack': {
      if (a.y > surfaceY) {
        a.y = Math.max(surfaceY, a.y - SPECIES_INFO.otter.speed);
        return;
      }
      a.timer--;
      a.fed = Math.min(1000, a.fed + 5);
      if (a.timer <= 0) {
        a.state = 'float';
        a.timer = 60;
      }
      return;
    }
    case 'leave':
      a.y = surfaceY;
      a.x += 6;
      a.facing = 1;
      if (a.x >= (W - 1) * SUB) a.state = 'gone';
  }
}

function octopus(w: World, a: Animal): void {
  const night = isNight(w.tick);
  switch (a.state) {
    case 'hide': {
      moveToward(w, a, a.home);
      if (night && here(a) === a.home) {
        a.state = 'prowl';
        a.target = -1;
      }
      return;
    }
    case 'prowl': {
      if (!night) {
        a.state = 'hide';
        return;
      }
      const t = here(a);
      const loose = w.items.find((it) => it.kind !== 'net' && it.tile !== a.home && reach(it.tile, t) <= 12);
      const holder = w.bots.find((b) => b.cargo !== null && b.phase === 'waiting' && reach(tileAt(b.x, b.y), t) <= 12);
      if (loose) {
        a.state = 'steal';
        a.target = loose.tile;
        return;
      }
      if (holder) {
        a.state = 'steal';
        a.target = tileAt(holder.x, holder.y);
        return;
      }
      if (a.target < 0 || moveToward(w, a, a.target)) a.target = randomSwimTile(w, a, 10);
      return;
    }
    case 'steal': {
      if (a.carrying === null) {
        if (!moveToward(w, a, a.target)) return;
        const loose = w.items.find((it) => it.kind !== 'net' && it.tile === a.target);
        const holder = w.bots.find((b) => b.cargo !== null && tileAt(b.x, b.y) === a.target);
        if (loose) {
          removeItem(w, loose.id);
          a.carrying = loose.kind;
        } else if (holder && holder.cargo) {
          a.carrying = holder.cargo;
          holder.cargo = null;
          holder.trace.push({ tick: w.tick, text: 'An octopus stole my cargo!' });
          addNews(w, `An octopus snatched ${holder.name}'s cargo.`, 'bad');
        } else {
          a.state = 'prowl';
          return;
        }
      }
      if (moveToward(w, a, a.home)) {
        if (a.carrying) addItem(w, a.carrying, a.home);
        a.carrying = null;
        a.state = 'prowl';
        a.target = -1;
      }
    }
  }
}

const BEHAVIOUR: Record<Species, (w: World, a: Animal) => void> = {
  parrotfish,
  urchin,
  shrimp,
  oyster,
  crab,
  turtle,
  otter,
  octopus,
};

/** Arrivals: animals come when the lagoon has something for them. */
function arrivals(w: World): void {
  const count = (s: Species): number => w.animals.filter((a) => a.species === s).length;
  const leftEdge = (row: number): number => idx(0, Math.max(SURFACE + 1, Math.min(row, w.floor[0] - 2)));
  let algae = 0;
  for (let t = 0; t < w.terrain.length; t++) if (w.coral.algae[t] > 300 || w.coral.dead[t]) algae++;
  if (count('parrotfish') < Math.min(8, 1 + (algae >> 4) + structuresOf(w, 'lure').length) && chance(w, 1, 4)) {
    const a = makeAnimal(w, 'parrotfish', leftEdge(SURFACE + 6 + roll(w, 6)));
    a.facing = 1;
  }
  const stations = structuresOf(w, 'station').length;
  if (count('shrimp') < stations && chance(w, 1, 3)) {
    makeAnimal(w, 'shrimp', floorTile(w, 0)).state = 'wander';
  }
  const bed = freeBed(w);
  if (bed && w.water.murk[bed.tile] < 650 && chance(w, 1, 6)) {
    makeAnimal(w, 'oyster', bed.tile, bed.tile);
    addNews(w, 'A young oyster settled on an oyster bed.', 'good');
  }
  if (count('crab') < 2 + structuresOf(w, 'shellRack').length * 2 && algae > 10 && chance(w, 1, 5)) {
    makeAnimal(w, 'crab', floorTile(w, W - 1));
  }
  if (count('otter') === 0 && urchinCount(w) > 8 && chance(w, 1, 3)) {
    const o = makeAnimal(w, 'otter', idx(W - 2, SURFACE));
    o.state = 'float';
    o.timer = 60;
    o.facing = -1;
    addNews(w, 'A sea otter has noticed all the urchins.', 'info');
  }
  if (w.tick % ((DAY * 3) >> 1) < 100 && count('turtle') === 0 && w.tick > DAY) {
    const tile = leftEdge(SURFACE + 5);
    const tu = makeAnimal(w, 'turtle', tile);
    tu.state = 'arrive';
    tu.target = idx(W >> 1, SURFACE + 7);
    tu.facing = 1;
    addNews(w, 'A sea turtle is passing through on its migration.', 'info');
  }
}

export function stepAnimals(w: World): void {
  for (const a of w.animals) {
    if (a.state === 'gone') continue;
    if (a.species !== 'oyster' && w.tick % 4 === 0) a.fed = Math.max(0, a.fed - 1);
    BEHAVIOUR[a.species](w, a);
  }
  const before = w.animals.length;
  w.animals = w.animals.filter((a) => a.state !== 'gone');
  if (w.animals.length !== before) w.animals.sort((p, q) => p.id - q.id);
  if (w.tick % 100 === 0) arrivals(w);
}

/** Animals that count toward reef diversity: species present and settled in the restoration area. */
export function speciesPresent(w: World): Set<Species> {
  const out = new Set<Species>();
  for (const a of w.animals) if (a.state !== 'leave' && inTarget(w, here(a))) out.add(a.species);
  return out;
}
