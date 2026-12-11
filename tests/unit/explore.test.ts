import { it } from 'vitest';
import { generateLagoon } from '../../src/sim/arena';
import { run } from '../../src/sim/sim';
import { DAY } from '../../src/sim/constants';
import { programOf } from '../../src/sim/bots';
import { blockById, blockText } from '../../src/sim/program';

it.skipIf(!process.env.EXPLORE)('explore a lagoon', () => {
  const w = generateLagoon(Number(process.env.SEED ?? 1));
  for (let d = 0; d < 6; d++) {
    for (let q = 0; q < 4; q++) {
      run(w, DAY / 4);
      const bots = w.bots
        .map((b) => {
          const p = programOf(w, b);
          const blk = p ? blockById(p, b.block) : undefined;
          return `${b.name}:${b.phase}:${(b.battery / 10) | 0}%:${blk ? blockText(blk) : '-'}${b.waitReason ? `(${b.waitReason})` : ''}:${b.cargo ?? ''}`;
        })
        .join(' | ');
      const counts: Record<string, number> = {};
      for (const a of w.animals) counts[a.species] = (counts[a.species] ?? 0) + 1;
      console.log(
        `day ${d} q${q} tick ${w.tick} health ${w.health} healed ${w.healed} stock ${JSON.stringify(w.stock)} nets ${w.items.filter((i) => i.kind === 'net').length} animals ${JSON.stringify(counts)}\n  ${bots}`,
      );
    }
  }
  console.log(w.news.map((n) => `${n.tick} ${n.text}`).join('\n'));
});
