// Giving up without leaving the room, and what the menu says about both.
import { publicView, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import './debug';
import { ending, enter, heard, meIn, moment, own, say, SEATS, show, snapshotOf, table } from './fake';
import { expect, test } from './fixtures';
import { create, hurry, join, open, pair, press, ready, settled, use, type Hands } from './play';

const menu = (page: Page) => page.getByTestId('pause');
const question = (page: Page) => page.getByTestId('givingUp');
const giveUp = (page: Page) => menu(page).getByRole('button', { name: 'Menyerah' });
const yes = (page: Page) => question(page).getByRole('button', { name: 'Ya, menyerah' });
const people = SEATS.map((seat, i) => ({ ...seat, bot: i === 1 }));
const solvent = ({ players }: PublicState) => players.filter(({ out }) => out === null).length;
const find = (fits: (state: PublicState, me: number) => boolean) => publicView(moment(fits));
const MINE = find((state, me) => state.turn === me && state.step.type === 'roll' && solvent(state) === 4);
const LOST = find((state, me) => state.players[me]!.out !== null && state.step.type === 'roll' && solvent(state) > 1);

for (const hands of ['mouse', 'keyboard', 'touch'] as Hands[]) {
  test(`with two players it ends the match at once, and both play the rematch in the same room (${hands})`, async ({ newPlayer }) => {
    test.setTimeout(120_000);
    const pages = [await newPlayer({ hasTouch: hands === 'touch' }), await newPlayer({ hasTouch: hands === 'touch' })] as const;
    await pair(...pages, { speed: 10, hands });
    const seen = await Promise.all(pages.map((page) => settled(page)));
    const first = seen.findIndex(({ state, me }) => state.turn === me);
    const [loser, winner] = first === 0 ? pages : [pages[1], pages[0]];
    const names = first === 0 ? ['Ani', 'Budi'] : ['Budi', 'Ani'];

    // Out of turn it is grey and says why.
    await use(winner, winner.getByRole('button', { name: /^Menu/ }), hands);
    await expect(giveUp(winner)).toHaveAttribute('aria-disabled', 'true');
    await expect(giveUp(winner)).toHaveAccessibleDescription(/Bisa saat permainan menunggumu/);
    if (hands === 'keyboard') await winner.keyboard.press('Escape');
    else await use(winner, winner.getByRole('button', { name: 'Lanjut main' }), hands);

    await use(loser, loser.getByRole('button', { name: /^Menu/ }), hands);
    await use(loser, giveUp(loser), hands);
    await expect(question(loser)).toContainText(`Permainan langsung selesai dan ${names[1]} menang.`);
    await use(loser, yes(loser), hands);
    for (const page of pages) {
      const results = page.getByTestId('results');
      await expect(results).toBeVisible();
      await expect(results).toContainText('Tinggal satu pemain yang bertahan.');
      await expect(results.getByRole('listitem').nth(1)).toContainText(`${names[0]}`);
      await expect(results.getByRole('listitem').nth(1)).toContainText('menyerah');
    }
    await expect(winner.getByRole('heading', { level: 1 })).toHaveText('Kamu juragannya!');

    // The one who gave up is still in the room, and asks for another match.
    await use(loser, loser.getByRole('button', { name: 'Main lagi' }), hands);
    await expect(loser.getByTestId('lobby').getByRole('listitem')).toHaveCount(2);
    // The other one goes on reading the results, and is ready as soon as they are done.
    await expect(winner.getByTestId('results')).toContainText(`Mau main lagi: ${names[0]}.`);
    await use(winner, winner.getByRole('button', { name: 'Main lagi' }), hands);
    await expect(winner.getByTestId('lobby').getByRole('listitem')).toHaveCount(2);
    const start = pages[0].getByRole('button', { name: 'Mulai main' });
    await expect(start).not.toHaveAttribute('aria-disabled'); // the host may hear a moment later that the other one is ready
    await use(pages[0], start, hands);
    for (const page of pages) {
      const { state } = await settled(page);
      expect(state.players.map(({ out, gaveUp }) => [out, gaveUp])).toEqual([[null, undefined], [null, undefined]]);
    }
  });
}

test('against bots, where the open menu stops the match: one watches, or goes straight to the results', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, 'Ani', { speed: 25 });
  await create(page, 2);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await settled(page);
  await hurry(page, 25);
  const roll = page.locator('[data-move=roll]');
  await expect(roll).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('Escape');
  await giveUp(page).click();
  await expect(question(page)).toContainText('Tanahmu kembali ke bank.');
  await yes(page).click();
  await expect(page.getByTestId('controls')).toContainText('Kamu menyerah. Kamu masih bisa menonton');
  const { state, me } = await settled(page);
  expect(state.players[me]).toMatchObject({ out: 1, gaveUp: true });
  expect(state.tiles.some(({ owner }) => owner === me)).toBe(false);
  // It is not offered twice, and nobody plays on for whoever leaves now.
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeVisible();
  await expect(giveUp(page)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.__juragan.room.value!.phase)).toBe('paused');
  await menu(page).getByRole('button', { name: 'Keluar' }).click();
  await expect(page.getByTestId('leaving')).not.toContainText('Bot');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Langsung ke hasil' }).click();
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('results').getByRole('listitem').nth(2)).toContainText('menyerah');
});

