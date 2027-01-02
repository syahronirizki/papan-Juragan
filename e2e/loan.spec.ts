// Pinjam Bank: borrowing what is missing, paying it back, and everybody seeing who owes what.
import { netWorth, publicView, tileIndex, type Debt, type ModeId, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { ending, enter, heard, ME, meIn, moment, say, SEATS, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { covered, settled } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const MINE = publicView(moment((state, me) => state.turn === me && state.step.type === 'end' && state.round >= 6 && state.players.every(({ out, loan }) => out === null && !loan), 'normal'));
const me = meIn(MINE);
let revision = MINE.revision;
const people = SEATS.map((seat, i) => ({ ...seat, bot: i > 1 }));

/** In the middle of my turn: this is my cash, this is owed to the bank, and this has to be paid. */
function state({ cash = 20, loan, owing, land = true, mode = 'normal' }: { cash?: number; loan?: number; owing?: number; land?: boolean; mode?: ModeId }): PublicState {
  const next = structuredClone({ ...MINE, mode, revision: revision++ });
  Object.assign(next.players[me]!, { cash, ...(loan && { loan }) });
  for (const tile of next.tiles) if (tile.owner === me) Object.assign(tile, { owner: null, level: 0, mortgaged: false });
  if (land) Object.assign(next.tiles[tileIndex('kupang')]!, { owner: me, level: 0, mortgaged: false });
  if (owing) Object.assign(next, { step: { type: 'debt' }, debts: [{ seat: me, to: (me + 1) % 4, amount: owing, reason: 'rent' } satisfies Debt] });
  return next;
}
const join = (page: Page, match: PublicState) => enter(page, snapshotOf(match, { mode: match.mode, seats: people }));
const panel = (page: Page) => page.getByTestId('controls');
const asked = async (page: Page) => (await heard(page)).flatMap((message) => (message.t === 'action' ? [message.move] : []));
const plate = (page: Page, id: string) => page.locator('.players li').filter({ hasText: SEATS.find((seat) => seat.id === id)!.name });

test('whoever is short of cash can borrow exactly what is missing, and sees what it costs', async ({ page }) => {
  await join(page, state({ owing: 265 }));
  await expect(panel(page)).toContainText('Uangmu kurang Rp245\u00a0jt. Jual bangunan atau gadaikan petak.');
  await expect(panel(page)).toContainText('Atau pinjam Rp250\u00a0jt dari bank dan kembalikan Rp300\u00a0jt.');
  await expect(panel(page).locator('.main')).toContainText('Jual atau gadai');
  await expect(panel(page).locator('[data-move=settleDebt]')).toBeVisible();
  await panel(page).getByRole('button', { name: 'Pinjam Rp250\u00a0jt' }).click();
  expect(await asked(page)).toEqual([{ type: 'borrow' }]);
});

test('with nothing to sell, borrowing is the next step, also for the space bar', async ({ page }) => {
  await join(page, state({ owing: 120, land: false }));
  await expect(panel(page)).toContainText('Uangmu kurang Rp100\u00a0jt dan tidak ada yang bisa dijual. Pinjam dari bank, lalu kembalikan Rp120\u00a0jt.');
  await expect(panel(page).locator('.main')).toHaveText(/^Pinjam Rp100\sjt/);
  await expect(panel(page).locator('[data-move=settleDebt]')).toHaveCount(0);
  await settled(page);
  await page.keyboard.press('Space');
  expect(await asked(page)).toEqual([{ type: 'borrow' }]);
});

test('the panel says why the bank lends nothing', async ({ page }) => {
  await join(page, state({ owing: 900 }));
  await expect(panel(page)).toContainText('Bank meminjamkan paling banyak Rp600\u00a0jt.');
  await expect(panel(page).locator('[data-move=borrow]')).toHaveCount(0);
  await show(page, snapshotOf(state({ owing: 100, loan: 150 }), { mode: 'normal', seats: people }));
  await expect(panel(page)).toContainText('Pinjamanmu belum lunas, jadi bank tidak meminjamkan lagi.');
  await expect(panel(page).locator('[data-move=borrow]')).toHaveCount(0);
  await show(page, snapshotOf(state({ owing: 100, mode: 'klasik' }), { mode: 'klasik', seats: people }));
  await expect(panel(page)).toContainText('Uangmu kurang');
  await expect(panel(page)).not.toContainText(/bank/i);
});

test('the rest can be paid back at once on one’s own turn, when there is enough', async ({ page }) => {
  await join(page, state({ cash: 400, loan: 300 }));
  await expect(panel(page).locator('.main')).toContainText('Selesai giliran');
  await panel(page).getByRole('button', { name: 'Lunasi Rp300\u00a0jt' }).click();
  expect(await asked(page)).toEqual([{ type: 'repay' }]);
  await show(page, snapshotOf(state({ cash: 299, loan: 300 }), { mode: 'normal', seats: people }));
  await expect(panel(page).locator('.main')).toContainText('Selesai giliran');
  await expect(panel(page).locator('[data-move=repay]')).toHaveCount(0);
});

for (const [width, height] of [[360, 640], [667, 375], [820, 1180], [1280, 800]] as const)
  test(`everybody sees who owes what, at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const match = state({ cash: 400, loan: 720 });
    match.players[(me + 1) % 4]!.loan = 96;
    await join(page, match);
    await expect(plate(page, ME)).toContainText('utang Rp720\u00a0jt');
    await expect(plate(page, match.players[(me + 1) % 4]!.id)).toContainText('utang Rp96\u00a0jt');
    await expect(plate(page, match.players[(me + 2) % 4]!.id)).not.toContainText('utang');
    await expect(plate(page, ME).getByText('utang')).toBeVisible();
    // Nothing of it is cut off, and no panel lies over the token.
    expect(await plate(page, ME).getByText('utang').evaluate((line) => line.scrollWidth <= line.clientWidth && line.getBoundingClientRect().right <= line.closest('li')!.getBoundingClientRect().right)).toBe(true);
    await settled(page);
    await expect.poll(() => covered(page, me)).toEqual([]);
  });

test('the page of a player and the results take it off', async ({ page }) => {
  const match = state({ cash: 400, loan: 300 });
  expect(netWorth(match, me)).toBe(160);
  await join(page, match);
  await page.keyboard.press('p');
  const sheet = page.getByTestId('player');
  await expect(sheet.getByTestId('worth')).toHaveText('Rp160\u00a0jt');
  await expect(sheet).toContainText('uang Rp400\u00a0jt, tanah Rp60\u00a0jt, bangunan Rp0\u00a0jt, utang Rp300\u00a0jt');
  await sheet.locator('.people label').nth((me + 1) % 4).click();
  await expect(sheet.locator('.standing')).not.toContainText('utang');
  await page.keyboard.press('Escape');

  const results = ending(3);
  const over = structuredClone(results.match!);
  if (over.step.type !== 'over') throw new Error('not the end');
  const { seat } = over.step.ranking[0]!;
  over.players[seat]!.loan = 90;
  await show(page, { ...results, match: over });
  await expect(page.getByTestId('results').locator('.ranking li').first()).toContainText('utang Rp90\u00a0jt');
});

test('the list tells borrowing and paying back from other payments', async ({ page }) => {
  const before = state({ owing: 265 });
  await join(page, before);
  await settled(page);
  const match = { ...structuredClone(before), revision: before.revision + 1, step: { type: 'end' as const }, debts: [] };
  Object.assign(match.players[me]!, { cash: 5, loan: 300 });
  await say(page, {
    t: 'events',
    events: [
      { type: 'received', seat: me, amount: 250, loan: 300 },
      { type: 'paid', seat: me, to: (me + 1) % 4, amount: 265, reason: 'rent' },
    ],
    match,
    clock: null,
    now: 0,
  });
  await settled(page, match.revision);
  await page.locator('.round').click();
  const list = page.getByTestId('history');
  await expect(list).toContainText('Kamu meminjam Rp250\u00a0jt dari bank dan harus mengembalikan Rp300\u00a0jt.');
  await list.locator('[name=list]').nth(1).check({ force: true });
  await expect(list).toContainText('Kamu meminjam Rp250\u00a0jt dari bank');
  await expect(list).toContainText('+Rp250\u00a0jt');
});

test('how to play explains it, but not in Klasik', async ({ page }) => {
  const help = async (mode: ModeId) => {
    await show(page, snapshotOf(state({ cash: 400, mode }), { mode, seats: people }));
    await page.getByRole('button', { name: /^Menu/ }).click();
    await page.locator('.pages button').nth(2).click();
  };
  await join(page, state({ cash: 400 }));
  await help('normal');
  const sheet = page.getByTestId('help');
  await expect(sheet.getByRole('heading', { name: 'Pinjam bank' })).toBeVisible();
  for (const text of ['sampai Rp600\u00a0jt', '20% lebih banyak', 'Rp100\u00a0jt dari setiap gaji', 'Lewat Gajian memberi Rp200\u00a0jt']) await expect(sheet).toContainText(text);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await help('klasik');
  await expect(sheet).toContainText('Lewat Gajian memberi Rp200\u00a0jt');
  await expect(sheet.getByRole('heading', { name: 'Pinjam bank' })).toHaveCount(0);
});
