// AC-11.2: every action a player can take and every kind of tile, through the page. The test is the server.
import { CARDS, legalActions, mayGiveUp, publicView, reduce, TILES, UTILITIES, type ModeId, type Move, type PublicState } from '@juragan/engine';
import type { ServerMessage } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import { seeded } from '../packages/engine/test/helpers';
import { enter, heard, meIn, moment, record, say, SEATS, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { board, expected, hurry, press, settled } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

/** The moves of this kind that are possible now. */
const plain = (type: Move['type']) => (state: PublicState, me: number): Move[] => legalActions(state, me).filter((option) => option.type === type) as Move[];
const trade = (state: PublicState, me: number): Move[] => {
  const option = legalActions(state, me).find(({ type }) => type === 'offerTrade');
  if (option?.type !== 'offerTrade') return [];
  const [partner] = option.partners.filter(({ tiles }) => tiles.length > 1).slice(-1);
  if (!partner || option.have.tiles.length < 2 || option.have.cash < 50) return [];
  return [{ type: 'offerTrade', to: partner.seat, give: { cash: 50, tiles: option.have.tiles.slice(0, 2), passes: 0 }, get: { cash: 0, tiles: partner.tiles.slice(-1), passes: 0 } }];
};
const bid = (state: PublicState, me: number): Move[] => {
  const option = legalActions(state, me).find(({ type }) => type === 'bid');
  return option?.type === 'bid' && option.max >= option.min + 25 ? [{ type: 'bid', amount: option.min + 25 }] : [];
};

const MOVES: Record<Move['type'], (state: PublicState, me: number) => Move[]> = {
  roll: plain('roll'),
  payJam: plain('payJam'),
  usePass: plain('usePass'),
  fly: plain('fly'),
  buy: plain('buy'),
  decline: plain('decline'),
  bid,
  pass: plain('pass'),
  bookFlight: plain('bookFlight'),
  skipFlight: plain('skipFlight'),
  freeBuild: plain('freeBuild'),
  build: plain('build'),
  sell: plain('sell'),
  mortgage: plain('mortgage'),
  redeem: plain('redeem'),
  taxFixed: plain('taxFixed'),
  taxShare: plain('taxShare'),
  offerTrade: trade,
  acceptTrade: plain('acceptTrade'),
  rejectTrade: plain('rejectTrade'),
  cancelTrade: plain('cancelTrade'),
  settleDebt: (state, me) => (plain('mortgage')(state, me).length > 0 ? plain('settleDebt')(state, me) : []), // with nothing to sell, borrowing takes its place
  borrow: plain('borrow'),
  repay: plain('repay'),
  endTurn: plain('endTurn'),
  // With something to take away.
  giveUp: (state, me) => (mayGiveUp(state, me) && state.tiles.some(({ owner, level }) => owner === me && level > 0) ? [{ type: 'giveUp' }] : []),
};

/** What the page asked the server for. */
const asked = async (page: Page) => (await heard(page)).flatMap((message) => (message.t === 'action' ? [message] : []));

for (const [type, possible] of Object.entries(MOVES))
  test(`AC-11.2 the action ${type}`, async ({ page }) => {
    const mode = type.startsWith('tax') ? 'klasik' : 'normal'; // the only one with a choice at a tax
    const state = moment((state, me) => possible(state, me).length > 0, mode);
    const me = meIn(state);
    const move = possible(state, me).at(-1)!; // not what is chosen already
    const seats = SEATS.map((seat, i) => ({ ...seat, bot: i > 1 })); // with another person, or the menu would stop the match
    await enter(page, snapshotOf(publicView(state), { mode, seats }));
    await hurry(page, 10);
    await settled(page);
    await press(page, move);
    const [action, ...more] = await asked(page);
    expect(more).toEqual([]);
    expect(action).toMatchObject({ move, revision: state.revision });
    const result = reduce(state, { ...move, seat: me }, seeded(7));
    if (!result.ok) throw new Error('refused');
    const match = publicView(result.state);
    await say(page, { t: 'events', events: result.events, match, clock: null, now: 0 });
    await settled(page, match.revision);
    expect(await board(page)).toEqual(expected(match));
  });

const cost = (n: number) => `Rp${n.toLocaleString('id-ID')} jt`;
type Batch = ReturnType<typeof record>['batches'][number];
const amount = ({ events }: Batch, type: string) => (events.find((event) => event.type === type) as { amount: number }).amount;

/** Each kind of tile, whether stopping there showed all there is to it, and what the page says then. */
const LANDINGS: Record<string, { on: number[]; mode?: ModeId; fits?(batch: Batch): boolean; says(page: Page, batch: Batch): Promise<void> }> = {
  'a city': {
    on: TILES.flatMap(({ type, index }) => (type === 'city' ? [index] : [])),
    fits: ({ match }) => match.step.type === 'buy',
    says: (page) => expect(page.locator('[data-move=buy]')).toHaveText(/^Beli Rp\d+\sjt/),
  },
  'a transport': {
    on: TILES.flatMap(({ type, index }) => (type === 'transport' ? [index] : [])),
    fits: ({ match }) => match.step.type === 'buy',
    says: (page) => expect(page.getByTestId('controls')).toContainText('Sewa dari tiap transportasi'),
  },
  'a utility nobody owns': {
    mode: 'klasik',
    on: UTILITIES,
    fits: ({ match }) => match.step.type === 'buy',
    says: (page) => expect(page.getByTestId('controls')).toContainText('Sewa 4 kali jumlah dadu.'),
  },
  'the utility of somebody else': {
    mode: 'klasik',
    on: UTILITIES,
    fits: ({ events }) => events.some(({ type }) => type === 'paid'),
    says: async (page, batch) => {
      const rent = batch.events.find((event) => event.type === 'paid')!;
      const text = `Kamu membayar sewa ${cost(rent.amount)} ke `;
      await expect(page.getByTestId('log')).toContainText(text);
      await expect(page.getByTestId('log')).toContainText(`, ${rent.amount / rent.dice!} × ${rent.dice}.`);
    },
  },
  'the income tax': {
    mode: 'klasik',
    on: TILES.flatMap((tile) => (tile.type === 'tax' && tile.share ? [tile.index] : [])),
    says: async (page) => {
      await expect(page.locator('[data-move=taxFixed]')).toHaveText(/^Bayar Rp200\sjt/);
      await expect(page.locator('[data-move=taxShare]')).toHaveText(/^Bayar 10%/);
    },
  },
  Kabar: { on: TILES.flatMap(({ name, index }) => (name === 'Kabar' ? [index] : [])), says: drawn },
  Rezeki: { on: TILES.flatMap(({ name, index }) => (name === 'Rezeki' ? [index] : [])), says: drawn },
  'a tax': {
    on: TILES.flatMap(({ type, index }) => (type === 'tax' ? [index] : [])),
    fits: ({ events }) => events.some(({ type }) => type === 'paid'),
    says: (page, batch) => expect(page.getByTestId('log')).toContainText(`Kamu membayar pajak ${cost(amount(batch, 'paid'))}`),
  },
  Gajian: { on: [0], says: (page, batch) => expect(page.getByTestId('log')).toContainText(`Kamu menerima gaji ${cost(amount(batch, 'salaryPaid'))}`) },
  Macet: { on: [9], says: (page) => expect(page.getByTestId('log')).toContainText('Kamu terjebak macet') },
  'Pasar Malam': {
    on: [18],
    fits: ({ events }) => events.some(({ type }) => type === 'potCollected'),
    says: (page, batch) => expect(page.getByTestId('log')).toContainText(`isi kas Pasar Malam, ${cost(amount(batch, 'potCollected'))}!`),
  },
  Bandara: { on: [27], says: (page) => expect(page.locator('[data-move=bookFlight]')).toHaveText(/^Pesan tiket Rp\d+\sjt/) },
};

async function drawn(page: Page, { events }: Batch): Promise<void> {
  const card = events.find((event) => event.type === 'cardDrawn')!;
  await expect(page.getByTestId('card')).toHaveText(CARDS[(card as { card: string }).card]!.text.id);
}

for (const [name, { on, mode = 'cepat', fits = () => true, says }] of Object.entries(LANDINGS))
  test(`AC-11.2 stopping on ${name}`, async ({ page }) => {
    let found: { before: PublicState; batch: Batch } | undefined;
    for (let seed = 1; !found; seed++) {
      const { batches } = record(seed, mode);
      const i = batches.findIndex((batch, i) => {
        const me = i > 0 ? meIn(batch.match) : -1;
        const stops = batch.events.some((event) => event.type === 'tokenMoved' && event.by === 'dice' && event.seat === me && on.includes(event.to));
        return stops && batches[i - 1]!.match.step.type === 'roll' && !batches[i - 1]!.match.players[me]!.flight && !batch.events.some(({ type }) => type === 'turnStarted') && fits(batch);
      });
      if (i > 0) found = { before: batches[i - 1]!.match, batch: batches[i]! };
    }
    const { before, batch } = found;
    const { events, match } = batch;
    await enter(page, snapshotOf(before, { mode }));
    await hurry(page, 10);
    await settled(page);
    await press(page, { type: 'roll' });
    expect((await asked(page)).map(({ move }) => move)).toEqual([{ type: 'roll' }]);
    const message: ServerMessage = { t: 'events', events, match, clock: null, now: 0 };
    await say(page, message);
    await settled(page, match.revision);
    expect(await board(page)).toEqual(expected(match));
    await says(page, batch);
    // And its deed can be read, wherever the token went from there.
    const { position } = match.players[meIn(match)]!;
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('deed').getByRole('heading')).toHaveText(TILES[position]!.name);
  });
