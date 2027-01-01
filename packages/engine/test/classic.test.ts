// The full classic rules in Klasik, since 1.0.9. docs/CLASSIC.md says which criterion each test proves.
import { describe, expect, it } from 'vitest';
import {
  afterSale, bankruptcyOutlook, createMatch, HOTEL, hotelsLeft, housesLeft, legalActions, playOut, publicView, redeemPrice,
  REGION_TILES, rentFor, RULES, tileIndex, TILES, transferFee, whyNot,
} from '../src/index.ts';
import type { BotStyle, GameEvent, Goods, MatchState, ModeId } from '../src/index.ts';
import { blank, dice, landOn, nextCard, own, play, refuse, seeded, tile, types } from './helpers.ts';

const at = tileIndex;
const NUSA = ['kupang', 'labuan-bajo'];
const goods = (cash: number, tiles: string[] = [], passes = 0): Goods => ({ cash, tiles: tiles.map(at), passes });

/** A match of Klasik where everybody has 1,500 and player 0 is about to roll. */
function table(setup: (state: MatchState) => void = () => {}, players = 3): MatchState {
  const state = blank(players, 'klasik');
  for (const player of state.players) player.cash = 1500;
  setup(state);
  return state;
}
const may = (state: MatchState, type: string, id: string, seat = 0) =>
  legalActions(state, seat).some((option) => option.type === type && 'tile' in option && option.tile === at(id));
/** Gives a player this many houses on land that nothing else needs. */
function useUp(state: MatchState, seat: number, houses: number): void {
  const cities = TILES.filter(({ type, id }) => type === 'city' && !NUSA.includes(id));
  for (const { index } of cities) {
    const level = Math.min(houses, 4);
    state.tiles[index] = { owner: seat, level, mortgaged: false };
    houses -= level;
    if (houses === 0) return;
  }
}

describe('buying and auctions', () => {
  it('auctions what a player declines, and that player may win it', () => {
    let { state, events } = landOn(table(), 'ambon');
    expect(state.step).toEqual({ type: 'buy', tile: at('ambon') });
    ({ state, events } = play(state, 0, { type: 'decline' }));
    expect(events).toContainEqual({ type: 'auctionStarted', tile: at('ambon'), seats: [0, 1, 2] });
    state = play(state, 0, { type: 'bid', amount: 10 }).state;
    state = play(state, 1, { type: 'pass' }).state;
    state = play(state, 2, { type: 'pass' }).state;
    expect(tile(state, 'ambon').owner).toBe(0);
    expect(state.players[0]!.cash).toBe(1490);
  });
});

describe('Gajian and resting', () => {
  it('pays 400 to whoever passes Gajian and then draws the card that leads there', () => {
    const state = table();
    state.decks.kabar.unshift('r07');
    const { state: next, events } = landOn(state, 'kabar-2');
    expect(events.filter(({ type }) => type === 'salaryPaid')).toHaveLength(2);
    expect(next.players[0]).toMatchObject({ position: 0, cash: 1900 });
  });

  it('gives nothing for resting at Pasar Malam', () => {
    expect(landOn(table(), 'pasar-malam').state.players[0]!.cash).toBe(1500);
  });
});

describe('rent', () => {
  it('stays double on bare land when another city of the region is mortgaged, and is nothing on the mortgaged one', () => {
    const state = table((s) => own(s, 1, ...NUSA));
    tile(state, 'labuan-bajo').mortgaged = true;
    expect(rentFor(state, at('kupang'))).toBe(10);
    expect(landOn(state, 'labuan-bajo').state.players[0]!.cash).toBe(1500);
  });

  it('of a hotel is what the deed says, a fifth above four houses', () => {
    const state = table((s) => own(s, 1, ...NUSA));
    Object.assign(tile(state, 'kupang'), { level: HOTEL });
    expect(rentFor(state, at('kupang'))).toBe(230);
    for (const city of TILES) {
      if (city.type !== 'city') continue;
      expect(city.hotel).toBe(Math.round((city.rent[4]! * 1.2) / 5) * 5);
    }
  });
});

