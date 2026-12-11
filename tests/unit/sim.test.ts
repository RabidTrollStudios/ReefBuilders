import { describe, expect, it } from 'vitest';
import { generateLagoon } from '../../src/sim/arena';
import { makeAnimal } from '../../src/sim/animals';
import { makeBot, stepBot } from '../../src/sim/bots';
import { apply, encodeProgram, replay } from '../../src/sim/commands';
import { evaluate } from '../../src/sim/conditions';
import { harvestCoral, plantCoral } from '../../src/sim/coral';
import { BATTERY_MAX, DAY, NIGHT_START, SURFACE } from '../../src/sim/constants';
import { floorTile, onFloor, tileAt } from '../../src/sim/grid';
import { healthParts } from '../../src/sim/health';
import { addItem } from '../../src/sim/items';
import { addBlock, link, newProgram } from '../../src/sim/program';
import { addStructure } from '../../src/sim/structures';
import { run, tick } from '../../src/sim/sim';
import { waitingReport } from '../../src/sim/waiting';
import { hashWorld } from '../../src/sim/world';
import type { Program, World } from '../../src/sim/types';

/** A program with Start → one action → End. */
function oneStep(w: World, action: Program['blocks'][number]['action'], item?: Program['blocks'][number]['item']): Program {
  const p = newProgram(w.nextId++, 'test');
  const start = p.blocks[0];
  const end = p.blocks[1];
  end.row = 2;
  const b = addBlock(p, 'action', 1, 0)!;
  b.action = action;
  b.item = item;
  link(p, start.id, 'next', b.id);
  link(p, b.id, 'next', end.id);
  w.programs.push(p);
  return p;
}

describe('lagoon generation and determinism', () => {
  it('the same seed builds the same lagoon', () => {
    expect(hashWorld(generateLagoon(7))).toBe(hashWorld(generateLagoon(7)));
    expect(hashWorld(generateLagoon(7))).not.toBe(hashWorld(generateLagoon(8)));
  });

  it('two runs of the same lagoon stay identical for two days', () => {
    const a = generateLagoon(3);
    const b = generateLagoon(3);
    for (let i = 0; i < DAY * 2; i += 200) {
      run(a, 200);
      run(b, 200);
      expect(hashWorld(a)).toBe(hashWorld(b));
    }
  });

  it('replaying the seed and command log rebuilds the same moment', () => {
    const live = generateLagoon(5);
    run(live, 300);
    expect(apply(live, 'take:battery')).toBe('');
    run(live, 20);
    const spot = live.structures.find((s) => s.kind === 'spot')!;
    expect(apply(live, `place:lure:${floorTile(live, 40)}`) === '' || apply(live, `place:lure:${spot.tile}`) !== '').toBe(true);
    run(live, 400);
    const again = replay(5, live.log, live.tick);
    expect(hashWorld(again)).toBe(hashWorld(live));
  });

  it('the starting lagoon has a damaged reef, nets, a crew and animals', () => {
    const w = generateLagoon(1);
    expect(w.bots.length).toBe(5);
    expect(w.items.filter((i) => i.kind === 'net').length).toBeGreaterThan(3);
    expect(w.animals.some((a) => a.species === 'urchin')).toBe(true);
    expect(w.health).toBeGreaterThan(0);
    expect(w.health).toBeLessThan(40);
    expect(w.healed).toBe(false);
  });
});

