import { createMatch, netWorth, playOut, publicView, REGION_TILES, TILES, type PublicState } from '@juragan/engine';
import { describe, expect, it } from 'vitest';
import { seeded } from '../../../packages/engine/test/helpers';
import { holdings, leader, placeOf, progress, regionsOf } from '../src/standing';

const start = (seats: number, seed = 1) => createMatch({ mode: 'cepat', players: ['a', 'b', 'c', 'd'].slice(0, seats) }, seeded(seed));
const seatsOf = ({ players }: PublicState) => players.map((_, seat) => seat);

describe('how a player stands', () => {
  it.each([2, 3, 4])('is in the end exactly the ranking of the results (%i players)', (count) => {
    const styles = (['bold', 'careful', 'bold', 'careful'] as const).slice(0, count);
    let ties = 0;
    for (let seed = 1; seed < 160; seed += 2) {
      const end = publicView(playOut(start(count, seed), styles, seeded(seed + 1)));
      if (end.step.type !== 'over') throw new Error('not over');
      const { ranking } = end.step;
      if (new Set(ranking.map(({ seat, netWorth, cash }) => (end.players[seat]!.out === null ? `${netWorth} ${cash}` : seat))).size < count) ties++;
      else {
        expect(ranking.map(({ seat }) => placeOf(end, seat))).toEqual(ranking.map((_, i) => i + 1));
        expect(leader(end)).toBe(ranking[0]!.seat);
      }
    }
    expect(ties).toBeLessThan(5);
  });

  it('is shared by players who have the same, and then nobody leads', () => {
    const state = publicView(start(4));
    // Without the tiles that everybody is dealt at the start, which differ in price.
    const even = { ...state, tiles: state.tiles.map((tile) => ({ ...tile, owner: null })), players: state.players.map((player) => ({ ...player, cash: 1000 })) };
    expect(seatsOf(even).map((seat) => placeOf(even, seat))).toEqual([1, 1, 1, 1]);
    expect(leader(even)).toBeNull();
    const ahead = { ...even, players: even.players.map((player, seat) => ({ ...player, cash: seat === 2 ? 1010 : 1000 })) };
    expect(leader(ahead)).toBe(2);
    expect(seatsOf(ahead).map((seat) => placeOf(ahead, seat))).toEqual([2, 2, 1, 2]);
  });

  it('goes by what everything is worth, not by cash', () => {
    const state = publicView(start(2));
    const tiles = state.tiles.map((tile, index) => (REGION_TILES.jakarta!.includes(index) ? { ...tile, owner: 0, level: 4 } : tile));
    const rich = { ...state, tiles, players: state.players.map((player, seat) => ({ ...player, cash: seat === 0 ? 10 : 900 })) };
    expect(netWorth(rich, 0)).toBeGreaterThan(netWorth(rich, 1));
    expect(leader(rich)).toBe(0);
  });

  it('lists every tile of a player once, by region and round the board', () => {
    const state = publicView(start(4));
    const transports = TILES.flatMap(({ type, index }) => (type === 'transport' ? [index] : []));
    const mine = [...REGION_TILES.bali!, REGION_TILES.jawa![1]!, transports[3]!, transports[0]!];
    const owned = { ...state, tiles: state.tiles.map((tile, index) => ({ ...tile, owner: mine.includes(index) ? 1 : index === REGION_TILES.jawa![0] ? 0 : null })) };
    expect(holdings(owned, 1)).toEqual([
      ...[
        { region: 'jawa', tiles: [REGION_TILES.jawa![1]], of: REGION_TILES.jawa!.length },
        { region: 'bali', tiles: REGION_TILES.bali, of: REGION_TILES.bali!.length },
      ].sort((a, b) => a.tiles![0]! - b.tiles![0]!),
      { region: 'transport', tiles: [transports[0], transports[3]], of: 4 },
    ]);
    expect(holdings(owned, 2)).toEqual([]);
    const classic = publicView(createMatch({ mode: 'klasik', players: ['a', 'b'] }, seeded(1)));
    const water = TILES.findIndex(({ id }) => id === 'waduk-jatiluhur');
    classic.tiles[water]!.owner = 0;
    expect(holdings(classic, 0)).toEqual([{ region: 'utility', tiles: [water], of: 2 }]);
  });

  it('tells what a tile is good for in the hands of somebody else', () => {
    const state = publicView(start(3));
    const [first, second, third] = REGION_TILES.jawa!;
    const owners = new Map([[first, 0], [second, 0], [third, 1]]);
    const owned = { ...state, tiles: state.tiles.map((tile, index) => ({ ...tile, owner: owners.get(index) ?? null })) };
    const of = REGION_TILES.jawa!.length;
    expect(of).toBe(3); // or the lines below do not say what they mean
    expect(progress(owned, third!, 0)).toEqual({ region: 'jawa', has: 2, of, completes: true });
    expect(progress(owned, first!, 1)).toEqual({ region: 'jawa', has: 1, of, completes: false });
    expect(progress(owned, third!, 2)).toEqual({ region: 'jawa', has: 0, of, completes: false });
    // A region of two is complete with the second one.
    const pair = Object.values(REGION_TILES).find((tiles) => tiles.length === 2);
    if (pair) expect(progress({ ...state, tiles: state.tiles.map((tile, index) => ({ ...tile, owner: index === pair[0] ? 0 : 1 })) }, pair[1]!, 0)).toMatchObject({ has: 1, completes: true });
    for (const { type, index } of TILES) if (type !== 'city') expect(progress(owned, index, 0)).toBeNull();
  });

  it('tells for each of the eight regions whether a player has nothing, a part or all of it', () => {
    const state = publicView(start(4));
    const mine = [...REGION_TILES.bali!, REGION_TILES.jawa![1]!];
    const owned = { ...state, tiles: state.tiles.map((tile, index) => ({ ...tile, owner: mine.includes(index) ? 1 : index === REGION_TILES.jawa![0] ? 0 : null })) };
    const regions = regionsOf(owned, 1);
    // Always the same order, that of the board, so that a place means a region.
    expect(regions.map(({ region }) => region)).toEqual([...new Set(TILES.flatMap((tile) => (tile.type === 'city' ? [tile.region] : [])))]);
    expect(regions).toHaveLength(8);
    expect(regions.filter(({ has }) => has === 'all').map(({ region }) => region)).toEqual(['bali']);
    expect(regions.filter(({ has }) => has === 'some').map(({ region }) => region)).toEqual(['jawa']);
    expect(regionsOf(owned, 2).every(({ has }) => has === 'none')).toBe(true);
  });
});
