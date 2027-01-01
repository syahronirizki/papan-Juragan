// The sign above a token that has just stopped: where that is, and what it means.
import { rentFor, TILES, type GameEvent, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { enter, ME, meIn, record, say, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { boxes, settled } from './play';

type Moved = Extract<GameEvent, { type: 'tokenMoved' }>;
const { batches } = record(7, 'normal');
/** Moves of a real match: the state before, and what the server says then. */
const MOVES = batches.flatMap(({ events, match }, i) => {
  const moves = events.filter((event): event is Moved => event.type === 'tokenMoved');
  return i > 0 && moves.length === 1 && moves[0]!.by === 'dice' ? [{ before: batches[i - 1]!.match, events, match, move: moves[0]! }] : [];
});
type Case = (typeof MOVES)[number];
const ownerAt = ({ before, move }: Case) => before.tiles[move.to]?.owner ?? null;
const pays = (one: Case) => one.events.some((event) => event.type === 'paid' && event.reason === 'rent');

/** Everything that is written on a canvas from now on. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const written: string[] = [];
    Object.assign(window, { written });
    const write = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      written.push(text);
      return write.call(this, text, ...rest);
    };
  });
const written = (page: Page) => page.evaluate(() => (window as unknown as { written?: string[] }).written?.splice(0).join(' '));
const money = (n: number) => `Rp${n.toLocaleString('id-ID')}\u00a0jt`;

let revision = 10_000;
/** Shows the board as it was, and then lets the move happen. */
async function play(page: Page, { before, events, match }: Case): Promise<PublicState> {
  await show(page, snapshotOf({ ...before, revision: ++revision }, { mode: 'normal' }));
  await settled(page, revision);
  await written(page);
  await say(page, { t: 'events', events, match: { ...match, revision: ++revision }, clock: null, now: 0 });
  return before;
}
const nameOf = (state: PublicState, seat: number) => ({ s0: 'Roni', s1: 'Bu Sri', s2: 'Ani', s3: 'Budi' })[state.players[seat]!.id];

test('tells for everybody where they have stopped, and what it costs', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 560 });
  await enter(page, snapshotOf(MOVES[0]!.before, { mode: 'normal' }));
  await settled(page);
  await listen(page);
  const mine = (one: Case) => one.before.players[one.move.seat]!.id === ME;
  const cases = {
    'rent for somebody else': MOVES.find((one) => pays(one) && !mine(one) && ownerAt(one) !== meIn(one.before))!,
    'rent for me': MOVES.find((one) => pays(one) && ownerAt(one) === meIn(one.before))!,
    'free land': MOVES.find((one) => mine(one) && 'price' in TILES[one.move.to]! && ownerAt(one) === null)!,
    'a card': MOVES.find(({ move, events }) => TILES[move.to]!.type === 'card' && !events.some(({ type }) => type === 'salaryPaid'))!,
  };
  for (const [name, one] of Object.entries(cases)) {
    const before = await play(page, one);
    const owner = ownerAt(one);
    const info = TILES[one.move.to]!;
    const [a, b] = one.events.flatMap((event) => (event.type === 'diceRolled' ? [event.dice] : []))[0]!;
    const meaning = {
      'rent for somebody else': () => `Milik ${nameOf(before, owner!)}. Sewa ${money(rentFor(before, one.move.to, a + b))}.`,
      'rent for me': () => `Milikmu. Sewa ${money(rentFor(before, one.move.to, a + b))}.`,
      'free land': () => `Belum ada pemilik. Harga ${money('price' in info ? info.price : 0)}.`,
      'a card': () => 'Ambil satu kartu saat berhenti di sini.',
    }[name]!();
    let all = '';
    await expect.poll(async () => (all += ` ${await written(page)}`), name).toContain(`${info.name} ${meaning}`);
  }
});

for (const [width, height] of [[360, 640], [640, 360], [768, 1024], [1366, 768]] as const)
  test(`AC-6.8 the sign does not cover the token at ${width}×${height}`, async ({ newPlayer }) => {
    const page = await newPlayer({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 });
    await enter(page, snapshotOf(MOVES[0]!.before, { mode: 'normal' }));
    await settled(page);
    // One on each side of the board, and the longest sign there is: after the first lap.
    const sides = [0, 1, 2, 3].map((side) => MOVES.find(({ move, before, events }) => Math.floor(move.to / 9) === side && before.players[move.seat]!.lapped === (side ? true : undefined) && !events.some(({ type }) => type === 'cardDrawn' || (side > 0 && type === 'salaryPaid')) && (side > 0 || move.to < move.from))!);
    let looked = 0;
    for (const one of sides) {
      const where = TILES[one.move.to]!.name;
      await play(page, one);
      await expect.poll(async () => (await boxes(page)).length, where).toBe(1);
      await page.waitForTimeout(400); // while it opens it is a little too large for a moment
      const free = await page.evaluate(() => window.__juragan.stage.area);
      const [box] = await boxes(page, one.move.seat);
      if (!box) continue; // it has been up for long enough
      looked++;
      expect(box.bottom, `${where}: above the head`).toBeLessThanOrEqual(box.head.y + 2);
      expect(box.top, `${where}: in sight`).toBeGreaterThanOrEqual(free.top - 2);
      expect(box.left).toBeLessThan(box.foot.x);
      expect(box.right).toBeGreaterThan(box.foot.x);
    }
    expect(looked).toBeGreaterThanOrEqual(3);
  });

test('on a phone the sign gives way when people have a lot to say, and nobody\'s words are covered', async ({ newPlayer }) => {
  const page = await newPlayer({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
  await enter(page, snapshotOf(MOVES[0]!.before, { mode: 'normal' }));
  await settled(page);
  // The longest sign, after the first lap.
  const first = MOVES.find(({ move, before, events }) => move.to < move.from && !before.players[move.seat]!.lapped && !events.some(({ type }) => type === 'cardDrawn'))!;
  await play(page, first);
  await expect.poll(async () => (await boxes(page)).length).toBe(1);
  for (const seat of ['s1', 's2', 's3']) await say(page, { t: 'chat', seat, text: 'Wah, mahal banget sewanya! Boleh tukar Padang sama Medan ga?' });
  await page.waitForTimeout(600); // while they open they are a little too large for a moment
  for (let i = 0; i < 15; i++) {
    const seen = await boxes(page);
    for (const [k, a] of seen.entries())
      for (const b of seen.slice(k + 1)) expect(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1, JSON.stringify(seen)).toBe(true);
    expect(seen.length).toBeGreaterThanOrEqual(3);
    await page.waitForTimeout(100);
  }
});