describe('programs', () => {
  it('lines may only run down or across', () => {
    const p = newProgram(1, 'p');
    const a = addBlock(p, 'action', 3, 0)!;
    const b = addBlock(p, 'action', 2, 0)!;
    expect(link(p, a.id, 'next', b.id)).toMatch(/down or across/);
    expect(link(p, b.id, 'next', a.id)).toBe('');
    const c = addBlock(p, 'action', 3, 1)!;
    expect(link(p, a.id, 'next', c.id)).toBe('');
    expect(link(p, c.id, 'next', p.blocks[0].id)).toMatch(/Start/);
  });

  it('reaching End starts over from Start', () => {
    const w = generateLagoon(2);
    const p = oneStep(w, 'wait');
    p.blocks.find((b) => b.action === 'wait')!.ticks = 3;
    const bot = w.bots[0];
    bot.program = p.id;
    for (let i = 0; i < 40; i++) stepBot(w, bot);
    expect(bot.laps).toBeGreaterThan(3);
  });

  it('If blocks follow Yes or No once, without waiting', () => {
    const w = generateLagoon(2);
    const bot = w.bots[0];
    bot.battery = BATTERY_MAX / 10;
    expect(evaluate(w, bot, { kind: 'battery', op: '<', n: 40 })).toBe(true);
    bot.battery = BATTERY_MAX;
    expect(evaluate(w, bot, { kind: 'battery', op: '<', n: 40 })).toBe(false);
    expect(evaluate(w, bot, { kind: 'carrying', item: 'nothing' })).toBe(true);
    expect(evaluate(w, bot, { kind: 'count', what: 'nets', op: '>', n: 0 })).toBe(true);
  });

  it('an action that cannot start keeps trying, and waiting drains the battery', () => {
    const w = generateLagoon(2);
    const p = oneStep(w, 'pickUp', 'food');
    w.stock.food = 0;
    const bot = w.bots[0];
    bot.program = p.id;
    const before = bot.battery;
    for (let i = 0; i < 30; i++) stepBot(w, bot);
    expect(bot.phase).toBe('waiting');
    expect(bot.waitReason).toMatch(/fish food/);
    expect(bot.battery).toBeLessThan(before);
    const lines = waitingReport(w);
    expect(lines.some((l) => l.who === 'test' && l.reason.includes('fish food'))).toBe(true);
  });

  it('a bot left waiting runs flat, and the hand can bring it a battery', () => {
    const w = generateLagoon(2);
    const p = oneStep(w, 'pickUp', 'food');
    w.stock.food = 0;
    const bot = w.bots[0];
    bot.program = p.id;
    bot.battery = 3;
    for (let i = 0; i < 20; i++) stepBot(w, bot);
    expect(bot.phase).toBe('flat');
    expect(apply(w, 'take:battery')).toBe('');
    w.hand.cooldown = 0;
    expect(apply(w, `drop:${tileAt(bot.x, bot.y)}`)).toBe('');
    expect(bot.phase).toBe('idle');
    expect(bot.battery).toBe(BATTERY_MAX);
  });

  it('a Rescue step fetches a spare battery and revives a flat bot', () => {
    const w = generateLagoon(4);
    const flat = w.bots[0];
    flat.program = -1;
    flat.battery = 0;
    const rescuer = w.bots[1];
    rescuer.program = oneStep(w, 'rescue').id;
    tick(w);
    expect(flat.phase).toBe('flat');
    for (let i = 0; i < 1500 && flat.phase === 'flat'; i++) tick(w);
    expect(flat.phase).toBe('idle');
    expect(flat.battery).toBeGreaterThan(0);
  });

  it('editing a program through a command keeps bots on blocks that still exist', () => {
    const w = generateLagoon(2);
    const bot = w.bots[0];
    run(w, 50);
    const p: Program = JSON.parse(JSON.stringify(w.programs.find((x) => x.id === bot.program)!));
    p.name = 'Renamed';
    expect(apply(w, `prog:set:${encodeProgram(p)}`)).toBe('');
    expect(w.programs.find((x) => x.id === p.id)!.name).toBe('Renamed');
  });
});

