// Every screen, panel and dialog there is, each in a moment that shows a lot of it.
import { legalActions, publicView, type PublicState } from '@juragan/engine';
import type { Snapshot } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import { enter, ending, moment, record, say, SEATS, serve, show, snapshotOf } from './fake.ts';

const can = (state: PublicState, me: number, type: string) => legalActions(state, me).some((option) => option.type === type);
const mine = (state: PublicState, me: number) => state.turn === me;
const MOMENTS: Record<string, PublicState> = Object.fromEntries(
  Object.entries({
    roll: (s: PublicState, me: number) => mine(s, me) && s.step.type === 'roll' && s.round === 1,
    buy: (s: PublicState, me: number) => mine(s, me) && can(s, me, 'buy') && s.round >= 4 && s.tiles.some(({ level }) => level > 1),
    auction: (s: PublicState, me: number) => s.step.type === 'auction' && s.step.bidder !== null && can(s, me, 'bid') && s.round >= 3,
    end: (s: PublicState, me: number) => mine(s, me) && s.step.type === 'end' && can(s, me, 'build') && can(s, me, 'sell') && can(s, me, 'mortgage') && s.round >= 6,
    jam: (s: PublicState, me: number) => mine(s, me) && s.step.type === 'roll' && s.players[me]!.jam > 0 && can(s, me, 'build'),
    debt: (s: PublicState, me: number) => can(s, me, 'settleDebt'),
    flight: (s: PublicState, me: number) => mine(s, me) && can(s, me, 'fly'),
    last: (s: PublicState, me: number) => mine(s, me) && s.step.type === 'roll' && s.round === s.cap && s.doubles === 0 && !s.players[me]!.jam && !s.players[me]!.flight,
    lost: (s: PublicState, me: number) => s.players[me]!.out !== null && s.step.type === 'roll' && s.round >= 9 && s.players.filter(({ out }) => out === null).length > 1,
    others: (s: PublicState, me: number) => !mine(s, me) && s.step.type === 'roll' && s.round >= 9 && s.players.some(({ out }) => out !== null),
  }).map(([name, fits]) => [name, publicView(moment(fits))]),
);
const end = MOMENTS.end!;
const partner = end.players.findIndex(({ id }) => id === 's2');
const me = end.players.findIndex(({ id }) => id === 's0');
const trading: PublicState = {
  ...end,
  turn: partner,
  step: { type: 'trade', back: 'end', trade: { from: partner, to: me, give: { cash: 120, tiles: end.tiles.flatMap(({ owner, level }, tile) => (owner === partner && !level ? [tile] : [])).slice(0, 2), passes: 0 }, get: { cash: 0, tiles: end.tiles.flatMap(({ owner, level }, tile) => (owner === me && !level ? [tile] : [])).slice(0, 1), passes: 0 } } },
};

/** The tile of one's own with the most to do, and how many steps it is from the own token. */
const own = end.tiles.map((_, tile) => legalActions(end, me).filter((option) => 'tile' in option && option.tile === tile).length);
const steps = (own.indexOf(Math.max(...own)) - end.players[me]!.position + own.length) % own.length;

const clock = (kind: 'turn' | 'auction' = 'turn', left = 31_000) => ({ clock: { kind, at: left }, now: 0 });
const people = SEATS.map((seat, i) => ({ ...seat, bot: i === 1 }));
const playing = (name: string) => snapshotOf(MOMENTS[name]!, { ...clock(), seats: people });
/** The page hears three rounds of a match, as they happened. */
export async function tell(page: Page, { seed = 3, from = 40, count = 60 } = {}): Promise<void> {
  const { batches } = record(seed);
  await show(page, snapshotOf(batches[from - 1]!.match, { ...clock(), seats: people }));
  for (const { events, match } of batches.slice(from, from + count)) await say(page, { t: 'events', events, match, ...clock() });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // straight to the end of it
}

