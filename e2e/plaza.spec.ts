// The Plaza in real browsers: walking with keys and fingers, together over a slow line, and nothing left behind after.
import type { ClientMessageInput } from '@juragan/protocol';
import type { CDPSession, Page } from '@playwright/test';
import { enter, heard, say, SEATS, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { create, join, open, settled } from './play';

test.use({ viewport: { width: 800, height: 450 } });

const LOBBY = snapshotOf(null, { phase: 'lobby', seats: SEATS.map((seat) => ({ ...seat, bot: false })) });
const lobby = (page: Page) => page.getByTestId('lobby');
/** From the lobby to the Plaza, until there is something to walk on. */
async function stroll(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Ke alun-alun' }).click();
  await page.waitForFunction(() => window.__juragan.table.plaza && document.querySelector('.stick'), null, { timeout: 30_000 });
}
/** Where a token stands, to a thousandth of a unit: it settles by less than that after landing. Null while it is not there. */
const token = (page: Page, seat = 0) =>
  page.evaluate((seat) => {
    const root = window.__juragan.table.world!.group.getObjectByName('plaza')!.getObjectByName(`token-${seat}`)!;
    const { x, y, z } = root.position;
    const round = (n: number) => Math.round(n * 3000) / 1000 || 0; // and no -0
    return root.visible ? { x: round(x), y: round(y), z: round(z) } : null;
  }, seat);
const steps = (messages: ClientMessageInput[]) => messages.flatMap((message) => (message.t === 'plazaMove' ? [message] : []));
const memory = (page: Page) =>
  page.evaluate(() => {
    const { geometries, textures, assets } = window.__juragan.metrics();
    return { geometries, textures, assets };
  });

test('AC-3.1 the token answers a key within 100 milliseconds', async ({ page }) => {
  await enter(page, LOBBY);
  await stroll(page);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const { stage, table } = window.__juragan;
    const waits: number[] = [];
    const [wide, high] = [innerWidth / 2, innerHeight / 2];
    addEventListener('keydown', ({ timeStamp, repeat }) => {
      if (repeat) return;
      // The camera goes along, so what moves on the screen is the ground under the token.
      const ground = table.world!.group.getObjectByName('plaza')!.getObjectByName('token-0')!.getWorldPosition(stage.camera.position.clone());
      const seen = () => ground.clone().project(stage.camera);
      const start = seen();
      const look = () => {
        const now = seen();
        if (Math.hypot((now.x - start.x) * wide, (now.y - start.y) * high) < 1) return void requestAnimationFrame(look);
        waits.push(performance.now() - timeStamp);
      };
      requestAnimationFrame(look);
    }, true);
    Object.assign(window, { waits });
  });
  for (const key of ['w', 's', 'ArrowLeft', 'ArrowRight', 'd', 'a']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(200);
    await page.keyboard.up(key);
    await page.waitForTimeout(400);
  }
  const waits = await page.evaluate(() => (window as unknown as { waits: number[] }).waits);
  test.info().annotations.push({ type: 'milliseconds', description: waits.map(Math.round).join(', ') });
  console.log(`      a pixel after ${waits.map(Math.round).join(', ')} ms`);
  expect(waits).toHaveLength(6);
  expect(Math.max(...waits)).toBeLessThan(100);
});

