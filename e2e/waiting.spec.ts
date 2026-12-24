// While the others play: the screen stays on, the tab calls, and what happened can be read afterwards.
import { publicView } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { ending, enter, meIn, moment, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';

const MINE = publicView(moment((state, me) => state.turn === me && state.step.type === 'end' && state.round === 3));
const me = meIn(MINE);
const THEIRS = { ...MINE, revision: MINE.revision + 1, turn: (me + 1) % MINE.players.length, step: { type: 'roll' as const } };

type Screen = { locks: number; asked: number; refuse: boolean };
/** A device whose screen can be kept on, and which can refuse. The browser lets go by itself when the page is out of sight. */
const device = (page: Page, refuse = false) =>
  page.addInitScript((refuse) => {
    const screen: Screen = { locks: 0, asked: 0, refuse };
    class Lock extends EventTarget {
      released = false;
      #letGo = false;
      type = 'screen';
      constructor() {
        super();
        screen.locks++;
        document.addEventListener('visibilitychange', () => document.hidden && void this.release());
      }
      async release() {
        if (this.#letGo) return;
        this.#letGo = true;
        screen.locks--;
        await new Promise((resolve) => setTimeout(resolve, 60));
        this.released = true;
      }
    }
    const request = async () => {
      screen.asked++;
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (screen.refuse || document.hidden) throw new DOMException('not now', 'NotAllowedError');
      return new Lock();
    };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
    Object.assign(window, { screenOn: screen });
  }, refuse);
const screenOn = (page: Page) => page.evaluate(() => ({ ...(window as unknown as { screenOn: Screen }).screenOn }));
const locks = (page: Page) => expect.poll(async () => (await screenOn(page)).locks);
const hide = (page: Page, hidden: boolean) =>
  page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test('the screen stays on while a match is played, and only then', async ({ page }) => {
  await device(page);
  await enter(page, snapshotOf(null, { phase: 'lobby' }));
  await expect(page.getByTestId('lobby')).toBeVisible();
  expect((await screenOn(page)).asked).toBe(0);

  await show(page, snapshotOf(THEIRS));
  await locks(page).toBe(1);
  await show(page, snapshotOf({ ...THEIRS, revision: THEIRS.revision + 1 }, { phase: 'paused' }));
  await locks(page).toBe(0);
  await show(page, snapshotOf({ ...THEIRS, revision: THEIRS.revision + 2 }));
  await locks(page).toBe(1);
  // A pause that is over again at once.
  await show(page, snapshotOf({ ...THEIRS, revision: THEIRS.revision + 3 }, { phase: 'paused' }));
  await show(page, snapshotOf({ ...THEIRS, revision: THEIRS.revision + 4 }));
  await page.waitForTimeout(150);
  await locks(page).toBe(1);
  // Out of sight the browser takes it away. It has to be asked for again on coming back.
  await hide(page, true);
  await locks(page).toBe(0);
  await hide(page, false);
  await locks(page).toBe(1);
  // One is enough, however much happens and is touched.
  for (let i = 5; i < 8; i++) await show(page, snapshotOf({ ...MINE, revision: MINE.revision + i }));
  await page.locator('canvas').click({ position: { x: 300, y: 300 } });
  await page.waitForTimeout(200);
  expect(await screenOn(page)).toMatchObject({ locks: 1, asked: 4 });

  await show(page, ending(3));
  await expect(page.getByTestId('results')).toBeVisible();
  await locks(page).toBe(0);
});

test('a phone that refuses to keep the screen on is asked again at the next tap', async ({ page }) => {
  await device(page, true);
  await enter(page, snapshotOf(THEIRS));
  await expect.poll(async () => (await screenOn(page)).asked).toBe(1);
  await page.waitForTimeout(300);
  expect(await screenOn(page)).toMatchObject({ locks: 0, asked: 1 }); // it does not beg
  await page.evaluate(() => ((window as unknown as { screenOn: Screen }).screenOn.refuse = false));
  await page.locator('canvas').click({ position: { x: 300, y: 300 } });
  await locks(page).toBe(1);
});

test('the match goes on in a browser that cannot keep the screen on', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined }));
  await enter(page, snapshotOf(MINE));
  await page.locator('canvas').click({ position: { x: 300, y: 300 } });
  await expect(page.getByTestId('controls')).toContainText('Giliran kamu');
});

test('the tab says when the match waits for the player', async ({ page }) => {
  await enter(page, snapshotOf(THEIRS));
  await expect(page.getByTestId('controls')).toBeVisible();
  await expect(page).toHaveTitle('Juragan');
  await hide(page, true); // that is when it is needed
  const auction = { ...THEIRS, step: { type: 'auction' as const, tile: 5, bid: 40, bidder: (me + 1) % 4, active: [me, (me + 1) % 4] } };
  let { revision } = THEIRS;
  for (const [match, title] of [[MINE, 'Giliran kamu! Juragan'], [THEIRS, 'Juragan'], [auction, 'Giliran kamu! Juragan']] as const) {
    await show(page, snapshotOf({ ...match, revision: ++revision }));
    await expect(page).toHaveTitle(title);
  }
  // Nobody is waited for while the match is paused, or after it.
  await show(page, snapshotOf({ ...auction, revision: ++revision }, { phase: 'paused' }));
  await expect(page).toHaveTitle('Juragan');
  await show(page, snapshotOf({ ...auction, revision: ++revision }));
  await expect(page).toHaveTitle('Giliran kamu! Juragan');
  await show(page, ending(3));
  await expect(page).toHaveTitle('Juragan');
});
