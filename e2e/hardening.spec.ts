// Phase 09: what a long evening, a bad line and an unusual browser do to the game. Speed is only measured on real devices.
import { chooseMove, publicView, routeOf, waitingFor, type PublicState } from '@juragan/engine';
import type { CDPSession, Page } from '@playwright/test';
import { utimes } from 'node:fs/promises';
import './debug';
import { enter, moment, SEATS, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { board, expected, onScreen, pair, press, settled } from './play';

test.use({ viewport: { width: 800, height: 450 } });

test.describe('the bench page', () => {
  const result = (page: Page) => page.getByTestId('bench-result');

  test('measures, asks for five taps, and gives a text to copy', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('/?bench=3&quality=tinggi');
    const tap = page.getByRole('button', { name: /^Ketuk di sini/ });
    await expect(tap).toBeVisible({ timeout: 50_000 });
    for (let i = 0; i < 5; i++) await tap.click();
    await expect(result(page)).toBeVisible();
    const text = await result(page).innerText();
    for (const name of ['level', 'fps', 'p95', 'p99', 'late', 'slow run', 'cpu', 'gpu', 'effects', 'tap', 'calls', 'triangles', 'textures', 'heap', 'window', 'browser', 'card']) expect(text).toMatch(new RegExp(`^${name} \\S`, 'm'));
    expect(text).toContain('level tinggi');
    expect(text).toMatch(/^frames [1-9]\d+ in 3(\.\d)? s$/m);
    await page.getByRole('button', { name: 'Salin hasil' }).click();
    await expect(page.getByRole('button', { name: 'Hasil tersalin' })).toBeVisible();
    expect((await page.evaluate(() => navigator.clipboard.readText())).replaceAll('\r', '').trim()).toBe(text.trim());
  });

  test('says so when the page was out of sight, because then the numbers mean nothing', async ({ page }) => {
    await page.goto('/?bench=3&quality=rendah');
    await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.getByRole('alert')).toContainText('tidak terlihat');
    await expect(page.getByRole('button', { name: 'Ulangi' })).toBeVisible();
  });
});

test.describe('loading on a line of 10 Mbps with 40 ms of delay', () => {
  test.describe.configure({ timeout: 120_000 });

  /** Everything that came over the network, by name, in bytes as they were sent. */
  async function listen(session: CDPSession): Promise<Map<string, number>> {
    const names = new Map<string, string>();
    const sizes = new Map<string, number>();
    session.on('Network.requestWillBeSent', ({ requestId, request }) => names.set(requestId, new URL(request.url).pathname.split('/').at(-1) || 'page'));
    session.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
      const name = names.get(requestId);
      if (name && encodedDataLength > 0) sizes.set(name, (sizes.get(name) ?? 0) + encodedDataLength);
    });
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 10e6 / 8, uploadThroughput: 10e6 / 8 });
    return sizes;
  }
  const total = (sizes: Map<string, number>) => [...sizes.values()].reduce((sum, size) => sum + size, 0);
  /** Until nothing more comes: the sounds are last, one after the other. */
  const complete = async (page: Page, sizes: Map<string, number>) => {
    await page.locator('canvas.ready').waitFor({ timeout: 60_000 });
    for (let before = -1; before !== sizes.size; await page.waitForTimeout(2500)) before = sizes.size;
  };
  /** The physics engine of the dice comes with its worker, which the listener above does not hear. */
  const worker = async (page: Page, sizes: Map<string, number>) => {
    const engine = await page.waitForFunction(() => (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).find(({ name }) => name.includes('worker'))?.toJSON(), null, { timeout: 30_000 });
    const { name, transferSize } = (await engine.jsonValue()) as PerformanceResourceTiming;
    if (transferSize > 0) sizes.set(new URL(name).pathname.split('/').at(-1)!, transferSize);
  };

  test('AC-2.12 AC-8.7 the menu can be used within 5 seconds, and a second visit downloads almost nothing', async ({ page }) => {
    const sizes = await listen(await page.context().newCDPSession(page));
    await page.goto('/?debug', { waitUntil: 'commit' });
    await page.getByLabel('Nama panggilan').fill('Ani');
    await expect(page.getByRole('button', { name: 'Buat ruangan' })).toBeEnabled();
    const menu = await page.evaluate(() => performance.now());
    await page.locator('canvas.ready').waitFor({ timeout: 60_000 });
    const board = await page.evaluate(() => performance.now());
    await complete(page, sizes);
    await worker(page, sizes);
    const first = total(sizes);
    const ten = [...sizes].sort(([, a], [, b]) => b - a).slice(0, 10);
    console.log(`menu ${(menu / 1000).toFixed(2)} s, board ${(board / 1000).toFixed(2)} s, ${(first / 1e6).toFixed(2)} MB in ${sizes.size} files`);
    console.log(ten.map(([name, size]) => `  ${(size / 1000).toFixed(0)} kB ${name}`).join('\n'));

    sizes.clear();
    await page.goto('about:blank');
    await page.goto('/?debug', { waitUntil: 'commit' });
    await complete(page, sizes);
    await worker(page, sizes);
    const again = await page.evaluate(() => performance.now());
    console.log(`second visit ${(total(sizes) / 1000).toFixed(1)} kB: ${[...sizes].map(([name, size]) => `${name} ${size}`).join(', ')}; ready before ${(again / 1000).toFixed(1)} s`);
    expect(menu).toBeLessThan(5000);
    expect(total(sizes)).toBeLessThan(100_000);
    expect(first).toBeGreaterThan(1_000_000); // or nothing was measured
  });
});

