// What somebody presses counts, also when the line is slow or somebody else was quicker.
import { publicView, type GameEvent, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import './debug';
import { comeBack, die, ending, enter, heard, ME, meIn, moment, rejoined, say, SEATS, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { create, join, offered, open, pair, press, settled } from './play';

const ROLL = publicView(moment((state, me) => state.turn === me && state.step.type === 'roll' && state.players[me]!.jam === 0));
const people = SEATS.map((seat) => ({ ...seat, bot: false }));
const notice = (page: Page) => page.locator('.notice');
const NOT_NOW = 'Langkah itu tidak bisa sekarang.';
const FIRST = 'Ada yang menawar lebih dulu.';

/** From now on every message takes this long, in both directions. */
async function slow(page: Page): Promise<(milliseconds: number) => void> {
  let wait = 0;
  await page.routeWebSocket(/\/ws$/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => void setTimeout(() => server.send(message), wait));
    server.onMessage((message) => void setTimeout(() => socket.send(message), wait));
  });
  return (milliseconds) => void (wait = milliseconds);
}

// ---------------------------------------------------------------- A line that dies

test('AC-10.6 a move on a line that died without a word: it says so, connects again within seconds and sends the move again', async ({ page }) => {
  await enter(page, snapshotOf(ROLL, { seats: people }));
  await settled(page);
  await heard(page);
  const roll = page.locator('[data-move=roll]');
  await die(page);
  const pressed = Date.now();
  await roll.click();
  await page.waitForTimeout(500);
  await expect(notice(page)).toHaveText(''); // most answers take less than a second
  await expect(notice(page)).toHaveText('Masih mengirim…', { timeout: 2500 });
  await expect(notice(page)).toHaveText('Sambungan terputus. Mencoba lagi…', { timeout: 8000 });
  await rejoined(page, snapshotOf(ROLL, { seats: people }));
  expect(Date.now() - pressed).toBeLessThan(12_000); // 6 seconds and the next try, with time to spare for a busy computer
  expect(await heard(page)).toEqual([expect.objectContaining({ t: 'action', revision: ROLL.revision, move: { type: 'roll' } })]);
  await expect(notice(page)).toHaveText('Masih mengirim…'); // now it is on its way again
  await expect(roll).toHaveAttribute('aria-disabled', 'true');
  await say(page, { t: 'events', events: [], match: { ...ROLL, revision: ROLL.revision + 1 }, clock: null, now: 0 });
  await expect(notice(page)).toHaveText('');
});

// ---------------------------------------------------------------- An auction

const AUCTION = publicView(moment((state, me) => state.step.type === 'auction' && state.step.active.length > 2 && offered(state, me, 'bid') !== undefined && state.players[me]!.cash > 500));
const { tile, bid, active } = AUCTION.step as Extract<PublicState['step'], { type: 'auction' }>;
const mine = meIn(AUCTION);
const other = active.find((seat) => seat !== mine)!;
/** What the server tells after the move with this number. */
const tell = (page: Page, step: PublicState['step'], events: GameEvent[], revision: number) => say(page, { t: 'events', events, match: { ...AUCTION, revision: AUCTION.revision + revision, step }, clock: null, now: 0 });
const outbid = (page: Page, amount: number, revision: number) => tell(page, { type: 'auction', tile, bid: amount, bidder: other, active }, [{ type: 'bidPlaced', seat: other, tile, amount }], revision);

test('in an auction the button waits for the answer to its own press, whoever bids in the meantime', async ({ page }) => {
  await enter(page, snapshotOf(AUCTION, { seats: people }));
  await settled(page);
  await heard(page);
  const pass = page.locator('[data-move=pass]');
  await pass.click();
  expect(await heard(page)).toEqual([expect.objectContaining({ t: 'action', revision: AUCTION.revision, move: { type: 'pass' } })]);
  await outbid(page, bid + 20, 1);
  await settled(page, AUCTION.revision + 1);
  await expect(pass).toHaveAttribute('aria-disabled', 'true');
  await pass.click({ force: true });
  expect(await heard(page)).toEqual([]);
  await tell(page, { type: 'auction', tile, bid: bid + 20, bidder: other, active: active.filter((seat) => seat !== mine) }, [{ type: 'bidPassed', seat: mine, tile }], 2);
  await expect(pass).toHaveCount(0);

  // An auction for another tile is a new question.
  await tell(page, { type: 'auction', tile, bid, bidder: null, active }, [{ type: 'auctionStarted', tile, seats: active }], 3);
  await expect(pass).not.toHaveAttribute('aria-disabled');
  await pass.click();
  await tell(page, { type: 'auction', tile: tile + 1, bid: 0, bidder: null, active }, [{ type: 'auctionEnded', seat: other, tile, amount: bid }, { type: 'auctionStarted', tile: tile + 1, seats: active }], 4);
  await expect(pass).not.toHaveAttribute('aria-disabled');
});

