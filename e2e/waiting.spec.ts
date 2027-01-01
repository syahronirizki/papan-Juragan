// While the others play: the screen stays on, the tab calls, and what happened can be read afterwards.
import { publicView, type GameEvent } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { ending, enter, meIn, moment, say, SEATS, show, snapshotOf } from './fake';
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

const other = (me + 1) % MINE.players.length;
const nameOf = (seat: number) => SEATS.find(({ id }) => id === MINE.players[seat]!.id)!.name;
const RENT: GameEvent[] = [
  { type: 'turnStarted', seat: other, round: 3 },
  { type: 'diceRolled', seat: other, dice: [2, 3] },
  { type: 'paid', seat: other, to: me, amount: 45, reason: 'rent' },
  { type: 'paid', seat: other, to: null, amount: 30, reason: 'tax' },
];

for (const [language, words] of [
  ['id', { open: /Yang sudah terjadi/, close: 'Tutup', turn: `Giliran ${nameOf(other)}`, mine: 'Giliran kamu', got: '+Rp45 jt', lost: '−Rp60 jt', empty: 'Belum ada apa-apa sejak halaman ini dibuka.', now: 'Giliran kamu!' }],
  ['en', { open: /What happened/, close: 'Close', turn: `${nameOf(other)}'s turn`, mine: 'Your turn', got: '+Rp45m', lost: '−Rp60m', empty: 'Nothing yet since this page was opened.', now: 'Your turn!' }],
] as const)
  test(`the list of what happened shows the newest first, and what changed your own money (${language})`, async ({ page }) => {
    await page.addInitScript((settings) => localStorage.setItem('settings', settings), JSON.stringify({ language, motion: 'less' }));
    await enter(page, snapshotOf(THEIRS));
    const list = page.getByTestId('history');
    const opener = page.getByRole('button', { name: words.open });
    await opener.click();
    await expect(list).toContainText(words.empty);
    await list.getByRole('button', { name: words.close }).click();
    await expect(list).toBeHidden();

    let { revision } = THEIRS;
    const happened = (events: GameEvent[], match = THEIRS) => say(page, { t: 'events', events, match: { ...match, revision: ++revision }, clock: { kind: 'turn', at: 30_000 }, now: 0 });
    await happened([{ type: 'turnStarted', seat: me, round: 3 }, { type: 'bought', seat: me, tile: 1, amount: 60 }]);
    await happened(RENT);
    await page.keyboard.press('r');
    await expect(list).toBeVisible();
    await expect(list.getByRole('heading', { level: 3 })).toHaveText([new RegExp(words.turn), new RegExp(words.mine)]);
    const lines = list.getByRole('listitem');
    await expect(lines).toHaveCount(4);
    await expect(lines.nth(1)).toContainText(words.got);
    await expect(lines.nth(3)).toContainText(words.lost);
    // Only what is yours stands out: the tax of somebody else does not.
    await expect(list.locator('.gain, .loss')).toHaveText([words.got, words.lost]);

    // It goes on while it is open. When the match waits for the player it says so, and does not vanish under a finger.
    await happened([{ type: 'turnStarted', seat: me, round: 3 }], { ...MINE, step: { type: 'roll' } });
    await expect(list.getByRole('heading', { level: 3 })).toHaveCount(3);
    await list.getByRole('button', { name: words.now }).click();
    await expect(list).toBeHidden();

    // A gap in what the page has heard: what it had is no longer the whole story.
    await show(page, snapshotOf({ ...THEIRS, revision: revision + 5 }));
    await opener.click();
    await expect(list).toContainText(words.empty);
  });

test('the list of what happened holds the last hundred events', async ({ page }) => {
  await enter(page, snapshotOf(THEIRS));
  const events = Array.from({ length: 140 }, (_, i): GameEvent => ({ type: 'salaryPaid', seat: other, amount: i }));
  await say(page, { t: 'events', events, match: { ...THEIRS, revision: THEIRS.revision + 1 }, clock: null, now: 0 });
  await page.keyboard.press('r');
  const lines = page.getByTestId('history').getByRole('listitem');
  await expect(lines).toHaveCount(100);
  await expect(lines.first()).toContainText('Rp139 jt');
  await expect(lines.last()).toContainText('Rp40 jt');
});
