// Showing a throw: the recorded motion, with the picture turned inside each die so that the server's number ends on top.
import { Quaternion, Vector3 } from 'three';
import { DISH } from './layout.ts';
import { FLOOR, GRAVITY, reach, STEP, STRIDE, type Throw } from './throw.ts';

export { GRAVITY, type Throw };
export { throwDice } from './throw.ts';

/** Where each number is on the model, from 1 to 6. */
export const FACES = [new Vector3(0, 1, 0), new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, -1, 0)] as const;

export const secondsOf = ({ frames }: Throw): number => (frames.length / STRIDE - 1) * STEP;

/** Slower than this, in units a second, a die only rolls. */
const SOFTEST = 0.35;
/** As hard as a die ever hits the tray. */
const HARDEST = 3.5;

/** The moments when a die falls on the tray and comes up again, and how loud that is. In order of time. */
export function knocksOf({ frames }: Throw): { at: number; loudness: number }[] {
  const knocks: { at: number; loudness: number }[] = [];
  const height = (frame: number, die: number) => frames[frame * STRIDE + die * 7 + 1]!;
  for (let frame = 2; frame < frames.length / STRIDE; frame++)
    for (const die of [0, 1]) {
      const down = (height(frame - 2, die) - height(frame - 1, die)) / STEP;
      if (down > SOFTEST && height(frame, die) >= height(frame - 1, die)) knocks.push({ at: (frame - 1) * STEP, loudness: Math.min(down / HARDEST, 1) });
    }
  return knocks;
}

/** Turns the picture inside the die: the face `wanted` moves to where the face `landed` is. */
export const turnFor = (landed: number, wanted: number, out: Quaternion): Quaternion => out.setFromUnitVectors(FACES[wanted - 1]!, FACES[landed - 1]!);

const next = new Quaternion();

/** Where a die is at this moment, between two recorded steps if need be. After the end it lies still. */
export function poseOf({ frames }: Throw, die: 0 | 1, seconds: number, position: Vector3, rotation: Quaternion): Vector3 {
  const last = frames.length / STRIDE - 1;
  const at = Math.min(Math.max(seconds / STEP, 0), last);
  const frame = Math.min(Math.floor(at), last - 1);
  const mix = at - frame;
  const from = frame * STRIDE + die * 7;
  const to = from + STRIDE;
  rotation.fromArray(frames, from + 3).slerp(next.fromArray(frames, to + 3), mix);
  return position.set(
    frames[from]! + (frames[to]! - frames[from]!) * mix,
    frames[from + 1]! + (frames[to + 1]! - frames[from + 1]!) * mix,
    frames[from + 2]! + (frames[to + 2]! - frames[from + 2]!) * mix,
  );
}

/** A scripted throw for when the physics engine did not load: three hops and a roll, always ending flat. */
export function tumble(random: () => number = Math.random): Throw {
  const steps = 75;
  const frames = new Float32Array((steps + 1) * STRIDE);
  const [axis, turn, yaw, up] = [new Vector3(), new Quaternion(), new Quaternion(), new Vector3(0, 1, 0)];
  for (const die of [0, 1]) {
    const side = die ? 1 : -1;
    const [startX, startZ] = [side * 0.3, 0.75];
    const [endX, endZ] = [side * (0.28 + random() * 0.25), -0.1 - random() * 0.4];
    axis.set(-1, 0, random() - 0.5).normalize();
    yaw.setFromAxisAngle(up, random() * Math.PI * 2);
    const turns = (2 + random()) * Math.PI * 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const left = (1 - t) ** 2;
      const bounce = 0.8 * left * left * Math.abs(Math.cos(t * Math.PI * 3.5));
      const { x, y, z, w } = turn.setFromAxisAngle(axis, turns * left).multiply(yaw);
      frames.set([DISH.x + endX + (startX - endX) * left, FLOOR + reach(turn) + bounce, DISH.z + endZ + (startZ - endZ) * left, x, y, z, w], i * STRIDE + die * 7);
    }
  }
  return { frames, landed: [1, 1] };
}
