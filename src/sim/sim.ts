// The fixed-order tick. Same seed + same commands = the same lagoon, every time.
import { CORAL_EVERY, HEALTH_EVERY, OCEAN_EVERY } from './constants';
import { stepAnimals } from './animals';
import { stepBots } from './bots';
import { updateCoral } from './coral';
import { stepEvents } from './events';
import { updateHealth } from './health';
import { updateOcean } from './ocean';
import { growNurseries } from './structures';
import type { World } from './types';

export function tick(w: World): void {
  w.tick++;
  if (w.hand.cooldown > 0) w.hand.cooldown--;
  stepEvents(w);
  if (w.tick % OCEAN_EVERY === 0) updateOcean(w);
  if (w.tick % CORAL_EVERY === 0) {
    updateCoral(w);
    growNurseries(w);
  }
  stepBots(w);
  stepAnimals(w);
  if (w.tick % HEALTH_EVERY === 0) updateHealth(w);
}

export function run(w: World, ticks: number): void {
  for (let i = 0; i < ticks; i++) tick(w);
}
