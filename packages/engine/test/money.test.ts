import { describe, expect, it } from 'vitest';
import { defaultMove, legalActions, netWorth, rentFor, tileIndex, waitingFor } from '../src/index.ts';
import type { Goods, MatchState, Seat } from '../src/index.ts';
import { blank, dice, landOn, nextCard, noLoans, own, play, refuse, tile, types } from './helpers.ts';

const at = tileIndex;
const cash = (state: MatchState) => state.players.map((p) => p.cash);
const goods = (some: Partial<Goods>): Goods => ({ cash: 0, tiles: [], passes: 0, ...some });

describe('rent', () => {
  it('is the bare price, doubled with the whole region', () => {
    const state = blank();
    own(state, 1, 'kupang');
    expect(rentFor(state, at('kupang'))).toBe(5);
    own(state, 1, 'labuan-bajo');
    expect(rentFor(state, at('kupang'))).toBe(10);
  });

  it('follows the level, times 1.25 with the whole region, rounded down', () => {
    const state = blank();
    own(state, 1, 'ambon', 'sorong', 'kupang', 'labuan-bajo');
    tile(state, 'ambon').level = 2;
    tile(state, 'kupang').level = 1;
    expect(rentFor(state, at('ambon'))).toBe(125);
    expect(rentFor(state, at('kupang'))).toBe(37);
  });

  it('grows with the number of transports', () => {
    const state = blank();
    const rents = ['terminal-bus-mengwi', 'pelabuhan-bitung', 'stasiun-tugu', 'dermaga-merak'].map((id) => {
      own(state, 1, id);
      return rentFor(state, at('terminal-bus-mengwi'));
    });
    expect(rents).toEqual([30, 70, 130, 220]);
  });

  it('is zero for mortgaged, unowned and other tiles', () => {
    const state = blank();
    expect(rentFor(state, at('kupang'))).toBe(0);
    expect(rentFor(state, at('gajian'))).toBe(0);
    own(state, 1, 'kupang');
    tile(state, 'kupang').mortgaged = true;
    expect(rentFor(state, at('kupang'))).toBe(0);
  });

  it('goes from the visitor to the owner', () => {
    const start = blank();
    own(start, 1, 'padang');
    const { state, events } = landOn(start, 'padang');
    expect(cash(state)).toEqual([1175, 1225]);
    expect(events).toContainEqual({ type: 'paid', seat: 0, to: 1, amount: 25, reason: 'rent' });
    tile(start, 'padang').mortgaged = true;
    expect(cash(landOn(start, 'padang').state)).toEqual([1200, 1200]);
  });
});

describe('building', () => {
  const kalimantan = () => {
    const state = blank();
    own(state, 0, 'pontianak', 'banjarmasin');
    return state;
  };

  it('needs two cities in the region, not all three', () => {
    const one = blank();
    own(one, 0, 'pontianak');
    refuse(one, 0, { type: 'build', tile: at('pontianak') });
    const { state, events } = play(kalimantan(), 0, { type: 'build', tile: at('pontianak') });
    expect(tile(state, 'pontianak').level).toBe(1);
    expect(state.players[0]!.cash).toBe(1130);
    expect(events).toEqual([{ type: 'built', seat: 0, tile: at('pontianak'), level: 1, amount: 70 }]);
  });

  it('keeps levels within one of each other among the cities you own', () => {
    const { state } = play(kalimantan(), 0, { type: 'build', tile: at('pontianak') });
    refuse(state, 0, { type: 'build', tile: at('pontianak') });
    const even = play(state, 0, { type: 'build', tile: at('banjarmasin') }).state;
    const higher = play(even, 0, { type: 'build', tile: at('banjarmasin') }).state;
    refuse(higher, 0, { type: 'sell', tile: at('pontianak') });
    expect(play(higher, 0, { type: 'sell', tile: at('banjarmasin') }).state.players[0]!.cash).toBe(1200 - 70 - 75 - 75 + 37);
  });

  it('stops at Mal, without cash, on mortgaged land and on tiles that are not yours', () => {
    const state = kalimantan();
    refuse(state, 0, { type: 'build', tile: at('gajian') });
    refuse(state, 0, { type: 'build', tile: at('balikpapan') });
    state.players[0]!.cash = 69;
    refuse(state, 0, { type: 'build', tile: at('pontianak') });
    state.players[0]!.cash = 1000;
    tile(state, 'pontianak').mortgaged = true;
    refuse(state, 0, { type: 'build', tile: at('pontianak') });
    tile(state, 'pontianak').mortgaged = false;
    tile(state, 'pontianak').level = tile(state, 'banjarmasin').level = 4;
    state.mode = 'tuntas'; // Normal has one level more, see lap.test.ts
    refuse(state, 0, { type: 'build', tile: at('pontianak') });
  });
});

