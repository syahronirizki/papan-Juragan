// Throws two dice with real physics and writes down what happens. No three.js in here: it runs in a worker.
import type RAPIER from '@dimforge/rapier3d-compat';
import { DISH } from './layout.ts';

/** Board units per second squared. Slower than on a real table, or nobody could follow the dice. */
export const GRAVITY = 22;
export const STEP = 1 / 60;
/** Numbers for one moment: for both dice x, y, z and a quaternion. */
export const STRIDE = 14;
export const FLOOR = DISH.y + 0.03;
export const HALF = 0.15;

export interface Throw {
  /** One moment for every 1/60 s. The last one is at rest. */
  frames: Float32Array;
  /** Which face of each die physically came up. The picture is turned inside it, so that players see the server's number. */
  landed: [number, number];
}

const LONGEST = 170;
const MOST_LEAN = Math.cos((8 * Math.PI) / 180);
const ROUND = 0.04;

/** How far a die turned like this reaches down from its middle. */
export function reach({ x, y, z, w }: { x: number; y: number; z: number; w: number }): number {
  const [a, b, c] = up(x, y, z, w);
  return ROUND + (HALF - ROUND) * (Math.abs(a) + Math.abs(b) + Math.abs(c));
}

/** Straight up, seen from inside something turned like this. */
const up = (x: number, y: number, z: number, w: number) => [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)] as const;

/** One throw, or null when a die leans, rests on the other one, or takes too long. */
function simulate(rapier: typeof RAPIER, random: () => number): Throw | null {
  const world = new rapier.World({ x: 0, y: -GRAVITY, z: 0 });
  try {
    world.timestep = STEP;
    const between = (from: number, to: number) => from + (to - from) * random();
    const { ColliderDesc, RigidBodyDesc } = rapier;
    world.createCollider(ColliderDesc.cylinder(0.5, 2).setTranslation(DISH.x, FLOOR - 0.5, DISH.z).setFriction(0.7).setRestitution(0.35));
    // The rim, continued upwards so that no throw can jump over it.
    const [sides, inner] = [24, 1.06];
    for (let i = 0; i < sides; i++) {
      const angle = (i / sides) * Math.PI * 2;
      world.createCollider(
        ColliderDesc.cuboid(0.25, 2, 0.2)
          .setTranslation(DISH.x + Math.cos(angle) * (inner + 0.25), FLOOR + 1.5, DISH.z + Math.sin(angle) * (inner + 0.25))
          .setRotation({ x: 0, y: Math.sin(-angle / 2), z: 0, w: Math.cos(angle / 2) })
          .setFriction(0.2)
          .setRestitution(0.4),
      );
    }

    // From the near side, side by side, away from the player.
    const way = between(-0.6, 0.6) - Math.PI / 2;
    const [aheadX, aheadZ] = [Math.cos(way), Math.sin(way)];
    const dice = [-1, 1].map((side) => {
      const [a, b, c] = [random(), random() * Math.PI * 2, random() * Math.PI * 2]; // a uniformly random orientation
      const power = between(1.6, 2.6);
      const spin = () => between(-13, 13);
      const body = world.createRigidBody(
        RigidBodyDesc.dynamic()
          .setTranslation(DISH.x - aheadX * 0.55 - aheadZ * side * 0.27, FLOOR + between(0.75, 1), DISH.z - aheadZ * 0.55 + aheadX * side * 0.27)
          .setRotation({ x: Math.sqrt(1 - a) * Math.sin(b), y: Math.sqrt(1 - a) * Math.cos(b), z: Math.sqrt(a) * Math.sin(c), w: Math.sqrt(a) * Math.cos(c) })
          .setLinvel(aheadX * power, between(-0.5, 0.5), aheadZ * power)
          .setAngvel({ x: spin(), y: spin(), z: spin() })
          .setCcdEnabled(true),
      );
      const size = HALF - ROUND;
      world.createCollider(ColliderDesc.roundCuboid(size, size, size, ROUND).setFriction(0.5).setRestitution(0.35).setDensity(1), body);
      return body;
    });

    const frames: number[] = [];
    for (let still = 0; still < 5; world.step()) {
      if (frames.length > LONGEST * STRIDE) return null;
      let calm = true;
      for (const die of dice) {
        const [p, q, v, w] = [die.translation(), die.rotation(), die.linvel(), die.angvel()];
        // At a hard landing the engine lets a die sink in for one step. Do not show that.
        frames.push(p.x, Math.max(p.y, FLOOR + reach(q)), p.z, q.x, q.y, q.z, q.w);
        calm &&= Math.hypot(v.x, v.y, v.z) < 0.03 && Math.hypot(w.x, w.y, w.z) < 0.12;
      }
      still = calm ? still + 1 : 0;
    }

    const landed = dice.map((die) => {
      if (die.translation().y > FLOOR + HALF + 0.02) return null;
      const { x, y, z, w } = die.rotation();
      const top = up(x, y, z, w);
      const axis = top.findIndex((part) => Math.abs(part) >= MOST_LEAN);
      return axis < 0 ? null : faceOf(axis, top[axis]!);
    });
    const [first, second] = landed;
    return first && second ? { frames: new Float32Array(frames), landed: [first, second] } : null;
  } finally {
    world.free();
  }
}

/** The model of the die: 2 on +x, 1 on +y, 3 on +z. Opposite faces add up to 7. */
const faceOf = (axis: number, sign: number): number => (sign > 0 ? [2, 1, 3][axis]! : 7 - [2, 1, 3][axis]!);

/** Throws again until both dice lie flat in the tray. About one throw in twenty does not. */
export function throwDice(rapier: typeof RAPIER, random: () => number = Math.random): Throw {
  for (let tries = 0; tries < 50; tries++) {
    const thrown = simulate(rapier, random);
    if (thrown) return thrown;
  }
  throw new Error('No throw came to rest');
}
