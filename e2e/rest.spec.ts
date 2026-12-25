// While nothing but the breathing of the tokens goes on, the board is drawn half as often, to spare the battery.
import type { Page } from '@playwright/test';
import './debug';
import { enter, record, say, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { still } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const { start, batches } = record(3);
const WALK = batches.find(({ events }) => events.some(({ type }) => type === 'tokenMoved'))!;
const BEFORE = batches[batches.indexOf(WALK) - 1]?.match ?? start;

/** For so long, or until the board has shown what happened: how many pictures were drawn, how often the display could have shown one, and how much time passed on the board. */
const count = (page: Page, milliseconds: number, revision = -1) =>
  page.evaluate(
    async ({ milliseconds, revision }) => {
      const { stage, shown } = window.__juragan;
      const inner = stage.onFrame!;
      let time = 0;
      stage.onFrame = (delta) => {
        time += delta;
        return inner(delta);
      };
      const { render } = stage.renderer.info; // counts one for every picture without effects
      const [from, first] = [performance.now(), render.frame];
      let ticks = 0;
      while (revision < 0 ? performance.now() - from < milliseconds : shown.value!.revision < revision) {
        await new Promise(requestAnimationFrame);
        ticks++;
      }
      stage.onFrame = inner;
      return { share: (render.frame - first) / ticks, rate: (render.frame - first) / ((performance.now() - from) / 1000), slow: time / ((performance.now() - from) / 1000) };
    },
    { milliseconds, revision },
  );

test('the board is drawn less often while everybody thinks, and at once in full when something moves', async ({ page }) => {
  await enter(page, snapshotOf(BEFORE));
  await still(page);
  await page.waitForTimeout(1500); // the camera comes to rest, and so do the panels

  const resting = await count(page, 1500);
  expect(resting.rate).toBeLessThan(32);
  expect(resting.rate).toBeGreaterThan(15); // the tokens go on breathing
  expect(resting.slow).toBeGreaterThan(0.9); // and not slower than before
  expect(resting.slow).toBeLessThan(1.1);

  await say(page, { t: 'events', events: WALK.events, match: WALK.match, clock: null, now: 0 });
  const walking = await count(page, 0, WALK.match.revision);
  expect(walking.share).toBeGreaterThan(0.9);

  await still(page);
  await page.waitForTimeout(1500);
  expect((await count(page, 1000)).rate).toBeLessThan(32);

  // A hand on the board.
  await page.mouse.move(420, 300);
  await page.mouse.down();
  const turning = count(page, 1000);
  for (let i = 0; i < 70; i++) {
    await page.mouse.move(420 + i * 2, 300);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  expect((await turning).share).toBeGreaterThan(0.85);
  await page.mouse.up();
});

test('the two seconds that decide about the quality see every picture', async ({ page }) => {
  await page.goto('/?debug');
  await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
  const { ticks, runs } = await page.evaluate(async () => {
    const { stage } = window.__juragan;
    stage.choose(null);
    const inner = stage.onFrame!;
    let [ticks, runs] = [0, 0];
    stage.onFrame = (delta) => (runs++, inner(delta));
    const from = performance.now();
    while (performance.now() - from < 1800) {
      await new Promise(requestAnimationFrame);
      ticks++;
    }
    stage.onFrame = inner;
    return { ticks, runs };
  });
  expect(runs / ticks).toBeGreaterThan(0.95);
  // Afterwards it may rest like any other.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const { stage } = window.__juragan;
        const inner = stage.onFrame!;
        let runs = 0;
        stage.onFrame = (delta) => (runs++, inner(delta));
        await new Promise((done) => setTimeout(done, 500));
        stage.onFrame = inner;
        return runs / 0.5;
      }), { timeout: 10_000 })
    .toBeLessThan(38);
});