describe('mortgages', () => {
  it('pay half the price and cost 55% to redeem, rounded up', () => {
    const start = blank();
    own(start, 0, 'ambon', 'sorong');
    const one = play(start, 0, { type: 'mortgage', tile: at('sorong') }).state;
    expect(one.players[0]!.cash).toBe(1255);
    refuse(one, 0, { type: 'mortgage', tile: at('sorong') });
    expect(play(one, 0, { type: 'redeem', tile: at('sorong') }).state.players[0]!.cash).toBe(1194);
    const exact = play(start, 0, { type: 'mortgage', tile: at('ambon') }).state;
    expect(play(exact, 0, { type: 'redeem', tile: at('ambon') }).state.players[0]!.cash).toBe(1195);
    refuse(start, 0, { type: 'redeem', tile: at('ambon') });
    exact.players[0]!.cash = 54;
    refuse(exact, 0, { type: 'redeem', tile: at('ambon') });
  });

  it('need the buildings sold first', () => {
    const start = blank();
    own(start, 0, 'kupang', 'labuan-bajo');
    tile(start, 'kupang').level = 1;
    refuse(start, 0, { type: 'mortgage', tile: at('kupang') });
    expect(play(start, 0, { type: 'mortgage', tile: at('labuan-bajo') }).state.players[0]!.cash).toBe(1240);
  });
});

describe('auction', () => {
  const open = (players = 3, setup: (state: MatchState) => void = () => undefined) => {
    const start = blank(players);
    setup(start);
    return play(landOn(start, 'padang').state, 0, { type: 'decline' });
  };

  it('includes every solvent player, also the one who declined, and starts at 10', () => {
    const { state, events } = open(4, (s) => void (s.players[2]!.out = 1));
    expect(state.step).toEqual({ type: 'auction', tile: at('padang'), bid: 0, bidder: null, active: [0, 1, 3] });
    expect(events).toEqual([{ type: 'auctionStarted', tile: at('padang'), seats: [0, 1, 3] }]);
    expect(legalActions(state, 1)).toEqual([{ type: 'bid', min: 10, max: 1200 }, { type: 'pass' }]);
    refuse(state, 1, { type: 'bid', amount: 9 });
    refuse(state, 1, { type: 'bid', amount: 1201 });
    refuse(state, 1, { type: 'bid', amount: 10.5 });
    refuse(state, 2, { type: 'bid', amount: 10 });
  });

  it('needs steps of 10, so an equal bid is refused, and nobody bids against themselves', () => {
    const { state } = play(open().state, 1, { type: 'bid', amount: 50 });
    refuse(state, 2, { type: 'bid', amount: 50 });
    refuse(state, 2, { type: 'bid', amount: 59 });
    refuse(state, 1, { type: 'bid', amount: 60 });
    refuse(state, 1, { type: 'pass' });
    expect(waitingFor(state)).toEqual([0, 2]);
    expect(play(state, 2, { type: 'bid', amount: 60 }).state.step).toMatchObject({ bid: 60, bidder: 2 });
  });

  it('goes to the highest bidder once everyone else has passed', () => {
    let state = play(open().state, 1, { type: 'bid', amount: 50 }).state;
    state = play(state, 0, { type: 'pass' }).state;
    refuse(state, 0, { type: 'bid', amount: 60 });
    const { state: sold, events } = play(state, 2, { type: 'pass' });
    expect(tile(sold, 'padang').owner).toBe(1);
    expect(cash(sold)).toEqual([1200, 1150, 1200]);
    expect(sold).toMatchObject({ pot: 0, turn: 0, step: { type: 'end' } });
    expect(events.at(-1)).toEqual({ type: 'auctionEnded', seat: 1, tile: at('padang'), amount: 50 });
  });

  it('leaves the tile unowned when everyone passes', () => {
    let state = open().state;
    for (const seat of [2, 0, 1]) state = play(state, seat, { type: 'pass' }).state;
    expect(tile(state, 'padang').owner).toBeNull();
    expect(state.step).toEqual({ type: 'end' });
  });

  it('drops players who cannot afford the next step', () => {
    const { state } = open(3, (s) => {
      s.players[1]!.cash = 5;
      s.players[2]!.cash = 100;
    });
    expect(state.step).toMatchObject({ active: [0, 2] });
    const { state: sold } = play(state, 0, { type: 'bid', amount: 95 });
    expect(tile(sold, 'padang').owner).toBe(0);
  });

  it('ends at once when nobody has 10', () => {
    const { state, events } = open(2, (s) => s.players.forEach((p) => void (p.cash = 9)));
    expect(state.step).toEqual({ type: 'end' });
    expect(events.at(-1)).toEqual({ type: 'auctionEnded', seat: null, tile: at('padang'), amount: 0 });
  });

  it('gives the extra roll afterwards when the tile was reached with doubles', () => {
    let state = play(landOn(blank(), 'padang', 2, 2).state, 0, { type: 'decline' }).state;
    state = play(state, 0, { type: 'pass' }).state;
    expect(play(state, 1, { type: 'pass' }).state.step).toEqual({ type: 'roll' });
  });
});