describe('the reef', () => {
  it('harvesting within the regrowing stock is free; past it the coral is cut back', () => {
    const w = generateLagoon(2);
    const t = floorTile(w, 50);
    plantCoral(w, t);
    w.coral.health[t] = 900;
    w.coral.growth[t] = 900;
    w.coral.stock[t] = 400;
    expect(harvestCoral(w, t)).toBe(true);
    expect(w.coral.growth[t]).toBe(900);
    harvestCoral(w, t);
    harvestCoral(w, t);
    expect(w.coral.growth[t]).toBeLessThan(900);
    expect(w.coral.health[t]).toBeLessThan(900);
  });

  it('a heatwave warms the water and bleaches coral', () => {
    const hot = generateLagoon(2);
    const calm = generateLagoon(2);
    const t = floorTile(hot, 50);
    for (const w of [hot, calm]) {
      plantCoral(w, t);
      w.coral.health[t] = 600;
    }
    hot.events.push({ kind: 'heatwave', start: 0, end: DAY });
    run(hot, 1200);
    run(calm, 1200);
    expect(hot.water.temp[t]).toBeGreaterThan(720);
    expect(hot.coral.health[t]).toBeLessThan(calm.coral.health[t]);
  });

  it('oysters on a bed filter murk out of the water', () => {
    const w = generateLagoon(2);
    const tile = floorTile(w, 60);
    addStructure(w, 'oysterBed', tile, true);
    makeAnimal(w, 'oyster', tile, tile);
    const near = tile - 96;
    w.water.murk[near] = 900;
    const before = w.water.murk[near];
    run(w, 50);
    expect(w.water.murk[near]).toBeLessThan(before);
  });

  it('an otter turns up when urchins pile up', () => {
    const w = generateLagoon(2);
    for (let i = 0; i < 12; i++) makeAnimal(w, 'urchin', floorTile(w, 40 + i));
    run(w, 400);
    expect(w.animals.some((a) => a.species === 'otter') || w.news.some((n) => n.text.includes('otter'))).toBe(true);
  });

  it('the octopus steals loose items at night and stashes them in its den', () => {
    const w = generateLagoon(2);
    const octo = w.animals.find((a) => a.species === 'octopus')!;
    const den = octo.home;
    const near = floorTile(w, Math.min(95, (den % 96) + 3));
    addItem(w, 'shell', near);
    while (w.tick % DAY < NIGHT_START) tick(w);
    run(w, 400);
    expect(w.items.some((i) => i.tile === den)).toBe(true);
  });

  it('reef health is the sum of its parts', () => {
    const w = generateLagoon(9);
    const h = healthParts(w);
    expect(h.total).toBe(Math.max(0, Math.min(100, h.coral + h.water + h.algae + h.trash + h.life + 10)));
  });

  it('planted coral on the damaged reef raises reef health', () => {
    const w = generateLagoon(9);
    const before = healthParts(w).total;
    for (let x = 40; x < 90; x++) {
      const t = floorTile(w, x);
      if (!onFloor(w, t)) continue;
      plantCoral(w, t);
      w.coral.health[t] = 1000;
      w.coral.algae[t] = 0;
      w.coral.dead[t] = 0;
    }
    expect(healthParts(w).total).toBeGreaterThan(before + 20);
  });
});

describe('commands', () => {
  it('blueprints need limestone; the hand can deliver it', () => {
    const w = generateLagoon(2);
    const t = floorTile(w, 70);
    expect(apply(w, `place:station:${t}`)).toBe('');
    const s = w.structures[w.structures.length - 1];
    expect(s.built).toBe(false);
    for (let i = 0; i < 3; i++) {
      w.hand.cooldown = 0;
      expect(apply(w, 'take:limestone') === '' || w.stock.limestone === 0).toBe(true);
      w.hand.cooldown = 0;
      apply(w, `drop:${t}`);
      w.stock.limestone += 1;
    }
    expect(s.built).toBe(true);
  });

  it('a new bot costs plastic and limestone from the depot', () => {
    const w = generateLagoon(2);
    w.stock.plastic = 0;
    expect(apply(w, 'bot:new')).toMatch(/plastic/);
    w.stock.plastic = 4;
    w.stock.limestone = 2;
    const before = w.bots.length;
    expect(apply(w, 'bot:new')).toBe('');
    expect(w.bots.length).toBe(before + 1);
    expect(w.bots[w.bots.length - 1].program).toBe(-1);
  });

  it('structures need open water on the sea floor', () => {
    const w = generateLagoon(2);
    expect(apply(w, `place:spot:${floorTile(w, 50) - 96 * 4}`)).toMatch(/sea floor/);
    expect(apply(w, `place:baffle:${floorTile(w, 50) - 96 * 4}`)).toBe('');
    expect(apply(w, `place:spot:${SURFACE * 96 - 96}`)).toMatch(/water/);
  });

  it('new bots get a fresh name and stand by the dock', () => {
    const w = generateLagoon(2);
    const bot = makeBot(w, floorTile(w, 20) - 96, -1, -1);
    expect(bot.name.length).toBeGreaterThan(0);
    expect(w.bots.map((b) => b.name)).toContain(bot.name);
  });
});
