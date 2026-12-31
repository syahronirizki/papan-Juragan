// What can be read without opening anything: on the cards of the players, in the panel while others play, and by pointing at a tile.
import { netWorth, publicView, REGION_TILES, REGIONS, rentFor, routeOf, TILES, tileIndex, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import './debug';
import { enter, meIn, moment, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { onScreen, still } from './play';

const jt = (millions: number) => `Rp${millions.toLocaleString('id')}\u00a0jt`;
const others = publicView(moment((state, me) => state.step.type === 'roll' && state.turn !== me, 'klasik'));
const me = meIn(others);
const name = (seat: number) => ({ s0: 'Roni', s1: 'Bu Sri', s2: 'Ani', s3: 'Budi' })[others.players[seat]!.id]!;
const having = (owners: Record<number, { owner: number; level?: number; mortgaged?: boolean }>, more: Partial<PublicState> = {}): PublicState => ({
  ...others,
  ...more,
  tiles: others.tiles.map((tile, index) => ({ ...tile, owner: null, level: 0, mortgaged: false, ...owners[index] })),
});
const bali = REGION_TILES.bali!;
const jawa = REGION_TILES.jawa!;

test('every card shows how far its player is with each region', async ({ page }) => {
  await enter(page, snapshotOf(having({ ...Object.fromEntries(bali.map((tile) => [tile, { owner: 1 }])), [jawa[0]!]: { owner: 1 }, [jawa[1]!]: { owner: 2 } }), { mode: 'klasik' }));
  const has = (seat: number, what: string) => page.locator('.player').nth(seat).locator(`.regions [data-has=${what}]`).evaluateAll((all) => all.map((one) => one.getAttribute('data-region')));
  await expect(page.locator('.player').first().locator('.regions [data-has]')).toHaveCount(8);
  expect(await has(1, 'all')).toEqual(['bali']);
  expect(await has(1, 'some')).toEqual(['jawa']);
  expect(await has(2, 'some')).toEqual(['jawa']);
  expect(await has(3, 'none')).toHaveLength(8);
  // Said as well, for whoever does not see it.
  await expect(page.locator('.player').nth(1)).toContainText(`Seluruh ${REGIONS.bali!.name}`);
});

for (const [device, width, height, there] of [['computer', 1366, 768, true], ['tablet', 1024, 768, true], ['tablet held upright', 768, 1024, true], ['phone', 390, 844, false], ['phone lying down', 844, 390, false]] as const)
  test(`the cards on a ${device} ${there ? 'tell' : 'leave out'} what a player is worth`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const state = having({ [bali[0]!]: { owner: 0, level: 2 }, [jawa[0]!]: { owner: 1, mortgaged: true } });
    await enter(page, snapshotOf(state, { mode: 'klasik' }));
    for (const seat of [0, 1, 2, 3]) {
      const worth = page.locator('.player').nth(seat).locator('.worth');
      if (there) await expect(worth).toHaveText(`total ${jt(netWorth(state, seat))}`);
      else await expect(worth).toBeHidden();
    }
  });

test('while others play, the panel says what the tile is where they stopped', async ({ page }) => {
  const tile = tileIndex('surabaya');
  const at = (index: number) => others.players.map((player, seat) => (seat === others.turn ? { ...player, position: index } : player));
  const panel = page.getByTestId('controls');
  const city = TILES[tile]!;
  if (city.type !== 'city') throw new Error('not a city');
  await enter(page, snapshotOf(having({}, { players: at(tile) }), { mode: 'klasik' }));
  await expect(panel).toContainText(`Surabaya: ${jt(city.price)}, belum ada pemilik, sewa ${jt(city.rent[0]!)}.`);
  let revision = others.revision;
  const next = (state: PublicState) => show(page, snapshotOf({ ...state, revision: ++revision }, { mode: 'klasik' }));
  const third = [0, 1, 2, 3].find((seat) => seat !== me && seat !== others.turn)!;
  const owned = having({ [tile]: { owner: third, level: 1 } }, { players: at(tile) });
  await next(owned);
  await expect(panel).toContainText(`Surabaya: milik ${name(third)}, sewa ${jt(rentFor(owned, tile))}.`);
  await next(having({ [tile]: { owner: me } }, { players: at(tile) }));
  await expect(panel).toContainText('Surabaya: milikmu, sewa');
  await next(having({ [tile]: { owner: third, mortgaged: true } }, { players: at(tile) }));
  await expect(panel).toContainText(`Surabaya: milik ${name(third)}, digadaikan, jadi tanpa sewa.`);
  // Where nobody pays rent there is nothing to say.
  await next(having({}, { players: at(tileIndex('bandara')) }));
  await expect(panel).not.toContainText('sewa');
});

const hover = async (page: Page, tile: number) => {
  const { x, y } = await onScreen(page, tile);
  await page.mouse.move(x - 2, y);
  await page.mouse.move(x, y);
  return { x, y };
};

test('pointing at a tile with the mouse tells what it is, without a click', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  const [mine, bare] = [tileIndex('kupang'), tileIndex('jayapura')];
  const state = having({ [mine]: { owner: 1, level: 1 } });
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  await page.evaluate(() => window.__juragan.stage.showTable(0));
  await still(page);
  const tip = page.getByTestId('tip');
  await expect(tip).toBeHidden();
  await hover(page, mine);
  await expect(tip).toContainText('Kupang');
  await expect(tip).toContainText(`Pemilik${name(1)}`);
  await expect(tip).toContainText(`Sewa${jt(rentFor(state, mine))}`);
  await expect(page.getByTestId('deed')).toBeHidden();
  await hover(page, bare);
  await expect(tip).toContainText('Jayapura');
  await expect(tip).toContainText(/Harga.*Pemilikbelum ada/);
  // It never leaves the window, wherever the tile is.
  for (const tile of routeOf(having({}))) {
    const { x, y } = await onScreen(page, tile);
    if (await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName !== 'CANVAS', [x, y])) continue;
    await hover(page, tile);
    await expect(tip).toContainText(TILES[tile]!.name);
    const box = (await tip.boundingBox())!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= 1366 && box.y + box.height <= 768, TILES[tile]!.name).toBe(true);
    expect(x < box.x || x > box.x + box.width || y < box.y || y > box.y + box.height, 'beside the pointer').toBe(true);
  }
  // Gone with the pointer, and as soon as another tile may lie under it.
  await hover(page, mine);
  await expect(tip).toBeVisible();
  await page.mouse.move(60, 30);
  await expect(tip).toBeHidden();
  await hover(page, mine);
  await expect(tip).toBeVisible();
  await page.mouse.wheel(0, -300);
  await expect(tip).toBeHidden();
  // A click still opens the deed, which says all of it and more.
  await still(page);
  const { x, y } = await hover(page, mine);
  await expect(tip).toBeVisible();
  await page.mouse.click(x, y);
  await expect(page.getByTestId('deed')).toBeVisible();
  await expect(tip).toBeHidden();
});

test.describe('with a finger', () => {
  test.use({ viewport: { width: 768, height: 1024 }, hasTouch: true, isMobile: true });
  test('a tap opens the deed, and nothing hangs over the board', async ({ page }) => {
    await enter(page, snapshotOf(having({}), { mode: 'klasik' }));
    await page.evaluate(() => window.__juragan.stage.showTable(0));
    await still(page);
    const { x, y } = await onScreen(page, 5);
    await page.touchscreen.tap(x, y);
    await expect(page.getByTestId('deed')).toBeVisible();
    await expect(page.getByTestId('tip')).toBeHidden();
  });
});
