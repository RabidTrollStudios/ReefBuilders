// Seeded random numbers. The state lives on the World so a replay repeats exactly.

export interface RngHolder {
  rng: number;
}

/** Next 32-bit value (mulberry32), advancing the holder's state. */
export function nextU32(h: RngHolder): number {
  h.rng = (h.rng + 0x6d2b79f5) | 0;
  let t = h.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Integer in [0, n). */
export function roll(h: RngHolder, n: number): number {
  if (n <= 1) return 0;
  return nextU32(h) % n;
}

/** True with probability num/den. */
export function chance(h: RngHolder, num: number, den: number): boolean {
  return roll(h, den) < num;
}

/** Integer in [lo, hi]. */
export function between(h: RngHolder, lo: number, hi: number): number {
  return lo + roll(h, hi - lo + 1);
}

/** Picks one element, or undefined for an empty list. */
export function pick<T>(h: RngHolder, list: readonly T[]): T | undefined {
  if (list.length === 0) return undefined;
  return list[roll(h, list.length)];
}

/** Mixes a seed with a salt so separate streams don't line up. */
export function mixSeed(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt + 0x9e3779b9, 0x85ebca6b)) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) | 0;
}
