// The game on a poor line: whatever breaks off is asked for again, and a visit downloads no more than it needs.
import { PIECES, type Piece } from '@juragan/protocol';
import './debug';
import { enter, moment, SEATS, show, snapshotOf } from './fake';
import { create, ready, still } from './play';
import { publicView } from '@juragan/engine';
import { expect, test } from './fixtures';

const board = (page: import('@playwright/test').Page) => page.locator('canvas.ready');

test('AC-8.5 the page says something before its first script is there, and a tap loads it again', async ({ page, problems }) => {
  await page.route(/\/assets\/.*\.js$/, (route) => route.abort());
  await page.goto('/?quality=rendah');
  await expect(page.getByText('Juragan', { exact: true })).toBeVisible();
  const again = page.getByRole('link', { name: 'Muat ulang' });
  await expect(again).toBeVisible();
  await expect(page.getByRole('link', { name: 'Load again' })).toBeVisible();
  await page.unroute(/\/assets\/.*\.js$/);
  await again.click();
  await expect(page.getByLabel('Nama panggilan')).toBeEditable();
  await expect(again).toHaveCount(0);
  problems.length = 0; // provoked on purpose
});

test('AC-8.5 the board comes although every script and the style sheet break off once', async ({ page, problems }) => {
  const broken = new Set<string>();
  await page.route(/\/assets\/.*\.(js|css)$/, (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.includes('/start-') || broken.has(pathname)) return route.continue();
    broken.add(pathname);
    return route.abort('connectionreset');
  });
  await page.goto('/?quality=rendah');
  await expect(board(page)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('Jakarta'); // the style sheet as well
  expect(broken.size).toBeGreaterThan(5);
  problems.length = 0; // provoked on purpose
});

test('AC-8.5 the board is whole although every file breaks off four times on its way', async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.fetch;
    const times = new Map<string, number>();
    Object.assign(window, { times });
    window.fetch = async (what, options) => {
      const answer = await real(what, options);
      const url = String(what);
      if (!url.includes('/assets/')) return answer;
      const time = (times.get(url) ?? 0) + 1;
      times.set(url, time);
      if (time > 4 || !answer.body) return answer;
      const half = new Uint8Array(await answer.arrayBuffer());
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(half.subarray(0, half.length >> 1));
          setTimeout(() => controller.error(new TypeError('network error')), 20);
        },
      });
      return new Response(body, { headers: answer.headers });
    };
  });
  await page.goto('/?quality=rendah');
  await expect(board(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  const times = await page.evaluate(() => [...(window as unknown as { times: Map<string, number> }).times]);
  const models = times.filter(([url]) => url.endsWith('.glb'));
  expect(models.length).toBeGreaterThan(15);
  for (const [url, time] of models) expect(time, url).toBe(5);
});

test('AC-2.7 only the characters in the room are downloaded, and one that is late takes its place on the board', async ({ page }) => {
  const asked: string[] = [];
  const list = PIECES.join('|');
  page.on('request', (request) => {
    const piece = new RegExp(`/assets/(${list})-[^/]*\\.glb`).exec(request.url())?.[1];
    if (piece) asked.push(piece);
  });
  const seats = (...pieces: Piece[]) => pieces.map((piece, i) => ({ ...SEATS[i]!, piece }));
  await enter(page, snapshotOf(null, { phase: 'lobby', seats: seats('kapibara', 'robot') }));
  await expect.poll(() => [...asked].sort()).toEqual(['kapibara', 'robot']);

  // Somebody changes their mind just before the match, and the line is slow.
  let go = () => {};
  const held = new Promise<void>((resolve) => (go = resolve));
  await page.route(/\/assets\/penyu-.*\.glb$/, async (route) => (await held, route.continue()));
  await show(page, snapshotOf(null, { phase: 'lobby', seats: seats('kapibara', 'penyu') }));
  const match = publicView(moment((state, me) => state.step.type === 'roll' && state.turn === me, 'cepat', 2));
  await show(page, snapshotOf(match, { seats: seats('kapibara', 'penyu') }));
  const figures = () =>
    page.evaluate(() => [0, 1].map((seat) => window.__juragan.table.world!.group.getObjectByName(`token-${seat}`)?.children[1]?.children.length ?? -1));
  await expect.poll(async () => (await figures()).filter((parts) => parts === 0).length, 'one of them is a plain shape').toBe(1);
  // It is my turn, but I would rather see the whole board. A character that arrives does not take that away again.
  const mine = await still(page);
  await page.keyboard.press('m');
  const whole = await still(page);
  expect(whole).not.toEqual(mine);
  go();
  await expect.poll(async () => Math.min(...(await figures()))).toBeGreaterThan(0);
  expect(await still(page)).toEqual(whole);
  expect(await page.evaluate(() => window.__juragan.table.match!.corrections)).toBe(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect([...new Set(asked)].sort()).toEqual(['kapibara', 'penyu', 'robot']);
});

test('AC-2.12 on a good line nothing is asked for twice, at most eight files are under way, and nobody downloads the physics engine before going to the Plaza', async ({ page, browserName }) => {
  const asked: string[] = [];
  const fetched: string[] = [];
  page.context().on('request', (request) => {
    const { pathname } = new URL(request.url());
    asked.push(pathname);
    if (request.resourceType() === 'fetch' && pathname.startsWith('/assets/')) fetched.push(pathname);
  });
  await page.goto('/?quality=rendah');
  await ready(page);
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(({ name }) => name.includes('hasil')), null, { timeout: 60_000 }); // the last piece of music
  const files = await page.evaluate((webkit) =>
    (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      // Tests run in private windows. There WebKit has no cache, so it downloads what the page has fetched once more by itself.
      .filter(({ name, transferSize, initiatorType }) => name.includes('/assets/') && transferSize > 0 && (!webkit || initiatorType === 'fetch'))
      .map(({ name, startTime, responseEnd }) => ({ name: name.split('/').at(-1)!, from: startTime, to: responseEnd })),
    browserName === 'webkit',
  );
  expect(files.length).toBeGreaterThan(40);
  const crowds = files.map((file) => files.filter(({ from, to }) => from <= file.from && file.from < to).map(({ name }) => name));
  expect(crowds.reduce((a, b) => (b.length > a.length ? b : a)).length).toBeLessThanOrEqual(8); // four after a break: see patient.test.ts
  expect(fetched.length).toBeGreaterThan(40);
  expect(fetched.filter((name, i) => fetched.indexOf(name) !== i)).toEqual([]);
  expect(asked.filter((name) => /rapier|worker/.test(name))).toEqual([]);
  // And there is one: the walk on the Plaza needs it.
  await page.getByLabel('Nama panggilan').fill('Ani');
  await create(page);
  await page.getByRole('button', { name: 'Ke alun-alun' }).click();
  await expect.poll(() => asked.filter((name) => name.includes('rapier')).length).toBeGreaterThan(0);
});
