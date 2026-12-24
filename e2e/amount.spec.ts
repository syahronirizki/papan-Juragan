// Amounts by thumb: a tap is one step, and holding goes on by itself.
import { publicView, RULES } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { enter, meIn, moment, snapshotOf } from './fake';
import { expect, test } from './fixtures';

const auction = publicView(moment((s, me) => s.step.type === 'auction' && s.step.active.includes(me) && s.step.bid > 0 && s.players[me]!.cash > 900));
const end = publicView(moment((s, me) => s.turn === me && s.step.type === 'end' && s.players[me]!.cash > 700 && s.tiles.some(({ owner, level }) => owner !== null && owner !== me && level === 0)));
const phone = { viewport: { width: 802, height: 293 }, hasTouch: true, isMobile: true };

/** A thumb where the button is, for so long. */
async function hold(page: Page, label: string, ms: number): Promise<void> {
  const box = (await page.getByRole('button', { name: label }).boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await page.waitForTimeout(ms);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('AC-4.3 holding + raises a bid by itself, a tap is still one step, and neither leaves the limits', async ({ newPlayer, browserName }) => {
  test.skip(browserName !== 'chromium', 'a thumb that stays down is simulated through Chromium');
  const page = await newPlayer(phone);
  await enter(page, snapshotOf(auction));
  const field = page.locator('#bid');
  const value = async () => Number(await field.inputValue());
  const lowest = await value();
  const [more, less] = ['Tambah Tawaran kamu (juta)', 'Kurangi Tawaran kamu (juta)'];
  await page.getByRole('button', { name: more }).tap();
  expect(await value()).toBe(lowest + RULES.auctionStep);
  await page.getByRole('button', { name: more }).tap();
  expect(await value()).toBe(lowest + 2 * RULES.auctionStep);

  await hold(page, more, 1500);
  const held = await value();
  expect(held).toBeGreaterThanOrEqual(lowest + 10 * RULES.auctionStep);
  expect((held - lowest) % RULES.auctionStep).toBe(0);
  await page.waitForTimeout(400);
  expect(await value(), 'it stops with the thumb').toBe(held);

  await hold(page, more, 5000);
  expect(await value(), 'no more than there is').toBe(auction.players[meIn(auction)]!.cash);
  await hold(page, less, 5000);
  expect(await value(), 'no less than the next bid').toBe(lowest);
});

test('AC-4.3 holding works for the money of a trade, and ends when the thumb slides off', async ({ newPlayer, browserName }) => {
  test.skip(browserName !== 'chromium', 'a thumb that stays down is simulated through Chromium');
  const page = await newPlayer({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  await enter(page, snapshotOf(end));
  await page.locator('[data-key=trade]').tap();
  const field = page.locator('#give-cash');
  await page.locator('.side').first().getByRole('button', { name: /Tambah Uang/ }).scrollIntoViewIfNeeded();
  const more = await page.locator('.side').first().getByRole('button', { name: /Tambah Uang/ }).boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const at = { x: more!.x + more!.width / 2, y: more!.y + more!.height / 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await page.waitForTimeout(1200);
  expect(Number(await field.inputValue())).toBeGreaterThanOrEqual(70);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: at.x - 160, y: at.y - 120 }] });
  await page.waitForTimeout(200);
  const left = await field.inputValue();
  await page.waitForTimeout(500);
  expect(await field.inputValue()).toBe(left);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
});

test('AC-4.1 AC-4.2 holding works with the mouse, and every press of a key is one step', async ({ page }) => {
  await enter(page, snapshotOf(auction));
  const field = page.locator('#bid');
  const value = async () => Number(await field.inputValue());
  const lowest = await value();
  const more = page.getByRole('button', { name: 'Tambah Tawaran kamu (juta)' });
  await more.hover();
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await page.mouse.up();
  const held = await value();
  expect(held).toBeGreaterThanOrEqual(lowest + 10 * RULES.auctionStep);
  await more.click();
  expect(await value()).toBe(held + RULES.auctionStep);
  // Held and let go somewhere else: the next key is not lost.
  await more.hover();
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.move(300, 300);
  await page.mouse.up();
  const now = await value();
  await more.focus();
  await page.keyboard.press('Enter');
  expect(await value()).toBe(now + RULES.auctionStep);
  await field.focus();
  await page.keyboard.press('ArrowUp');
  expect(await value(), 'the arrows in the field are for what lies between').toBe(now + RULES.auctionStep + 1);
});
