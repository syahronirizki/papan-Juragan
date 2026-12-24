import { expect, test } from 'vitest';
import { closeLoop } from '../src/sound.ts';

test('AC-7.1 a piece goes round without a step, even if both ends were compressed differently', () => {
  const [rate, from, to] = [1000, 50, 850];
  // Four whole swings between the two marks. What follows the end has another error than what precedes the beginning.
  const wave = Float32Array.from({ length: 900 }, (_, i) => Math.sin(((i - from) / 200) * 2 * Math.PI) + (i > 450 ? 0.2 : 0));
  const before = wave.slice();
  closeLoop([wave], rate, [from / rate, to / rate]);

  const usual = (2 * Math.PI) / 200;
  expect(Math.abs(before[from]! - before[to - 1]!)).toBeGreaterThan(5 * usual); // the test would notice
  expect(Math.abs(wave[from]! - wave[to - 1]!)).toBeLessThan(1.1 * usual);
  for (let i = to - 12; i < to; i++) expect(Math.abs(wave[i]! - wave[i - 1]!), String(i)).toBeLessThan(2 * usual);
  expect(wave.slice(0, to - 10)).toEqual(before.slice(0, to - 10)); // and nothing else has changed
});
