// The board of 40 tiles that Klasik has since 1.0.10: its order, the two utilities and the choice at the income tax.
import { describe, expect, it } from 'vitest';
import {
  CARDS, chooseMove, createMatch, defaultMove, isLegal, legalActions, publicView, rentFor, routeOf, taxFor, tileAhead, tileIndex, TILES, waitingFor,
} from '../src/index.ts';
import type { MatchState, Move } from '../src/index.ts';
import { blank, dice, landOn, nextCard, own, play, refuse, seeded, tile, types } from './helpers.ts';

const at = tileIndex;
const [WIND, WATER] = ['pltb-sidrap', 'waduk-jatiluhur'];

/** A match of Klasik where everybody has 1,500 and player 0 is about to roll. */
function table(setup: (state: MatchState) => void = () => {}, players = 2): MatchState {
  const state = blank(players, 'klasik');
  for (const player of state.players) player.cash = 1500;
  setup(state);
  return state;
}

describe('the board of 40 tiles', () => {
  const route = routeOf(table());
  const on = route.map((index) => TILES[index]!);

  it('has every city and transport, two utilities, two taxes, six cards and a corner every ten tiles', () => {
    expect(route).toHaveLength(40);
    expect(new Set(route).size).toBe(40);
    const count = (type: string) => on.filter((one) => one.type === type).length;
    expect([count('city'), count('transport'), count('utility'), count('tax'), count('card'), count('corner')]).toEqual([22, 4, 2, 2, 6, 4]);
    expect([0, 10, 20, 30].map((i) => on[i]!.id)).toEqual(['gajian', 'macet', 'pasar-malam', 'bandara']);
    expect([5, 15, 25, 35].map((i) => on[i]!.type)).toEqual(Array(4).fill('transport'));
    expect(on.map(({ id }) => id)).not.toContain('pajak-parkir');
  });

  it('has the cities in the order of the other board, so that a region stays together and gets dearer', () => {
    const cities = (tiles: typeof on) => tiles.flatMap((one) => (one.type === 'city' ? [one.id] : []));
    expect(cities(on)).toEqual(cities(TILES));
  });

  it('is where tokens walk: over the new tiles, and past Gajian after forty steps', () => {
    const start = table((s) => (s.players[0]!.position = at('macet')));
    const { state, events } = play(start, 0, { type: 'roll' }, dice(1, 1));
    expect(state.players[0]!.position).toBe(at(WIND));
    expect(events).toContainEqual({ type: 'tokenMoved', seat: 0, from: at('macet'), to: at(WIND), steps: 2, by: 'dice' });
    let position = 0;
    for (let step = 1; step <= 40; step++) position = tileAhead(route, position, 1);
    expect(position).toBe(0);
    expect(tileAhead(route, 0, -1)).toBe(at('jakarta'));
  });

  it('leads cards along the same way', () => {
    // Three back from the Kabar after Ubud and Denpasar is Bandara, and from there it goes to Macet.
    expect(landOn(table((s) => nextCard(s, 'k02')), 'kabar-40').state.players[0]!.position).toBe(at('macet'));
    // The next transport after the new Rezeki of the first side is on the second side.
    const { state } = landOn(table((s) => s.decks.rezeki.unshift('k09')), 'rezeki-39');
    expect(state.players[0]!.position).toBe(at('pelabuhan-bitung'));
    const surabaya = landOn(table((s) => nextCard(s, 'k07')), 'kabar-2');
    expect(surabaya.events).toContainEqual({ type: 'tokenMoved', seat: 0, from: at('kabar-2'), to: at('surabaya'), steps: 27, by: 'card' });
  });

  it('does not change under a match that began with 36 tiles', () => {
    const old = table((s) => (s.tiles.length = 36));
    expect(routeOf(old)).toHaveLength(36);
    old.players[0]!.position = at('ambon');
    const { state } = play(old, 0, { type: 'roll' }, dice(1, 2));
    expect(state.players[0]!.position).toBe(at('jayapura'));
    expect(state.tiles).toHaveLength(36);
  });
});