test('AC-10.6 a bid is sent again after the line broke, also when somebody else bid in the meantime', async ({ page }) => {
  /** The same auction, a little later. */
  const later = (revision: number, step: Partial<typeof AUCTION.step>) => snapshotOf({ ...AUCTION, revision: AUCTION.revision + revision, step: { ...AUCTION.step, ...step } as PublicState['step'] }, { seats: people });
  await enter(page, snapshotOf(AUCTION, { seats: people }));
  await settled(page);
  await heard(page);
  const button = page.locator('[data-move=bid]');
  await page.locator('#bid').fill(String(bid + 100));
  await button.click();
  const [first] = await heard(page);
  expect(first).toEqual(expect.objectContaining({ t: 'action', move: { type: 'bid', amount: bid + 100 } }));
  await comeBack(page, later(1, { bid: bid + 20, bidder: other }));
  expect(await heard(page)).toEqual([first]);
  await expect(button).toHaveAttribute('aria-disabled', 'true'); // its answer is still to come

  // It counted, and only the answer got lost: nothing to send, and nobody has to wait.
  await comeBack(page, later(2, { bid: bid + 100, bidder: mine }));
  expect(await heard(page)).toEqual([]);
  await expect(notice(page)).toHaveText('');
  await comeBack(page, later(3, { bid: bid + 120, bidder: other }));
  await settled(page, AUCTION.revision + 3);

  // Somebody else bid more: it says why it does not count, and the next press is free.
  await page.locator('#bid').fill(String(bid + 140));
  await button.click();
  await heard(page);
  await comeBack(page, later(4, { bid: bid + 200, bidder: other }));
  expect(await heard(page)).toEqual([]);
  await expect(notice(page)).toHaveText(FIRST);
  await expect(button).not.toHaveAttribute('aria-disabled');

  // An auction for another tile has nothing to do with it.
  await button.click();
  await heard(page);
  await comeBack(page, later(5, { tile: tile + 1, bid: 0, bidder: null }));
  expect(await heard(page)).toEqual([]);
  await expect(notice(page)).toHaveText('');
  await expect(page.locator('[data-move=pass]')).not.toHaveAttribute('aria-disabled');
});

test('a bid that came too late is answered with the reason, until the next press', async ({ page }) => {
  await enter(page, snapshotOf(AUCTION, { seats: people }));
  await settled(page);
  await heard(page);
  const button = page.locator('[data-move=bid]');
  await button.click();
  const [sent] = (await heard(page)) as { id: string }[];
  await outbid(page, bid + 40, 1);
  await settled(page, AUCTION.revision + 1);
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await say(page, { t: 'error', code: 'stale', id: sent!.id });
  await expect(notice(page)).toHaveText(FIRST);
  await expect(button).not.toHaveAttribute('aria-disabled');
  await expect(page.locator('#bid')).toHaveValue(String(bid + 50));
  // Still to be read when others go on.
  await outbid(page, bid + 60, 2);
  await settled(page, AUCTION.revision + 2);
  await expect(notice(page)).toHaveText(FIRST);
  await button.click();
  await expect(notice(page)).toBeEmpty();
  expect(await heard(page)).toEqual([expect.objectContaining({ move: { type: 'bid', amount: bid + 70 } })]);
  await tell(page, { type: 'roll' }, [{ type: 'auctionEnded', seat: other, tile, amount: bid + 80 }], 3);
  await expect(notice(page)).toBeEmpty();
});

