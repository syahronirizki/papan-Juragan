// How everybody stands during the match: the page of a player, the mark on the leader, and the last round.
import { createMatch, netWorth, publicView, rentFor, standings, TILES, worthOf, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { seeded } from '../packages/engine/test/helpers.ts';
import { ending, enter, meIn, moment, SEATS, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { still } from './play';

const richest = (state: PublicState) => state.players.reduce((best, { cash }, seat) => (cash > state.players[best]!.cash ? seat : best), 0);
const first = (state: PublicState) => standings(state)[0]!.seat;
const count = (state: PublicState, seat: number) => state.tiles.filter(({ owner }) => owner === seat).length;
/** Late in a match, when the one with the most cash is not the one who leads. */
const LATE = publicView(moment((state, me) => state.turn !== me && state.step.type === 'roll' && state.round >= 8 && richest(state) !== first(state) && state.players.every(({ out }, seat) => out === null && count(state, seat) > 1) && state.tiles.some(({ level }) => level > 1) && state.tiles.some(({ mortgaged }) => mortgaged)));
const nameOf = (state: PublicState, seat: number) => SEATS.find(({ id }) => id === state.players[seat]!.id)!.name;
const plate = (page: Page, state: PublicState, seat: number) => page.locator('.players li').filter({ hasText: nameOf(state, seat) });

for (const language of ['id', 'en'] as const) {
  const id = language === 'id';
  const cost = (amount: number) => (id ? `Rp${amount.toLocaleString('id')}\u00a0jt` : `Rp${amount.toLocaleString('en')}m`);
  test(`a tap on a player shows net worth, place and tiles (${language})`, async ({ page }) => {
    await page.addInitScript((settings) => localStorage.setItem('settings', settings), JSON.stringify({ language, motion: 'less' }));
    await enter(page, snapshotOf(LATE));
    const sheet = page.getByTestId('player');
    const order = standings(LATE).map(({ seat }) => seat);
    await page.keyboard.press('p');
    // Everybody at one glance.
    for (const seat of order) await expect(sheet.locator('.people label').nth(seat)).toHaveText(`${nameOf(LATE, seat)}${cost(netWorth(LATE, seat))}`);
    await page.keyboard.press('Escape');
    for (const seat of LATE.players.keys()) {
      const name = nameOf(LATE, seat);
      // From the plates, and once inside from one player to the next.
      if (seat === 0) await page.getByRole('button', { name: id ? `Kekayaan ${name}` : `Net worth of ${name}` }).click();
      else await sheet.getByRole('radio', { name }).check();
      await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(id ? `Kekayaan ${name}` : `Net worth of ${name}`);
      const { cash, land, buildings } = worthOf(LATE, seat);
      await expect(sheet.getByTestId('worth')).toHaveText(cost(cash + land + buildings));
      await expect(sheet).toContainText(id ? `Urutan ${order.indexOf(seat) + 1} dari 4` : `Place ${order.indexOf(seat) + 1} of 4`);
      await expect(sheet).toContainText(id ? `uang ${cost(cash)}, tanah ${cost(land)}, bangunan ${cost(buildings)}` : `cash ${cost(cash)}, land ${cost(land)}, buildings ${cost(buildings)}`);
      const rows = sheet.getByRole('listitem');
      await expect(rows).toHaveCount(count(LATE, seat));
      for (const [index, { owner, mortgaged }] of LATE.tiles.entries()) {
        if (owner !== seat) continue;
        const row = rows.filter({ hasText: TILES[index]!.name });
        await expect(row).toContainText(mortgaged ? (id ? 'digadaikan' : 'mortgaged') : cost(rentFor(LATE, index)));
      }
    }
    await sheet.getByRole('button', { name: id ? 'Tutup' : 'Close' }).click();
    await expect(sheet).toBeHidden();
  });
}

test('the key shows how you stand yourself, and a tile in it opens on the board', async ({ page }) => {
  await enter(page, snapshotOf(LATE));
  await page.keyboard.press('p');
  const sheet = page.getByTestId('player');
  const me = meIn(LATE);
  await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(`Kekayaan ${nameOf(LATE, me)}`);
  const tile = LATE.tiles.findIndex(({ owner }) => owner === me);
  await sheet.getByRole('button', { name: TILES[tile]!.name }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId('deed').getByRole('heading', { level: 2 })).toHaveText(TILES[tile]!.name);
  // It moves with the match while it is open.
  await page.keyboard.press('Escape');
  await page.keyboard.press('p');
  const richer = { ...LATE, revision: LATE.revision + 1, players: LATE.players.map((player, seat) => (seat === me ? { ...player, cash: 9000 } : player)) };
  await show(page, snapshotOf(richer));
  await expect(sheet.getByTestId('worth')).toHaveText(`Rp${netWorth(richer, me).toLocaleString('id')}\u00a0jt`);
  await expect(sheet).toContainText('Urutan 1 dari 4');
});

test('AC-6.9 a tap on a player does not reach the board', async ({ page }) => {
  await enter(page, snapshotOf(LATE));
  const start = await still(page);
  for (const seat of LATE.players.keys()) {
    const { x, y, width, height } = (await plate(page, LATE, seat).boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.wheel(0, 300);
    await page.mouse.click(x + width / 2, y + height / 2);
    await page.getByTestId('player').getByRole('button', { name: 'Tutup' }).click();
    await expect(page.getByTestId('player')).toBeHidden();
    expect(await still(page)).toEqual(start);
    await expect(page.getByTestId('deed')).toBeHidden();
  }
});

test('on the last turn the pages say what the results will say', async ({ page }) => {
  const over = ending(3).match!;
  if (over.step.type !== 'over') throw new Error('not over');
  await enter(page, snapshotOf({ ...over, step: { type: 'end' } }));
  await page.keyboard.press('p');
  const sheet = page.getByTestId('player');
  for (const [i, { seat, netWorth }] of over.step.ranking.entries()) {
    await sheet.getByRole('radio', { name: nameOf(over, seat) }).check();
    await expect(sheet).toContainText(over.players[seat]!.out === null ? `Urutan ${i + 1} dari 4` : 'bangkrut');
    await expect(sheet.getByTestId('worth')).toHaveText(`Rp${netWorth.toLocaleString('id')}\u00a0jt`);
  }
});

test('the leader has a mark, by net worth and not by cash', async ({ page }) => {
  const marked = page.locator('.players li').filter({ hasText: 'memimpin' });
  const begin = publicView(createMatch({ mode: 'cepat', players: SEATS.map(({ id }) => id) }, seeded(1)));
  const even = { ...begin, tiles: begin.tiles.map((tile) => ({ ...tile, owner: null })), players: begin.players.map((player) => ({ ...player, cash: 1000 })) };
  await enter(page, snapshotOf(even));
  await expect(page.locator('.players li')).toHaveCount(4);
  await expect(marked).toHaveCount(0); // all have the same
  await show(page, snapshotOf({ ...LATE, revision: even.revision + 1 }));
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText(nameOf(LATE, first(LATE)));
  await expect(plate(page, LATE, richest(LATE))).not.toContainText('memimpin');
  await expect(marked.locator('.leads')).toBeVisible();
  const other = (first(LATE) + 1) % 4;
  await show(page, snapshotOf({ ...LATE, revision: even.revision + 2, players: LATE.players.map((player, seat) => (seat === other ? { ...player, cash: 20_000 } : player)) }));
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText(nameOf(LATE, other));
});

test('the last round is announced', async ({ page }) => {
  const mine = publicView(moment((state, me) => state.turn === me && state.step.type === 'roll' && state.round === state.cap && state.doubles === 0 && !state.players[me]!.jam && !state.players[me]!.flight));
  const cap = mine.cap!;
  const panel = page.getByTestId('controls');
  await enter(page, snapshotOf({ ...mine, round: cap - 1 }));
  await expect(page.locator('.round')).toContainText(`Putaran ${cap - 1} dari ${cap}`);
  await expect(panel).toBeVisible();
  await expect(panel).not.toContainText('Putaran terakhir');
  await show(page, snapshotOf({ ...mine, revision: mine.revision + 1 }));
  await expect(page.locator('.round')).toContainText('Putaran terakhir');
  await expect(panel).toContainText('Putaran terakhir. Setelah ini yang paling kaya menang: uang, harga petak dan bangunan dihitung.');
  // Said once: not again after doubles, and not to whoever only watches.
  await show(page, snapshotOf({ ...mine, revision: mine.revision + 2, doubles: 1 }));
  await expect(panel).toContainText('melempar lagi');
  await expect(panel).not.toContainText('Putaran terakhir');
  await show(page, snapshotOf({ ...mine, revision: mine.revision + 3, turn: (mine.turn + 1) % 4 }));
  await expect(panel).not.toContainText('Putaran terakhir');
  await expect(page.locator('.round')).toContainText('Putaran terakhir');
});