describe('houses and hotels', () => {
  it('are built evenly: never two on one city before the others have one', () => {
    const state = play(table((s) => own(s, 0, ...NUSA)), 0, { type: 'build', tile: at('kupang') }).state;
    refuse(state, 0, { type: 'build', tile: at('kupang') });
    expect(may(state, 'build', 'labuan-bajo')).toBe(true);
  });

  it('a hotel needs four houses on every city of the region, sends its own four back, and is the last one', () => {
    const state = table((s) => own(s, 0, ...NUSA));
    tile(state, 'kupang').level = 4;
    tile(state, 'labuan-bajo').level = 3;
    refuse(state, 0, { type: 'build', tile: at('kupang') });
    tile(state, 'labuan-bajo').level = 4;
    expect([housesLeft(state), hotelsLeft(state)]).toEqual([24, 12]);
    const { state: next, events } = play(state, 0, { type: 'build', tile: at('kupang') });
    expect(events).toEqual([{ type: 'built', seat: 0, tile: at('kupang'), level: HOTEL, amount: 30 }]);
    expect([housesLeft(next), hotelsLeft(next)]).toEqual([28, 11]);
    refuse(next, 0, { type: 'build', tile: at('kupang') });
  });

  it('start with 32 and 12 in the bank, in Klasik only', () => {
    expect([housesLeft(table()), hotelsLeft(table())]).toEqual([32, 12]);
    const normal = blank(2);
    own(normal, 0, ...NUSA);
    for (const id of NUSA) tile(normal, id).level = 4;
    expect([housesLeft(normal), hotelsLeft(normal)]).toEqual([Infinity, Infinity]);
    normal.step = { type: 'end' };
    expect(may(normal, 'build', 'kupang')).toBe(true); // a Landmark, of which there are as many as one likes
  });

  it('cannot be built while the bank has none, and can again once some come back', () => {
    const state = table((s) => {
      own(s, 0, ...NUSA);
      useUp(s, 1, 31);
    });
    const last = play(state, 0, { type: 'build', tile: at('kupang') }).state;
    expect(housesLeft(last)).toBe(0);
    refuse(last, 0, { type: 'build', tile: at('labuan-bajo') });
    expect(whyNot(last, 0, 'build', at('labuan-bajo'))).toBe('houses');
    // The other one, who also wanted it, waits as well.
    const other = { ...last, turn: 1 };
    for (const option of legalActions(other, 1)) if (option.type === 'build') expect(other.tiles[option.tile]!.level).toBe(4); // hotels, which need no house
    const sold = play(other, 1, { type: 'sell', tile: REGION_TILES.timur![0]! }).state;
    expect(may({ ...sold, turn: 0 }, 'build', 'labuan-bajo')).toBe(true);
  });

  it('no thirteenth hotel, and a hotel needs no house from the bank', () => {
    const state = table((s) => {
      own(s, 0, ...NUSA);
      for (const id of NUSA) tile(s, id).level = 4;
      useUp(s, 1, 24);
    });
    expect(housesLeft(state)).toBe(0);
    expect(may(state, 'build', 'kupang')).toBe(true);
    const cities = TILES.filter(({ type, id }) => type === 'city' && !NUSA.includes(id));
    for (const [i, { index }] of cities.entries()) state.tiles[index] = { owner: 1, level: i < 12 ? HOTEL : 0, mortgaged: false };
    expect(hotelsLeft(state)).toBe(0);
    refuse(state, 0, { type: 'build', tile: at('kupang') });
    expect(whyNot(state, 0, 'build', at('kupang'))).toBe('hotels');
  });

  it('a free building also needs one in the bank', () => {
    const state = table((s) => {
      own(s, 0, ...NUSA);
      useUp(s, 1, 32);
    });
    nextCard(state, 'r04');
    expect(landOn(state, 'rezeki-14').state.step).toEqual({ type: 'end' });
  });

  it('a hotel is sold for half its price and becomes four houses', () => {
    const state = table((s) => own(s, 0, ...NUSA));
    for (const id of NUSA) tile(state, id).level = HOTEL;
    const { state: next, events } = play(state, 0, { type: 'sell', tile: at('kupang') });
    expect(events).toEqual([{ type: 'sold', seat: 0, tile: at('kupang'), level: 4, amount: 15 }]);
    expect(next.players[0]!.cash).toBe(1515);
    expect([housesLeft(next), hotelsLeft(next)]).toEqual([28, 11]);
  });

  it('a hotel sold while the bank has fewer than four houses takes the whole region down to what there is', () => {
    const state = table((s) => {
      own(s, 0, ...NUSA);
      for (const id of NUSA) tile(s, id).level = HOTEL;
      useUp(s, 1, 29);
    });
    expect(housesLeft(state)).toBe(3);
    expect(afterSale(state, at('kupang'))).toEqual([{ tile: at('kupang'), level: 1 }, { tile: at('labuan-bajo'), level: 2 }]);
    const { state: next, events } = play(state, 0, { type: 'sell', tile: at('kupang') });
    // Four levels at 15 and three at 20: every one that goes pays half of what it cost.
    expect(events.map((event) => (event.type === 'sold' ? [event.tile, event.level, event.amount] : []))).toEqual([
      [at('kupang'), 1, 60],
      [at('labuan-bajo'), 2, 60],
    ]);
    expect(next.players[0]!.cash).toBe(1620);
    expect([housesLeft(next), hotelsLeft(next)]).toEqual([0, 12]);
  });

  it('houses that stand in the same region count when a hotel there is sold', () => {
    const state = table((s) => {
      own(s, 0, 'ambon', 'sorong', 'jayapura');
      tile(s, 'ambon').level = 4;
      tile(s, 'sorong').level = 4;
      tile(s, 'jayapura').level = HOTEL;
      let left = 22;
      for (const id of ['kupang', 'labuan-bajo', 'padang', 'palembang', 'medan', 'jakarta']) {
        Object.assign(tile(s, id), { owner: 1, level: Math.min(left, 4) });
        left -= Math.min(left, 4);
      }
    });
    expect(housesLeft(state)).toBe(2); // and 8 in the region: 10 for three cities
    expect(afterSale(state, at('jayapura')).map(({ level }) => level)).toEqual([3, 3, 4]);
  });

  it('are never sold unevenly', () => {
    const state = table((s) => own(s, 0, ...NUSA));
    tile(state, 'kupang').level = 2;
    tile(state, 'labuan-bajo').level = 1;
    refuse(state, 0, { type: 'sell', tile: at('labuan-bajo') });
    expect(whyNot(state, 0, 'sell', at('labuan-bajo'))).toBe('even');
  });
});