test('a withdrawal counts on a slow line although the other one has bid in the meantime', async ({ newPlayer }) => {
  test.setTimeout(120_000);
  const pages = [await newPlayer(), await newPlayer()] as const;
  const slower = await Promise.all(pages.map(slow));
  await pair(...pages, { speed: 10 });
  // Until somebody stands on a tile that is for sale.
  let [revision, turn, sold] = [0, 0, -1];
  for (;;) {
    const seen = await Promise.all(pages.map((page) => settled(page, revision)));
    const { state } = seen[0]!;
    turn = seen.findIndex(({ me }) => me === state.turn);
    if (state.step.type === 'auction') {
      sold = state.step.tile;
      break;
    }
    const move = (['decline', 'endTurn', 'roll', 'rejectTrade', 'skipFlight'] as const).find((type) => offered(state, state.turn, type));
    await press(pages[turn]!, move ? { type: move } : ({ type: 'settleDebt' }));
    revision = state.revision + 1;
  }
  const [quick, late] = [pages[turn]!, pages[1 - turn]!];
  slower[1 - turn]!(600);
  await quick.locator('[data-move=bid]').click();
  await late.locator('[data-move=pass]').click();
  const { state, me } = await settled(quick, revision + 2);
  expect(state.step.type).not.toBe('auction');
  expect(state.tiles[sold]!.owner).toBe(me);
  await settled(late, revision + 2);
  await expect(notice(late)).toBeEmpty();
});

// ---------------------------------------------------------------- The results

const OVER = { ...ending(3), seats: people };
const lobby = (...ready: string[]) => snapshotOf(null, { phase: 'lobby', host: 's1', seats: people.map((seat) => ({ ...seat, ready: ready.includes(seat.id) })) });
const results = (page: Page) => page.getByTestId('results');
const again = (page: Page) => page.getByRole('button', { name: 'Main lagi' });

test('the results stay until one has read them, and say who wants another match', async ({ page }) => {
  await enter(page, OVER);
  await expect(results(page)).toBeVisible();
  const before = await results(page).locator('.ranking').innerText();
  await heard(page);
  await show(page, lobby('s1'));
  await expect(results(page)).toContainText('Mau main lagi: Bu Sri.');
  await say(page, { t: 'presence', host: 's1', seats: people.slice(0, 3).map((seat) => ({ ...seat, ready: seat.id !== ME })) }); // and Budi has left
  await expect(results(page)).toContainText('Mau main lagi: Bu Sri, Ani.');
  expect(await results(page).locator('.ranking').innerText()).toBe(before);
  await expect(results(page).getByTestId('highlights').getByRole('listitem')).toHaveCount(3);
  await again(page).click();
  expect(await heard(page)).toEqual([{ t: 'rematch' }]);
  await expect(page.getByTestId('lobby').getByRole('listitem')).toHaveCount(3);
  expect(await page.evaluate(() => window.__juragan.shown.value)).toBeNull();
  // A match later the results are there again, and stay again.
  await show(page, { ...OVER, match: { ...OVER.match!, revision: OVER.match!.revision + 1 } });
  await expect(results(page)).toBeVisible();
  await expect(results(page)).not.toContainText('Mau main lagi');
  await show(page, lobby('s2'));
  await expect(results(page)).toContainText('Mau main lagi: Ani.');
  await page.getByRole('button', { name: 'Keluar' }).click();
  await expect(page.getByTestId('menu')).toBeVisible();
});

test('whoever presses first goes to the lobby as soon as the server answers, also when the press was lost on the way', async ({ page }) => {
  await enter(page, OVER);
  await heard(page);
  await again(page).click();
  await expect(again(page)).toHaveAttribute('aria-disabled', 'true');
  expect(await heard(page)).toEqual([{ t: 'rematch' }]);
  await say(page, { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot: OVER }); // a new connection
  expect(await heard(page)).toEqual([{ t: 'rematch' }]);
  await show(page, lobby(ME));
  await expect(page.getByTestId('lobby')).toBeVisible();
  expect(await heard(page)).toEqual([]);
});

test('the wish for another match survives a lost connection, and ends with the next match', async ({ page }) => {
  const welcome = (snapshot: typeof OVER) => say(page, { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot });
  await enter(page, OVER);
  await heard(page);
  await again(page).click();
  expect(await heard(page)).toEqual([{ t: 'rematch' }]);
  await welcome({ ...lobby('s1') }); // only the other one was heard
  await expect(page.getByTestId('lobby')).toBeVisible();
  expect(await heard(page)).toEqual([{ t: 'rematch' }]);

  await show(page, OVER);
  await again(page).click();
  expect(await heard(page)).toEqual([{ t: 'rematch' }]);
  await welcome(snapshotOf(ROLL, { seats: people })); // both were heard, and the match has begun
  expect(await heard(page)).toEqual([]);
  await show(page, OVER);
  await expect(again(page)).not.toHaveAttribute('aria-disabled');
});

