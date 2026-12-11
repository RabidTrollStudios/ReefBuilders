// The "Waiting now" report: who is waiting for what, across every program and species.
// A crowd waiting on one thing points straight at a logistics bottleneck.
import { SPECIES_INFO } from './animals';
import type { World } from './types';

export interface WaitingLine {
  who: string;
  count: number;
  reason: string;
  tone: 'ok' | 'waiting' | 'stuck';
}

export function waitingReport(w: World): WaitingLine[] {
  const lines: WaitingLine[] = [];
  for (const p of w.programs) {
    const bots = w.bots.filter((b) => b.program === p.id);
    if (bots.length === 0) continue;
    const reasons = new Map<string, number>();
    for (const b of bots) if (b.phase === 'waiting') reasons.set(b.waitReason, (reasons.get(b.waitReason) ?? 0) + 1);
    const flat = bots.filter((b) => b.phase === 'flat').length;
    if (reasons.size === 0 && flat === 0) lines.push({ who: p.name, count: bots.length, reason: 'all working', tone: 'ok' });
    for (const [reason, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) {
      lines.push({ who: p.name, count, reason, tone: 'waiting' });
    }
    if (flat > 0) lines.push({ who: p.name, count: flat, reason: 'flat battery, needs a rescue', tone: 'stuck' });
  }
  const idle = w.bots.filter((b) => b.program === -1).length;
  if (idle > 0) lines.push({ who: 'No program', count: idle, reason: 'waiting for a program', tone: 'waiting' });
  const wants = new Map<string, number>();
  for (const a of w.animals) {
    if (!a.wants) continue;
    const key = `${SPECIES_INFO[a.species].label}|${a.wants}`;
    wants.set(key, (wants.get(key) ?? 0) + 1);
  }
  for (const [key, count] of wants) {
    const [who, reason] = key.split('|');
    lines.push({ who, count, reason, tone: 'waiting' });
  }
  return lines;
}
