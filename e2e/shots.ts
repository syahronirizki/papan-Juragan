// Every screen, panel and dialog there is, each in a moment that shows a lot of it.
import { legalActions, publicView, record as keep, routeOf, stepsTo, tileIndex, type GameEvent, type PublicState } from '@juragan/engine';
import type { Snapshot } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import { enter, ending, heard, moment, own as put, record, say, SEATS, serve, show, snapshotOf, table } from './fake.ts';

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
    loan: (s: PublicState, me: number) => can(s, me, 'borrow') && can(s, me, 'sell') && can(s, me, 'mortgage'),
    /** Nothing left to sell. */
    saved: (s: PublicState, me: number) => can(s, me, 'borrow') && !can(s, me, 'sell') && !can(s, me, 'mortgage'),
    /** A building, land, a trade and the loan: the most buttons there are. */
    owing: (s: PublicState, me: number) => mine(s, me) && s.step.type === 'end' && can(s, me, 'repay') && can(s, me, 'sell') && s.players.filter(({ loan }) => loan).length > 1,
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
const steps = stepsTo(routeOf(end), end.players[me]!.position, own.indexOf(Math.max(...own)));

/** Asks for something in the menu that cannot be taken back. */
const ask = (what: RegExp) => async (page: Page) => {
  await page.keyboard.press('Escape');
  await page.getByTestId('pause').getByRole('button', { name: what }).click();
};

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

// Klasik, with what only it has. Everybody has land and houses, and the bank is running out of them.
const TOWN = ['semarang', 'yogyakarta', 'surabaya', 'bogor', 'tangerang', 'jakarta', 'ubud'];
const klasik = (match: PublicState) => snapshotOf(match, { ...clock(), mode: 'klasik', seats: people });
const houses = table((s, me) => {
  put(s, me, 3, 'ambon', 'sorong', 'jayapura');
  put(s, me, 0, 'padang', 'palembang');
  put(s, (me + 1) % 4, 2, 'bogor', 'tangerang', 'jakarta');
  put(s, (me + 2) % 4, 1, 'semarang', 'yogyakarta', 'surabaya');
}, 4);
const falling = table((s, me) => {
  put(s, me, 5, 'ambon', 'sorong', 'jayapura');
  put(s, (me + 1) % 4, 4, ...TOWN);
  put(s, (me + 1) % 4, 2, 'denpasar');
}, 4);
const fees = table((s, me) => {
  put(s, me, 0, 'kupang', 'padang', 'palembang');
  put(s, (me + 1) % 4, 0, 'labuan-bajo', 'medan', 'manado', 'balikpapan');
  for (const id of ['kupang', 'medan', 'manado']) s.tiles[tileIndex(id)]!.mortgaged = true;
}, 4);
/** Everybody has something, and the token stands on this tile. */
const at = (id: string, change: Parameters<typeof table>[0] = () => undefined) =>
  table((s, me) => {
    put(s, me, 3, 'ambon', 'sorong', 'jayapura');
    put(s, me, 0, 'padang', 'pltb-sidrap');
    s.tiles[tileIndex('padang')]!.mortgaged = true;
    put(s, (me + 1) % 4, 2, 'bogor', 'tangerang', 'jakarta');
    s.players[me]!.position = tileIndex(id);
    change(s, me);
  }, 4);
