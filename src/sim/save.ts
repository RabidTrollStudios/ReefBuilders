// Saving: a lagoon is its seed plus its command log, replayed up to the saved tick.
import { replay } from './commands';
import type { World } from './types';

export interface SaveData {
  version: 1;
  seed: number;
  tick: number;
  log: string[];
}

export function toSave(w: World): SaveData {
  return { version: 1, seed: w.seed, tick: w.tick, log: [...w.log] };
}

export function fromSave(data: unknown): World | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<SaveData>;
  if (d.version !== 1 || typeof d.seed !== 'number' || typeof d.tick !== 'number' || !Array.isArray(d.log)) return null;
  if (!d.log.every((line) => typeof line === 'string' && line.includes('|'))) return null;
  return replay(d.seed, d.log, d.tick);
}

/** A program on its own, for sharing between lagoons. */
export function exportProgramText(w: World, programId: number): string {
  const p = w.programs.find((x) => x.id === programId);
  return p ? JSON.stringify({ name: p.name, blocks: p.blocks }, null, 1) : '';
}
