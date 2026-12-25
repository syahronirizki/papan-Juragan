// How fast the board plays, which everybody chooses for their own screen.
import type { Page } from '@playwright/test';
import './debug';
import { enter, record, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { board, expected } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const { start, batches } = record(3);
/** A few whole turns, with dice, walking and money. */
const TURNS = batches.slice(0, 9);
const AFTER = TURNS.at(-1)!.match;

/** Shows these turns one after the other, as from a server that waits for the board. Seconds, and how far a token was from the middle of the picture. */
const watch = (page: Page, some: typeof batches) =>
  page.evaluate(async (some) => {
    const { say } = window as unknown as { say(message: unknown): void };
    const { shown, stage, table } = window.__juragan;
    const from = performance.now();
    let far = 0;
    for (const { events, match } of some) {
      const walks = events.find((event) => event.type === 'tokenMoved');
      say({ t: 'events', events, match, clock: null, now: 0 });
      while (shown.value!.revision !== match.revision) {
        await new Promise(requestAnimationFrame);
        if (walks?.type !== 'tokenMoved' || !table.match!.motion.busy) continue;
        const { x, y } = table.world!.group.getObjectByName(`token-${walks.seat}`)!.position.clone().project(stage.camera);
        far = Math.max(far, Math.abs(x), Math.abs(y));
      }
    }
    return { seconds: (performance.now() - from) / 1000, far };
  }, some);

const choose = async (page: Page, name: string) => {
  await page.locator('[data-key=menu]').click(); // the first Escape after a reload does not arrive in Firefox
  await page.getByRole('button', { name: 'Pengaturan' }).click();
  await page.getByRole('group', { name: 'Kecepatan animasi' }).getByRole('radio', { name }).check();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
};

test('the fast board takes half the time for the same turns, and ends the same', async ({ newPlayer }) => {
  test.setTimeout(120_000);
  const pages = [await newPlayer({ viewport: { width: 1000, height: 560 } }), await newPlayer({ viewport: { width: 1000, height: 560 } })] as const;
  const [normal, fast] = await Promise.all(
    pages.map(async (page, i) => {
      await enter(page, snapshotOf(start));
      if (i === 1) await choose(page, 'Cepat');
      return watch(page, TURNS);
    }),
  );
  test.info().annotations.push({ type: 'measured', description: `${normal!.seconds.toFixed(1)} s and ${fast!.seconds.toFixed(1)} s, tokens at most ${normal!.far.toFixed(2)} and ${fast!.far.toFixed(2)} from the middle` });
  expect(normal!.seconds).toBeGreaterThan(6); // there was something to see
  expect(fast!.seconds / normal!.seconds).toBeLessThan(0.55);
  expect(fast!.seconds / normal!.seconds).toBeGreaterThan(0.45);
  for (const page of pages) expect(await board(page)).toEqual(expected(AFTER));
});

test('another speed works in the middle of a match, and is still there after a reload', async ({ page }) => {
  test.setTimeout(120_000);
  const pace = () => page.evaluate(() => window.__juragan.table.match!.motion.speed);
  await enter(page, snapshotOf(start));
  await watch(page, TURNS.slice(0, 2));
  expect(await pace()).toBe(1);
  await choose(page, 'Cepat');
  expect(await pace()).toBe(2);
  await watch(page, TURNS.slice(2, 4));
  expect(await pace()).toBe(2);
  await enter(page, snapshotOf(TURNS[3]!.match));
  expect(await pace()).toBe(2);
  await watch(page, TURNS.slice(4, 6));
  expect(await pace()).toBe(2);
  await choose(page, 'Normal');
  expect(await pace()).toBe(1);
  expect(await board(page)).toEqual(expected(TURNS[5]!.match));
});