describe('trade', () => {
  const start = () => {
    const state = blank(3);
    own(state, 0, 'padang', 'kupang');
    own(state, 1, 'medan', 'stasiun-tugu');
    state.players[1]!.passes = ['k04'];
    state.decks.kabar = state.decks.kabar.filter((id) => id !== 'k04');
    return state;
  };
  const offer = { type: 'offerTrade', to: 1, give: goods({ cash: 100, tiles: [at('padang')] }), get: goods({ tiles: [at('medan')], passes: 1 }) } as const;

  it('exchanges cash, tiles and Jalan Tikus cards when accepted', () => {
    const { state, events } = play(start(), 0, offer);
    expect(events[0]).toMatchObject({ type: 'tradeOffered', trade: { from: 0, to: 1 } });
    expect([waitingFor(state), defaultMove(state, 1)]).toEqual([[1], { type: 'rejectTrade' }]);
    const done = play(state, 1, { type: 'acceptTrade' }).state;
    expect(cash(done)).toEqual([1100, 1300, 1200]);
    expect([tile(done, 'padang').owner, tile(done, 'medan').owner]).toEqual([1, 0]);
    expect([done.players[0]!.passes, done.players[1]!.passes]).toEqual([['k04'], []]);
    expect(done.step).toEqual({ type: 'roll' });
  });

  it('blocks the turn while open, and changes nothing when rejected or withdrawn', () => {
    const { state } = play(start(), 0, offer);
    refuse(state, 0, { type: 'roll' });
    refuse(state, 0, offer);
    refuse(state, 0, { type: 'acceptTrade' });
    refuse(state, 1, { type: 'cancelTrade' });
    refuse(state, 2, { type: 'rejectTrade' });
    for (const [seat, type] of [[1, 'rejectTrade'], [0, 'cancelTrade']] as const) {
      const after = play(state, seat, { type }).state;
      expect(after.players).toEqual(start().players);
      expect(after).toMatchObject({ offers: 1, step: { type: 'roll' } });
    }
  });

  it('returns to the end of the turn, where the clock then ends it', () => {
    const late = landOn(start(), 'gajian').state;
    const open = play(late, 0, offer).state;
    const rejected = play(open, 1, defaultMove(open, 1)!).state;
    expect(rejected.step).toEqual({ type: 'end' });
    expect(play(rejected, 0, defaultMove(rejected, 0)!).state.turn).toBe(1);
  });

  it('allows three offers per turn, only on your own turn', () => {
    let state = start();
    refuse(state, 1, { ...offer, to: 0 });
    for (let i = 0; i < 3; i++) state = play(play(state, 0, offer).state, 1, { type: 'rejectTrade' }).state;
    refuse(state, 0, offer);
  });

  it('refuses offers that make no sense or that someone cannot keep', () => {
    const state = start();
    const change = (part: object) => refuse(state, 0, { ...offer, ...part });
    change({ to: 0 });
    change({ to: 7 });
    change({ give: goods({}) });
    change({ get: goods({}) });
    change({ get: goods({ cash: 50 }) }); // cash for cash
    change({ give: goods({ cash: 1201 }) });
    change({ give: goods({ cash: -1, tiles: [at('padang')] }) });
    change({ give: goods({ cash: 0.5, tiles: [at('padang')] }) });
    change({ give: goods({ tiles: [at('medan')] }) });
    change({ give: goods({ tiles: [at('padang'), at('padang')] }) });
    change({ give: goods({ passes: 1 }) });
    change({ get: goods({ passes: 2 }) });
    change({ get: goods({ passes: -1, tiles: [at('medan')] }) });
    state.players[2]!.out = 1;
    change({ to: 2, get: goods({ cash: 10 }), give: goods({ tiles: [at('padang')] }) });
  });

  it('refuses a city with buildings, and hands over a mortgage as it is', () => {
    const state = start();
    tile(state, 'medan').level = 1;
    refuse(state, 0, offer);
    tile(state, 'medan').level = 0;
    tile(state, 'medan').mortgaged = true;
    const done = play(play(state, 0, offer).state, 1, { type: 'acceptTrade' }).state;
    expect(tile(done, 'medan')).toEqual({ owner: 0, level: 0, mortgaged: true });
    expect(play(done, 0, { type: 'redeem', tile: at('medan') }).state.players[0]!.cash).toBe(1100 - 132);
  });
});