describe('the utilities', () => {
  it('cost 150 and can be bought, auctioned, mortgaged and traded, but not built on', () => {
    const { state } = landOn(table(), WIND);
    expect(state.step).toEqual({ type: 'buy', tile: at(WIND) });
    const bought = play(state, 0, { type: 'buy' }).state;
    expect(bought.players[0]!.cash).toBe(1350);
    const may = legalActions(bought, 0).flatMap((option) => ('tile' in option && option.tile === at(WIND) ? [option.type] : []));
    expect(may).toEqual(['mortgage']);
    expect(legalActions(bought, 0).find((option) => option.type === 'offerTrade')).toMatchObject({ have: { tiles: [at(WIND)] } });
    expect(play(bought, 0, { type: 'mortgage', tile: at(WIND) }).state.players[0]!.cash).toBe(1425);
    expect(play(state, 0, { type: 'decline' }).state.step).toMatchObject({ type: 'auction', tile: at(WIND) });
  });

  it('charge 4 times the dice when their owner has one, and 10 times with both', () => {
    const one = landOn(table((s) => own(s, 1, WIND)), WIND, 4, 5);
    expect(one.events).toContainEqual({ type: 'paid', seat: 0, to: 1, amount: 36, reason: 'rent', dice: 9 });
    expect(one.state.players.map(({ cash }) => cash)).toEqual([1464, 1536]);
    const both = landOn(table((s) => own(s, 1, WIND, WATER)), WATER, 4, 5);
    expect(both.events).toContainEqual({ type: 'paid', seat: 0, to: 1, amount: 90, reason: 'rent', dice: 9 });
    // Two owners with one each: 4 times.
    const split = landOn(table((s) => (own(s, 1, WIND), own(s, 2, WATER)), 3), WATER, 1, 2);
    expect(split.events).toContainEqual({ type: 'paid', seat: 0, to: 2, amount: 12, reason: 'rent', dice: 3 });
  });

  it('charge nothing while mortgaged, and still count for the other one', () => {
    const state = table((s) => own(s, 1, WIND, WATER));
    tile(state, WIND).mortgaged = true;
    expect(types(landOn(state, WIND).events)).not.toContain('paid');
    expect(rentFor(state, at(WATER), 6)).toBe(60);
    expect(rentFor(table((s) => own(s, 0, WIND)), at(WATER), 6)).toBe(0);
  });

  it('count the dice of this turn, also when a card or the fee of Macet comes between', () => {
    // No card leads to a utility today. This one does, for as long as the test runs.
    const { effect } = CARDS.r07!;
    CARDS.r07!.effect = { type: 'moveTo', tile: WATER };
    const byCard = landOn(table((s) => (own(s, 1, WATER), nextCard(s, 'r07'))), 'rezeki-39', 4, 5);
    CARDS.r07!.effect = effect;
    expect(byCard.events).toContainEqual({ type: 'paid', seat: 0, to: 1, amount: 36, reason: 'rent', dice: 9 });
    // The last try to leave Macet fails, the fee needs a mortgage, and only then the token moves on by what was rolled.
    const stuck = table((s) => {
      own(s, 0, 'kupang', 'padang');
      own(s, 1, WIND, WATER);
      Object.assign(s.players[0]!, { position: tileAhead(routeOf(s), at(WIND), -5), jam: 1, cash: 20 });
    });
    const debt = play(stuck, 0, { type: 'roll' }, dice(1, 4)).state;
    expect(debt).toMatchObject({ step: { type: 'debt' }, owedMove: 5 });
    expect(play(debt, 0, { type: 'mortgage', tile: at('padang') }).events).toContainEqual({ type: 'paid', seat: 0, to: 1, amount: 50, reason: 'rent', dice: 5 });
  });
});