describe('Macet', () => {
  const stuck = (jam: number) => {
    const state = blank(2, 'klasik');
    Object.assign(state.players[0]!, { position: at('macet'), jam, cash: 1500 });
    own(state, 0, 'pelabuhan-bitung', 'balikpapan');
    return state;
  };

  it('the third double in a row leads there without moving first', () => {
    const state = table();
    state.doubles = 2;
    const { state: next, events } = play(state, 0, { type: 'roll' }, dice(4, 4));
    expect(events.filter(({ type }) => type === 'tokenMoved')).toEqual([{ type: 'tokenMoved', seat: 0, from: 0, to: at('macet'), steps: 0, by: 'jam' }]);
    expect(next.step).toEqual({ type: 'end' });
  });

  it('doubles lead out of it, without another roll', () => {
    const { state } = play(stuck(3), 0, { type: 'roll' }, dice(2, 2));
    expect(state.players[0]).toMatchObject({ jam: 0, position: at('macet') + 4, cash: 1500 });
    expect(state.step).toEqual({ type: 'end' });
  });

  it('the third try without doubles costs 50 and moves by that roll', () => {
    const { state } = play(stuck(1), 0, { type: 'roll' }, dice(1, 2));
    expect(state.players[0]).toMatchObject({ jam: 0, position: at('banjarmasin'), cash: 1450 });
  });

  it('whoever is stuck still collects rent, builds, trades and bids', () => {
    const state = stuck(3);
    own(state, 0, ...NUSA);
    expect(may(state, 'build', 'kupang')).toBe(true);
    expect(legalActions(state, 0).map(({ type }) => type)).toContain('offerTrade');
    state.turn = 1;
    expect(landOn(state, 'kupang').state.players[0]!.cash).toBe(1510);
    const auction = play(landOn(state, 'ambon').state, 1, { type: 'decline' }).state;
    expect(auction.step).toMatchObject({ active: [0, 1] });
  });
});

