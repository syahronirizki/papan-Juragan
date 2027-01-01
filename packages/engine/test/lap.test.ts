// Normal since patch 1.0.14: after one lap a player builds wherever they own a city, and above Mal there is a Landmark.
import { describe, expect, it, test } from 'vitest';
import { legalActions, netWorth, rentFor, tileIndex, TILES, whyNot, type CityTile, type MatchState, type ModeId, type Seat } from '../src/index.ts';
import { blank, landOn, nextCard, own, play, refuse, tile } from './helpers.ts';

/** In the middle of the first player's turn, with one city of Sumatra. */
function atEnd(lapped = true, mode: ModeId = 'normal'): MatchState {
  const state = blank(2, mode);
  own(state, 0, 'padang');
  state.step = { type: 'end' };
  if (lapped) state.players[0]!.lapped = true;
  return state;
}
const padang = tileIndex('padang');
const buildable = (state: MatchState, seat: Seat = 0) => legalActions(state, seat).flatMap((option) => (option.type === 'build' ? [TILES[option.tile]!.id] : []));

describe('the first lap', () => {
  it('counts when a roll leads past Gajian', () => {
    const { state } = landOn(blank(), 'kupang');
    expect(state.players.map(({ lapped }) => lapped)).toEqual([true, undefined]);
  });

  it('counts when a roll ends on Gajian', () => {
    expect(landOn(blank(), 'gajian').state.players[0]!.lapped).toBe(true);
  });

  it('counts on a flight and for a card that leads forward', () => {
    const flying = blank();
    Object.assign(flying.players[0]!, { position: tileIndex('bandara'), flight: true });
    expect(play(flying, 0, { type: 'fly', tile: tileIndex('kupang') }).state.players[0]!.lapped).toBe(true);
    const lucky = blank();
    nextCard(lucky, 'r07'); // straight to Gajian
    expect(landOn(lucky, 'rezeki-14').state.players[0]!.lapped).toBe(true);
  });

  it('does not count before that, nor on the way to Macet', () => {
    expect(landOn(blank(), 'medan').state.players[0]!.lapped).toBeUndefined();
    const jammed = blank();
    nextCard(jammed, 'k03');
    const { state } = landOn(jammed, 'kabar-21');
    expect(state.players[0]).toMatchObject({ position: tileIndex('macet') });
    expect(state.players[0]!.lapped).toBeUndefined();
  });

  it.each(['cepat', 'tuntas', 'klasik'] as const)('means nothing in %s', (mode) => {
    expect(landOn(blank(2, mode), 'kupang').state.players[0]!.lapped).toBeUndefined();
  });
});

describe('building after one lap', () => {
  it('needs no second city in the region', () => {
    expect(buildable(atEnd())).toEqual(['padang']);
    expect(play(atEnd(), 0, { type: 'build', tile: padang }).state.tiles[padang]!.level).toBe(1);
  });

  it('is refused before that, and the reason is the region', () => {
    const state = atEnd(false);
    expect(whyNot(state, 0, 'build', padang)).toBe('region');
    refuse(state, 0, { type: 'build', tile: padang });
  });

  it('still works with two cities before that, evenly', () => {
    const state = atEnd(false);
    own(state, 0, 'medan');
    expect(buildable(state)).toEqual(['padang', 'medan']);
    tile(state, 'padang').level = 1;
    expect(buildable(state)).toEqual(['medan']);
  });

  it('asks only whoever builds: the lap of somebody else does not help', () => {
    const state = atEnd(false);
    state.players[1]!.lapped = true;
    expect(buildable(state)).toEqual([]);
  });

  it('lets the levels differ, and sells from any of them', () => {
    const state = atEnd();
    own(state, 0, 'medan');
    tile(state, 'padang').level = 3;
    tile(state, 'medan').level = 1;
    expect(buildable(state)).toEqual(['padang', 'medan']);
    for (const id of ['padang', 'medan']) expect(whyNot(state, 0, 'sell', tileIndex(id))).toBeNull();
    expect(play(state, 0, { type: 'sell', tile: tileIndex('medan') }).state.tiles[tileIndex('medan')]!.level).toBe(0);
  });

  it('is not possible on a mortgaged city, nor without the money', () => {
    const state = atEnd();
    tile(state, 'padang').mortgaged = true;
    expect(whyNot(state, 0, 'build', padang)).toBe('mortgaged');
    const poor = atEnd();
    poor.players[0]!.cash = 109;
    expect(whyNot(poor, 0, 'build', padang)).toBe('cash');
  });

  it('counts for the card that builds for nothing as well', () => {
    const state = atEnd();
    state.step = { type: 'freeBuild' };
    expect(legalActions(state, 0)).toEqual([{ type: 'freeBuild', tile: padang }]);
  });

  it.each(['cepat', 'tuntas', 'klasik'] as const)('stays as it was in %s, also after a lap', (mode) => {
    const start = blank(2, mode);
    own(start, 0, 'padang');
    const { state } = landOn(start, 'gajian');
    expect(whyNot(state, 0, 'build', padang)).toBe('region');
  });
});

describe('a Landmark', () => {
  const high = (level: number): MatchState => {
    const state = atEnd();
    tile(state, 'padang').level = level;
    return state;
  };
  const { build, hotel, rent } = TILES[padang] as CityTile;

  it('comes after Mal, for the price of any other level', () => {
    const { state, events } = play(high(4), 0, { type: 'build', tile: padang });
    expect(state.tiles[padang]!.level).toBe(5);
    expect(state.players[0]!.cash).toBe(1200 - build);
    expect(events).toEqual([{ type: 'built', seat: 0, tile: padang, level: 5, amount: build }]);
  });

  it('is the last level', () => {
    expect(whyNot(high(5), 0, 'build', padang)).toBe('full');
  });

  it('earns more than a Mal, and a quarter more again with the whole region', () => {
    const state = high(5);
    expect(rentFor(state, padang)).toBe(hotel);
    expect(hotel).toBeGreaterThan(rent[4]!);
    own(state, 0, 'palembang', 'medan');
    expect(rentFor(state, padang)).toBe(Math.floor(hotel * 1.25));
    state.turn = 1;
    state.step = { type: 'roll' };
    state.players[1]!.cash = 5000;
    expect(landOn(state, 'padang').state.players[1]!.cash).toBe(5000 - Math.floor(hotel * 1.25));
  });

  it('counts for what one owns, and sells back to a Mal for half of its price', () => {
    const state = high(5);
    expect(netWorth(state, 0) - netWorth(high(4), 0)).toBe(build);
    const sold = play(state, 0, { type: 'sell', tile: padang });
    expect(sold.state.tiles[padang]!.level).toBe(4);
    expect(sold.state.players[0]!.cash).toBe(1200 + Math.floor(build / 2));
  });

  it('can stand on every city at once: there is no stock that runs out', () => {
    const state = atEnd();
    TILES.forEach((one, index) => {
      if (one.type === 'city' && index !== padang) state.tiles[index] = { owner: 0, level: 5, mortgaged: false };
    });
    tile(state, 'padang').level = 4;
    expect(whyNot(state, 0, 'build', padang)).toBeNull();
  });

  test.each(['cepat', 'tuntas'] as const)('does not exist in %s', (mode) => {
    const state = atEnd(false, mode);
    own(state, 0, 'medan');
    for (const id of ['padang', 'medan']) tile(state, id).level = 4;
    expect(whyNot(state, 0, 'build', padang)).toBe('full');
  });
});