test('AC-4.1 the keyboard walks, jumps and goes back, and tells the server nothing while the token stands still', async ({ page }) => {
  await enter(page, LOBBY);
  await stroll(page);
  await page.waitForTimeout(400);
  expect(steps(await heard(page))[0]).toEqual({ t: 'plazaMove', at: { x: -3, y: 0, z: 10, turn: 3.142 }, crates: [] });
  await page.waitForTimeout(1500);
  expect(await heard(page)).toEqual([]);

  await page.keyboard.down('w');
  await page.waitForTimeout(600);
  await page.keyboard.up('w');
  const ahead = (await token(page))!;
  expect(ahead.z).toBeLessThan(8.5);
  expect(Math.abs(ahead.x + 3)).toBeLessThan(0.3);

  await page.keyboard.press('Space');
  await expect.poll(async () => (await token(page))!.y, { intervals: [16] }).toBeGreaterThan(0.6);
  await expect.poll(async () => (await token(page))!.y).toBe(0);

  // A key that was down when the window lost the keyboard is not held any longer.
  await page.keyboard.down('d');
  await page.waitForTimeout(200);
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  await page.waitForTimeout(600);
  const stopped = await token(page);
  await page.waitForTimeout(300);
  expect(await token(page)).toEqual(stopped);
  await page.keyboard.up('d');

  await heard(page);
  await page.keyboard.press('Escape');
  await expect(lobby(page)).toBeVisible();
  expect(steps(await heard(page))).toEqual([{ t: 'plazaMove', at: null, crates: [] }]);
});

test.describe('with fingers', () => {
  test.use({ hasTouch: true, isMobile: true });
  type Finger = [id: number, x: number, y: number];
  const touch = (session: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', ...fingers: Finger[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: fingers.map(([id, x, y]) => ({ id, x, y })) });

  for (const [width, height] of [[360, 640], [640, 360]] as const)
    test(`AC-4.3 a thumb on the stick walks while another one jumps or looks around, at ${width}×${height}`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'only Chromium lets a test use several fingers');
      await page.setViewportSize({ width, height });
      await enter(page, LOBBY);
      await stroll(page);
      const [stick, jump] = [(await page.locator('.stick').boundingBox())!, (await page.locator('.jump').boundingBox())!];
      for (const target of [stick, jump, (await page.getByRole('button', { name: 'Kembali' }).boundingBox())!]) {
        expect(Math.min(target.width, target.height)).toBeGreaterThanOrEqual(44);
        expect(target.x).toBeGreaterThanOrEqual(0);
        expect(target.y).toBeGreaterThanOrEqual(0);
        expect(target.x + target.width).toBeLessThanOrEqual(width);
        expect(target.y + target.height).toBeLessThanOrEqual(height);
      }
      const [x, y] = [stick.x + stick.width / 2, stick.y + stick.height / 2];
      const session = await page.context().newCDPSession(page);
      const start = (await token(page))!;

      await touch(session, 'touchStart', [1, x, y]);
      await page.waitForTimeout(200);
      expect(await token(page)).toEqual(start); // a thumb that only rests
      const thumb: Finger = [1, x, y - 60];
      await touch(session, 'touchMove', thumb);
      await page.waitForTimeout(500);
      const ahead = (await token(page))!;
      expect(ahead.z).toBeLessThan(start.z - 1);

      await touch(session, 'touchStart', thumb, [2, jump.x + 30, jump.y + 30]);
      await expect.poll(async () => (await token(page))!.y, { intervals: [16] }).toBeGreaterThan(0.6);
      await touch(session, 'touchEnd', thumb);

      const looks = () => page.evaluate(() => Math.atan2(window.__juragan.stage.camera.matrixWorld.elements[8]!, window.__juragan.stage.camera.matrixWorld.elements[10]!));
      const before = await looks();
      await touch(session, 'touchStart', thumb, [3, width / 2, height / 3]);
      for (let i = 1; i <= 5; i++) await touch(session, 'touchMove', thumb, [3, width / 2 + i * 12, height / 3]);
      await touch(session, 'touchEnd', thumb);
      await page.waitForTimeout(100);
      expect(Math.abs((await looks()) - before)).toBeGreaterThan(0.2);

      await touch(session, 'touchEnd');
      await page.waitForTimeout(500);
      const stopped = await token(page);
      await page.waitForTimeout(300);
      expect(await token(page)).toEqual(stopped);
    });
});

