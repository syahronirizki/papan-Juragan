import { describe, expect, it } from 'vitest';
import { count, createMatch, highlightsOf, netWorth, newTally, playOut, publicView, tileIndex, TILES, worthOf } from '../src/index.ts';
import type { GameEvent, MatchState, Tally } from '../src/index.ts';
import { blank, landOn, own, play, seeded, tile } from './helpers.ts';

const at = tileIndex;

describe('what a player is worth', () => {
  it('is cash, land and buildings, and together they are the net worth', () => {
    const state = blank();
    own(state, 0, 'kupang', 'labuan-bajo', 'dermaga-merak', 'sorong');
    tile(state, 'kupang').level = 2;
    tile(state, 'sorong').mortgaged = true;
    expect(worthOf(state, 0)).toEqual({ cash: 1200, land: 60 + 80 + 180 + 55, buildings: 2 * 30, loan: 0 });
    expect(worthOf(state, 1)).toEqual({ cash: 1200, land: 0, buildings: 0, loan: 0 });
  });

  it('adds up at any moment of a match', () => {
    playOut(createMatch({ mode: 'cepat', players: ['a', 'b', 'c'] }, seeded(5)), ['bold', 'careful', 'bold'], seeded(6), (state) => {
      state.players.forEach((_, seat) => {
        const { cash, land, buildings, loan } = worthOf(state, seat);
        expect(cash + land + buildings - loan).toBe(netWorth(state, seat));
      });
    });
  });
});

describe('highlights', () => {
  const after = (tally: Tally, before: MatchState, { state, events }: { state: MatchState; events: GameEvent[] }) => ({ state, tally: count(tally, events, publicView(before)) });

  it('has nothing to tell before anything happened', () => {
    expect(highlightsOf(newTally())).toEqual({ rent: null, earner: null, busiest: null });
  });

  it('knows the most expensive rent, the tile that earned most and the busiest tile', () => {
    const start = blank();
    own(start, 1, 'jakarta', 'kupang');
    tile(start, 'jakarta').level = 2;
    // Seat 0 stops at Jakarta once and pays 500.
    const jakarta = landOn(start, 'jakarta');
    let tally = count(newTally(), jakarta.events, publicView(start));
    expect(highlightsOf(tally)).toEqual({
      rent: { from: 0, to: 1, tile: at('jakarta'), amount: 500 },
      earner: { tile: at('jakarta'), amount: 500 },
      busiest: { tile: at('jakarta'), visits: 1 },
    });
    // Twice at Kupang for 5 changes only which tile is the busiest.
    for (let i = 0; i < 2; i++) tally = count(tally, landOn(start, 'kupang').events, publicView(start));
    expect(highlightsOf(tally)).toMatchObject({ rent: { amount: 500 }, earner: { tile: at('jakarta') }, busiest: { tile: at('kupang'), visits: 2 } });
  });

  it('counts a rent that could only be paid after selling something', () => {
    const state = blank();
    own(state, 1, 'jakarta');
    own(state, 0, 'bogor');
    tile(state, 'jakarta').level = 1;
    state.players[0]!.cash = 100;
    const landed = after(newTally(), state, landOn(state, 'jakarta'));
    expect(landed.state.step.type).toBe('debt');
    expect(highlightsOf(landed.tally).rent).toBeNull();
    const paid = after(landed.tally, landed.state, play(landed.state, 0, { type: 'mortgage', tile: at('bogor') }));
    expect(highlightsOf(paid.tally).rent).toEqual({ from: 0, to: 1, tile: at('jakarta'), amount: 200 });
  });

  it('does not count taxes, cards or being sent to Macet as rent', () => {
    const state = blank();
    const { events } = landOn(state, TILES.find(({ type }) => type === 'tax')!.id);
    expect(highlightsOf(count(newTally(), events, publicView(state)))).toMatchObject({ rent: null, earner: null, busiest: { visits: 1 } });
  });

  it('leaves the old tally as it was', () => {
    const state = blank();
    const tally = newTally();
    count(tally, landOn(state, 'kupang').events, publicView(state));
    expect(tally).toEqual(newTally());
  });
});
