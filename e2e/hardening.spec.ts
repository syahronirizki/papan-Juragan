// Phase 09: what a long evening, a bad line and an unusual browser do to the game. Speed is only measured on real devices.
import type { Page } from '@playwright/test';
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
