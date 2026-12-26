// The camera goes to whoever plays and stays with them, unless the player at this screen wants something else.
import { publicView, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import './debug';
import { enter, meIn, moment, say, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { covered, settled, still } from './play';

const start = publicView(moment((state, me) => state.step.type === 'roll' && state.turn === me && state.round === 2));
const me = meIn(start);
const others = [1, 2, 3].map((step) => (me + step) % 4);
let revision = start.revision;
const turnOf = (seat: number, more: Partial<PublicState> = {}): PublicState => ({ ...start, revision: ++revision, turn: seat, step: { type: 'roll' }, doubles: 0, ...more });

/** The turn of this player begins. */
async function begin(page: Page, seat: number): Promise<PublicState> {
  const match = turnOf(seat);
  await say(page, { t: 'events', events: [{ type: 'turnStarted', seat, round: match.round }], match, clock: null, now: 0 });
  await settled(page, match.revision);
  return match;
}

/** They throw the dice and walk. */
async function walk(page: Page, before: PublicState, steps: number): Promise<PublicState> {
  const seat = before.turn;
  const from = before.players[seat]!.position;
  const to = (from + steps) % 36;
  const match = { ...before, revision: ++revision, step: { type: 'end' as const }, players: before.players.map((player, i) => (i === seat ? { ...player, position: to } : player)) };
  await say(page, {
    t: 'events',
    events: [
      { type: 'diceRolled', seat, dice: [steps - 2, 2] },
      { type: 'tokenMoved', seat, from, to, steps, by: 'dice' },
    ],
    match,
    clock: null,
    now: 0,
  });
  await settled(page, match.revision);
  return match;
}

/** How far what the camera looks at is from this token, and how far the camera is from that. */
const seen = (page: Page, seat: number) =>
  page.evaluate((seat) => {
    const { stage, table } = window.__juragan;
    const { x, z } = table.world!.group.getObjectByName(`token-${seat}`)!.position;
    return { beside: Math.hypot(stage.rig.target.x - x * 0.8, stage.rig.target.z - z * 0.8), distance: stage.rig.distance, whole: stage.atTable };
  }, seat);

test('the camera goes to every player when their turn starts, and with them where they go', async ({ page }) => {
  test.setTimeout(60_000);
  await enter(page, snapshotOf(start));
  await still(page);
  const own = await seen(page, me);
  expect(own.beside).toBeLessThan(0.1);
  for (const seat of others) {
    const match = await begin(page, seat);
    await still(page);
    const there = await seen(page, seat);
    expect(there.beside, `seat ${seat}`).toBeLessThan(0.1);
    expect(there.whole).toBe(false);
    // A little farther away than for the own token.
    expect(there.distance).toBeGreaterThan(own.distance * 1.15);
    expect(there.distance).toBeLessThan(own.distance * 1.6);
    await walk(page, match, 7);
    await still(page);
    expect((await seen(page, seat)).beside, `seat ${seat} after the walk`).toBeLessThan(0.1);
  }
  await begin(page, me);
  await still(page);
  expect(await seen(page, me)).toMatchObject({ whole: false, distance: own.distance });
});

test('whoever joins or comes back while somebody else plays sees that player at once', async ({ page }) => {
  await enter(page, snapshotOf(turnOf(others[1]!)));
  await still(page);
  expect((await seen(page, others[1]!)).beside).toBeLessThan(0.1);
});

for (const how of ['a drag', 'the button for the whole board'])
  test(`after ${how} the camera stays with the player at this screen until their own turn`, async ({ page }) => {
    await enter(page, snapshotOf(start));
    const first = await begin(page, others[0]!);
    await still(page);
    if (how === 'a drag') {
      await page.mouse.move(640, 300);
      await page.mouse.down();
      await page.mouse.move(700, 330, { steps: 4 });
      await page.mouse.up();
    } else await page.locator('[data-key=map]').click();
    const chosen = await still(page);
    await walk(page, first, 6);
    expect(await still(page)).toEqual(chosen);
    await begin(page, others[1]!);
    expect(await still(page)).toEqual(chosen);
    await begin(page, me);
    await still(page);
    expect((await seen(page, me)).beside).toBeLessThan(0.1);
    // And from there on it goes with everybody again.
    await begin(page, others[0]!);
    await still(page);
    expect((await seen(page, others[0]!)).beside).toBeLessThan(0.1);
  });

test('the same button brings the camera back to whoever plays, and then it follows again', async ({ page }) => {
  await enter(page, snapshotOf(start));
  await begin(page, others[0]!);
  await page.locator('[data-key=map]').click();
  await still(page);
  await page.locator('[data-key=map]').click();
  await still(page);
  expect((await seen(page, others[0]!)).beside).toBeLessThan(0.1);
  await begin(page, others[1]!);
  await still(page);
  expect((await seen(page, others[1]!)).beside).toBeLessThan(0.1);
});

test('the setting "Ikuti semua pemain" turns it off at once, and is kept', async ({ page }) => {
  await enter(page, snapshotOf(start));
  const match = await begin(page, others[0]!);
  await still(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Pengaturan' }).click();
  const box = page.getByLabel('Ikuti semua pemain');
  await expect(box).toBeChecked();
  await box.uncheck();
  await still(page);
  expect((await seen(page, others[0]!)).whole).toBe(true);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await walk(page, match, 5);
  await begin(page, others[1]!);
  await still(page);
  expect((await seen(page, others[1]!)).whole).toBe(true);
  await begin(page, me);
  await still(page);
  expect((await seen(page, me)).beside).toBeLessThan(0.1); // the own turn as ever
  await page.reload();
  await enter(page, snapshotOf(turnOf(others[2]!)));
  await still(page);
  expect((await seen(page, others[2]!)).whole).toBe(true);
});

test('with less motion the whole board stays in view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page, snapshotOf(start));
  const before = await still(page);
  await walk(page, await begin(page, others[0]!), 8);
  expect(await still(page)).toEqual(before);
  expect((await seen(page, others[0]!)).whole).toBe(true);
});

test('turning the phone keeps whoever plays in view', async ({ newPlayer }) => {
  const page = await newPlayer({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const seat = others[0]!;
  await enter(page, snapshotOf(turnOf(seat)));
  for (const [width, height] of [[780, 390], [390, 780]] as const) {
    await page.setViewportSize({ width, height });
    await still(page);
    expect(await covered(page, seat), `${width} wide`).toEqual([]);
  }
});

for (const [width, height] of [[360, 640], [640, 360], [360, 800], [800, 360], [768, 1024], [1024, 768], [1366, 768]] as const)
  test(`no panel covers the token of somebody else who plays at ${width}×${height}`, async ({ newPlayer }) => {
    test.setTimeout(60_000);
    const page = await newPlayer({ viewport: { width, height }, hasTouch: width < 1100, isMobile: width < 1100 });
    const seat = others[0]!;
    await enter(page, snapshotOf(turnOf(seat)));
    for (const tile of [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 35]) {
      const match = turnOf(seat, { players: start.players.map((player, i) => (i === seat ? { ...player, position: tile } : player)) });
      await show(page, snapshotOf(match));
      await settled(page, match.revision);
      await still(page);
      expect(await covered(page, seat), `on tile ${tile}`).toEqual([]);
      expect((await seen(page, seat)).beside, `on tile ${tile}`).toBeLessThan(0.1);
    }
  });
