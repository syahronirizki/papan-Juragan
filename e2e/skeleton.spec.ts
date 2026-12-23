import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

const code = (page: Page) => page.getByTestId('room-code');
const dice = (page: Page) => page.getByTestId('dice');
const rollButton = (page: Page) => page.getByRole('button', { name: 'Lempar dadu' });

async function open(page: Page, name = 'Ani'): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Nama panggilan').fill(name);
}

async function join(page: Page, room: string, name: string): Promise<void> {
  await open(page, name);
  await page.getByLabel('Kode ruangan').fill(room);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(code(page)).toHaveText(room);
}

test('two browsers in one room see the same server roll', async ({ newPlayer, baseURL }) => {
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  const sockets: string[] = [];
  for (const page of [ani, budi]) page.on('websocket', (socket) => sockets.push(socket.url()));

  await open(ani);
  await ani.getByRole('button', { name: 'Buat ruangan' }).click();
  await expect(code(ani)).toHaveText(/^[2-9A-HJKMNP-Z]{5}$/);
  const room = await code(ani).innerText();
  await join(budi, room, 'Budi');

  await budi.getByRole('button', { name: 'Siap' }).click();
  await expect(ani.getByText('Budi ✓')).toBeVisible();
  await ani.getByRole('button', { name: 'Mulai main' }).click();
  for (const page of [ani, budi]) await expect(rollButton(page)).toBeVisible();
  const roller = (await rollButton(ani).isEnabled()) ? ani : budi; // the server decides who starts
  await rollButton(roller).click();
  for (const page of [ani, budi]) await expect(dice(page)).toHaveText(/^[1-6] \+ [1-6]$/);
  expect(await dice(budi).innerText()).toBe(await dice(ani).innerText());

  // Joining again from the same browser gives the same seat, not a new one.
  await join(budi, room, 'Budi');
  await expect(budi.getByRole('listitem')).toHaveCount(2);
  // A stranger cannot enter a running match.
  const citra = await newPlayer();
  await open(citra, 'Citra');
  await citra.getByLabel('Kode ruangan').fill(room);
  await citra.getByRole('button', { name: 'Masuk' }).click();
  await expect(citra.getByRole('status')).toContainText('sudah dimulai');

  // Same host as the page, and encrypted wherever the page is.
  const expected = `${baseURL!.replace(/^http/, 'ws').replace(/\/$/, '')}/api/rooms/${room}/ws`;
  expect(sockets).toEqual([expected, expected, expected]);
});

test('AC-10.5 other websites cannot create or open a room', async ({ request, baseURL }) => {
  const own = new URL(baseURL!).origin;
  const post = (headers: Record<string, string>) => request.post('/api/rooms', { headers });
  expect((await post({ Origin: 'https://evil.example' })).status()).toBe(403);
  const created = await post({ Origin: own });
  expect(created.status()).toBe(201);
  const { code: room } = (await created.json()) as { code: string };
  const upgrade = await request.get(`/api/rooms/${room}/ws`, {
    headers: { Origin: 'https://evil.example', Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==' },
  });
  expect(upgrade.status()).toBe(403);
});

test('an unknown or malformed code explains what to do', async ({ page }) => {
  await open(page);
  await page.getByLabel('Kode ruangan').fill('22222');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('status')).toContainText('Ruangan tidak ditemukan');
  await page.getByLabel('Kode ruangan').fill('ab');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('status')).toContainText('Kode terdiri dari 5 huruf atau angka');
});

test('the cube is drawn and turns', async ({ page }) => {
  await page.goto('/');
  const cube = page.locator('canvas');
  await expect(async () => {
    const before = await cube.screenshot();
    await page.waitForTimeout(300);
    expect(before.equals(await cube.screenshot())).toBe(false);
  }).toPass({ timeout: 15_000 });
});

test('AC-10.1 everything comes from our own host, and the browser blocks the rest', async ({ page, problems, baseURL }) => {
  const hosts = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http')) hosts.add(url.host);
  });
  const sceneLoaded = page.waitForResponse(/\/assets\/scene-/);
  await page.goto('/');
  await sceneLoaded;
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  expect([...hosts]).toEqual([new URL(baseURL!).host]);
  expect(problems).toEqual([]);

  const blocked = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener('securitypolicyviolation', (event) => resolve(event.effectiveDirective), { once: true });
        new Image().src = 'https://example.com/pixel.png';
      }),
  );
  expect(blocked).toBe('img-src');
  await expect.poll(() => problems.join()).toContain('Content Security Policy');
  problems.length = 0; // provoked on purpose
});

test('AC-8.7 hashed files are cached for a year, HTML is revalidated', async ({ page, request }) => {
  const assets = new Map<string, string>();
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.startsWith('/assets/')) {
      assets.set(response.url(), response.headers()['cache-control'] ?? '');
    }
  });
  const sceneLoaded = page.waitForResponse(/\/assets\/scene-/);
  await page.goto('/');
  await sceneLoaded;
  expect(assets.size).toBeGreaterThan(2);
  for (const [url, policy] of assets) expect(policy, url).toBe('public, max-age=31536000, immutable');

  const html = (await request.get('/')).headers();
  expect(html['cache-control']).toBe('public, max-age=0, must-revalidate');
  expect(html['content-security-policy']).toContain("script-src 'self' 'wasm-unsafe-eval'");

  // Otherwise a file missing during a deploy would be remembered as HTML for a year.
  const missing = await request.get('/assets/gone-12345678.js');
  expect(missing.status()).toBe(404);
  expect(missing.headers()['cache-control'] ?? '').not.toContain('immutable');
  // Links into the app, such as an invitation, must still open the page.
  expect((await request.get('/r/ABCDE')).status()).toBe(200);
});

test('the page works without WebGL', async ({ page, problems }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  const sceneLoaded = page.waitForResponse(/\/assets\/scene-/);
  await open(page);
  await sceneLoaded;
  await page.getByRole('button', { name: 'Buat ruangan' }).click();
  await expect(code(page)).toBeVisible();
  // three.js logs the missing context itself. Anything more, such as an uncaught exception, is ours.
  await expect.poll(() => problems).toEqual([expect.stringMatching(/^console\.error: .*Error creating WebGL context/)]);
  problems.length = 0; // provoked on purpose
});

test('the page works when the browser blocks storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('blocked', 'SecurityError');
      },
    });
  });
  await open(page);
  await page.getByRole('button', { name: 'Buat ruangan' }).click();
  await expect(code(page)).toBeVisible();
});

test('a server message the page cannot read ends the connection instead of hanging', async ({ page }) => {
  await page.routeWebSocket(/\/ws$/, (socket) => socket.send('{"t":"from-a-newer-server"}'));
  await open(page);
  await page.getByLabel('Kode ruangan').fill('22222');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('status')).toContainText('Sambungan terputus');
  await expect(page.getByRole('button', { name: 'Masuk' })).toBeEnabled();
});

test.describe('AC-10.8 the shared fixture', () => {
  test('notices uncaught exceptions and console.error', async ({ page, newPlayer, problems }) => {
    for (const tab of [page, await newPlayer()]) {
      await tab.goto('/');
      await tab.evaluate(() => {
        console.error('first');
        setTimeout(() => {
          throw new Error('second');
        });
      });
      await expect.poll(() => problems).toEqual(['console.error: first', 'pageerror: second']);
      problems.length = 0; // provoked on purpose
    }
  });

  test('fails a test that leaves a problem behind', ({ problems }) => {
    test.fail();
    problems.push('left behind'); // the only thing here that can fail is the fixture itself
  });
});
