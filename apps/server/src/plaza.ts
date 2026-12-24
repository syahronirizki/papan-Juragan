// The rules of the Plaza. No storage, sockets or clock in here: index.ts keeps what these functions return with the
// sockets, so that nothing is written down and the square is still there after the object has slept.
import { COIN_SPOTS, ENTRANCES, inPlaza, PLAZA } from '@juragan/protocol';
import type { Crate, Pose } from '@juragan/protocol';

/** One player on the square. */
export interface Visit {
  at: Pose;
  /** How far the token may go right now, and when that was. It grows with time, as fast as a token can run. */
  credit: number;
  since: number;
}

/** What everyone on the square shares. */
export interface Square {
  /** Only those that were pushed; the others are where they always start. */
  crates: Crate[];
  /** Which of the places have a coin. */
  coins: number[];
}

/** A slow line can hold messages back this long, in seconds, before the token counts as too fast. */
const PATIENCE = 2;
/** For rounding, and for a push from somebody else. */
const LEEWAY = 1.15;

export const newSquare = (): Square => ({ crates: [], coins: Array.from({ length: PLAZA.coins }, (_, i) => i) });

export function enter(place: number, now: number): Visit {
  const [x, z] = ENTRANCES[place]!;
  return { at: { x, y: 0, z, turn: Math.PI }, credit: 1, since: now };
}

/** Goes to a place if it can be reached by now. Returns false, and stays, if not. */
export function goTo(visit: Visit, at: Pose, now: number): boolean {
  visit.credit = Math.min(visit.credit + ((now - visit.since) / 1000) * PLAZA.speed * LEEWAY, PATIENCE * PLAZA.speed);
  visit.since = now;
  const way = Math.hypot(at.x - visit.at.x, at.z - visit.at.z);
  if (way > visit.credit || !inPlaza(at)) return false;
  visit.credit -= way;
  visit.at = at;
  return true;
}

/** Takes the coin that lies here, if there is one, and puts it where none is. */
export function takeCoin({ coins }: Square, { x, y, z }: Pose, randomBelow: (limit: number) => number): boolean {
  const taken = coins.findIndex((spot) => {
    const [coinX, coinY, coinZ] = COIN_SPOTS[spot]!;
    return Math.hypot(x - coinX, y - coinY, z - coinZ) <= PLAZA.reach;
  });
  if (taken < 0) return false;
  const free = COIN_SPOTS.map((_, spot) => spot).filter((spot) => !coins.includes(spot));
  coins[taken] = free[randomBelow(free.length)]!;
  return true;
}

/** Keeps the crates that a token here can have pushed. Returns those. */
export function push(square: Square, crates: readonly Crate[], { x, z }: Pose): Crate[] {
  const pushed = crates.filter((crate) => inPlaza(crate) && Math.hypot(crate.x - x, crate.z - z) <= PLAZA.arm);
  if (pushed.length > 0) square.crates = [...square.crates.filter(({ i }) => pushed.every((crate) => crate.i !== i)), ...pushed];
  return pushed;
}