test.describe('in the middle of a turn', () => {
  test.describe.configure({ timeout: 180_000 });

  /** Two people in a match. The first page is the one whose turn it is. */
  async function match(newPlayer: () => Promise<Page>): Promise<{ mine: Page; other: Page; pages: Page[]; state: PublicState }> {
    const [ani, budi] = [await newPlayer(), await newPlayer()];
    await pair(ani, budi);
    const { state, me } = await settled(ani);
    const pages = me === 0 ? [ani, budi] : [budi, ani];
    await Promise.all(pages.map((page) => page.evaluate(() => void ((window as unknown as { mark: number }).mark = 1))));
    return { mine: pages[state.turn]!, other: pages[1 - state.turn]!, pages, state };
  }
  /** The page was not loaded again. */
  const isSame = (page: Page) => page.evaluate(() => (window as unknown as { mark?: number }).mark === 1);
  const roll = (page: Page) => page.locator('button[data-move=roll]').click();
  const inTheAir = (page: Page, seat: number) =>
    page.waitForFunction((seat) => window.__juragan.table.world!.group.getObjectByName(`token-${seat}`)!.position.y > 0.1, seat, { polling: 'raf', timeout: 15_000 });
  /** Both pages show the same match, exactly, and it can be played on. */
  async function goesOn(pages: Page[], least: number): Promise<void> {
    let [first, second] = await Promise.all(pages.map((page) => settled(page, least)));
    expect(second!.state).toEqual(first!.state);
    for (let i = 0; i < 3 && first!.state.step.type !== 'over'; i++) {
      const { state } = first!;
      const seat = waitingFor(state)[0]!;
      await press(pages[seat]!, chooseMove(state, seat, 'bold', (limit) => Math.floor(Math.random() * limit)));
      [first, second] = await Promise.all(pages.map((page) => settled(page, state.revision + 1)));
      expect(second!.state).toEqual(first!.state);
    }
    for (const page of pages) expect(await board(page)).toEqual(expected(first!.state));
  }
  const loseCard = (page: Page) =>
    page.evaluate(async () => {
      const { renderer } = window.__juragan.stage;
      renderer.forceContextLoss();
      await new Promise((resolve) => setTimeout(resolve, 500));
      renderer.forceContextRestore();
    });

  test('AC-9.8 AC-11.7 the graphics card is lost while a token hops: the scene is built again, without loading the page again', async ({ newPlayer }) => {
    const { mine, pages, state } = await match(newPlayer);
    await roll(mine);
    await inTheAir(mine, state.turn);
    await loseCard(mine);
    await mine.waitForFunction(() => window.__juragan.table.match?.motion && document.querySelector('canvas.ready'), null, { timeout: 45_000 });
    await goesOn(pages, state.revision + 1);
    expect(await isSame(mine)).toBe(true);
  });

  test('AC-9.8 the graphics card is lost on the Plaza: the player can go on, and go there again', async ({ page }) => {
    await enter(page, snapshotOf(null, { phase: 'lobby', seats: SEATS.map((seat) => ({ ...seat, bot: false })) }));
    const go = async () => {
      await page.getByRole('button', { name: 'Ke alun-alun' }).click();
      await page.waitForFunction(() => window.__juragan.table.plaza, null, { timeout: 30_000 });
    };
    await go();
    await loseCard(page);
    await expect(page.getByTestId('lobby')).toBeVisible({ timeout: 20_000 });
    await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
    await go();
    const z = () => page.evaluate(() => window.__juragan.table.world!.group.getObjectByName('plaza')!.getObjectByName('token-0')!.position.z);
    const before = await z();
    await page.keyboard.down('w');
    await expect.poll(z).toBeLessThan(before - 0.3);
    await page.keyboard.up('w');
  });

  test('AC-11.8 a model that never arrives: a plain shape plays instead of it', async ({ newPlayer, problems }) => {
    const { mine, pages, state } = await match(async () => {
      const page = await newPlayer();
      await page.route(/(becak|angkot|pinisi|gerobak|ayam|kancil|warung).*\.glb/, (route) => route.abort());
      return page;
    });
    await expect(mine.getByRole('alert')).toContainText('Coba lagi');
    await goesOn(pages, state.revision);
    expect(problems.length).toBeGreaterThan(0);
    problems.splice(0);
  });

  test('AC-11.8 five seconds without a network', async ({ newPlayer }) => {
    const { mine, pages, state } = await match(newPlayer);
    await roll(mine);
    await inTheAir(mine, state.turn);
    await mine.context().setOffline(true);
    await expect(mine.getByRole('status').filter({ hasText: 'Mencoba lagi' })).toBeVisible();
    await mine.waitForTimeout(5000);
    await mine.context().setOffline(false);
    await expect(mine.getByRole('status').filter({ hasText: 'Mencoba lagi' })).toBeHidden({ timeout: 10_000 });
    await goesOn(pages, state.revision + 1);
    expect(await isSame(mine)).toBe(true);
  });

  for (const asleep of [false, true])
    test(`AC-11.8 seventy seconds ${asleep ? 'asleep' : 'without a network'}: a bot plays in the meantime, and then the player again`, async ({ newPlayer, problems }) => {
      const { mine, other, pages, state } = await match(newPlayer);
      const session = await mine.context().newCDPSession(mine);
      await mine.context().setOffline(true);
      if (asleep) await session.send('Page.setWebLifecycleState', { state: 'frozen' });
      const start = Date.now();
      // The other player sees it, and does not have to wait for ever.
      await other.waitForFunction((seat) => window.__juragan.room.value!.seats.find(({ id }) => id === window.__juragan.shown.value!.players[seat]!.id)!.standIn, state.turn, { timeout: 90_000 });
      expect(Date.now() - start).toBeGreaterThan(40_000);
      await settled(other, state.revision + 1);
      await other.waitForTimeout(Math.max(0, 70_000 - (Date.now() - start)));
      if (asleep) await session.send('Page.setWebLifecycleState', { state: 'active' });
      await mine.context().setOffline(false);
      await expect(mine.getByRole('status').filter({ hasText: 'Mencoba lagi' })).toBeHidden({ timeout: 20_000 });
      await mine.waitForFunction(() => window.__juragan.room.value!.seats.every(({ standIn, connected }) => connected && !standIn), null, { timeout: 20_000 });
      await goesOn(pages, state.revision + 1);
      expect(await isSame(mine)).toBe(true);
      // The browser itself writes this down for every try without a network.
      problems.splice(0, problems.length, ...problems.filter((problem) => !problem.includes('ERR_INTERNET_DISCONNECTED')));
    });

  // Alone and only when asked for, because every room on the server loses its players for a moment:
  //   RESTART=1 npx playwright test e2e/hardening.spec.ts -g "starts again"       beside `npm run dev`
  test('AC-11.8 the server starts again: everyone comes back by themselves, and nothing is lost', async ({ newPlayer, baseURL, problems }) => {
    test.skip(!process.env.RESTART || !baseURL!.includes('localhost'), 'only with RESTART=1, on this computer');
    const { mine, pages, state } = await match(newPlayer);
    const sockets = Promise.all(pages.map((page) => page.getByRole('status').filter({ hasText: 'Mencoba lagi' }).waitFor({ timeout: 30_000 })));
    await roll(mine);
    await settled(mine, state.revision + 1);
    // To wrangler a touched file is a new version, so it stops the old server and starts a new one.
    await utimes('apps/server/src/index.ts', new Date(), new Date());
    await sockets;
    await goesOn(pages, state.revision + 1);
    for (const page of pages) expect(await isSame(page)).toBe(true);
    problems.splice(0, problems.length, ...problems.filter((problem) => !problem.includes('WebSocket connection')));
  });

  test('AC-11.8 the same seat in a second tab: that one plays on, and the first one says so and keeps quiet', async ({ newPlayer }) => {
    const { mine, pages, state } = await match(newPlayer);
    const second = await mine.context().newPage();
    await second.goto(mine.url().replace(/\?.*/, '?debug&quality=rendah'));
    await second.locator('canvas.ready').waitFor({ timeout: 45_000 });
    await settled(second);
    await expect(mine.getByText('Kamu masuk dari tab atau perangkat lain')).toBeVisible();
    await second.waitForTimeout(3000);
    await expect(second.getByRole('status').filter({ hasText: 'Mencoba lagi' })).toBeHidden();
    await goesOn(pages.map((page) => (page === mine ? second : page)), state.revision);
  });

  test('AC-11.6 another size and shape of the window while a token hops', async ({ newPlayer }) => {
    const { mine, pages, state } = await match(newPlayer);
    await roll(mine);
    await inTheAir(mine, state.turn);
    for (const [width, height] of [[450, 800], [1366, 768], [360, 640], [800, 450], [640, 360]] as const) {
      await mine.setViewportSize({ width, height });
      await mine.waitForTimeout(150);
    }
    await goesOn(pages, state.revision + 1);
    const { width, height, drawn, position } = await mine.evaluate(() => {
      const { stage, shown } = window.__juragan;
      const { clientWidth: width, clientHeight: height, width: drawn } = stage.renderer.domElement;
      return { width, height, drawn: drawn / stage.metrics.pixelRatio, position: shown.value!.players[shown.value!.turn]!.position };
    });
    expect([width, height, drawn]).toEqual([640, 360, 640]);
    await mine.waitForTimeout(1500); // the camera is on its way
    const { x, y } = await onScreen(mine, position);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(640);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(360);
  });
});

