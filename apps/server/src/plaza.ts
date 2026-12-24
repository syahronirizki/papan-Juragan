// The rules of the Plaza. No storage, sockets or clock in here: index.ts keeps what these functions return with the
// sockets, so that nothing is written down and the square is still there after the object has slept.
import { COIN_SPOTS, CRATES, ENTRANCES, inPlaza, PLAZA } from '@juragan/protocol';
import type { Crate, CrateNews, Pose } from '@juragan/protocol';

/** One player on the square. */
export interface Visit {
  at: Pose;
  /** How far the token may go right now, and when that was. It grows with time, as fast as a token can run. */
  credit: number;
  since: number;
}

/** A crate that was pushed: until when it is somebody's, and where and when they last stood beside it. */
interface Pushed extends CrateNews {
  when: number;
  left: { x: number; z: number; when: number };
}

/** What everyone on the square shares. */
export interface Square {
  /** Only those that were pushed; the others are where they always start. */
  crates: Pushed[];
  /** Which of the places have a coin. */
  coins: number[];
}

/** A slow line can hold messages back this long, in seconds, before the token counts as too fast. */
const PATIENCE = 2;
/** So many milliseconds after its player has run off a crate can still fall and roll. */
const SETTLE = 2000;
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

/**
 * Keeps the crates that a token here can have pushed, and says where the others really are. Without a place nothing
 * counts. A crate that its player has let go of may still fall, so for a moment it only has to be near where that was. Each crate follows one player at a time: when two push the same
 * one, both work out for themselves where it goes, and it cannot be in two places.
 */
export function push(square: Square, crates: readonly Crate[], token: Pose | null, by: string, now: number): { pushed: CrateNews[]; refused: CrateNews[] } {
  const [pushed, refused]: [CrateNews[], CrateNews[]] = [[], []];
  for (const crate of crates) {
    const known = square.crates.find(({ i }) => i === crate.i);
    const isTheirs = known && known.by !== by && now - known.when < PLAZA.hold;
    const isNear = (place: { x: number; z: number }) => Math.hypot(crate.x - place.x, crate.z - place.z) <= PLAZA.arm;
    const isBeside = token !== null && isNear(token);
    const falls = token && known?.by === by && now - known.left.when < SETTLE && isNear(known.left) ? known : null;
    if (!isTheirs && inPlaza(crate) && (isBeside || falls)) {
      const { when, left } = isBeside || !falls ? { when: now, left: { x: crate.x, z: crate.z, when: now } } : falls;
      square.crates = [...square.crates.filter(({ i }) => i !== crate.i), { ...crate, by, when, left }];
      pushed.push({ ...crate, by });
    } else refused.push(known ? newsOf(known) : atFirst(crate.i));
  }
  return { pushed, refused };
}

function atFirst(i: number): CrateNews {
  const [x, y, z] = CRATES[i]!;
  return { i, x, y, z, turn: [0, 0, 0, 1], by: '' };
}

export const newsOf = ({ when: _, left: __, ...crate }: Pushed): CrateNews => crate;