const income = at('pajak-penghasilan', (s) => (s.step = { type: 'tax', tile: tileIndex('pajak-penghasilan') }));
const power = at('waduk-jatiluhur', (s) => (s.step = { type: 'buy', tile: tileIndex('waduk-jatiluhur') }));
const thrown: PublicState = {
  ...table(() => undefined, 4),
  opening: [[4, 5], [6, 3], [2, 1], [3, 6]].map((dice, seat) => ({ seat, dice: dice as [number, number] })).reduce<NonNullable<PublicState['opening']>>(([round], one) => [[...round!, one]], [[]]).concat([[{ seat: 0, dice: [5, 5] }, { seat: 1, dice: [2, 5] }, { seat: 3, dice: [1, 3] }]]),
};
/** Opens the deed of this tile with the keyboard. */
const deed = (match: PublicState, id: string) => async (page: Page) => {
  const from = match.players.find((player) => player.id === 's0')!.position;
  for (let i = 0; i < stepsTo(routeOf(match), from, tileIndex(id)); i++) await page.keyboard.press('ArrowLeft');
};
const long = record(2, 'klasik', 4);
const paid = long.batches.slice(0, 200);
const payments = paid.reduce<GameEvent[]>((sum, { events }, i) => keep(sum, events, paid[i - 1]?.match ?? long.start), []);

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
  loan: { snapshot: playing('loan') },
  saved: { snapshot: playing('saved') },
  owing: { snapshot: playing('owing') },
  flight: { snapshot: playing('flight') },
  others: { snapshot: playing('others') },
  last: { snapshot: playing('last') },
  /** Bankrupt, with only bots left who play. */
  lost: { snapshot: { ...playing('lost'), seats: SEATS } },
  emotes: {
    snapshot: playing('roll'),
    then: async (page) => {
      await say(page, { t: 'emote', seat: 's1', emote: 'makasih' });
      await say(page, { t: 'chat', seat: 's0', text: 'Sebentar, aku hitung dulu uangku. Jangan beli Padang ya kak!' });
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
  /** The clock is on somebody else, so one cannot give up now. */
  waiting: { snapshot: playing('others'), then: key('Escape') },
  leaving: { snapshot: playing('end'), then: ask(/Keluar|Leave/) },
  /** The longest of the questions: everything goes to somebody else. */
  givingUp: { snapshot: playing('debt'), then: ask(/Menyerah|Give up/) },
  paused: { snapshot: snapshotOf(end, { phase: 'paused', seats: people, clock: { kind: 'pause', at: 170_000 } }) },
  history: {
    snapshot: playing('others'),
    then: async (page) => {
      await tell(page);
      await page.locator('.round').click();
    },
  },
  /** The longest deed there is: a rent for a hotel, three reasons and what is left in the bank. */
  hotel: { snapshot: klasik(falling), then: deed(falling, 'sorong') },
  reasons: { snapshot: klasik(houses), then: deed(houses, 'padang') },
  houses: { snapshot: klasik(houses), then: key('b') },
  falling: { snapshot: klasik(falling), then: key('b') },
  fees: {
    snapshot: klasik(fees),
    then: async (page) => {
      await page.keyboard.press('t');
      await page.locator('[name=give-tiles]').first().check();
      await page.locator('.pick', { hasText: 'Medan' }).locator('input').check();
    },
  },
  tax: { snapshot: klasik(income) },
  power: { snapshot: klasik(power) },
  utility: { snapshot: klasik(power), then: deed(power, 'pltb-sidrap') },
  opening: { snapshot: klasik(thrown) },
  payments: {
    snapshot: { ...klasik(paid.at(-1)!.match), payments },
    then: async (page) => {
      await page.locator('.round').click();
      await page.locator('[name=list]').nth(1).check({ force: true });
    },
  },
  // Nobody owns more tiles than whoever leads here.
  player: { snapshot: playing('last'), then: (page) => page.locator('.players li').filter({ has: page.locator('.leads') }).getByRole('button').click() },
  results: { snapshot: ending(3) },
  /** All the others have read them already, and have the longest names there are. */
  eager: {
    snapshot: ending(3),
    then: (page) => show(page, snapshotOf(null, { phase: 'lobby', seats: SEATS.map((seat, i) => ({ ...seat, name: ['Roni', 'Maharani Kusuma.', 'Bambang Wicaksan', 'Gunawan Widodo M'][i]!, bot: false, ready: i > 0 })) })),
  },
  /** Somebody else has bid first. */
  outbid: {
    snapshot: playing('auction'),
    then: async (page) => {
      await heard(page);
      await page.locator('[data-move=bid]').click();
      const [sent] = await heard(page);
      if (sent?.t === 'action') await say(page, { t: 'error', code: 'stale', id: sent.id });
    },
  },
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
