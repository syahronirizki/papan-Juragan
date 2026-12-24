import { PLAZA } from '@juragan/protocol';
import { describe, expect, it } from 'vitest';
import { LAG, Trail } from '../src/scene/trail.ts';

const pose = (x: number, turn = 0) => ({ x, y: 0, z: 0, turn });

/** A token that goes to the right at top speed from the first moment, seen at 60 pictures a second. */
function watch(late: (i: number) => number, until = 3000): number[] {
  const trail = new Trail(pose(0), 0);
  const news = Array.from({ length: 30 }, (_, i) => ({ at: (i + 1) * PLAZA.beat + late(i), x: ((i + 1) * PLAZA.beat * PLAZA.speed) / 1000 })).sort((a, b) => a.at - b.at);
  const seen: number[] = [];
  for (let time = 0; time < until; time += 1000 / 60) {
    while (news[0] && news[0].at <= time) trail.add(pose(news.shift()!.x), time);
    seen.push(trail.at(time).x);
  }
  return seen;
}
const steps = (seen: number[]) => seen.slice(1).map((x, i) => x - seen[i]!);

describe('other tokens', () => {
  it.each([
    ['on time', () => 0],
    ['150 ms late', () => 150],
    ['now early, now late', (i: number) => 150 + (i % 3) * 12],
  ])('move evenly when news comes %s', (_, late) => {
    const even = PLAZA.speed / 60;
    for (const step of steps(watch(late)).slice(30, 170)) {
      expect(step).toBeGreaterThan(even * 0.5);
      expect(step).toBeLessThan(even * 1.6);
    }
  });

  it('are shown a little in the past, so that there is always something to go towards', () => {
    const seen = watch(() => 0);
    const second = Math.round(2000 / (1000 / 60));
    expect(seen[second]).toBeCloseTo(((2000 - LAG) * PLAZA.speed) / 1000, 1);
  });

  it('wait for news that does not come instead of walking on, and do not jump when it does', () => {
    const seen = watch((i) => (i >= 10 ? 400 : 0));
    const gap = seen.slice(Math.ceil(1200 / (1000 / 60)), Math.floor(1480 / (1000 / 60)));
    expect(gap.at(-1)! - gap[0]!).toBeLessThan(0.4);
    expect(Math.max(...steps(seen))).toBeLessThan((PLAZA.speed / 60) * 2.1);
  });

  it.each([
    ['one message', (i: number) => (i === 14 ? 90 : 0)],
    ['two messages', (i: number) => Math.max(0, (i === 14 ? 190 : 0) || (i === 15 ? 90 : 0))],
    ['half a second of them', (i: number) => (i >= 12 && i < 17 ? (17 - i) * 100 : 0)],
  ])('hurry a little after a line that held up %s, and never go back', (_, late) => {
    const seen = watch(late);
    const even = PLAZA.speed / 60;
    expect(Math.max(...steps(seen).slice(20))).toBeLessThan(even * 2.1);
    expect(Math.min(...steps(seen).slice(20, 170))).toBeGreaterThan(-1e-9);
    // Soon they are where they would have been.
    const steady = watch(() => 0);
    expect(Math.abs(seen[165]! - steady[165]!)).toBeLessThan(0.3);
  });

  it('start gently after standing still for long, and stop where they stopped', () => {
    const trail = new Trail(pose(0), 0);
    trail.add(pose(0.2), 10_000);
    trail.add(pose(0.6), 10_100);
    trail.add(pose(0.62), 10_200);
    trail.add(pose(0.62), 10_300); // whoever stands still says it once more, and then nothing
    const seen = [];
    for (let time = 10_000; time < 11_000; time += 10) seen.push(trail.at(time).x);
    expect(Math.max(...steps(seen))).toBeLessThan(0.06);
    expect(Math.max(...seen)).toBeLessThan(0.65);
    expect(seen.at(-1)).toBeCloseTo(0.62, 5);
  });

  it('turn the short way round', () => {
    const trail = new Trail(pose(0, 3), 0);
    trail.add(pose(0, -3), 100);
    const { turn } = trail.at(100 + LAG - PLAZA.beat / 2);
    expect(Math.cos(turn)).toBeCloseTo(-1, 1);
  });

  it('appear where they are put back, without a slide', () => {
    const trail = new Trail(pose(0), 0);
    trail.add(pose(9), 100);
    expect(trail.at(100).x).toBe(9);
  });
});
