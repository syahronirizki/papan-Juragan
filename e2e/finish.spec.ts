// Whoever went bankrupt against bots does not have to watch them to the end.
import { chooseMove, publicView, TILES, type Move, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import './debug';
import { ending, enter, heard, meIn, moment, SEATS, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { create, hurry, offered, open, press, settled } from './play';

const lost = publicView(moment((state, me) => state.players[me]!.out !== null && state.step.type === 'roll' && state.players.filter(({ out }) => out === null).length > 1, 'klasik'));
const button = (page: Page) => page.getByRole('button', { name: 'Langsung ke hasil' });

test('once only bots are left, one button asks for the results', async ({ page }) => {
  await enter(page, snapshotOf(lost, { mode: 'klasik' }));
  await expect(page.getByTestId('controls')).toContainText('Kamu bangkrut.');
  await expect(button(page)).toBeVisible();
  await heard(page);
  // Not by the key for the next step, which a player may press just when they go bankrupt: nobody can take it back.
  await page.keyboard.press('Space');
  await page.keyboard.press('Enter');
  expect(await heard(page)).toEqual([]);
  await button(page).click();
  expect(await heard(page)).toEqual([{ t: 'finish' }]);
  await show(page, { ...ending(3, 'klasik'), mode: 'klasik' });
  await expect(page.getByTestId('results')).toBeVisible();
});

test('the button is only there for the host, and only when nobody is left who plays', async ({ page }) => {
  let revision = lost.revision;
  const see = (match: PublicState, more: Parameters<typeof snapshotOf>[1] = {}) => show(page, snapshotOf({ ...match, revision: ++revision }, { mode: 'klasik', ...more }));
  await enter(page, snapshotOf(lost, { mode: 'klasik' }));
  await expect(button(page)).toBeVisible();
  const others = SEATS.filter((_, i) => lost.players.some(({ id, out }) => id === SEATS[i]!.id && out === null));
  // A person among them, there or with a bot standing in until they come back.
  for (const standIn of [false, true]) {
    await see(lost, { seats: SEATS.map((seat) => (seat === others[0] ? { ...seat, bot: false, connected: !standIn, standIn } : seat)) });
    await expect(button(page)).toHaveCount(0);
  }
  await see(lost);
  await expect(button(page)).toBeVisible();
  // Another person who is out as well, and is the host.
  const gone = SEATS.find(({ id }) => id !== 's0' && !others.some((other) => other.id === id));
  const both = gone ? lost : { ...lost, players: lost.players.map((player) => (player.id === others[1]!.id ? { ...player, out: 2 } : player)) };
  const second = gone?.id ?? others[1]!.id;
  const seats = SEATS.map((seat) => (seat.id === second ? { ...seat, bot: false } : seat));
  await see(both, { seats, host: second });
  await expect(button(page)).toHaveCount(0);
  await see(both, { seats });
  await expect(button(page)).toBeVisible();
  await page.keyboard.press('Escape'); // alone, only an open menu keeps the match standing still
  await see(lost, { phase: 'paused' });
  await expect(button(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(button(page)).toBeVisible();
  await see({ ...lost, players: lost.players.map((player, seat) => (seat === meIn(lost) ? { ...player, out: null } : player)) });
  await expect(button(page)).toHaveCount(0);
});

test('against the real server: a player who gives everything away sees the results at once', async ({ page }) => {
  test.setTimeout(420_000);
  await open(page, 'Ani', { speed: 25 });
  await create(page, 3);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await settled(page);
  await hurry(page, 25);
  /** The quickest way to lose: all the land and nearly all the money for the cheapest tile there is. */
  const squander = (state: PublicState, me: number): Move => {
    const trading = offered(state, me, 'offerTrade');
    const mine = trading?.type === 'offerTrade' ? trading : null;
    const rich = mine?.partners.find(({ tiles, cash }) => tiles.length > 0 || cash > 0);
    if (mine && rich && mine.have.cash > 60) {
      const cheap = [...rich.tiles].sort((a, b) => (TILES[a] as { price: number }).price - (TILES[b] as { price: number }).price)[0];
      if (cheap !== undefined) return { type: 'offerTrade', to: rich.seat, give: { cash: mine.have.cash - 10, tiles: mine.have.tiles, passes: 0 }, get: { cash: 0, tiles: [cheap], passes: 0 } };
    }
    for (const type of ['decline', 'pass', 'skipFlight', 'rejectTrade', 'settleDebt'] as const) if (offered(state, me, type)) return { type };
    return chooseMove(state, me, 'careful', (limit) => Math.floor(Math.random() * limit));
  };
  let { state, me } = await settled(page);
  while (state.players[me]!.out === null) {
    expect(state.step.type).not.toBe('over');
    const mine = offered(state, me, 'cancelTrade') ? undefined : squander(state, me);
    const waits = !mine || !offered(state, me, mine.type);
    if (!waits) await press(page, mine);
    ({ state } = await settled(page, state.revision + 1));
  }
  await button(page).click();
  const from = Date.now();
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 10_000 });
  test.info().annotations.push({ type: 'measured', description: `bankrupt in round ${state.round} of ${state.cap}; the results were there after ${Date.now() - from} ms` });
  const over = await page.evaluate(() => window.__juragan.room.value!);
  expect(over.phase).toBe('results');
  expect(over.match!.step.type).toBe('over');
  expect(over.highlights).not.toBeNull();
});
