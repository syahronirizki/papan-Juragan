// The back button of a phone, or a swipe from its edge. It is for the game first: a match is never left by accident.
import type { Page } from '@playwright/test';
import { publicView } from '@juragan/engine';
import { enter, ME, moment, say, snapshotOf } from './fake';
import { expect, test } from './fixtures';

const state = publicView(moment((s, me) => s.turn === me && s.step.type === 'end' && s.round === 6));
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
/** What a swipe does. Whatever the game does about it takes a moment. */
const back = async (page: Page) => {
  await page.evaluate(() => void setTimeout(() => history.back()));
  await page.waitForTimeout(400);
};
/** Some other page, before the game. */
const cameFrom = async (page: Page) => {
  await page.route('**/before', (route) => route.fulfill({ contentType: 'text/html', body: 'Before' }));
  await page.goto('/before');
};
const phone = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true };

test('back closes what is open in a match, then shows its menu, and never leaves', async ({ newPlayer }) => {
  const page = await newPlayer(phone);
  await enter(page, snapshotOf(state));
  const address = page.url();
  await page.locator('.player .over').first().tap();
  await expect(page.getByTestId('player')).toBeVisible();
  await back(page);
  await expect(page.getByTestId('player')).toBeHidden();
  await expect(page.getByTestId('pause')).toBeHidden();

  for (let i = 0; i < 3; i++) {
    await back(page);
    await expect(page.getByTestId('pause')).toBeVisible();
    await back(page);
    await expect(page.getByTestId('pause')).toBeHidden();
  }
  expect(page.url()).toBe(address);
  await expect(page.getByTestId('controls')).toBeVisible();

  // Greetings and a deed are open too.
  await button(page, 'Kirim pesan').tap();
  await expect(page.locator('.emotes')).toBeVisible();
  await back(page);
  await expect(page.locator('.emotes')).toBeHidden();
  await expect(page.getByTestId('pause')).toBeHidden();
  await page.locator('.player .over').first().tap();
  await page.getByTestId('player').getByRole('listitem').getByRole('button').first().tap();
  await expect(page.locator('.deed')).toBeVisible();
  await back(page);
  await expect(page.locator('.deed')).toBeHidden();
  await expect(page.getByTestId('pause')).toBeHidden();
});

test('whoever chooses to leave the match is at the entrance, and back leaves the page from there', async ({ newPlayer }) => {
  const page = await newPlayer(phone);
  await cameFrom(page);
  await enter(page, snapshotOf(state));
  await page.locator('.player .over').first().tap();
  await back(page);
  await back(page);
  await button(page, 'Keluar').tap();
  await button(page, 'Ya, keluar').tap();
  await expect(page.getByTestId('menu')).toBeVisible();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  // Forward leads nowhere: that match is over for them.
  await page.evaluate(() => history.forward());
  await page.waitForTimeout(400);
  await expect(page.getByTestId('menu')).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/');
  await back(page);
  await expect(page).toHaveURL(/before$/);
});

test('back leads from the Plaza to the lobby, and stays there with the way out in sight', async ({ newPlayer }) => {
  const page = await newPlayer(phone);
  await page.goto('/?quality=rendah');
  await page.getByLabel('Nama panggilan').fill('Ani');
  await button(page, 'Buat ruangan').tap();
  await expect(page.getByTestId('lobby')).toBeVisible();
  const address = page.url();
  expect(address).toMatch(/\/r\/\w{5}/);
  await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
  await button(page, 'Ke alun-alun').tap();
  await expect(page.getByTestId('lobby')).toBeHidden();
  await back(page);
  await expect(page.getByTestId('lobby')).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await back(page);
    await expect(page.getByTestId('lobby')).toBeVisible();
    await expect(button(page, 'Keluar')).toBeFocused();
    await expect(button(page, 'Keluar')).toBeInViewport();
  }
  expect(page.url()).toBe(address);
});

