import { expect, test, type Page } from '@playwright/test';

interface Hook {
  world(): { bots: { id: number; name: string; program: number; phase: string; battery: number }[]; programs: { id: number; blocks: unknown[] }[]; hand: { item: string | null }; tick: number };
  select(kind: string, id: number): void;
  apply(cmd: string): string;
  run(n: number): void;
  hash(): number;
}

async function open(page: Page, query: string): Promise<void> {
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => 'reefBuilders' in window);
}

function hook(page: Page) {
  return {
    eval: <T>(fn: (h: Hook) => T) => page.evaluate(fn as never, undefined) as Promise<T>,
  };
}

test('the lagoon loads with its header, toolbar and overview', async ({ page }) => {
  await open(page, 'seed=1&speed=0&still=1');
  await expect(page.getByTestId('reef')).toBeVisible();
  await expect(page.getByTestId('clock')).toContainText('Day 1');
  await expect(page.getByTestId('health')).toContainText('Reef health');
  await expect(page.getByTestId('tool-hand')).toBeVisible();
  await expect(page.getByTestId('overview')).toContainText('Gardener');
});

test('selecting a bot opens its program, and the palette adds a block', async ({ page }) => {
  await open(page, 'seed=1&speed=0&still=1');
  const before = await page.evaluate(() => {
    const h = (window as unknown as { reefBuilders: Hook }).reefBuilders;
    const bot = h.world().bots[0];
    h.select('bot', bot.id);
    return h.world().programs.find((p) => p.id === bot.program)!.blocks.length;
  });
  await expect(page.getByTestId('editor')).toBeVisible();
  await expect(page.getByTestId('editor-canvas')).toContainText('Start');
  await expect(page.getByTestId('bot-settings')).toBeVisible();
  await page.getByTestId('program-copy').click();
  await page.getByTestId('add-wait').click();
  const after = await page.evaluate(() => {
    const h = (window as unknown as { reefBuilders: Hook }).reefBuilders;
    const bot = h.world().bots[0];
    return h.world().programs.find((p) => p.id === bot.program)!.blocks.length;
  });
  expect(after).toBe(before + 1);
  await expect(page.getByTestId('block-inspector')).toContainText('seconds');
});

test('an If block switches to a different condition from the inspector', async ({ page }) => {
  await open(page, 'seed=1&speed=0&still=1');
  await page.evaluate(() => {
    const h = (window as unknown as { reefBuilders: Hook }).reefBuilders;
    h.select('bot', h.world().bots[0].id);
  });
  await page.getByTestId('program-copy').click();
  await page.getByTestId('add-if').click();
  await page.getByTestId('condition-select').selectOption('night');
  await expect(page.getByTestId('editor-canvas')).toContainText('Night time?');
});

test('the hand takes a battery from the depot and revives a flat bot', async ({ page }) => {
  await open(page, 'seed=1&speed=0&still=1');
  const result = await page.evaluate(() => {
    const h = (window as unknown as { reefBuilders: Hook }).reefBuilders;
    const bot = h.world().bots[0];
    bot.battery = 0;
    bot.program = -1;
    h.run(1);
    const flat = bot.phase;
    const take = h.apply('take:battery');
    h.run(10);
    const w = h.world() as unknown as { bots: { x: number; y: number }[] };
    const tile = Math.floor(w.bots[0].y / 64) * 96 + Math.floor(w.bots[0].x / 64);
    const drop = h.apply(`drop:${tile}`);
    return { flat, take, drop, phase: bot.phase };
  });
  expect(result).toEqual({ flat: 'flat', take: '', drop: '', phase: 'idle' });
});

test('the waiting panel opens from the header', async ({ page }) => {
  await open(page, 'seed=1&tick=600&speed=0&still=1');
  await page.getByTestId('waiting-toggle').click();
  await expect(page.getByTestId('waiting-panel')).toBeVisible();
  await expect(page.getByTestId('waiting-panel')).toContainText('Waiting now');
});

test('the same URL moment draws the same lagoon state', async ({ page }) => {
  await open(page, 'seed=4&tick=900&speed=0&still=1');
  const a = await page.evaluate(() => (window as unknown as { reefBuilders: Hook }).reefBuilders.hash());
  await open(page, 'seed=4&tick=900&speed=0&still=1');
  const b = await page.evaluate(() => (window as unknown as { reefBuilders: Hook }).reefBuilders.hash());
  expect(a).toBe(b);
});

test('screenshot: the lagoon at dawn', async ({ page }) => {
  await open(page, 'seed=1&tick=300&speed=0&still=1');
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('lagoon.png');
});

test('screenshot: a gardener and its program', async ({ page }) => {
  await open(page, 'seed=1&tick=420&speed=0&still=1');
  await page.evaluate(() => {
    const h = (window as unknown as { reefBuilders: Hook }).reefBuilders;
    h.select('bot', h.world().bots[0].id);
  });
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot('gardener.png');
});

void hook;
