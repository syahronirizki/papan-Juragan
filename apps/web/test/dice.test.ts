import RAPIER from '@dimforge/rapier3d-compat';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Quaternion, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { FACES, GRAVITY, poseOf, secondsOf, throwDice, tumble, turnFor, type Throw } from '../src/scene/dice.ts';
import { DISH } from '../src/scene/layout.ts';
import { mirrored, pack, Thrower, unpack } from '../src/scene/recording.ts';

const FLOOR = DISH.y + 0.03;
const HALF = 0.15;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

const [at, body, turn, up] = [new Vector3(), new Quaternion(), new Quaternion(), new Vector3()];

/** The number a player reads from above, and how far that face is off level, in degrees. */
function read(thrown: Throw, die: 0 | 1, wanted: number, seconds: number): { number: number; lean: number } {
  poseOf(thrown, die, seconds, at, body);
  body.multiply(turnFor(thrown.landed[die], wanted, turn));
  let best = { number: 0, lean: 180 };
  FACES.forEach((normal, i) => {
    const lean = (Math.acos(Math.min(1, up.copy(normal).applyQuaternion(body).y)) * 180) / Math.PI;
    if (lean < best.lean) best = { number: i + 1, lean };
  });
  return best;
}

function check(throws: Throw[], random: () => number): void {
  for (const thrown of throws) {
    const wanted = [1 + Math.floor(random() * 6), 1 + Math.floor(random() * 6)] as const;
    for (const hz of [30, 60, 144]) {
      // The outer loop as the browser runs it: until the throw is over, however long one frame takes.
      let time = 0;
      for (; time < secondsOf(thrown); time += 1 / hz) {
        for (const die of [0, 1] as const) {
          poseOf(thrown, die, time, at, body);
          if (at.y < FLOOR + HALF - 0.03 || Math.hypot(at.x - DISH.x, at.z - DISH.z) > DISH.radius) expect.fail(`left the tray at ${time}: ${at.toArray().join()}`);
        }
      }
      for (const die of [0, 1] as const) {
        const { number, lean } = read(thrown, die, wanted[die], time);
        if (number !== wanted[die] || lean > 8) expect.fail(`shows ${number} instead of ${wanted[die]}, leaning ${lean}`);
        if (at.y > FLOOR + HALF + 0.03) expect.fail(`rests on something at ${at.y}`);
      }
    }
  }
}

function apart(throws: Throw[]): void {
  const other = new Vector3();
  for (const thrown of throws) {
    for (let time = 0; time < secondsOf(thrown); time += 1 / 60) {
      poseOf(thrown, 0, time, at, body);
      poseOf(thrown, 1, time, other, body);
      // Two cubes this close would share space whichever way they are turned.
      if (at.distanceTo(other) < HALF * 2 - 0.03) expect.fail(`dice overlap at ${time}`);
    }
  }
}

describe('dice', () => {
  let throws: Throw[];
  beforeAll(async () => {
    await RAPIER.init();
    const random = seeded(11);
    throws = Array.from({ length: 1000 }, () => throwDice(RAPIER, random));
  }, 60_000);

  it('show the server\'s number in 1,000 throws, level, inside the tray, at 30, 60 and 144 Hz (AC-3.2, AC-3.4, AC-3.5)', () => {
    check(throws, seeded(5));
  });

  it('never pass through each other (AC-3.2)', () => apart(throws));

  it('fall with the same gravity until they touch something (AC-3.3)', () => {
    const heights = [0, 1, 2, 3].map((frame) => poseOf(throws[0]!, 0, frame / 60, at, body).y);
    const fall = (i: number) => (heights[i]! - 2 * heights[i + 1]! + heights[i + 2]!) * 60 * 60;
    expect(fall(0)).toBeCloseTo(-GRAVITY, 0);
    expect(fall(1)).toBeCloseTo(-GRAVITY, 0);
  });

  it('take one to three seconds, and are not all alike', () => {
    const lengths = throws.map(secondsOf);
    expect(Math.max(...lengths)).toBeLessThan(3);
    const average = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
    expect(average).toBeGreaterThan(0.9);
    expect(average).toBeLessThan(1.8);
    expect(new Set(throws.map(({ frames }) => frames.at(-7)!.toFixed(3))).size).toBeGreaterThan(300);
  });

  it('tumble just as truthfully without the physics engine', () => {
    const random = seeded(3);
    const tumbles = Array.from({ length: 200 }, () => tumble(random));
    check(tumbles, random);
  });
});

describe('the recorded throws', () => {
  const recorded = unpack(gunzipSync(readFileSync(new URL('../src/assets/throws.bin', import.meta.url))));
  const all = [...recorded, ...recorded.map(mirrored)];

  it('are a hundred, and a hundred more in the mirror, all different', () => {
    expect(all).toHaveLength(200);
    const ends = all.map((thrown) => [0, 1].flatMap((die) => poseOf(thrown, die as 0 | 1, 99, at, body).toArray().map((n) => n.toFixed(3))).join());
    expect(new Set(ends).size).toBe(200);
  });

  it('stay in the tray and end level, at 30, 60 and 144 Hz (AC-3.2, AC-3.4, AC-3.5)', () => check(all, seeded(7)));

  it('never pass through each other (AC-3.2)', () => apart(all));

  it('show each of the 36 pairs of numbers, whatever was thrown (AC-3.2)', () => {
    for (const thrown of all)
      for (let pair = 0; pair < 36; pair++) {
        const wanted = [1 + (pair % 6), 1 + Math.floor(pair / 6)] as const;
        const shown = ([0, 1] as const).map((die) => read(thrown, die, wanted[die], secondsOf(thrown)));
        expect(shown.map(({ number }) => number)).toEqual(wanted);
        expect(Math.max(...shown.map(({ lean }) => lean))).toBeLessThan(8);
      }
  });

  it('fall with the same gravity until they touch something (AC-3.3)', () => {
    const heights = [0, 3, 6].map((frame) => poseOf(recorded[0]!, 0, frame / 60, at, body).y);
    expect((heights[0]! - 2 * heights[1]! + heights[2]!) * 20 * 20).toBeCloseTo(-GRAVITY, 0);
  });

  it('are what the physics engine did, to a hundredth of a die', () => {
    const throws = [1, 2, 3].map((seed) => throwDice(RAPIER, seeded(seed)));
    const back = unpack(pack(throws));
    back.forEach(({ frames, landed }, i) => {
      expect(landed).toEqual(throws[i]!.landed);
      expect(frames).toHaveLength(throws[i]!.frames.length);
      expect(Math.max(...frames.map((n, k) => Math.abs(n - throws[i]!.frames[k]!)))).toBeLessThan(0.001);
    });
  });

  it('come one after the other, so that none comes back before all others were seen', async () => {
    const thrower = new Thrower(async () => recorded);
    expect(secondsOf(thrower.take())).toBeGreaterThan(1); // not there yet: the scripted throw
    await Promise.resolve();
    const seen = Array.from({ length: 400 }, () => thrower.take());
    expect(new Set(seen.slice(0, 200)).size).toBe(200);
    expect(seen.slice(200)).toEqual(seen.slice(0, 200));
  });

  it('are replaced by the scripted throw when they never arrive', async () => {
    const thrower = new Thrower(() => Promise.reject(new Error('offline')));
    await Promise.resolve();
    check([thrower.take(), thrower.take()], seeded(9));
  });
});