test('AC-8.8 leaving the Plaza gives back all it took, and a match begins as if nobody had been there', async ({ newPlayer }) => {
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  await Promise.all([open(ani, 'Ani'), open(budi, 'Budi')]);
  await join(budi, await create(ani));
  await budi.getByRole('button', { name: 'Siap', exact: true }).click();
  await budi.waitForTimeout(500);
  const before = await memory(budi);
  const files: string[] = [];
  budi.on('response', (response) => files.push(new URL(response.url()).pathname));

  await stroll(budi);
  await budi.keyboard.down('w');
  await budi.waitForTimeout(600);
  await budi.keyboard.up('w');
  const there = await memory(budi);
  expect(there.assets).toBe(before.assets + 6);
  expect(there.geometries).toBeGreaterThan(before.geometries);
  expect(files.filter((file) => file.endsWith('.glb'))).toHaveLength(6);
  await budi.getByRole('button', { name: 'Kembali' }).click();
  await expect(lobby(budi)).toBeVisible();
  await expect.poll(() => memory(budi)).toEqual(before);

  // Ani starts the match while Budi is still out there.
  await stroll(budi);
  await budi.keyboard.down('w');
  await ani.getByRole('button', { name: 'Mulai main' }).click();
  await Promise.all([ani, budi].map((page) => settled(page)));
  await expect(budi.getByTestId('controls')).toBeVisible();
  await budi.keyboard.up('w');
  expect(await budi.evaluate(() => window.__juragan.table.plaza ?? window.__juragan.table.world!.group.getObjectByName('plaza') ?? 'gone')).toBe('gone');
  // Both see the whole table, and Ani has never left it.
  for (const page of [ani, budi]) await page.evaluate(() => window.__juragan.stage.showTable(0));
  await expect.poll(async () => JSON.stringify(await memory(budi)) === JSON.stringify(await memory(ani)), { timeout: 15_000 }).toBe(true);
});

test('AC-3.8 a coin counts for whoever found it, and only the lobby shows it', async ({ newPlayer }) => {
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  await Promise.all([open(ani, 'Ani'), open(budi, 'Budi')]);
  await join(budi, await create(ani));
  await expect(lobby(budi)).toBeVisible();
  await stroll(ani);
  await ani.keyboard.down('w'); // the first coin lies straight ahead
  const seat = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Ani' });
  await expect(seat(budi)).toContainText('Koin: 1');
  await ani.keyboard.up('w');
  await expect(ani.getByText('Koin')).toHaveCount(0);
  await ani.keyboard.press('Escape');
  for (const page of [ani, budi]) {
    await expect(seat(page)).toContainText('Koin: 1');
    await expect(page.getByRole('listitem').filter({ hasText: 'Budi' })).not.toContainText('Koin');
  }
});

