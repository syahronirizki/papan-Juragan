// How loud something sounds, in LUFS (ITU-R BS.1770), without the gate for silence: nothing here has long silences.
import type { Wave } from './instruments.ts';

/** The two filters of the standard at 48 kHz: the head in front of the ears, and how little we hear of the bass. */
const FILTERS = [
  [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
  [1, -2, 1, -1.99004745483398, 0.99007225036621],
] as const;

export function heard(wave: Wave): Wave {
  let from = wave;
  for (const [b0, b1, b2, a1, a2] of FILTERS) {
    const to = new Float32Array(from.length);
    let [x1, x2, y1, y2] = [0, 0, 0, 0];
    for (let i = 0; i < from.length; i++) {
      const x = from[i]!;
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      [x2, x1, y2, y1] = [x1, x, y1, y];
      to[i] = y;
    }
    from = to;
  }
  return from;
}

export const energy = (wave: Wave): number => wave.reduce((sum, x) => sum + x * x, 0) / wave.length;
export const lufs = (...channels: Wave[]): number => -0.691 + 10 * Math.log10(channels.reduce((sum, wave) => sum + energy(heard(wave)), 0));

/** The loudest fifth of a second, in LUFS. For short sounds, where the silence after them should not count. */
export function burst(wave: Wave): number {
  const [sound, length] = [heard(wave), 9600];
  let most = 0;
  for (let from = 0; from < sound.length; from += 480) most = Math.max(most, (energy(sound.slice(from, from + length)) * Math.min(length, sound.length - from)) / length);
  return -0.691 + 10 * Math.log10(most);
}