test('the page never runs into its own security policy, which browsers would report as an error', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked: string[] = [];
    Object.assign(window, { blocked });
    document.addEventListener('securitypolicyviolation', ({ violatedDirective, blockedURI, sourceFile }) => blocked.push(`${violatedDirective} ${blockedURI} ${sourceFile}`));
  });
  await enter(page, snapshotOf(null, { phase: 'lobby', seats: SEATS.map((seat) => ({ ...seat, bot: false })) }));
  await page.getByRole('button', { name: 'Ke alun-alun' }).click();
  await page.waitForFunction(() => window.__juragan.table.plaza, null, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as unknown as { blocked: string[] }).blocked)).toEqual([]);
});

test('a browser without Web Audio plays in silence', async ({ page }) => {
  await page.addInitScript(() => void delete (window as { AudioContext?: unknown }).AudioContext);
  await enter(page, snapshotOf(null, { phase: 'lobby', seats: SEATS }));
  await page.getByRole('button', { name: 'Keluar', exact: true }).click();
  await expect(page.getByLabel('Nama panggilan')).toBeVisible();
});

for (const [width, height] of [[360, 800], [768, 1024], [1366, 768], [1920, 1080], [2560, 1440]] as const)
  for (const mode of ['cepat', 'klasik'] as const)
  test(`AC-1.8 at ${width}×${height} the whole board of ${mode} is in view, sharp, and beside the panels`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const match = publicView(moment(({ round, step }) => round === 12 && step.type === 'roll', mode));
    await enter(page, snapshotOf(match, { mode }), { query: 'debug&quality=tinggi' });
    await settled(page);
    // The key goes back and forth between the board and whoever is playing.
    if (!(await page.evaluate(() => window.__juragan.stage.atTable))) await page.keyboard.press('m');
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__juragan.stage.atTable)).toBe(true);
    const covered = await page.evaluate(
      (points) => points.flatMap(([x, y], i) => (document.elementFromPoint(x!, y!)?.tagName === 'CANVAS' ? [] : [i])),
      await Promise.all(routeOf(match).map((tile) => onScreen(page, tile).then(({ x, y }) => [x, y]))),
    );
    expect(covered).toEqual([]);
    const cutOff = await page.locator('.hud .round, .hud button, .hud .player, .hud h2').evaluateAll((all) =>
      all.flatMap((one) => {
        const { left, top, right, bottom, width } = one.getBoundingClientRect();
        return width > 0 && (left < 0 || top < 0 || right > innerWidth || bottom > innerHeight) ? [one.textContent] : [];
      }),
    );
    expect(cutOff).toEqual([]);
    const { drawn, ratio } = await page.evaluate(() => {
      const { stage } = window.__juragan;
      return { drawn: [stage.renderer.domElement.width, stage.renderer.domElement.height], ratio: stage.metrics.pixelRatio };
    });
    expect(drawn).toEqual([width * ratio, height * ratio]);
    if (!process.env.PICTURES) return;
    await page.locator('.debug').evaluate((panel) => panel.remove());
    await page.screenshot({ path: `docs/screenshots/${mode === 'klasik' ? 'patch-1.0.10' : 'phase-09'}/${width}x${height}.png` });
  });
