// A hundred throws, made beforehand with the physics engine by tools/assets/build.ts, so that nobody has to download the engine for two dice.
import { tumble } from './dice.ts';
import { DISH } from './layout.ts';
import { STRIDE, type Throw } from './throw.ts';

/** Steps per unit: finer than anybody can see. Of the seven numbers of a die, three are its place and four its turn. */
const scale = (k: number) => (k % 7 < 3 ? 4096 : 16384);

/**
 * Each number is stored as how much its change differs from the change before, which is close to nothing most of the
 * time. All first bytes come before all second ones. Both are for gzip, which gets a hundred throws into 82 kB.
 */
export function pack(throws: readonly Throw[]): Uint8Array {
  const numbers: number[] = [];
  for (let k = 0; k < STRIDE; k++)
    for (const { frames } of throws) {
      let [last, change] = [0, 0];
      for (let i = k; i < frames.length; i += STRIDE) {
        const now = Math.round(frames[i]! * scale(k));
        numbers.push(now - last - change);
        change = now - last;
        last = now;
      }
    }
  if (numbers.some((n) => Math.abs(n) > 32767)) throw new Error('A die moves too fast for two bytes');
  const head = [throws.length, ...throws.flatMap(({ frames, landed }) => [frames.length / STRIDE, ...landed])];
  return Uint8Array.from([...head, ...numbers.map((n) => n & 255), ...numbers.map((n) => (n >> 8) & 255)]);
}

export function unpack(bytes: Uint8Array): Throw[] {
  const throws = Array.from({ length: bytes[0]! }, (_, i): Throw => {
    const [frames, first, second] = bytes.subarray(1 + i * 3);
    return { frames: new Float32Array(frames! * STRIDE), landed: [first!, second!] };
  });
  let at = 1 + throws.length * 3;
  const half = (bytes.length - at) / 2;
  for (let k = 0; k < STRIDE; k++)
    for (const { frames } of throws) {
      let [last, change] = [0, 0];
      for (let i = k; i < frames.length; i += STRIDE, at++) {
        change += ((bytes[at]! | (bytes[at + half]! << 8)) << 16) >> 16; // two bytes with a sign
        last += change;
        frames[i] = last / scale(k);
      }
    }
  return throws;
}

/** The same throw in a mirror that stands upright in the middle of the tray. The faces 2 and 5 are left and right on the die, so they change places. */
export function mirrored({ frames, landed }: Throw): Throw {
  const other = (face: number) => (face === 2 || face === 5 ? 7 - face : face);
  return {
    frames: frames.map((n, i) => (i % 7 === 0 ? 2 * DISH.x - n : i % 7 === 4 || i % 7 === 5 ? -n : n)),
    landed: [other(landed[0]), other(landed[1])],
  };
}

/** Hands out throws. Until the recording is there, or if it never comes, the dice follow a script. */
export class Thrower {
  #throws: Throw[] = [];
  #next = 0;

  constructor(load: () => Promise<Throw[]>) {
    load().then(
      (recorded) => {
        this.#throws = [...recorded, ...recorded.map(mirrored)];
        this.#next = Math.floor(Math.random() * this.#throws.length); // nobody sees them in the same order as before
      },
      (error: unknown) => console.warn('Using the scripted dice.', error),
    );
  }

  take(): Throw {
    return this.#throws[this.#next++ % this.#throws.length] ?? tumble();
  }
}
