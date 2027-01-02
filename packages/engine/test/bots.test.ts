import { describe, expect, it } from 'vitest';
import { chooseMove, createMatch, isLegal, playOut, publicView, standings, tileIndex } from '../src/index.ts';
import type { BotStyle, Goods, MatchState, ModeId, Seat } from '../src/index.ts';
import { blank, landOn, nextCard, own, play, seeded, tile } from './helpers.ts';

const at = tileIndex;
const choose = (state: MatchState, seat: Seat, style: BotStyle = 'careful', seed = 1) => {
  const move = chooseMove(publicView(state), seat, style, seeded(seed));
  expect(isLegal(state, { ...move, seat }), `${move.type} is legal`).toBe(true);
  return move;
};
const goods = (some: Partial<Goods>): Goods => ({ cash: 0, tiles: [], passes: 0, ...some });
const ending = (setup: (state: MatchState) => void) => {
  const state = blank();
  state.step = { type: 'end' };
  setup(state);
  return state;
};

describe('bots', () => {
  it('buy what they can afford, and the bold one keeps less in reserve', () => {
    const { state } = landOn(blank(), 'padang');
    expect(choose(state, 0)).toEqual({ type: 'buy' });
    state.players[0]!.cash = 340;
    expect([choose(state, 0, 'careful'), choose(state, 0, 'bold')]).toEqual([{ type: 'decline' }, { type: 'buy' }]);
    state.players[0]!.cash = 100;
    expect(choose(state, 0, 'bold')).toEqual({ type: 'decline' });
  });

  it('bid up to what the tile is worth to them, then pass', () => {
    const auction = play(landOn(blank(), 'padang').state, 0, { type: 'decline' }).state;
    expect(choose(auction, 1)).toMatchObject({ type: 'bid' });
    auction.step = { type: 'auction', tile: at('padang'), bid: 400, bidder: 0, active: [0, 1] };
    expect(choose(auction, 1, 'bold')).toEqual({ type: 'pass' });
  });

  it('build where it is allowed while the reserve lasts, then end the turn', () => {
    const state = ending((s) => own(s, 0, 'kupang', 'labuan-bajo'));
    expect(choose(state, 0)).toEqual({ type: 'build', tile: at('labuan-bajo') });
    state.players[0]!.cash = 100;
    expect(choose(state, 0)).toEqual({ type: 'endTurn' });
  });

  it('keep more cash back when someone else can charge a high rent', () => {
    const { state } = landOn(blank(), 'padang');
    state.players[0]!.cash = 700;
    expect(choose(state, 0)).toEqual({ type: 'buy' });
    own(state, 1, 'jakarta');
    tile(state, 'jakarta').level = 2; // charges 500
    expect(choose(state, 0)).toEqual({ type: 'decline' });
  });

  it('redeem mortgages once they are rich again', () => {
    const state = ending((s) => {
      own(s, 0, 'padang');
      tile(s, 'padang').mortgaged = true;
    });
    expect(choose(state, 0)).toEqual({ type: 'redeem', tile: at('padang') });
  });

  it('leave Macet with a card first, and fly to a city they can buy', () => {
    const state = blank();
    Object.assign(state.players[0]!, { jam: 2, passes: ['k04'] });
    expect(choose(state, 0)).toEqual({ type: 'usePass' });
    Object.assign(state.players[0]!, { jam: 0, passes: [], flight: true, position: at('bandara') });
    expect(choose(state, 0)).toEqual({ type: 'fly', tile: at('jakarta') });
    for (const t of state.tiles) t.owner = 1;
    expect(choose(state, 0)).toEqual({ type: 'roll' });
  });

  it('pay to leave Macet early while there is land to buy, and roll later in the match', () => {
    const state = blank();
    state.players[0]!.jam = 2;
    expect(choose(state, 0)).toEqual({ type: 'payJam' });
    for (const t of state.tiles) t.owner = 0;
    expect(choose(state, 0)).toEqual({ type: 'roll' });
  });

  it('book a flight only when a free city is within budget', () => {
    const { state } = landOn(blank(), 'bandara');
    expect(choose(state, 0)).toEqual({ type: 'bookFlight' });
    for (const t of state.tiles) t.owner = 0;
    expect(choose(state, 0)).toEqual({ type: 'skipFlight' });
  });

  it('take the most valuable free upgrade, and settle debts', () => {
    const start = blank();
    own(start, 0, 'kupang', 'labuan-bajo');
    nextCard(start, 'r04');
    expect(choose(landOn(start, 'rezeki-14').state, 0)).toEqual({ type: 'freeBuild', tile: at('labuan-bajo') });
    start.players[0]!.cash = 10;
    expect(choose(landOn(start, 'pajak-parkir').state, 0)).toEqual({ type: 'settleDebt' });
  });

  it('swap a lonely city for one they need, with cash to even it out', () => {
    const state = ending((s) => {
      own(s, 0, 'padang', 'jakarta');
      own(s, 1, 'medan', 'bogor');
      s.players[0]!.cash = 85; // too little to pay for it
    });
    const offers = Array.from({ length: 60 }, (_, seed) => choose(state, 0, 'bold', seed)).filter((move) => move.type === 'offerTrade');
    expect(offers[0]).toMatchObject({ to: 1, give: { cash: 0, tiles: [expect.any(Number)] }, get: { tiles: [expect.any(Number)] } });
  });

  it('play a whole match, and stop with an error when something is wrong', () => {
    const rolls = seeded(3);
    const start = createMatch({ mode: 'cepat', players: ['a', 'b', 'c', 'd'] }, rolls);
    let actions = 0;
    const end = playOut(start, ['bold', 'careful', 'bold', 'careful'], rolls, () => void actions++);
    expect(end.step.type).toBe('over');
    expect(end.revision).toBe(actions);
    const broke = blank();
    broke.players[1]!.cash = -500;
    expect(() => playOut(broke, ['bold', 'bold'], seeded(1))).toThrow('Negative cash');
  });

  it('offer a trade that gives them a second city in a region', () => {
    const state = ending((s) => {
      own(s, 0, 'padang');
      own(s, 1, 'medan');
    });
    const moves = Array.from({ length: 60 }, (_, seed) => choose(state, 0, 'bold', seed));
    const offer = moves.find((move) => move.type === 'offerTrade');
    expect(offer).toMatchObject({ to: 1, get: { tiles: [at('medan')] } });
    expect(moves.some((move) => move.type === 'endTurn')).toBe(true); // not every turn
  });

  it('accept a trade that helps them and reject one that does not', () => {
    const start = blank();
    own(start, 0, 'padang');
    own(start, 1, 'medan');
    const answer = (cash: number) => {
      const offer = { type: 'offerTrade', to: 1, give: goods({ cash }), get: goods({ tiles: [at('medan')] }) } as const;
      return choose(play(start, 0, offer).state, 1).type;
    };
    expect([answer(100), answer(240), answer(500)]).toEqual(['rejectTrade', 'rejectTrade', 'acceptTrade']);
  });

  it('answer their own offers: what one bot proposes, another accepts', () => {
    const state = ending((s) => {
      own(s, 0, 'padang', 'semarang');
      own(s, 1, 'medan', 'yogyakarta');
    });
    const offers = Array.from({ length: 60 }, (_, seed) => choose(state, 0, 'careful', seed)).filter((move) => move.type === 'offerTrade');
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) expect(choose(play(state, 0, offer).state, 1).type).toBe('acceptTrade');
  });
});