test('the results are also shown when somebody else was done with them before the board had shown the end', async ({ page }) => {
  const { match } = OVER;
  await enter(page, snapshotOf({ ...match!, revision: match!.revision - 1, step: { type: 'end' } }, { seats: people }));
  await settled(page);
  const { step } = match!;
  if (step.type !== 'over') throw new Error('the end of a match');
  await say(page, { t: 'events', events: [{ type: 'matchEnded', reason: step.reason, ranking: step.ranking }], match: match!, clock: null, now: 0 });
  await show(page, OVER);
  await show(page, lobby('s1'));
  await expect(results(page)).toContainText('Mau main lagi: Bu Sri.');
  expect(await results(page).locator('.ranking li').count()).toBe(4);
});

test('two people who ask for another match at the same moment are both ready', async ({ newPlayer }) => {
  test.setTimeout(120_000);
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  const slower = [await slow(ani), await slow(budi)];
  await pair(ani, budi, { speed: 10 });
  const seen = await Promise.all([settled(ani), settled(budi)]);
  await press(seen[0].state.turn === seen[0].me ? ani : budi, { type: 'giveUp' });
  for (const page of [ani, budi]) await expect(results(page)).toBeVisible();
  for (const set of slower) set(400);
  await ani.getByRole('button', { name: 'Main lagi' }).click();
  await budi.getByRole('button', { name: 'Main lagi' }).click();
  for (const page of [ani, budi]) await expect(page.getByTestId('lobby').getByRole('listitem').filter({ hasText: 'Budi' })).toContainText(/(?<!belum )siap/);
  await expect(notice(budi)).toBeEmpty();
  await ani.getByRole('button', { name: 'Mulai main' }).click();
  await settled(budi);
});

// ---------------------------------------------------------------- The menu, which stops a match against bots

const roll = (page: Page) => page.locator('[data-testid=controls] [data-move=roll]');
const ROLLED = expect.objectContaining({ t: 'action', move: { type: 'roll' } });

test('alone against bots a press right after the menu comes after the pause is over', async ({ page }) => {
  await enter(page, snapshotOf(ROLL));
  await settled(page);
  await heard(page);
  // Closed before the server has said that the match stands still.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await roll(page).click();
  expect(await heard(page)).toEqual([{ t: 'pause' }, { t: 'resume' }, ROLLED]);
  await show(page, snapshotOf(ROLL, { phase: 'paused' }));
  await show(page, snapshotOf(ROLL));
  expect(await heard(page)).toEqual([]);

  // Closed after that, but before it has said that the match goes on.
  await show(page, snapshotOf({ ...ROLL, revision: ROLL.revision + 4 }));
  await page.keyboard.press('Escape');
  await show(page, snapshotOf({ ...ROLL, revision: ROLL.revision + 4 }, { phase: 'paused' }));
  await expect(page.getByTestId('controls')).toContainText('Permainan dijeda');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Lanjutkan' })).toHaveCount(0);
  await roll(page).click();
  expect(await heard(page)).toEqual([{ t: 'pause' }, { t: 'resume' }, ROLLED]);

  // Opened again at once: it stands still again, once the server has answered.
  await show(page, snapshotOf({ ...ROLL, revision: ROLL.revision + 8 }));
  for (const sheets of [1, 0, 1]) {
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog')).toHaveCount(sheets);
  }
  expect(await heard(page)).toEqual([{ t: 'pause' }, { t: 'resume' }]);
  await show(page, snapshotOf({ ...ROLL, revision: ROLL.revision + 8 }, { phase: 'paused' }));
  await show(page, snapshotOf({ ...ROLL, revision: ROLL.revision + 8 }));
  expect(await heard(page)).toEqual([{ t: 'pause' }]);
});

test('alone against bots on a slow line the dice roll right after the menu is closed', async ({ page }) => {
  const slower = await slow(page);
  await open(page, 'Ani', { speed: 10 });
  await create(page, 1);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await expect(roll(page)).not.toHaveAttribute('aria-disabled', { timeout: 30_000 });
  const { state } = await settled(page);
  slower(500);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await roll(page).click();
  await settled(page, state.revision + 1);
  await expect(notice(page)).not.toHaveText(NOT_NOW);
  expect(await page.evaluate(() => window.__juragan.room.value!.phase)).toBe('playing');
});