describe('the choice at the income tax', () => {
  const landed = (setup: (state: MatchState) => void = () => {}, players = 2) => landOn(table(setup, players), 'pajak-penghasilan').state;

  it('waits for an answer, and offers nothing else', () => {
    const state = landed();
    expect(state.step).toEqual({ type: 'tax', tile: at('pajak-penghasilan') });
    expect(waitingFor(state)).toEqual([0]);
    expect(legalActions(state, 0)).toEqual([{ type: 'taxFixed' }, { type: 'taxShare' }]);
    refuse(state, 0, { type: 'endTurn' });
    refuse(state, 1, { type: 'taxShare' });
  });

  it('takes 200, or a tenth of everything one owns', () => {
    const fixed = play(landed(), 0, { type: 'taxFixed' });
    expect(fixed.events).toEqual([{ type: 'paid', seat: 0, to: null, amount: 200, reason: 'tax' }]);
    expect(fixed.state).toMatchObject({ step: { type: 'end' }, pot: 0 });
    expect(play(landed(), 0, { type: 'taxShare' }).state.players[0]!.cash).toBe(1350);
  });

  it('counts cash, the printed price of land also while it is mortgaged, and what buildings cost, rounded down', () => {
    const state = landed((s) => {
      own(s, 0, 'kupang', 'labuan-bajo', WIND, 'stasiun-tugu');
      own(s, 1, 'jakarta');
      tile(s, 'kupang').level = 5; // four houses and the hotel: 5 times 30
      tile(s, WIND).mortgaged = true;
      s.players[0]!.cash = 1009;
    });
    // 1009 + 60 + 80 + 150 + 180 + 150 = 1629
    expect(taxFor(state, 0, 'taxShare')).toBe(162);
    expect(play(state, 0, { type: 'taxShare' }).state.players[0]!.cash).toBe(1009 - 162);
  });

  it('gives another roll after doubles once it is paid', () => {
    const state = landOn(table(), 'pajak-penghasilan', 2, 2).state;
    expect(play(state, 0, { type: 'taxFixed' }).state.step).toEqual({ type: 'roll' });
  });

  it('becomes a debt for whoever has too little cash, or the end', () => {
    const state = landed((s) => (own(s, 0, 'jakarta'), (s.players[0]!.cash = 50)));
    expect(play(state, 0, { type: 'taxFixed' }).state).toMatchObject({ step: { type: 'debt' }, debts: [{ seat: 0, to: null, amount: 200, reason: 'tax' }] });
    expect(play(state, 0, { type: 'taxShare' }).state.players[0]!.cash).toBe(5);
    const poor = landed((s) => (s.players[0]!.cash = 50), 3);
    expect(play(poor, 0, { type: 'taxFixed' }).state.players[0]!.out).toBe(1);
    expect(play(poor, 0, { type: 'taxShare' }).state.players[0]).toMatchObject({ out: null, cash: 45 });
  });

  it('is a tenth for whoever lets the clock run out', () => {
    expect(defaultMove(landed(), 0)).toEqual({ type: 'taxShare' });
    expect(defaultMove(landed((s) => (s.players[0]!.cash = 3000)), 0)).toEqual({ type: 'taxShare' });
  });

  it('is only on the board of Klasik: a fixed tax waits for nobody', () => {
    expect(landOn(table(), 'pajak-barang-mewah').events).toContainEqual({ type: 'paid', seat: 0, to: null, amount: 120, reason: 'tax' });
    expect(landOn(blank(), 'pajak-parkir').events).toContainEqual({ type: 'paid', seat: 0, to: null, amount: 50, reason: 'tax' });
  });
});

describe('bots on the board of 40 tiles', () => {
  const choose = (state: MatchState, seat = 0, style: 'careful' | 'sharp' = 'careful'): Move => {
    const move = chooseMove(publicView(state), seat, style, seeded(1));
    expect(isLegal(state, { ...move, seat })).toBe(true);
    return move;
  };

  it('take the cheaper answer at the income tax', () => {
    expect(choose(landOn(table(), 'pajak-penghasilan').state)).toEqual({ type: 'taxShare' });
    expect(choose(landOn(table((s) => (s.players[0]!.cash = 2500)), 'pajak-penghasilan').state)).toEqual({ type: 'taxFixed' });
  });

  it('buy a utility, and offer more for the second one than for the first', () => {
    expect(choose(landOn(table(), WIND).state)).toEqual({ type: 'buy' });
    const bid = (setup: (state: MatchState) => void) => {
      const state = table(setup, 3);
      state.step = { type: 'auction', tile: at(WATER), bid: 150, bidder: 1, active: [0, 1] };
      return choose(state).type;
    };
    expect([bid(() => {}), bid((s) => own(s, 0, WIND))]).toEqual(['pass', 'bid']);
  });

  it('keep back what the next roll can cost there, when they are strong', () => {
    const state = landOn(table((s) => own(s, 1, WIND, WATER)), 'macet').state;
    // Ten times the dice two tiles ahead is 20, so most of the cash may be spent.
    expect(rentFor(state, at(WIND), 2)).toBe(20);
    expect(choose(state, 0, 'sharp').type).toBe('endTurn');
  });

  it('start a match of their own there', () => {
    const start = createMatch({ mode: 'klasik', players: ['a', 'b', 'c'] }, seeded(5));
    expect(start.tiles).toHaveLength(41);
    expect(start.tiles.every(({ owner }) => owner === null)).toBe(true);
  });
});