test('four players see each other move without jumps or stalls, with 150 ms of delay each way', async ({ newPlayer }) => {
  test.setTimeout(90_000);
  const names = ['Ani', 'Budi', 'Citra', 'Dewi'];
  const pages = await Promise.all(names.map(() => newPlayer({ viewport: { width: 480, height: 270 } })));
  for (const page of pages)
    await page.routeWebSocket(/\/ws$/, (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => void setTimeout(() => server.send(message), 150));
      server.onMessage((message) => void setTimeout(() => socket.send(message), 150));
    });
  await Promise.all(pages.map((page, i) => open(page, names[i]!)));
  const room = await create(pages[0]!);
  for (const [i, page] of pages.slice(1).entries()) {
    await join(page, room); // one after the other, so everybody knows which entrance is theirs
    await expect(pages[0]!.getByTestId('lobby').getByRole('listitem')).toHaveCount(i + 2);
  }
  await Promise.all(pages.map(stroll));
  await Promise.all(pages.map((page) => page.waitForFunction(() => {
    const plaza = window.__juragan.table.world!.group.getObjectByName('plaza')!;
    return [0, 1, 2, 3].every((seat) => plaza.getObjectByName(`token-${seat}`)!.visible);
  })));

  await Promise.all(pages.map((page) => page.evaluate(() => {
    const plaza = window.__juragan.table.plaza!;
    const tokens = [0, 1, 2, 3].map((seat) => window.__juragan.table.world!.group.getObjectByName('plaza')!.getObjectByName(`token-${seat}`)!);
    const film: number[][] = [];
    const update = plaza.update.bind(plaza);
    plaza.update = (delta, now) => {
      update(delta, now);
      film.push([now, ...tokens.flatMap(({ position: { x, z } }) => [x * 3, z * 3])]);
    };
    Object.assign(window, { film });
  })));
  // Everyone to and fro on a way of their own: two along the fence, two up to the tree.
  const ways = [['a', 'd'], ['w', 's'], ['w', 's'], ['d', 'a']] as const;
  await Promise.all(pages.map(async (page, i) => {
    for (let lap = 0; lap < 6; lap++) {
      const key = ways[i]![lap % 2]!;
      await page.keyboard.down(key);
      await page.waitForTimeout(1200);
      await page.keyboard.up(key);
    }
  }));
  const films = await Promise.all(pages.map((page) => page.evaluate(() => (window as unknown as { film: number[][] }).film)));

  const report: string[] = [];
  films.forEach((film, viewer) => {
    // From when everything is on its way until the first one stops.
    const middle = film.filter(([now]) => now! > film[0]![0]! + 1000 && now! < film[0]![0]! + 6800);
    for (let seat = 0; seat < 4; seat++) {
      let [fastest, far, still, longest] = [0, 0, 0, 0];
      for (let i = 1; i < middle.length; i++) {
        const [now, last] = [middle[i]!, middle[i - 1]!];
        const way = Math.hypot(now[1 + seat * 2]! - last[1 + seat * 2]!, now[2 + seat * 2]! - last[2 + seat * 2]!);
        const time = (now[0]! - last[0]!) / 1000;
        far += way;
        fastest = Math.max(fastest, way - time * 10); // others may hurry to where they should be, but not leap
        still = way < time * 1 ? still + time : 0;
        longest = Math.max(longest, still);
      }
      report.push(`${names[viewer]} sees ${names[seat]}: ${far.toFixed(1)} units, at most ${fastest.toFixed(2)} too far in one picture, still for ${Math.round(longest * 1000)} ms`);
      expect.soft(far, report.at(-1)).toBeGreaterThan(18);
      expect.soft(fastest, report.at(-1)).toBeLessThan(0.05);
      expect.soft(longest, report.at(-1)).toBeLessThan(0.3); // to turn round takes a while as well
    }
  });
  console.log(report.map((line) => `      ${line}`).join('\n'));
});

test('at most 60 draw calls with everybody there and everything in view', async ({ page }) => {
  await enter(page, LOBBY, { query: 'debug&quality=tinggi' });
  await stroll(page);
  const tokens = [1, 2, 3].map((i) => ({ seat: `s${i}`, at: { x: i * 2 - 3, y: 0, z: 6, turn: 1 } }));
  await say(page, { t: 'plazaState', tokens, crates: [], coins: [0, 1, 2, 3, 4], purses: [] });
  await page.waitForTimeout(500);
  const most = await page.evaluate(async () => {
    const { stage, table, metrics } = window.__juragan;
    const top = { calls: 0, triangles: 0 };
    for (let i = 0; i < 24; i++) {
      table.plaza!.zoom(2);
      table.plaza!.orbit(Math.PI / 12, i % 2 ? 1 : -0.6);
      stage.touch(); // shadows as well
      await new Promise(requestAnimationFrame);
      const now = metrics();
      top.calls = Math.max(top.calls, now.calls);
      top.triangles = Math.max(top.triangles, now.triangles);
    }
    return top;
  });
  console.log(`      ${most.calls} calls, ${most.triangles} triangles`);
  expect(most.calls).toBeGreaterThan(30);
  expect(most.calls).toBeLessThanOrEqual(60);
});