describe('the sharp bot', () => {
  it('keeps only what the next roll can cost', () => {
    const { state } = landOn(blank(), 'padang');
    own(state, 1, 'jakarta');
    tile(state, 'jakarta').level = 2; // charges 500
    state.players[0]!.cash = 400;
    // Too far away for the next roll.
    expect([choose(state, 0), choose(state, 0, 'sharp')]).toEqual([{ type: 'decline' }, { type: 'buy' }]);
    // Seven tiles ahead, where one roll in six ends.
    Object.assign(state.tiles[(state.players[0]!.position + 7) % state.tiles.length]!, { owner: 1 });
    Object.assign(state.players[0]!, { position: at('jakarta') - 7, cash: 700 });
    expect(choose(state, 0, 'sharp')).toEqual({ type: 'decline' });
  });

  it('mortgages before it borrows, and borrows before it sells a building', () => {
    const start = blank();
    own(start, 0, 'kupang', 'labuan-bajo', 'padang');
    tile(start, 'kupang').level = 1;
    start.players[0]!.cash = 10;
    const { state } = landOn(start, 'pajak-parkir');
    expect(choose(state, 0, 'sharp')).toEqual({ type: 'mortgage', tile: at('labuan-bajo') });
    for (const id of ['labuan-bajo', 'padang']) tile(state, id).mortgaged = true;
    expect(choose(state, 0, 'sharp')).toEqual({ type: 'borrow' });
    state.players[0]!.loan = 50;
    expect(choose(state, 0, 'sharp')).toEqual({ type: 'settleDebt' });
  });

  it('looks for a trade more often than the others', () => {
    const state = ending((s) => {
      own(s, 0, 'padang');
      own(s, 1, 'medan');
    });
    const offers = (style: BotStyle) => Array.from({ length: 300 }, (_, seed) => choose(state, 0, style, seed)).filter(({ type }) => type === 'offerTrade').length;
    expect(offers('sharp')).toBeGreaterThan(offers('bold') * 2);
  });

  it.each(['cepat', 'normal', 'tuntas', 'klasik'] as ModeId[])('wins %s far more often than its share against three others', (mode) => {
    const MATCHES = 300;
    let wins = 0;
    for (let seed = 0; seed < MATCHES; seed++) {
      const rolls = seeded(seed);
      const styles = Array.from({ length: 4 }, (_, i): BotStyle => (i === seed % 4 ? 'sharp' : i % 2 ? 'careful' : 'bold'));
      const end = playOut(createMatch({ mode, players: ['a', 'b', 'c', 'd'] }, rolls), styles, rolls);
      if (standings(end)[0]!.seat === seed % 4) wins++;
    }
    expect(wins / MATCHES).toBeGreaterThan(0.4); // its share is a quarter
  }, 60_000);
});