describe('debt', () => {
  noLoans();

  /** Seat 0 has 20 cash and owes seat 1 the 110 rent of Padang with a Warung. */
  const owing = (players = 2, ...tiles: string[]) => {
    const start = blank(players);
    own(start, 1, 'padang');
    tile(start, 'padang').level = 1;
    own(start, 0, ...tiles);
    start.players[0]!.cash = 20;
    return start;
  };

  it('waits while the player sells and mortgages, then pays by itself', () => {
    const { state, events } = landOn(owing(2, 'medan', 'kupang'), 'padang');
    expect(events.at(-1)).toEqual({ type: 'debtStarted', seat: 0, to: 1, amount: 110, reason: 'rent' });
    expect([state.step, waitingFor(state), defaultMove(state, 0)]).toEqual([{ type: 'debt' }, [0], { type: 'settleDebt' }]);
    refuse(state, 0, { type: 'endTurn' });
    refuse(state, 0, { type: 'offerTrade', to: 1, give: goods({ cash: 1 }), get: goods({ tiles: [at('padang')] }) });
    const partly = play(state, 0, { type: 'mortgage', tile: at('kupang') }).state;
    expect(partly.step).toEqual({ type: 'debt' });
    const paid = play(partly, 0, { type: 'mortgage', tile: at('medan') }).state;
    expect(paid.step).toEqual({ type: 'end' });
    expect(cash(paid)).toEqual([60, 1310]);
  });

  it('sells buildings before mortgaging, cheapest first, when the time runs out', () => {
    const start = owing(2, 'kupang', 'labuan-bajo', 'medan');
    tile(start, 'kupang').level = 1;
    tile(start, 'labuan-bajo').level = 2;
    const { state, events } = play(landOn(start, 'padang').state, 0, { type: 'settleDebt' });
    // 20 + 20 + 15 + 20 from buildings, then 30 and 40 from mortgages: 145, minus 110.
    expect(cash(state)).toEqual([35, 1310]);
    expect(events.flatMap((e) => (e.type === 'sold' || e.type === 'mortgaged' ? [[e.type, e.tile]] : []))).toEqual([
      ['sold', at('labuan-bajo')],
      ['sold', at('kupang')],
      ['sold', at('labuan-bajo')],
      ['mortgaged', at('kupang')],
      ['mortgaged', at('labuan-bajo')],
    ]);
    expect(tile(state, 'medan').mortgaged).toBe(false);
  });

  it('to a player, on bankruptcy: hands over cash and tiles, keeps mortgages, removes buildings', () => {
    const start = owing(3, 'kupang');
    start.players[0]!.passes = ['k04'];
    start.decks.kabar = start.decks.kabar.filter((id) => id !== 'k04');
    start.players[0]!.flight = true;
    const { state, events } = play(landOn(start, 'padang').state, 0, { type: 'settleDebt' });
    expect(events).toContainEqual({ type: 'bankrupt', seat: 0, to: 1, cash: 50, tiles: [at('kupang')] });
    expect(tile(state, 'kupang')).toEqual({ owner: 1, level: 0, mortgaged: true });
    expect(state.players[0]).toMatchObject({ cash: 0, out: 1, passes: [], flight: false });
    expect(state.decks.kabar.at(-1)).toBe('k04');
    expect(cash(state)).toEqual([0, 1250, 1200]);
    expect(state).toMatchObject({ turn: 1, step: { type: 'roll' } });
    expect(legalActions(state, 0)).toEqual([]);
  });

  it('to the bank, on bankruptcy: frees the tiles and puts what is left in the pot', () => {
    const start = blank(3);
    own(start, 0, 'kupang');
    start.players[0]!.cash = 5;
    const { state } = play(landOn(start, 'pajak-barang-mewah').state, 0, { type: 'settleDebt' });
    expect(tile(state, 'kupang')).toEqual({ owner: null, level: 0, mortgaged: false });
    expect(state).toMatchObject({ pot: 35, turn: 1 });
  });

  it('means instant bankruptcy when there is nothing to sell', () => {
    const { state } = landOn(owing(3), 'padang');
    expect(state).toMatchObject({ turn: 1, players: [{ out: 1, cash: 0 }, { cash: 1220 }, {}] });
  });

  it('from a card that pays several players stops at the one who cannot be paid', () => {
    const start = blank(4);
    nextCard(start, 'r03');
    start.players[0]!.cash = 30;
    const { state } = landOn(start, 'rezeki-14');
    expect(cash(state)).toEqual([0, 1220, 1210, 1200]);
    expect(state).toMatchObject({ debts: [], turn: 1 });
  });

  it('can hit several players at once when a card collects from everyone', () => {
    const start = blank(4);
    nextCard(start, 'r02');
    own(start, 1, 'kupang');
    start.players[1]!.cash = 0;
    start.players[2]!.cash = 10;
    const { state } = landOn(start, 'rezeki-14');
    expect([state.step, waitingFor(state)]).toEqual([{ type: 'debt' }, [1]]);
    refuse(state, 0, { type: 'endTurn' });
    const { state: after } = play(state, 1, { type: 'mortgage', tile: at('kupang') });
    expect(cash(after)).toEqual([1260, 5, 0, 1175]);
    expect(after).toMatchObject({ turn: 0, step: { type: 'end' }, players: [{}, { out: null }, { out: 1 }, {}] });
  });
});