describe('mortgaged land that changes hands', () => {
  const offer = (state: MatchState, give: Goods, get: Goods) => play(state, 0, { type: 'offerTrade', to: 1, give, get }).state;
  const ready = () => table((s) => {
    s.step = { type: 'end' };
    own(s, 0, 'padang');
    tile(s, 'padang').mortgaged = true;
  });

  it('costs whoever gets it a tenth of the mortgage at once', () => {
    const state = ready();
    expect(transferFee(state, [at('padang')])).toBe(11);
    const { state: next, events } = play(offer(state, goods(0, ['padang']), goods(50)), 1, { type: 'acceptTrade' });
    expect(events.map(({ type }) => type)).toEqual(['tradeAccepted', 'paid']);
    expect(events[1]).toEqual({ type: 'paid', seat: 1, to: null, amount: 11, reason: 'interest' });
    expect(next.players.map(({ cash }) => cash)).toEqual([1550, 1439, 1500]);
    expect(tile(next, 'padang')).toMatchObject({ owner: 1, mortgaged: true });
  });

  it('and redeeming it until the end of their next turn costs only the mortgage itself', () => {
    let { state } = play(offer(ready(), goods(0, ['padang']), goods(50)), 1, { type: 'acceptTrade' });
    state = play(state, 0, { type: 'endTurn' }).state;
    expect(redeemPrice(state, at('padang'))).toBe(110);
    expect(play(state, 1, { type: 'redeem', tile: at('padang') }).state.players[1]!.cash).toBe(1439 - 110);
    state.step = { type: 'end' };
    state = play(state, 1, { type: 'endTurn' }).state;
    expect(redeemPrice(state, at('padang'))).toBe(121);
    expect(tile(state, 'padang')).toEqual({ owner: 1, level: 0, mortgaged: true });
  });

  it('an offer is refused when somebody could not pay the fee afterwards', () => {
    const state = ready();
    state.players[1]!.cash = 60;
    const move = { type: 'offerTrade', to: 1, give: goods(0, ['padang']), get: goods(50) } as const;
    refuse(state, 0, move);
    expect(play(state, 0, { ...move, get: goods(49) }).state.step.type).toBe('trade');
    // The other way round: the one who offers gets the mortgaged tile.
    own(state, 1, 'medan');
    tile(state, 'medan').mortgaged = true;
    state.players[0]!.cash = 100;
    refuse(state, 0, { type: 'offerTrade', to: 1, give: goods(90), get: goods(0, ['medan']) });
    expect(play(state, 0, { type: 'offerTrade', to: 1, give: goods(88), get: goods(0, ['medan']) }).state.step.type).toBe('trade');
  });

  it('is free in the other modes, and with land that is not mortgaged', () => {
    const state = blank(2);
    state.step = { type: 'end' };
    own(state, 0, 'padang');
    tile(state, 'padang').mortgaged = true;
    expect(transferFee(state, [at('padang')])).toBe(0);
    const { state: next, events } = play(offer(state, goods(0, ['padang']), goods(50)), 1, { type: 'acceptTrade' });
    expect(types(events)).toEqual(['tradeAccepted']);
    expect(redeemPrice(next, at('padang'))).toBe(121);
    expect(transferFee(table((s) => own(s, 0, 'padang')), [at('padang')])).toBe(0);
  });

  it('a trade needs a yes, and moves nothing before', () => {
    const state = offer(ready(), goods(0, ['padang']), goods(50));
    expect(tile(state, 'padang').owner).toBe(0);
    refuse(state, 0, { type: 'acceptTrade' });
    refuse(state, 2, { type: 'acceptTrade' });
    expect(play(state, 1, { type: 'rejectTrade' }).state.tiles[at('padang')]!.owner).toBe(0);
  });
});

