// What the results screen tells about a match besides who won. Counted from the events while it is played.
import { TILES } from './board.ts';
import type { GameEvent, PublicState, Seat } from './types.ts';

export interface Highlights {
  /** The most expensive single rent. */
  rent: { from: Seat; to: Seat; tile: number; amount: number } | null;
  /** The tile that brought in the most rent altogether. */
  earner: { tile: number; amount: number } | null;
  /** The tile where tokens stopped most often. */
  busiest: { tile: number; visits: number } | null;
}

export interface Tally {
  rent: Highlights['rent'];
  /** By tile. */
  earned: number[];
  visits: number[];
}

export const newTally = (): Tally => ({ rent: null, earned: TILES.map(() => 0), visits: TILES.map(() => 0) });

/** Adds what happened in one action. `before` is the state it was done in: rent is paid where the payer stands. */
export function count({ rent, earned, visits }: Tally, events: readonly GameEvent[], before: PublicState): Tally {
  const at = before.players.map(({ position }) => position);
  const next: Tally = { rent, earned: [...earned], visits: [...visits] };
  for (const event of events) {
    if (event.type === 'tokenMoved') next.visits[(at[event.seat] = event.to)]!++;
    if (event.type !== 'paid' || event.reason !== 'rent' || event.to === null) continue;
    const { seat: from, to, amount } = event;
    const tile = at[from]!;
    next.earned[tile]! += amount;
    if (amount > (next.rent?.amount ?? 0)) next.rent = { from, to, tile, amount };
  }
  return next;
}

export function highlightsOf({ rent, earned, visits }: Tally): Highlights {
  const [amount, most] = [Math.max(...earned), Math.max(...visits)];
  return {
    rent,
    earner: amount > 0 ? { tile: earned.indexOf(amount), amount } : null,
    busiest: most > 0 ? { tile: visits.indexOf(most), visits: most } : null,
  };
}