type Shot = { snapshot?: Snapshot; then?: (page: Page) => Promise<unknown> };
const key = (name: string) => (page: Page) => page.keyboard.press(name);
export const SHOTS: Record<string, Shot> = {
  menu: {},
  /** Closed by accident, and opened again without the link. */
  seated: {
    then: async (page) => {
      await page.evaluate(() => {
        localStorage.setItem('room', 'WWWWW'); // the widest there is
        localStorage.setItem('token:WWWWW', '0'.repeat(32));
        localStorage.setItem('seated', String(Date.now()));
      });
      await page.reload();
      await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
      await page.getByRole('main').waitFor();
    },
  },
  join: { then: (page) => page.locator('.second').first().click() },
  settings: { then: (page) => page.locator('.pages button').nth(0).click() },
  controls: { then: (page) => page.locator('.pages button').nth(1).click() },
  help: { then: (page) => page.locator('.pages button').nth(2).click() },
  lobby: {
    snapshot: snapshotOf(null, { phase: 'lobby', seats: people.map((seat, i) => ({ ...seat, ready: i !== 3 })) }),
    then: (page) => say(page, { t: 'plazaState', tokens: [], crates: [], coins: null, purses: [{ seat: 's0', coins: 12 }, { seat: 's3', coins: 4 }] }),
  },
  /** Room for one more, and both kinds of bot. */
  bots: { snapshot: snapshotOf(null, { phase: 'lobby', seats: SEATS.slice(0, 3).map((seat, i) => ({ ...seat, sharp: i === 2 })) }) },
  /** The longest text there is under the choice of modes. */
  klasik: { snapshot: snapshotOf(null, { phase: 'lobby', mode: 'klasik', seats: people }) },
  rules: {
    snapshot: snapshotOf(publicView(moment(({ step }) => step.type === 'roll', 'klasik')), { ...clock(), mode: 'klasik', seats: people }),
    then: (page) => page.keyboard.press('Escape').then(() => page.locator('.pages button').nth(2).click()),
  },
  plaza: {
    snapshot: snapshotOf(null, { phase: 'lobby', seats: SEATS.map((seat) => ({ ...seat, bot: false })) }),
    then: async (page) => {
      await page.getByRole('button', { name: /alun-alun|Plaza/ }).click();
      await page.locator('.jump').waitFor({ state: 'attached' });
      const [first, second] = [{ x: -3.2, y: 0, z: 6, turn: 2.6 }, { x: 0.8, y: 0, z: 7, turn: 1.4 }];
      await say(page, { t: 'plazaState', tokens: [{ seat: 's2', at: first }, { seat: 's3', at: second }, { seat: 's1', at: { x: 5, y: 1, z: 7, turn: 1.6 } }], crates: [], coins: [0, 1, 2, 3, 4], purses: [{ seat: 's0', coins: 3 }] });
    },
  },
  roll: { snapshot: playing('roll') },
  buy: { snapshot: playing('buy') },
  auction: { snapshot: { ...playing('auction'), ...clock('auction', 6000) } },
  end: { snapshot: playing('end') },
  jam: { snapshot: playing('jam') },
  debt: { snapshot: playing('debt') },
  flight: { snapshot: playing('flight') },
  others: { snapshot: playing('others') },
  last: { snapshot: playing('last') },
  /** Bankrupt, with only bots left who play. */
  lost: { snapshot: { ...playing('lost'), seats: SEATS } },
  emotes: {
    snapshot: playing('roll'),
    then: async (page) => {
      await say(page, { t: 'emote', seat: 's1', emote: 'makasih' });
      await say(page, { t: 'emote', seat: 's0', emote: 'mantap' });
      await page.keyboard.press('e');
    },
  },
  offer: { snapshot: snapshotOf(trading, { ...clock(), seats: people }) },
  deed: { snapshot: playing('buy'), then: key('ArrowLeft') },
  own: {
    snapshot: playing('end'),
    then: async (page) => {
      for (let i = 0; i < steps; i++) await page.keyboard.press('ArrowLeft');
    },
  },
  build: { snapshot: playing('end'), then: key('b') },
  fly: { snapshot: playing('flight'), then: key(' ') },
  trade: {
    snapshot: playing('end'),
    then: async (page) => {
      await page.keyboard.press('t');
      await page.locator('[name=give-tiles]').first().check();
      await page.locator('[name=get-tiles]').first().check();
    },
  },
  pause: { snapshot: playing('end'), then: key('Escape') },
  paused: { snapshot: snapshotOf(end, { phase: 'paused', seats: people, clock: { kind: 'pause', at: 170_000 } }) },
  history: {
    snapshot: playing('others'),
    then: async (page) => {
      await tell(page);
      await page.locator('.round').click();
    },
  },
  // Nobody owns more tiles than whoever leads here.
  player: { snapshot: playing('last'), then: (page) => page.locator('.players li').filter({ has: page.locator('.leads') }).getByRole('button').click() },
  results: { snapshot: ending(3) },
};

/** Goes there. `photo` waits until the camera stands still. */
export async function visit(page: Page, name: string, { language = 'id', photo = false } = {}): Promise<void> {
  const { snapshot, then } = SHOTS[name]!;
  await page.addInitScript((settings) => localStorage.setItem('settings', settings), JSON.stringify({ language, motion: photo ? 'auto' : 'less' }));
  if (snapshot) await enter(page, snapshot, { query: 'quality=rendah' });
  else {
    await serve(page);
    await page.goto('/?quality=rendah');
    await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
  }
  if (snapshot?.phase === 'results') await show(page, snapshot);
  await page.getByRole('main').waitFor();
  if (photo) await page.waitForTimeout(600);
  await then?.(page);
  if (photo) await page.waitForTimeout(1100);
}