test('whoever stands still for five minutes is back in the lobby', async ({ page }) => {
  await page.clock.install();
  await enter(page, LOBBY);
  await stroll(page);
  await page.waitForTimeout(500);
  await page.clock.fastForward('04:50');
  await page.keyboard.down('w');
  await page.waitForTimeout(300);
  await page.keyboard.up('w');
  await page.waitForTimeout(500);
  await page.clock.fastForward('04:50');
  await expect(page.getByTestId('plaza')).toBeVisible();
  await page.clock.fastForward('00:15');
  await expect(lobby(page)).toContainText('Kamu diam lima menit, jadi kembali ke ruangan.');
});

test('after the connection was gone the walk begins again at the entrance', async ({ page }) => {
  await enter(page, LOBBY);
  await stroll(page);
  await page.keyboard.down('w');
  await page.waitForTimeout(500);
  await page.keyboard.up('w');
  await page.waitForTimeout(400);
  await heard(page);
  await say(page, { t: 'welcome', seat: 's0', token: '0'.repeat(32), snapshot: LOBBY });
  await expect.poll(async () => steps(await heard(page))[0]?.at).toEqual({ x: -3, y: 0, z: 10, turn: 3.142 });
  await expect(page.getByTestId('plaza')).toBeVisible();
});

test('no step is sent before the server knows again who this is', async ({ page }) => {
  await enter(page, LOBBY);
  await stroll(page);
  await page.keyboard.down('w');
  await page.waitForTimeout(300);
  await page.evaluate(() => dispatchEvent(new Event('offline'))); // the page lets go of the connection and makes another
  await heard(page);
  await expect.poll(async () => (await heard(page)).map(({ t }) => t), { timeout: 10_000 }).toEqual(['hello']);
  await page.waitForTimeout(500);
  expect(await heard(page)).toEqual([]);
  await say(page, { t: 'welcome', seat: 's0', token: '0'.repeat(32), snapshot: LOBBY });
  await expect.poll(async () => steps(await heard(page)).length).toBeGreaterThan(0);
  await page.keyboard.up('w');
});

test('AC-4.1 the main key jumps, also when it is one of the walking keys', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('settings', JSON.stringify({ keys: { main: 'w' } })));
  await enter(page, LOBBY);
  await stroll(page);
  await page.waitForTimeout(400);
  const start = (await token(page))!;
  await page.keyboard.press('w');
  await expect.poll(async () => (await token(page))!.y, { intervals: [16] }).toBeGreaterThan(0.6);
  expect((await token(page))!.z).toBeCloseTo(start.z, 1);
});

test('whoever has left hears nothing about a Plaza that did not open', async ({ page, problems }) => {
  let fail = () => {};
  const asked = new Promise<void>((resolve) => void page.route(/\/rapier-/, (route) => {
    fail = () => void route.abort();
    resolve();
  }));
  await enter(page, LOBBY);
  await page.getByRole('button', { name: 'Ke alun-alun' }).click();
  await asked;
  await page.keyboard.press('Escape');
  await expect(lobby(page)).toBeVisible();
  fail();
  await page.waitForTimeout(500);
  await expect(lobby(page)).not.toContainText('Alun-alun belum bisa dibuka.');
  problems.length = 0; // the browser reports the script that did not come
});

test('without the physics engine the player stays in the lobby and reads why', async ({ page, problems }) => {
  await page.route(/\/rapier-/, (route) => route.abort());
  await enter(page, LOBBY);
  await page.getByRole('button', { name: 'Ke alun-alun' }).click();
  await expect(lobby(page)).toContainText('Alun-alun belum bisa dibuka.');
  expect(await page.evaluate(() => window.__juragan.metrics().assets)).toBe(28); // what the board needs, and the four characters in the room
  problems.length = 0; // the browser reports the script that did not come
});