test('after a reload the one who gave up is still in the room and sees the match', async ({ newPlayer }) => {
  test.setTimeout(120_000);
  const pages = [await newPlayer(), await newPlayer()] as const;
  await Promise.all([open(pages[0], 'Ani', { speed: 10 }), open(pages[1], 'Budi', { speed: 10 })]);
  await join(pages[1], await create(pages[0], 1));
  await pages[1].getByRole('button', { name: 'Siap', exact: true }).click();
  await expect(pages[0].getByRole('listitem').filter({ hasText: 'Budi' })).toContainText(/(?<!belum )siap/);
  await pages[0].getByRole('button', { name: 'Mulai main' }).click();
  await Promise.all(pages.map((page) => settled(page)));
  // Whoever of the two is asked first, for the bot may begin.
  await expect.poll(async () => (await Promise.all(pages.map((page) => page.locator('[data-move=roll]').isVisible()))).some(Boolean), { timeout: 60_000 }).toBe(true);
  const loser = (await pages[0].locator('[data-move=roll]').isVisible()) ? pages[0] : pages[1];
  const other = loser === pages[0] ? pages[1] : pages[0];
  await press(loser, { type: 'giveUp' });
  await expect(other.getByRole('log')).toContainText('menyerah.');
  await expect(other.locator('.players li').filter({ hasText: loser === pages[0] ? 'Ani' : 'Budi' })).toContainText('menyerah');
  await loser.reload();
  await ready(loser);
  await expect(loser.getByTestId('controls')).toContainText('Kamu menyerah.', { timeout: 60_000 });
});

