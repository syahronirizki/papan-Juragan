// What the trading dialog says about the tiles: price, region, and which one completes a region.
import { publicView, REGION_TILES, REGIONS, TILES, tileIndex, type ModeId, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import './debug';
import { enter, meIn, moment, SEATS, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';

const jt = (millions: number) => `Rp${millions.toLocaleString('id')}\u00a0jt`;
const price = (tile: number) => {
  const info = TILES[tile]!;
  return 'price' in info ? info.price : 0;
};
const [jakarta, sulawesi, bali] = [REGION_TILES.jakarta!, REGION_TILES.sulawesi!, REGION_TILES.bali!];
const dock = TILES.findIndex(({ type }) => type === 'transport');

/** My turn, with everything that matters owned by me and by the next player: each has what the other one still needs. */
function trading(mode: ModeId): { state: PublicState; me: number; partner: number; third: number } {
  const state = publicView(moment((state, me) => state.step.type === 'end' && state.turn === me, mode));
  const me = meIn(state);
  const [partner, third] = state.players.flatMap((_, seat) => (seat === me ? [] : [seat]));
  const owners = new Map<number, number>([[jakarta[0]!, me], [jakarta[1]!, me], [jakarta[2]!, partner!], [sulawesi[0]!, me], [sulawesi[1]!, partner!], [sulawesi[2]!, partner!], [bali[0]!, partner!], [dock, partner!], [bali[1]!, third!]]);
  return {
    state: {
      ...state,
      offers: 0,
      tiles: state.tiles.map((tile, index) => ({ ...tile, owner: owners.get(index) ?? null, level: 0, mortgaged: false })),
      players: state.players.map((player) => ({ ...player, cash: 900, passes: [] })),
    },
    me,
    partner: partner!,
    third: third!,
  };
}
const nameOf = ({ players }: PublicState, seat: number) => SEATS.find(({ id }) => id === players[seat]!.id)!.name;
const dialog = (page: Page) => page.getByRole('dialog');
const rows = (page: Page, side: 'give' | 'get') => dialog(page).locator('.side').nth(side === 'give' ? 0 : 1).locator('.pick');
const row = (page: Page, side: 'give' | 'get', tile: number) => rows(page, side).filter({ has: page.locator(`[value="${tile}"]`) });
const order = (page: Page, side: 'give' | 'get') => rows(page, side).locator('input').evaluateAll((all) => all.map((one) => Number((one as HTMLInputElement).value)));
const partnerIs = (page: Page, seat: number) => dialog(page).locator(`[name=partner][value="${seat}"]`).check();

for (const mode of ['klasik', 'normal'] as const)
  test(`every tile says what it is good for, and the one that completes a region comes first (${mode})`, async ({ page }) => {
    const { state, partner, third } = trading(mode);
    await enter(page, snapshotOf(state, { mode }));
    await page.keyboard.press('t');
    await partnerIs(page, partner);
    // What I would get: my last city of Jakarta first, then the rest in the order of the board.
    expect(await order(page, 'get')).toEqual([jakarta[2], dock, sulawesi[1], sulawesi[2], bali[0]].sort((a, b) => Number(b === jakarta[2]) - Number(a === jakarta[2]) || a! - b!));
    for (const tile of [jakarta[2]!, dock, sulawesi[1]!, bali[0]!]) await expect(row(page, 'get', tile)).toContainText(jt(price(tile)));
    await expect(row(page, 'get', jakarta[2]!)).toContainText(`Melengkapi ${REGIONS.jakarta!.name}`);
    await expect(dialog(page).locator('.side').nth(1).getByText('Melengkapi')).toHaveCount(1);
    // One dot for each city of the region, filled for those that I have.
    const dots = async (side: 'give' | 'get', tile: number) => [await row(page, side, tile).locator('.dots i').count(), await row(page, side, tile).locator('.dots [data-has]').count()];
    expect(await dots('get', sulawesi[1]!)).toEqual([3, 1]);
    expect(await dots('get', bali[0]!)).toEqual([2, 0]);
    expect(await dots('get', dock)).toEqual([0, 0]);
    await expect(row(page, 'get', sulawesi[1]!)).toContainText('Sulawesi: kamu punya 1 dari 3'); // for whoever does not see the dots

    // What I would give away: the city that completes a region for the other one is marked as well.
    expect(await order(page, 'give')).toEqual([sulawesi[0], jakarta[0], jakarta[1]]);
    await expect(row(page, 'give', sulawesi[0]!)).toContainText(`Melengkapi ${REGIONS.sulawesi!.name} bagi ${nameOf(state, partner)}`);
    expect(await dots('give', jakarta[0]!)).toEqual([3, 1]);
    // With somebody else it is another matter.
    await partnerIs(page, third);
    expect(await order(page, 'get')).toEqual([bali[1]]);
    expect(await order(page, 'give')).toEqual([sulawesi[0], jakarta[0], jakarta[1]].sort((a, b) => a! - b!));
    await expect(dialog(page).getByText('Melengkapi')).toHaveCount(0);
  });

for (const [mode, times] of [['klasik', 1.6], ['normal', 1.3]] as const)
  test(`a line says what bots usually want for the last city of a region (${mode})`, async ({ page }) => {
    const { state, partner } = trading(mode);
    await enter(page, snapshotOf(state, { mode }));
    await page.keyboard.press('t');
    await partnerIs(page, partner);
    const result = page.getByTestId('trade-result');
    const line = `Untuk ${TILES[jakarta[2]!]!.name}, bot biasanya minta sekitar ${jt(price(jakarta[2]!) * times)}.`;
    await expect(result).not.toContainText('bot');
    await row(page, 'get', bali[0]!).locator('input').check();
    await expect(result).not.toContainText('bot');
    await row(page, 'get', jakarta[2]!).locator('input').check();
    await expect(result).toContainText(line); // before anything is offered for it
    await row(page, 'get', bali[0]!).locator('input').uncheck();
    await page.locator('#give-cash').fill('400');
    await expect(result).toContainText(line);
    await expect(result).toContainText(`Kamu punya seluruh ${REGIONS.jakarta!.name}.`);
    // People want what they want.
    const seats = SEATS.map((seat) => ({ ...seat, bot: false }));
    await show(page, snapshotOf(state, { mode, seats }));
    await expect(result).toContainText(`Kamu punya seluruh ${REGIONS.jakarta!.name}.`);
    await expect(result).not.toContainText('bot');
  });

test('the first time that somebody else has the one city that is missing, a hint points to trading', async ({ page }) => {
  const { state, third } = trading('klasik');
  const without = { ...state, tiles: state.tiles.map((tile, index) => (jakarta.includes(index) ? { ...tile, owner: index === jakarta[0] ? state.turn : third } : tile)) };
  await enter(page, snapshotOf(without, { mode: 'klasik' }));
  const hint = page.getByTestId('hint');
  await expect(page.locator('[data-testid=controls] [data-key=trade]')).toBeVisible();
  await expect(hint).toHaveCount(0);
  // In Klasik a city cannot be traded while its region has a building, so there is nothing to point to either.
  const built = { ...state, revision: state.revision + 1, tiles: state.tiles.map((tile, index) => (index === jakarta[2] ? { ...tile, level: 1 } : tile)) };
  await show(page, snapshotOf(built, { mode: 'klasik' }));
  await page.waitForTimeout(300);
  await expect(hint).toHaveCount(0);
  await show(page, snapshotOf({ ...state, revision: state.revision + 2 }, { mode: 'klasik' }));
  await expect(hint).toContainText('Tukar');
  await hint.getByRole('button').click();
  await expect(hint).toHaveCount(0);
  await show(page, snapshotOf({ ...state, revision: state.revision + 3 }, { mode: 'klasik' }));
  await expect(hint).toHaveCount(0);
});

for (const language of ['id', 'en'] as const)
  test(`the dialog fits every size with the longest lines there are (${language})`, async ({ newPlayer }) => {
    test.setTimeout(90_000);
    const { state, partner } = trading('klasik');
    const page = await newPlayer({ viewport: { width: 360, height: 640 } });
    await page.addInitScript((language) => localStorage.setItem('settings', JSON.stringify({ language })), language);
    await enter(page, snapshotOf(state, { mode: 'klasik' }));
    await page.keyboard.press('t');
    await partnerIs(page, partner);
    await row(page, 'get', jakarta[2]!).locator('input').check();
    await row(page, 'give', sulawesi[0]!).locator('input').check();
    await page.locator('#give-cash').fill('400');
    for (const [width, height] of [[360, 640], [640, 360], [667, 325], [756, 308], [802, 293], [390, 844], [844, 390], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const wrong = await dialog(page).evaluate((box) => {
        const wrong: string[] = [];
        const inside = (name: string, one: Element) => {
          const { left, top, right, bottom } = one.getBoundingClientRect();
          if (left < 0 || top < 0 || right > innerWidth + 0.5 || bottom > innerHeight + 0.5) wrong.push(`${name} leaves the screen: ${[left, top, right, bottom].map(Math.round)}`);
        };
        for (const one of box.querySelectorAll('.result, .buttons button')) inside(one.className, one);
        for (const one of box.querySelectorAll<HTMLElement>('.result, .pick, .pick *, .buttons button')) if (one.scrollWidth > one.clientWidth + 1 && one.clientWidth > 1) wrong.push(`too wide: ${one.textContent}`);
        const result = box.querySelector('.result')!;
        if (result.scrollHeight > result.clientHeight + 1) wrong.push('the result is cut off');
        // At least one whole tile can be seen, and the others are reached by scrolling.
        const sides = box.querySelector('.sides')!;
        const tallest = Math.max(...[...box.querySelectorAll('.pick')].map((one) => one.clientHeight));
        if (sides.clientHeight < tallest) wrong.push(`only ${sides.clientHeight} pixels for tiles of ${tallest}`);
        return wrong;
      });
      expect(wrong, `${width}×${height}`).toEqual([]);
    }
  });