describe('going bankrupt', () => {
  /** Player 0 owns a mortgaged Kupang and Padang, holds a Jalan Tikus card and has 20. */
  const poor = (more: (state: MatchState) => void = () => {}) => table((s) => {
    own(s, 0, 'kupang', 'padang');
    tile(s, 'kupang').mortgaged = true;
    Object.assign(s.players[0]!, { cash: 20, passes: ['k04'] });
    s.decks.kabar = s.decks.kabar.filter((id) => id !== 'k04');
    own(s, 1, 'jakarta', 'surabaya');
    tile(s, 'jakarta').level = 4;
    more(s);
  });

  it('to a player: land, cash and cards go to them, land that is not mortgaged stays so, and the fee is due', () => {
    const { state, events } = landOn(poor(), 'jakarta');
    expect(types(events).slice(-3)).toEqual(['bankrupt', 'paid', 'turnStarted']);
    expect(events.at(-3)).toEqual({ type: 'bankrupt', seat: 0, to: 1, cash: 20, tiles: [at('kupang'), at('padang')] });
    expect(state.players[0]).toMatchObject({ out: 1, cash: 0, passes: [] });
    expect(state.players[1]).toMatchObject({ cash: 1500 + 20 - 3, passes: ['k04'] });
    expect(tile(state, 'padang')).toEqual({ owner: 1, level: 0, mortgaged: false });
    expect(tile(state, 'kupang')).toMatchObject({ owner: 1, mortgaged: true });
    expect(redeemPrice(state, at('kupang'))).toBe(30); // it is their turn now, and the fee is paid
  });

  it('to a player: what the bank pays for the buildings goes to them as well', () => {
    const state = poor((s) => {
      own(s, 0, ...NUSA);
      Object.assign(tile(s, 'kupang'), { level: 1, mortgaged: false });
      tile(s, 'labuan-bajo').level = 1;
    });
    const { state: next, events } = landOn(state, 'jakarta');
    // Every payment of the bank is an event of its own, so that the list of payments has no hole.
    expect(events.slice(-4, -1)).toEqual([
      { type: 'sold', seat: 0, tile: at('kupang'), level: 0, amount: 15 },
      { type: 'sold', seat: 0, tile: at('labuan-bajo'), level: 0, amount: 20 },
      { type: 'bankrupt', seat: 0, to: 1, cash: 55, tiles: NUSA.concat('padang').map(at) },
    ]);
    expect(next.players[1]!.cash).toBe(1555);
    expect(tile(next, 'kupang').level).toBe(0);
    expect(housesLeft(next)).toBe(28);
  });

  it('nobody is out who could still pay: they get the time to sell and to mortgage', () => {
    const state = poor((s) => (tile(s, 'jakarta').level = 0));
    state.players[0]!.cash = 0; // the rent is 45 or 90, and Padang brings 110
    const { state: next, events } = landOn(state, 'jakarta');
    expect(next.step).toEqual({ type: 'debt' });
    expect(types(events)).toContain('debtStarted');
    expect(bankruptcyOutlook(next, 0)).toBe(110);
    const paid = play(next, 0, { type: 'mortgage', tile: at('padang') }).state;
    expect(paid.players[0]!.out).toBeNull();
  });

  it('to the bank: everything is auctioned at once, one after the other, without mortgages', () => {
    const state = poor((s) => {
      tile(s, 'padang').mortgaged = true;
      s.players[0]!.cash = 5;
    });
    let { state: now, events } = landOn(state, 'pajak-barang-mewah');
    expect(types(events).slice(-2)).toEqual(['bankrupt', 'auctionStarted']);
    expect(now.step).toMatchObject({ type: 'auction', tile: at('kupang'), active: [1, 2] });
    expect(now.sale).toEqual([at('padang')]);
    expect(tile(now, 'kupang')).toEqual({ owner: null, level: 0, mortgaged: false });
    expect(now.decks.kabar.at(-1)).toBe('k04');
    refuse(now, 0, { type: 'bid', amount: 10 }); // who is out cannot bid
    now = play(now, 1, { type: 'bid', amount: 10 }).state;
    ({ state: now, events } = play(now, 2, { type: 'pass' }));
    expect(types(events)).toEqual(['bidPassed', 'auctionEnded', 'auctionStarted']);
    now = play(now, 1, { type: 'pass' }).state;
    ({ state: now, events } = play(now, 2, { type: 'pass' }));
    expect(types(events)).toEqual(['bidPassed', 'auctionEnded', 'turnStarted']);
    expect(now).not.toHaveProperty('sale');
    expect(tile(now, 'kupang').owner).toBe(1);
    expect(tile(now, 'padang').owner).toBeNull();
    expect(now.turn).toBe(1);
  });

  it('a creditor who cannot pay the fee owes it, and may lose everything to the bank', () => {
    const state = poor((s) => {
      s.players[0]!.cash = 0;
      s.players[1]!.cash = 0;
      tile(s, 'jakarta').level = 0;
      for (const id of ['jakarta', 'surabaya', 'padang']) tile(s, id).mortgaged = true;
      own(s, 1, ...['kendari']);
      tile(s, 'jakarta').mortgaged = false;
    });
    // 45 of rent, and nothing to pay it with. Player 1 then owes 3 + 11 for two mortgaged tiles, and could mortgage Jakarta.
    const { state: now } = landOn(state, 'jakarta');
    expect(now.debts).toEqual([{ seat: 1, to: null, amount: 14, reason: 'interest' }]);
    expect(now.step).toEqual({ type: 'debt' });
    expect(play(now, 1, { type: 'settleDebt' }).state.players[1]!.out).toBeNull();
  });

  it('nobody pays a player who has gone bankrupt in the meantime', () => {
    // r10 or its like: everybody pays the one who drew. Set up by hand, because the cards make it nearly impossible.
    const state = table((s) => {
      s.players[0]!.cash = 0;
      s.players[1]!.cash = 0;
      own(s, 1, 'jakarta');
      tile(s, 'jakarta').mortgaged = true;
      s.debts = [{ seat: 1, to: 0, amount: 25, reason: 'card' }, { seat: 2, to: 0, amount: 25, reason: 'card' }];
      s.step = { type: 'debt' };
    });
    const { state: next } = play(state, 1, { type: 'settleDebt' });
    expect(next.players.map(({ out }) => out)).toEqual([2, 1, null]);
    expect(next.players[2]!.cash).toBe(1500);
    expect(next.step).toMatchObject({ type: 'over', reason: 'lastStanding' });
  });

  it('in the other modes everything stays as it was', () => {
    const state = blank(3);
    own(state, 0, 'padang');
    Object.assign(state.players[0]!, { cash: 5, passes: ['k04'] });
    state.decks.kabar = state.decks.kabar.filter((id) => id !== 'k04');
    own(state, 1, 'jakarta');
    tile(state, 'jakarta').level = 4;
    const { state: next } = landOn(state, 'jakarta');
    expect(next.step).toEqual({ type: 'debt' });
    const out = play(next, 0, { type: 'settleDebt' }).state;
    expect(out.players[1]).toMatchObject({ cash: 1200 + 5 + 110, passes: [] });
    expect(tile(out, 'padang')).toEqual({ owner: 1, level: 0, mortgaged: true });
  });
});

