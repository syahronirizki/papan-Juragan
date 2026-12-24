import { describe, expect, it } from 'vitest';
import { summarise } from '../src/scene/bench.ts';

const frames = (...parts: [count: number, milliseconds: number][]) => Float32Array.from(parts.flatMap(([count, milliseconds]) => Array<number>(count).fill(milliseconds)));

describe('the bench page says how long pictures took', () => {
  it('in the middle, and for the slowest five and the slowest one of a hundred', () => {
    const { fps, p95, p99 } = summarise(frames([94, 10], [4, 20], [2, 40]), 1000 / 60);
    expect(fps).toBeCloseTo(100);
    expect(p95).toBeCloseTo(20);
    expect(p99).toBeCloseTo(40);
  });

  it('with the longest run of pictures that took more than twice the target, and only that one', () => {
    expect(summarise(frames([50, 16], [3, 34], [1, 16], [7, 50], [1, 33], [6, 40]), 1000 / 60).run).toBe(7);
    expect(summarise(frames([50, 16]), 1000 / 60).run).toBe(0);
    expect(summarise(frames([50, 34]), 1000 / 30).run).toBe(0);
  });

  it('with the share that missed the display at least once, which a little noise does not', () => {
    expect(summarise(frames([98, 16.9], [2, 33.3]), 1000 / 60).late).toBeCloseTo(0.02);
  });

  it('and nothing at all without pictures', () => {
    expect(summarise(new Float32Array(), 16)).toEqual({ fps: 0, p95: 0, p99: 0, run: 0, late: 0 });
  });

  it('leaves the order of the pictures as it was', () => {
    const times = frames([1, 30], [1, 10], [1, 20]);
    summarise(times, 16);
    expect([...times]).toEqual([30, 10, 20]);
  });
});
