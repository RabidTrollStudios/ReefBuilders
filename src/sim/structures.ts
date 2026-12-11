// Docks, the depot, nurseries, planting spots and the things bots can build from limestone.
import { BUILD_COST, CORAL_EVERY, FRAGMENT_GROW } from './constants';
import { computeFlow } from './ocean';
import { isWater, onFloor } from './grid';
import { addNews, newId, structureAt } from './world';
import type { Structure, StructureKind, World } from './types';

export const STRUCTURE_LABEL: Record<StructureKind, string> = {
  dock: 'Dock',
  depot: 'Depot',
  nursery: 'Coral nursery',
  spot: 'Planting spot',
  lure: 'Feeding spot',
  station: 'Cleaning station',
  oysterBed: 'Oyster bed',
  shellRack: 'Shell rack',
  baffle: 'Current baffle',
};

/** Structures the player can place (docks and the depot come with the lagoon). */
export const PLACEABLE: readonly StructureKind[] = ['spot', 'lure', 'nursery', 'station', 'oysterBed', 'shellRack', 'baffle'];

function initialSlots(kind: StructureKind): number[] {
  if (kind === 'nursery') return [0, 0, 0, 0, 0, 0];
  if (kind === 'dock') return [-1, -1, -1, -1];
  return [];
}

/** Whether a structure of this kind may go on this tile. Returns '' when it may, else a reason. */
export function placementProblem(w: World, kind: StructureKind, tile: number): string {
  if (structureAt(w, tile)) return 'Something is already there.';
  if (!isWater(w, tile)) return 'That needs open water.';
  if (kind !== 'baffle' && !onFloor(w, tile)) return 'That has to sit on the sea floor.';
  if (kind === 'spot' && w.coral.health[tile] > 0) return 'Coral is already growing there.';
  return '';
}

export function addStructure(w: World, kind: StructureKind, tile: number, built: boolean): Structure {
  const s: Structure = { id: newId(w), kind, tile, built, have: 0, slots: initialSlots(kind), stock: 0 };
  if (BUILD_COST[kind] === 0) s.built = true;
  w.structures.push(s);
  if (s.kind === 'baffle' && s.built) computeFlow(w);
  return s;
}

export function removeStructure(w: World, id: number): boolean {
  const s = w.structures.find((x) => x.id === id);
  if (!s || s.kind === 'dock' || s.kind === 'depot') return false;
  w.structures = w.structures.filter((x) => x.id !== id);
  for (const b of w.bots) {
    if (b.dock === id) b.dock = -1;
    if (b.nursery === id) b.nursery = -1;
  }
  if (s.kind === 'baffle') computeFlow(w);
  return true;
}

/** Limestone still needed before a blueprint is finished. */
export function buildNeed(s: Structure): number {
  return s.built ? 0 : Math.max(0, BUILD_COST[s.kind] - s.have);
}

/** Adds one limestone to a blueprint, finishing it when complete. */
export function deliverLimestone(w: World, s: Structure): void {
  if (s.built) return;
  s.have++;
  if (buildNeed(s) === 0) {
    s.built = true;
    addNews(w, `${STRUCTURE_LABEL[s.kind]} finished.`, 'good');
    if (s.kind === 'baffle') computeFlow(w);
  }
}

/** A nursery slot index holding a fully grown fragment, or -1. */
export function readyFragment(s: Structure): number {
  if (s.kind !== 'nursery' || !s.built) return -1;
  return s.slots.findIndex((g) => g >= FRAGMENT_GROW);
}

export function countReadyFragments(s: Structure): number {
  if (s.kind !== 'nursery' || !s.built) return 0;
  return s.slots.filter((g) => g >= FRAGMENT_GROW).length;
}

/** Nursery fragments grow while the water around them is warm, bright and clear enough. */
export function growNurseries(w: World): void {
  for (const s of w.structures) {
    if (s.kind !== 'nursery' || !s.built) continue;
    const t = s.tile;
    const light = w.water.light[t];
    const temp = w.water.temp[t];
    const murk = w.water.murk[t];
    let rate = 20;
    if (light < 150) rate -= 10;
    if (temp > 780 || temp < 300) rate -= 15;
    if (murk > 450) rate -= 10;
    if (rate <= 0) continue;
    const step = (rate * CORAL_EVERY) / 20;
    for (let i = 0; i < s.slots.length; i++) {
      if (s.slots[i] < 0) s.slots[i] = 0;
      if (s.slots[i] < FRAGMENT_GROW) s.slots[i] = Math.min(FRAGMENT_GROW, s.slots[i] + step);
    }
  }
}

/** A dock slot for this bot: the one it holds already, or a free one. -1 when the dock is full. */
export function dockSlotFor(s: Structure, botId: number): number {
  const mine = s.slots.indexOf(botId);
  if (mine >= 0) return mine;
  return s.slots.indexOf(-1);
}

export function releaseDock(w: World, botId: number): void {
  for (const s of w.structures) {
    if (s.kind !== 'dock') continue;
    for (let i = 0; i < s.slots.length; i++) if (s.slots[i] === botId) s.slots[i] = -1;
  }
}

/** Planting spots with no living coral on them. */
export function openSpot(w: World, s: Structure): boolean {
  return s.kind === 'spot' && s.built && w.coral.health[s.tile] === 0;
}
