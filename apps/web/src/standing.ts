// How the players stand during a match, by the same count that makes the ranking at the end.
import { REGION_TILES, standings, TILES, type PublicState, type Seat } from '@juragan/engine';

/** 1 is the best. Players who have exactly the same share a place. */
export function placeOf(state: PublicState, seat: Seat): number {
  const all = standings(state);
  const own = all.findIndex((one) => one.seat === seat);
  if (state.players[seat]!.out !== null) return own + 1;
  return all.findIndex(({ netWorth, cash }) => netWorth === all[own]!.netWorth && cash === all[own]!.cash) + 1;
}

/** Null while two are level at the top. */
export function leader(state: PublicState): Seat | null {
  const [first, second] = standings(state);
  return first!.netWorth === second!.netWorth && first!.cash === second!.cash ? null : first!.seat;
}

const REGION_ORDER = [...new Set(TILES.flatMap((tile) => (tile.type === 'city' ? [tile.region] : [])))];

/** How far this player is with each region, always in the order of the board. */
export function regionsOf(state: PublicState, seat: Seat): { region: string; has: 'none' | 'some' | 'all' }[] {
  return REGION_ORDER.map((region) => {
    const owned = REGION_TILES[region]!.map((tile) => state.tiles[tile]!.owner === seat);
    return { region, has: owned.every(Boolean) ? 'all' : owned.some(Boolean) ? 'some' : 'none' };
  });
}

/** How many cities of its region the one who gets this tile has already, and whether it is the last one missing. Null when it is no city. */
export function progress(state: PublicState, tile: number, to: Seat): { region: string; has: number; of: number; completes: boolean } | null {
  const info = TILES[tile]!;
  if (info.type !== 'city') return null;
  const all = REGION_TILES[info.region]!;
  const has = all.filter((one) => state.tiles[one]!.owner === to).length;
  return { region: info.region, has, of: all.length, completes: state.tiles[tile]!.owner !== to && has === all.length - 1 };
}

export interface Holding {
  /** Null for the transports. */
  region: string | null;
  tiles: number[];
  /** How many there are in all. */
  of: number;
}

/** What this player owns, region by region in the order of the board, and the transports at the end. */
export function holdings(state: PublicState, seat: Seat): Holding[] {
  const found = new Map<string | null, Holding>();
  const all = [...TILES.filter(({ type }) => type === 'city'), ...TILES.filter(({ type }) => type === 'transport')];
  for (const tile of all) {
    const region = tile.type === 'city' ? tile.region : null;
    const holding = found.get(region) ?? { region, tiles: [], of: 0 };
    found.set(region, holding);
    holding.of++;
    if (state.tiles[tile.index]!.owner === seat) holding.tiles.push(tile.index);
  }
  return [...found.values()].filter(({ tiles }) => tiles.length > 0);
}