describe('the end', () => {
  it('comes when one player is left', () => {
    const state = table((s) => own(s, 1, 'jakarta'), 2);
    state.players[0]!.cash = 1;
    const { state: next } = landOn(state, 'jakarta');
    expect(next.step).toMatchObject({ type: 'over', reason: 'lastStanding' });
    refuse(next, 1, { type: 'roll' });
  });

  it('does not come by counting rounds: 1,000 is only there so that bots stop at some time', () => {
    expect(createMatch({ mode: 'klasik', players: ['a', 'b'] }, seeded(1)).cap).toBeNull();
    expect(RULES.endlessRounds).toBe(1000);
    const state = table((s) => Object.assign(s, { turn: 1, round: 60, step: { type: 'end' } }), 2);
    expect(play(state, 1, { type: 'endTurn' }).state).toMatchObject({ round: 61, step: { type: 'roll' } });
  });

  it('a match that was started before there was a limit on houses never goes below bare land', () => {
    const state = table((s) => {
      for (const { index, type } of TILES) if (type === 'city') Object.assign(s.tiles[index]!, { owner: 0, level: 4 });
      Object.assign(s.tiles[at('kupang')]!, { level: 5 });
      s.step = { type: 'end' };
    }, 2);
    expect(housesLeft(state)).toBeLessThan(-30);
    const { state: next } = play(state, 0, { type: 'sell', tile: at('kupang') });
    expect(Math.min(...next.tiles.map(({ level }) => level))).toBe(0);
    state.tiles[at('padang')]!.level = 3;
    expect(whyNot(state, 0, 'build', at('padang'))).toBe('houses');
  });

  it('a match that was started with 60 rounds still ends there', () => {
    const state = table((s) => Object.assign(s, { turn: 1, round: 60, cap: 60, step: { type: 'end' } }), 2);
    expect(play(state, 1, { type: 'endTurn' }).state.step).toMatchObject({ type: 'over', reason: 'roundCap' });
  });
});

