// Phase 09: what a long evening, a bad line and an unusual browser do to the game. Speed is only measured on real devices.
import type { CDPSession, Page } from '@playwright/test';
import './debug';
import { expect, test } from './fixtures';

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
