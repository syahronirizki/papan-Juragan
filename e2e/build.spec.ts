// The dialog for building, selling and mortgaging, when somebody does several in a row. The test is the server.
import { legalActions, publicView, reduce, REGION_TILES, routeOf, stepsTo, type MatchState, type Move, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { seeded } from '../packages/engine/test/helpers';
import { enter, heard, meIn, moment, say, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { settled, use, type Hands } from './play';

const mine = (state: PublicState, me: number, region: number[]) => region.filter((tile) => state.tiles[tile]!.owner === me);
const kindsOf = (state: PublicState, me: number) => new Set(legalActions(state, me).map(({ type }) => type));
/** Regions where this player owns so many cities, all of them bare. */
const bare = (state: PublicState, me: number, count: number) =>
  Object.values(REGION_TILES).filter((region) => mine(state, me, region).length === count && mine(state, me, region).every((tile) => state.tiles[tile]!.level === 0 && !state.tiles[tile]!.mortgaged));
const ending = (state: PublicState, me: number) => state.turn === me && state.step.type === 'end';
/** From then on one may build as unevenly as one likes, and the page stays on the same city. */
const lapped = (state: PublicState, me: number) => state.players[me]!.lapped === true;
const withCash = (state: MatchState, me: number, cash: number): MatchState => ({ ...state, players: state.players.map((player, seat) => (seat === me ? { ...player, cash } : player)) });

async function begin(page: Page, state: MatchState): Promise<void> {
  await enter(page, snapshotOf(publicView(state)));
  await settled(page);
  await heard(page);
}

/** Waits for the next move of the page, plays it, and tells the page what came of it. */
async function answer(page: Page, state: MatchState): Promise<{ move: Move; state: MatchState }> {
  let move: Move | undefined;
  await expect.poll(async () => (move = (await heard(page)).flatMap((message) => (message.t === 'action' ? [message.move as Move] : []))[0])).toBeDefined();
  const result = reduce(state, { ...move!, seat: meIn(state) }, seeded(1));
  if (!result.ok) throw new Error(`refused: ${move!.type}`);
  await say(page, { t: 'events', events: result.events, match: publicView(result.state), clock: null, now: 0 });
  await settled(page);
  return { move: move!, state: result.state };
}

const confirm = (page: Page) => page.locator('dialog .main');

for (const [hands, width, height] of [['mouse', 1366, 768], ['touch', 360, 800], ['touch', 800, 360], ['keyboard', 1366, 768]] as [Hands, number, number][])
  test.describe(`${hands} ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: hands === 'touch', isMobile: hands === 'touch' });
    test('four buildings in one region take six presses at most', async ({ page }) => {
      let state = moment((s, me) => ending(s, me) && !lapped(s, me) && bare(s, me, 2).length > 0 && kindsOf(s, me).has('build'), 'normal');
      const me = meIn(state);
      state = withCash(state, me, 2000);
      const cities = mine(state, me, bare(state, me, 2).at(-1)!);
      await begin(page, state);
      await page.evaluate(() => {
        let presses = 0;
        for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => presses++, true);
        Object.assign(window, { presses: () => presses });
      });
      if (hands === 'keyboard') await page.keyboard.press('b');
      else await use(page, page.locator('[data-testid=controls] [data-key=build]'), hands);
      const first = page.locator(`dialog [name=tile][value="${cities[0]}"]`);
      if (!(await first.isChecked())) {
        if (hands === 'keyboard') await first.focus(); // as many arrows as there are cities before it, so they are not counted
        else await use(page, first, hands);
        if (hands === 'keyboard') await page.keyboard.press('Space');
      }
      const built: number[] = [];
      for (let i = 0; i < 4; i++) {
        await expect(confirm(page)).not.toHaveAttribute('aria-disabled');
        if (hands === 'keyboard') await page.keyboard.press('Enter');
        else await use(page, confirm(page), hands);
        const done = await answer(page, state);
        state = done.state;
        built.push((done.move as { tile: number }).tile);
      }
      expect(built).toEqual([...cities, ...cities]);
      expect(await page.evaluate(() => (window as unknown as { presses(): number }).presses())).toBeLessThanOrEqual(6);
      await expect(page.locator('dialog')).toHaveCount(1); // there is money for more
    });
  });

test('building goes on with the next of three cities, and with the region that was chosen', async ({ page }) => {
  let state = moment((s, me) => ending(s, me) && bare(s, me, 3).length > 0 && kindsOf(s, me).has('build'), 'tuntas');
  const me = meIn(state);
  state = withCash(state, me, 3000);
  const [first, second, third] = mine(state, me, bare(state, me, 3).at(-1)!);
  await begin(page, state);
  await page.locator('[data-testid=controls] [data-key=build]').click();
  await page.locator(`dialog [name=tile][value="${second}"]`).check({ force: true });
  const built: number[] = [];
  for (let i = 0; i < 4; i++) {
    await confirm(page).click();
    const done = await answer(page, state);
    state = done.state;
    built.push((done.move as { tile: number }).tile);
  }
  expect(built).toEqual([second, first, third, first]);
});

test('the dialog closes when the money for building runs out, and nothing else is in its place', async ({ page }) => {
  let state = moment((s, me) => ending(s, me) && kindsOf(s, me).has('build') && kindsOf(s, me).has('mortgage'), 'normal');
  const me = meIn(state);
  const cheapest = Math.min(...legalActions(withCash(state, me, 5000), me).flatMap((option) => (option.type === 'build' ? [option.tile] : [])));
  // Just enough for the cheapest one.
  let cash = 0;
  while (!legalActions(withCash(state, me, cash), me).some(({ type }) => type === 'build')) cash += 5;
  state = withCash(state, me, cash);
  await begin(page, state);
  await page.locator('[data-testid=controls] [data-key=build]').click();
  await confirm(page).click();
  const done = await answer(page, state);
  expect(done.move).toEqual({ type: 'build', tile: cheapest });
  expect(kindsOf(done.state, me).has('sell')).toBe(true); // this is what the button would have turned into
  await expect(page.locator('dialog')).toHaveCount(0);
});

const levels = (state: PublicState, me: number) => state.tiles.filter(({ owner }) => owner === me).reduce((sum, { level }) => sum + level, 0);

test('the dialog closes after the last sale instead of offering to build it again', async ({ page }) => {
  const state = moment((s, me) => ending(s, me) && levels(s, me) === 1 && kindsOf(s, me).has('build'), 'normal');
  const me = meIn(state);
  await begin(page, state);
  await page.locator('[data-testid=controls] [data-key=build]').click();
  await page.locator('dialog [name=kind][value=sell]').check({ force: true });
  await confirm(page).click();
  const done = await answer(page, state);
  expect(done.move.type).toBe('sell');
  expect(kindsOf(done.state, me).has('build')).toBe(true);
  await expect(page.locator('dialog')).toHaveCount(0);
});

test('while paying a debt it goes on from selling to mortgaging', async ({ page }) => {
  const state = moment((s, me) => s.step.type === 'debt' && s.debts[0]!.seat === me && levels(s, me) === 1 && kindsOf(s, me).has('mortgage'), 'normal');
  const me = meIn(state);
  state.debts[0]!.amount = 9000; // more than one sale brings
  await begin(page, state);
  await page.locator('[data-testid=controls] .main').click();
  await page.locator('dialog [name=kind][value=sell]').check({ force: true });
  await confirm(page).click();
  const done = await answer(page, state);
  expect(done.move.type).toBe('sell');
  expect(kindsOf(done.state, me).has('sell')).toBe(false);
  await expect(confirm(page)).toHaveAttribute('data-move', 'mortgage');
});

test('building from a deed closes the deed, so that the match is there again afterwards', async ({ page }) => {
  let state = moment((s, me) => ending(s, me) && kindsOf(s, me).has('build'), 'normal');
  const me = meIn(state);
  state = withCash(state, me, 2000);
  const tile = legalActions(state, me).flatMap((option) => (option.type === 'build' ? [option.tile] : []))[0]!;
  await begin(page, state);
  const steps = stepsTo(routeOf(state), state.players[me]!.position, tile);
  for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowLeft');
  await page.getByTestId('deed').getByRole('button', { name: 'Bangun' }).click();
  await confirm(page).click();
  expect((await answer(page, state)).move).toEqual({ type: 'build', tile });
  await page.locator('dialog').getByRole('button', { name: 'Kembali' }).click();
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect(page.getByTestId('deed')).toHaveCount(0);
});