test('whoever opened the game again without the link finds the way back to their seat', async ({ newPlayer }) => {
  const page = await newPlayer(phone);
  await page.goto('/?quality=rendah');
  await expect(button(page, /Kembali ke ruangan/)).toBeHidden();
  await page.getByLabel('Nama panggilan').fill('Ani');
  await button(page, 'Buat ruangan').tap();
  await expect(page.getByTestId('lobby')).toBeVisible();
  const code = /\/r\/(\w{5})/.exec(page.url())![1]!;
  await page.goto('/?quality=rendah');
  await expect(page.getByRole('main').getByRole('button').first()).toContainText(`Kembali ke ruangan ${code}`);
  await button(page, `Kembali ke ruangan ${code}`).tap();
  await expect(page.getByTestId('lobby')).toBeVisible();
  await expect(page.locator('.seats li')).toHaveCount(1); // the same seat, not a second one
  expect(page.url()).toContain(`/r/${code}`);
  // Gone for good.
  await button(page, 'Keluar').tap();
  await expect(page.getByTestId('menu')).toBeVisible();
  await expect(button(page, /Kembali ke ruangan/)).toBeHidden();
});

test('the way back is no longer offered when the room is gone', async ({ newPlayer }) => {
  const page = await newPlayer(phone);
  await page.addInitScript(() => {
    if (localStorage.getItem('room')) return;
    localStorage.setItem('room', 'ZZZZZ');
    localStorage.setItem('token:ZZZZZ', '0'.repeat(32));
    localStorage.setItem('seated', String(Date.now()));
  });
  await page.goto('/?quality=rendah');
  await button(page, 'Kembali ke ruangan ZZZZZ').tap();
  await expect(page.locator('.notice')).toHaveText(/tidak ada|tidak ditemukan/);
  await button(page, 'Kembali').tap();
  await expect(page.getByTestId('menu')).toBeVisible();
  await expect(button(page, /Kembali ke ruangan/)).toBeHidden();
});

test('a seat of yesterday is not offered', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('room', 'ZZZZZ');
    localStorage.setItem('token:ZZZZZ', '0'.repeat(32));
    localStorage.setItem('seated', String(Date.now() - 24 * 60 * 60 * 1000));
  });
  await page.goto('/?quality=rendah');
  await expect(button(page, 'Buat ruangan')).toBeVisible();
  await expect(button(page, /Kembali ke ruangan/)).toBeHidden();
});

test('back closes a page of the entrance, and leads from "Masuk ruangan" to the entrance', async ({ newPlayer }) => {
  const page = await newPlayer(phone);
  await cameFrom(page);
  await page.goto('/?quality=rendah');
  await button(page, 'Pengaturan').tap();
  await expect(page.getByTestId('settings')).toBeVisible();
  await back(page);
  await expect(page.getByTestId('settings')).toBeHidden();
  await button(page, 'Masuk ruangan').tap();
  await expect(page.getByTestId('join')).toBeVisible();
  await back(page);
  await expect(page.getByTestId('menu')).toBeVisible();
  // Closed by hand leaves nothing behind either.
  await button(page, 'Pengaturan').tap();
  await page.getByTestId('settings').getByRole('button', { name: /Kembali|Tutup/ }).tap();
  await expect(page.getByTestId('settings')).toBeHidden();
  await page.waitForTimeout(400);
  await back(page);
  await expect(page).toHaveURL(/before$/);
});

test('after a reload in the match back still shows the menu', async ({ newPlayer }) => {
  const page = await newPlayer(phone);
  await enter(page, snapshotOf(state));
  await page.locator('.player .over').first().tap();
  await back(page);
  await page.reload();
  await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
  await say(page, { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot: snapshotOf(state) });
  await expect(page.getByTestId('controls')).toBeVisible();
  await page.locator('.round').tap();
  await expect(page.getByTestId('history')).toBeVisible();
  await back(page);
  await expect(page.getByTestId('history')).toBeHidden();
  await back(page);
  await expect(page.getByTestId('pause')).toBeVisible();
});

test('turning the board is enough of a touch for back to be caught after a reload', async ({ newPlayer, browserName }) => {
  test.skip(browserName !== 'chromium', 'fingers that move are simulated through Chromium');
  const page = await newPlayer(phone);
  await enter(page, snapshotOf(state));
  await page.goto('about:blank');
  await page.goto('/r/ABCDE?quality=rendah');
  await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
  await say(page, { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot: snapshotOf(state) });
  await expect(page.getByTestId('controls')).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: string, ...touchPoints: { x: number; y: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints });
  await touch('touchStart', { x: 120, y: 300 });
  for (let x = 140; x <= 260; x += 20) await touch('touchMove', { x, y: 300 });
  await touch('touchEnd');
  await back(page);
  await expect(page.getByTestId('pause')).toBeVisible();
});