test('the button is grey with a reason in every moment when it is not possible, and nothing is sent', async ({ page }) => {
  const auction = find((state, me) => state.step.type === 'auction' && state.step.active.includes(me));
  const trade: PublicState = { ...MINE, step: { type: 'trade', back: 'end', trade: { from: (meIn(MINE) + 1) % 4, to: meIn(MINE), give: { cash: 10, tiles: [], passes: 0 }, get: { cash: 5, tiles: [], passes: 0 } } } };
  const others = find((state, me) => state.turn !== me && state.step.type === 'roll' && solvent(state) === 4);
  let revision = 1000;
  const see = (match: PublicState, more: Parameters<typeof snapshotOf>[1] = {}) => show(page, snapshotOf({ ...match, revision: ++revision }, { seats: people, ...more }));
  await enter(page, snapshotOf(MINE, { seats: people }));
  await page.keyboard.press('Escape');
  await expect(giveUp(page)).not.toHaveAttribute('aria-disabled');
  await expect(menu(page)).not.toContainText('Bisa saat permainan menunggumu');
  await heard(page);
  for (const [match, more] of [[auction, {}], [trade, {}], [others, {}], [MINE, { phase: 'paused' }]] as const) {
    await see(match, more);
    await expect(giveUp(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(giveUp(page)).toHaveAccessibleDescription('Bisa saat permainan menunggumu, kecuali di tengah lelang, tawaran atau jeda.');
    await giveUp(page).click({ force: true });
    await expect(question(page)).toHaveCount(0);
  }
  // The time runs out while one is still thinking about it.
  await see(MINE);
  await giveUp(page).click();
  await expect(yes(page)).not.toHaveAttribute('aria-disabled');
  await see(others);
  await expect(yes(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(question(page)).toContainText('Bisa saat permainan menunggumu');
  await yes(page).click({ force: true });
  expect(await heard(page)).toEqual([]);
  await see(MINE);
  await yes(page).click();
  expect(await heard(page)).toEqual([expect.objectContaining({ t: 'action', revision, move: { type: 'giveUp' } })]);
  await expect(page.locator('dialog')).toHaveCount(0);
  await see(LOST);
  await page.keyboard.press('Escape');
  await expect(menu(page)).toBeVisible();
  await expect(giveUp(page)).toHaveCount(0);
});

for (const [width, height] of [[360, 640], [640, 360]] as const)
  test(`the reason can be read without scrolling at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page, snapshotOf(find((state, me) => state.turn !== me && state.step.type === 'roll'), { seats: people }));
    await page.keyboard.press('Escape');
    const [reason, sheet] = [await menu(page).locator('.ways-out small').boundingBox(), await menu(page).boundingBox()];
    expect(reason!.y + reason!.height).toBeLessThanOrEqual(Math.min(height, sheet!.y + sheet!.height) - 2);
    expect(reason!.height).toBeLessThan(45); // two lines at most
  });

for (const confirmed of [true, false])
  test(`alone against bots it is sent after the match goes on again, ${confirmed ? 'once the server has stopped it' : 'also before the server has said that it stands still'}`, async ({ page }) => {
    await enter(page, snapshotOf(MINE));
    await heard(page);
    await page.keyboard.press('Escape');
    await giveUp(page).click();
    expect(await heard(page)).toEqual([{ t: 'pause' }]);
    if (confirmed) await show(page, snapshotOf(MINE, { phase: 'paused' }));
    await yes(page).click();
    expect(await heard(page)).toEqual([{ t: 'resume' }, expect.objectContaining({ t: 'action', move: { type: 'giveUp' } })]);
  });

test('the question says where the land goes', async ({ page }) => {
  const classic = table((state, me) => own(state, me, 0, 'kupang'), 3);
  const owing = (to: number | null) => (): PublicState => ({ ...MINE, step: { type: 'debt' }, debts: [{ seat: meIn(MINE), to, amount: 900, reason: 'rent' }] });
  const creditor = (meIn(MINE) + 1) % 4;
  const name = SEATS.find(({ id }) => id === MINE.players[creditor]!.id)!.name;
  let revision = 2000;
  await enter(page, snapshotOf(MINE, { seats: people }));
  for (const [match, says] of [
    [MINE, 'Tanahmu kembali ke bank.'],
    [owing(null)(), 'Tanahmu kembali ke bank.'],
    [owing(creditor)(), `Tanah dan sisa uangmu jatuh ke ${name}, karena kamu berutang.`],
    [classic, 'Tanahmu kembali ke bank, lalu dilelang satu per satu.'],
  ] as const) {
    await show(page, snapshotOf({ ...match, revision: ++revision }, { mode: match.mode, seats: people.slice(0, match.players.length) }));
    await page.keyboard.press('Escape');
    await giveUp(page).click();
    await expect(question(page)).toContainText(says);
    await expect(question(page)).toContainText('tetap di ruang ini');
    await question(page).getByRole('button', { name: 'Tidak jadi' }).click();
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
  }
});

test('leaving says that a bot goes on only while that is true, and points to giving up', async ({ page }) => {
  await enter(page, snapshotOf(MINE, { seats: people }));
  const leaving = page.getByTestId('leaving');
  const ask = async () => {
    await page.keyboard.press('Escape');
    await menu(page).getByRole('button', { name: 'Keluar' }).click();
  };
  await ask();
  await expect(leaving).toContainText('Bot akan meneruskan permainanmu');
  await expect(leaving).toContainText('pilih Menyerah');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  await show(page, snapshotOf({ ...LOST, revision: 3000 }, { seats: people }));
  await ask();
  await expect(leaving).toContainText('tidak bisa kembali');
  await expect(leaving).not.toContainText(/Bot|Menyerah/);
});

test('the others read it as it happens, and the results tell it from a bankruptcy', async ({ page }) => {
  await enter(page, snapshotOf(MINE, { seats: people }));
  const seat = (meIn(MINE) + 1) % 4;
  const name = SEATS.find(({ id }) => id === MINE.players[seat]!.id)!.name;
  const cash = MINE.players[seat]!.cash;
  const match: PublicState = { ...MINE, revision: MINE.revision + 1, pot: MINE.pot + cash, players: MINE.players.map((player, i) => (i === seat ? { ...player, cash: 0, passes: [], out: 1, gaveUp: true } : player)), tiles: MINE.tiles.map((tile) => (tile.owner === seat ? { owner: null, level: 0, mortgaged: false } : tile)) };
  await say(page, { t: 'events', match, clock: null, now: 0, events: [{ type: 'bankrupt', seat, to: null, cash, tiles: [], gaveUp: true }] });
  await settled(page, match.revision);
  await expect(page.getByRole('log')).toContainText(`${name} menyerah.`);
  await expect(page.locator('.players li').nth(seat)).toContainText('menyerah');
  let over = ending(1);
  for (let seed = 2; solvent(over.match!) !== 3; seed++) over = ending(seed);
  const [out] = over.match!.players.flatMap((player, i) => (player.out === null ? [] : [i]));
  await show(page, { ...over, match: { ...over.match!, players: over.match!.players.map((player, i) => (i === out ? { ...player, gaveUp: true as const } : player)) } });
  const results = page.getByTestId('results');
  await expect(results.getByText('menyerah', { exact: true })).toHaveCount(1);
  await expect(results.getByText('bangkrut', { exact: true })).toHaveCount(0);
});
