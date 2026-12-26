import { mortgageValue, netWorth, publicView, rentFor, reduce, tileIndex, TILES, type MatchState } from '@juragan/engine';
import { describe, expect, it } from 'vitest';
import { blank, own, play, tile } from '../../../packages/engine/test/helpers';
import { after, afterTrade, gains } from '../src/preview';

const at = (state: MatchState, step: MatchState['step']): MatchState => ({ ...state, step });

describe('what a move would lead to', () => {
  const state = at(blank(), { type: 'end' });
  own(state, 0, 'padang', 'palembang');

  it('is what the engine makes of it, without touching the state', () => {
    const before = structuredClone(state);
    const move = { type: 'build', tile: tileIndex('padang') } as const;
    const next = after(publicView(state), 0, move)!;
    const real = reduce(state, { ...move, seat: 0 }, () => 0);
    expect(next).toEqual(real.ok && publicView(real.state));
    expect(rentFor(next, move.tile)).toBeGreaterThan(rentFor(state, move.tile));
    expect(state).toEqual(before);
  });

  it('is nothing when the move is not allowed', () => {
    expect(after(publicView(state), 0, { type: 'build', tile: tileIndex('medan') })).toBeNull();
  });
});

describe('selling to pay a debt', () => {
  const state = at(blank(), { type: 'debt' });
  own(state, 0, 'ubud');
  Object.assign(state.players[0]!, { cash: 40, position: tileIndex('macet') });
  Object.assign(state, { debts: [{ seat: 0, to: null, amount: 50, reason: 'jam' }] });

  it('shows the money it brings, and not where the move that is still owed would end', () => {
    for (let owedMove = 3; owedMove <= 11; owedMove++) {
      const next = after(publicView({ ...state, owedMove }), 0, { type: 'mortgage', tile: tileIndex('ubud') })!;
      const { price } = TILES[tileIndex('ubud')] as { price: number };
      expect(next.players[0], `${owedMove} steps`).toMatchObject({ cash: 40 + mortgageValue(price), position: tileIndex('macet') });
      expect(next.tiles[tileIndex('ubud')]!.mortgaged).toBe(true);
    }
  });

  it('works for a player whose turn it is not', () => {
    const other = { ...publicView(state), turn: 1 };
    expect(after(other, 0, { type: 'mortgage', tile: tileIndex('ubud') })!.players[0]!.cash).toBeGreaterThan(40);
  });
});

describe('what a trade would lead to', () => {
  const state = at(blank(3), { type: 'end' });
  own(state, 0, 'padang', 'palembang', 'ambon');
  own(state, 1, 'medan', 'sorong');
  const trade = { from: 0, to: 1, give: { cash: 50, tiles: [tileIndex('ambon')], passes: 0 }, get: { cash: 0, tiles: [tileIndex('medan')], passes: 0 } };

  it('is the same before it was offered and after', () => {
    const next = afterTrade(publicView(state), trade)!;
    expect(next.tiles[tileIndex('medan')]!.owner).toBe(0);
    expect(next.players.map(({ cash }) => cash)).toEqual([1150, 1250, 1200]);
    const offered = play(state, 0, { type: 'offerTrade', to: 1, give: trade.give, get: trade.get }).state;
    const later = afterTrade(publicView(offered), trade)!;
    expect(later.players).toEqual(next.players);
    expect(later.tiles).toEqual(next.tiles);
  });

  it('is nothing when it is not possible', () => {
    expect(afterTrade(publicView(state), { ...trade, give: { cash: 0, tiles: [], passes: 0 }, get: { cash: 0, tiles: [], passes: 0 } })).toBeNull();
    expect(afterTrade(publicView(state), { ...trade, give: { ...trade.give, cash: 5000 } })).toBeNull();
  });

  it('tells which regions somebody completes, and where building becomes possible', () => {
    const before = publicView(state);
    const next = afterTrade(before, trade)!;
    expect(gains(before, next, 0)).toEqual({ complete: ['sumatra'], buildable: [] }); // two cities there already
    expect(gains(before, next, 1)).toEqual({ complete: [], buildable: ['timur'] });
    expect(gains(before, before, 0)).toEqual({ complete: [], buildable: [] });
  });
});

it('in Klasik a whole region is what allows building, and only without a mortgage in it', () => {
  const state = at(blank(3, 'klasik'), { type: 'end' });
  own(state, 0, 'ambon');
  own(state, 1, 'sorong', 'jayapura');
  const give = { cash: 100, tiles: [], passes: 0 };
  const get = (id: string) => ({ cash: 0, tiles: [tileIndex(id)], passes: 0 });
  const two = afterTrade(publicView(state), { from: 0, to: 1, give, get: get('sorong') })!;
  expect(gains(publicView(state), two, 0)).toEqual({ complete: [], buildable: [] });
  const three = (before: typeof two) => gains(before, afterTrade(before, { from: 0, to: 1, give, get: get('jayapura') })!, 0);
  expect(three(two)).toEqual({ complete: ['timur'], buildable: ['timur'] });
  const pawned = { ...two, tiles: two.tiles.map((tile, index) => (index === tileIndex('ambon') ? { ...tile, mortgaged: true } : tile)) };
  expect(three(pawned)).toEqual({ complete: ['timur'], buildable: [] });
});

it('a mortgaged tile that comes back costs money and nothing else', () => {
  const state = at(blank(), { type: 'end' });
  own(state, 0, 'ubud');
  tile(state, 'ubud').mortgaged = true;
  const next = after(publicView(state), 0, { type: 'redeem', tile: tileIndex('ubud') })!;
  expect(next.tiles[tileIndex('ubud')]!.mortgaged).toBe(false);
  expect(netWorth(next, 0)).toBeLessThanOrEqual(netWorth(state, 0) + 200);
});