describe('who starts', () => {
  const start = (...values: number[]) => {
    const rolls = dice(...values);
    const rest = seeded(1);
    let left = values.length;
    return createMatch({ mode: 'klasik', players: ['a', 'b', 'c'] }, (limit) => (left-- > 0 ? rolls(limit) : rest(limit)));
  };

  it('is whoever rolls the most, and the others follow in the order of their seats', () => {
    const state = start(1, 2, 6, 5, 2, 2);
    expect(state.players.map(({ id }) => id)).toEqual(['b', 'c', 'a']);
    expect(state.turn).toBe(0);
    expect(state.opening).toEqual([[{ seat: 2, dice: [1, 2] }, { seat: 0, dice: [6, 5] }, { seat: 1, dice: [2, 2] }]]);
  });

  it('equal ones roll again, only they', () => {
    const state = start(3, 3, 1, 1, 2, 4, 1, 1, 6, 6);
    expect(state.players.map(({ id }) => id)).toEqual(['c', 'a', 'b']);
    expect(state.opening).toEqual([
      [{ seat: 1, dice: [3, 3] }, { seat: 2, dice: [1, 1] }, { seat: 0, dice: [2, 4] }],
      [{ seat: 1, dice: [1, 1] }, { seat: 0, dice: [6, 6] }],
    ]);
  });

  it('is forgotten with the first move, and drawn unseen in the other modes', () => {
    const state = start(1, 2, 6, 5, 2, 2);
    expect(play(state, 0, { type: 'roll' }, dice(1, 2)).state).not.toHaveProperty('opening');
    expect(createMatch({ mode: 'normal', players: ['a', 'b'] }, seeded(1))).not.toHaveProperty('opening');
  });

  it('gives everybody the same chance', () => {
    const first: Record<string, number> = { a: 0, b: 0, c: 0 };
    for (let seed = 0; seed < 3000; seed++) first[createMatch({ mode: 'klasik', players: ['a', 'b', 'c'] }, seeded(seed)).players[0]!.id]!++;
    for (const times of Object.values(first)) expect(Math.abs(times - 1000)).toBeLessThan(100);
  });
});