describe('the end of a match', () => {
  noLoans();

  it('comes when one solvent player is left', () => {
    const start = blank(2);
    start.players[0]!.cash = 5;
    const { state, events } = landOn(start, 'pajak-parkir');
    expect(state.step).toEqual({
      type: 'over',
      reason: 'lastStanding',
      ranking: [
        { seat: 1, netWorth: 1200, cash: 1200 },
        { seat: 0, netWorth: 0, cash: 0 },
      ],
    });
    expect(types(events).at(-1)).toBe('matchEnded');
    expect([waitingFor(state), legalActions(state, 1), defaultMove(state, 1)]).toEqual([[], [], null]);
    refuse(state, 1, { type: 'roll' });
  });

  it('also comes when the last opponents go bankrupt on your turn', () => {
    const start = blank(3);
    nextCard(start, 'r02');
    start.players[1]!.cash = start.players[2]!.cash = 0;
    const { state } = landOn(start, 'rezeki-14');
    expect(state.step).toMatchObject({ reason: 'lastStanding', ranking: [{ seat: 0 }, { seat: 2 }, { seat: 1 }] });
  });

  it('comes after the round cap, but only once the last turn is finished', () => {
    const start = blank(2);
    Object.assign(start, { round: start.cap, turn: 1 });
    own(start, 1, 'medan');
    const again = landOn(start, 'pasar-malam', 2, 2).state;
    expect(again.step).toEqual({ type: 'roll' });
    const last = play(again, 1, { type: 'roll' }, dice(1, 3)).state;
    const { state } = play(last, 1, { type: 'endTurn' });
    expect(state).toMatchObject({ round: start.cap, step: { type: 'over', reason: 'roundCap' } });
  });

  it('counts cash, tiles (half when mortgaged) and building cost as net worth', () => {
    const state = blank();
    own(state, 0, 'kupang', 'labuan-bajo', 'sorong', 'stasiun-tugu');
    tile(state, 'kupang').level = 2;
    tile(state, 'sorong').mortgaged = true;
    expect(netWorth(state, 0)).toBe(1200 + 60 + 80 + 180 + 2 * 30 + 55);
  });

  it('ranks equal net worth by cash, then by the later seat', () => {
    const finish = (setup: (state: MatchState) => void): Seat[] => {
      const start = blank(3);
      Object.assign(start, { round: start.cap, turn: 2, step: { type: 'end' } });
      setup(start);
      const { step } = play(start, 2, { type: 'endTurn' }).state;
      return step.type === 'over' ? step.ranking.map((s) => s.seat) : [];
    };
    expect(finish(() => undefined)).toEqual([2, 1, 0]);
    const landRich = (s: MatchState) => {
      own(s, 2, 'kupang');
      s.players[2]!.cash -= 60;
    };
    expect(finish(landRich)).toEqual([1, 0, 2]);
    expect(finish((s) => void (s.players[0]!.cash = 1300))).toEqual([0, 2, 1]);
  });
});
