// The Plaza: what the server and the players have to agree on. It has units of its own, three to a tile of the board.
import { z } from './zod.ts';

export const PLAZA = {
  /** From the middle of the square to the fence. */
  half: 12,
  /** Nothing gets higher than this. */
  top: 8,
  /** Half the width of a token. */
  radius: 0.45,
  /** The fastest a token goes, in units a second. */
  speed: 5,
  /** How many crates there are, and how far from a token one can still be that it pushes. */
  crates: 5,
  arm: 4,
  /** So many milliseconds after somebody pushed a crate it is still theirs, and nobody else's word about it counts. */
  hold: 300,
  /** How many coins lie around at a time, and how close a token has to come to take one. */
  coins: 5,
  reach: 0.9,
  /** Milliseconds between two messages of a token that moves. */
  beat: 100,
} as const;

/** Where a player comes in, by their place in the list of seats: x and z. */
export const ENTRANCES = [[-3, 10], [-1, 10], [1, 10], [3, 10]] as const;

/** Where coins can lie. The server moves a coin to another place when somebody takes it. */
export const COIN_SPOTS = [
  [-3, 0, 5], [5, 0, 1], [0, 0, -6], [-10, 0, 0], [8, 1.6, 7],
  [-10, 0, -10], [10, 0, -10], [10, 0, -1], [-10, 0, 10], [10.8, 0, 10.8], [4.5, 0.8, 7], [-4, 0, -3], [4.5, 0, -3.5], [0, 0, -10.5], [-6, 0, 0.5],
] as const;

/** The side of a crate. */
export const CRATE = 1.1;
/** Where the crates are at first: two with one on top, and two alone. */
export const CRATES = [[-7.1, CRATE / 2, 3], [-5.9, CRATE / 2, 3], [-6.5, CRATE * 1.5, 3], [-8.5, CRATE / 2, 7.5], [9.5, CRATE / 2, 2.5]] as const;

const coordinate = z.number().min(-1000).max(1000);
const place = { x: coordinate, y: coordinate, z: coordinate };
/** Where the feet of a token are, and which way it looks. */
export const poseSchema = z.strictObject({ ...place, turn: coordinate });
export type Pose = z.infer<typeof poseSchema>;

const part = z.number().min(-1.01).max(1.01);
/** A quaternion. Others divide by its length, so it has to have one. */
const turnSchema = z.tuple([part, part, part, part]).refine((parts) => Math.abs(Math.hypot(...parts) - 1) < 0.02);
/** A crate that was pushed: the middle of it, and how it is turned. */
export const crateSchema = z.strictObject({ i: z.int().min(0).max(PLAZA.crates - 1), ...place, turn: turnSchema });
export type Crate = z.infer<typeof crateSchema>;

/** Where a crate is, and whose word that is. */
export const crateNewsSchema = crateSchema.extend({ by: z.string() });
export type CrateNews = z.infer<typeof crateNewsSchema>;

/** Whether something can be there at all. */
export const inPlaza = ({ x, y, z }: { x: number; y: number; z: number }): boolean =>
  Math.abs(x) <= PLAZA.half && Math.abs(z) <= PLAZA.half && y >= -0.1 && y <= PLAZA.top;