describe('why something is not possible', () => {
  it.each([
    ['the region is not complete', 'region', (s) => own(s, 0, 'ambon', 'sorong'), 'build', 'ambon'],
    ['the city itself is mortgaged', 'mortgaged', (s) => (own(s, 0, ...NUSA), (tile(s, 'kupang').mortgaged = true)), 'build', 'kupang'],
    ['another city of the region is mortgaged', 'regionMortgaged', (s) => (own(s, 0, ...NUSA), (tile(s, 'labuan-bajo').mortgaged = true)), 'build', 'kupang'],
    ['another city comes first', 'even', (s) => (own(s, 0, ...NUSA), (tile(s, 'kupang').level = 1)), 'build', 'kupang'],
    ['there is a hotel already', 'full', (s) => (own(s, 0, ...NUSA), (tile(s, 'kupang').level = HOTEL)), 'build', 'kupang'],
    ['not enough money for a house', 'cash', (s) => (own(s, 0, ...NUSA), (s.players[0]!.cash = 29)), 'build', 'kupang'],
    ['nothing stands there', 'bare', (s) => own(s, 0, ...NUSA), 'sell', 'kupang'],
    ['it has a building', 'buildings', (s) => (own(s, 0, ...NUSA), (tile(s, 'kupang').level = 1)), 'mortgage', 'kupang'],
    ['the region has a building', 'regionBuildings', (s) => (own(s, 0, ...NUSA), (tile(s, 'kupang').level = 1)), 'mortgage', 'labuan-bajo'],
    ['not enough money to redeem', 'cash', (s) => (own(s, 0, 'kupang'), (tile(s, 'kupang').mortgaged = true), (s.players[0]!.cash = 32)), 'redeem', 'kupang'],
  ] as [string, string, (s: MatchState) => void, 'build' | 'sell' | 'mortgage' | 'redeem', string][])('%s', (_, reason, setup, what, id) => {
    const state = table(setup);
    expect(may(state, what, id)).toBe(false);
    expect(whyNot(state, 0, what, at(id))).toBe(reason);
  });

  it('and whatever has no reason against it is allowed, for every tile of many matches', () => {
    let looked = 0;
    for (let seed = 0; seed < 24; seed++) {
      const rolls = seeded(seed);
      const mode = (['klasik', 'normal'] as ModeId[])[seed % 2]!;
      playOut(createMatch({ mode, players: ['a', 'b', 'c'] }, rolls), ['careful', 'bold', 'sharp'], rolls, (state) => {
        if (state.step.type !== 'end') return;
        const options = legalActions(publicView(state), state.turn);
        for (const what of ['build', 'sell', 'mortgage', 'redeem'] as const) {
          for (const index of state.tiles.keys()) {
            if (state.tiles[index]!.owner !== state.turn) continue;
            const allowed = options.some((option) => option.type === what && option.tile === index);
            if (allowed !== (whyNot(state, state.turn, what, index) === null)) throw new Error(`${what} on ${index}`);
            looked++;
          }
        }
      });
    }
    expect(looked).toBeGreaterThan(10_000);
  });
});

describe('bots with the full rules', () => {
  const many = (styles: BotStyle[], matches = 60) => {
    const seen: GameEvent['type'][] = [];
    let hotels = 0;
    for (let seed = 0; seed < matches; seed++) {
      const rolls = seeded(seed + 500);
      playOut(createMatch({ mode: 'klasik', players: styles.map((_, i) => String(i)) }, rolls), styles, rolls, (state, events) => {
        if (housesLeft(state) < 0 || hotelsLeft(state) < 0) throw new Error('more buildings than there are');
        for (const event of events) {
          seen.push(event.type);
          if (event.type === 'built' && event.level === HOTEL) hotels++;
        }
      });
    }
    return { seen, hotels };
  };

  it('build hotels, never more buildings than there are, and play until one is left', () => {
    const { seen, hotels } = many(['careful', 'bold', 'sharp', 'careful']);
    expect(hotels).toBeGreaterThan(60);
    expect(seen.filter((type) => type === 'matchEnded')).toHaveLength(60);
  });
});
