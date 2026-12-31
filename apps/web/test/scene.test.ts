import { routeFor, tileAhead } from '@juragan/engine';
import { MathUtils, PerspectiveCamera } from 'three';
import { gzipSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AssetCache, download, Progress, unzip, withRetries } from '../src/scene/assets.ts';
import { CameraRig, diceView, fovFor, tableView, tileView } from '../src/scene/camera.ts';
import { edge, layOut, OBSTACLES, pointOn, ring, spotOf } from '../src/scene/layout.ts';
import { lightAt } from '../src/scene/light.ts';
import { FrameWatch, Judge, LEVELS, pickLevel, slower, type LevelName } from '../src/scene/quality.ts';

const rig = (reduced = false) => {
  const camera = new PerspectiveCamera(40, 1.6, 0.1, 100);
  return { camera, rig: new CameraRig(camera, () => reduced) };
};
const spotFor = (index: number) => ({ x: spotOf(index).x, y: 0, z: spotOf(index).z });
const run = (target: CameraRig, seconds: number, hz: number) => {
  for (let i = 0; i < Math.round(seconds * hz); i++) target.update(1 / hz);
};

const BOARDS = [routeFor('normal'), routeFor('klasik')].map((route) => [route.length, route] as const);
afterAll(() => layOut(routeFor('normal')));

describe.each(BOARDS)('layout of %i tiles', (count, route) => {
  beforeAll(() => layOut(route));

  it('puts them around the edge, one unit apart, in playing order', () => {
    expect(ring).toHaveLength(count);
    expect(edge).toBe(count / 8);
    for (const tile of ring) {
      const [a, b] = [spotOf(tile), spotOf(tileAhead(ring, tile, 1))];
      expect(Math.max(Math.abs(a.x), Math.abs(a.z))).toBe(edge);
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(1);
    }
    for (const tile of [0, 9, 18, 27]) expect(Math.abs(spotOf(tile).x) + Math.abs(spotOf(tile).z)).toBe(edge * 2); // the corners
  });

  it('leaves the cup and the jar as much room as ever', () => {
    for (const { x, z, radius } of OBSTACLES) expect(Math.min(Math.abs(x), Math.abs(z)) - radius - edge).toBeCloseTo(radius === 0.82 ? 0.98 : 1.24);
  });
});

describe.each(BOARDS)('camera, on a board of %i tiles', (_, route) => {
  beforeAll(() => layOut(route));

  it('moves the same way at 30, 60 and 144 frames per second (AC-2.3)', () => {
    const at = [30, 60, 144].map((hz) => {
      const { camera, rig: r } = rig();
      r.go(tableView(1.6), 0);
      r.go(tileView(7), 1);
      run(r, 0.5, hz);
      return camera.position.clone();
    });
    expect(at[0]!.distanceTo(at[1]!)).toBeLessThan(0.02);
    expect(at[2]!.distanceTo(at[1]!)).toBeLessThan(0.02);
  });

  it('follows a moving target equally fast at any frame rate, without overshoot (AC-5.1)', () => {
    const ends = [30, 144].map((hz) => {
      const { rig: r } = rig();
      const target = { x: -4, y: 0, z: 0 };
      r.go(tableView(1.6), 0);
      r.follow(target, 0);
      let last = r.target.x;
      for (let i = 0; i < hz * 1.5; i++) {
        r.update(1 / hz);
        expect(r.target.x).toBeLessThanOrEqual(last + 1e-9);
        last = r.target.x;
      }
      return last;
    });
    expect(ends[0]).toBeCloseTo(ends[1]!, 2);
    expect(ends[0]).toBeCloseTo(-4, 1);
  });

  it('eases to the next view and arrives exactly (AC-5.2)', () => {
    const { camera, rig: r } = rig();
    const { camera: goal, rig: other } = rig();
    r.go(tableView(1.6), 0);
    const start = camera.position.clone();
    r.go(tileView(20), 0.8);
    r.update(0.01);
    expect(camera.position.distanceTo(start)).toBeLessThan(0.05); // no jump at the start
    run(r, 2, 60); // tile 20 is on the far side, and half a turn takes longer
    other.go(tileView(20), 0);
    expect(camera.position.distanceTo(goal.position)).toBeLessThan(1e-6);
    expect(r.moving).toBe(false);
  });

  /** The side the camera looks from, as a turn between -π and π. */
  const sideOf = ({ camera, rig: r }: ReturnType<typeof rig>) => Math.atan2(camera.position.x - r.target.x, camera.position.z - r.target.z);
  const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  it('swings to the side of the token while it follows: gently off, never past it, and the same at any frame rate (AC-5.1)', () => {
    for (const from of [0, 9, 18, 27])
      for (const to of [0, 9, 18, 27]) {
        const [start, goal] = [spotOf(from).turn, spotOf(to).turn];
        const ways = [30, 60, 144].map((hz) => {
          const it = rig();
          it.rig.go({ ...tileView(from), azimuth: start }, 0);
          it.rig.follow(spotFor(to), goal);
          const left = [between(sideOf(it), goal)];
          for (let i = 0; i < hz * 2; i++) {
            it.rig.update(1 / hz);
            left.push(between(sideOf(it), goal));
            expect(left.at(-1)!).toBeLessThanOrEqual(left.at(-2)! + 1e-6); // never the long way, never past it and back
            expect(left.at(-2)! - left.at(-1)!).toBeLessThan(5 / hz); // no jump: a quarter turn takes a third of a second or more
          }
          expect(left[0]! - left[Math.round(hz / 30)]!).toBeLessThan(0.03); // gently off
          expect(left.at(-1)!).toBeLessThan(0.02);
          return left[hz]!; // after one second
        });
        expect(ways[0]).toBeCloseTo(ways[1]!, 3);
        expect(ways[2]).toBeCloseTo(ways[1]!, 3);
      }
  });

  it('keeps a walking token in the picture, wherever it starts and however far it goes (AC-5.1)', () => {
    const lost: string[] = [];
    for (const from of ring)
      for (let steps = 2; steps < ring.length; steps++) {
        // As far as a card can send it.
        const camera = new PerspectiveCamera(74, 390 / 800, 0.1, 100); // an upright phone, where there is least room beside the token
        const r = new CameraRig(camera, () => false);
        const token = { x: 0, y: 0.1, z: 0 };
        const goTo = (hops: number) => {
          const [a, b] = [0, 1].map((more) => pointOn(tileAhead(ring, from, Math.min(Math.floor(hops) + more, steps)), 0, 0.4));
          token.x = MathUtils.lerp(a!.x, b!.x, hops % 1);
          token.z = MathUtils.lerp(a!.z, b!.z, hops % 1);
        };
        const focus = { x: 0, y: 0.1, z: 0 };
        r.go(diceView(spotOf(from).turn), 0);
        r.follow(focus, spotOf(tileAhead(ring, from, steps)).turn);
        const hop = Math.min(Math.max(2.4 / steps, 0.09), 0.18);
        let [away, longest] = [0, 0];
        for (let time = -0.2; time < steps * hop + 0.5; time += 1 / 60) {
          goTo(Math.min(Math.max(time / hop, 0), steps));
          Object.assign(focus, { x: token.x * 0.8, z: token.z * 0.8 });
          r.update(1 / 60);
          camera.updateMatrixWorld();
          const { x, y } = camera.position.clone().set(token.x, 0.3, token.z).project(camera);
          away = time >= 0 && Math.max(Math.abs(x), Math.abs(y)) > 1 ? away + 1 : 0;
          longest = Math.max(longest, away);
        }
        if (longest > 6) lost.push(`${from}+${steps}: ${longest} pictures`); // a tenth of a second
      }
    expect(lost).toEqual([]);
  });

  it('makes a half turn along with the token, not against it (AC-5.1)', () => {
    for (const from of [0, 9, 18, 27]) {
      const it = rig();
      it.rig.go(tileView(from), 0);
      // It has come from the side before, and is nearly there.
      for (const before of [0, 0.05]) {
        it.rig.orbit(before, 0);
        const start = it.rig.azimuth;
        const across = tileAhead(ring, from, ring.length / 2);
        it.rig.follow(spotFor(across), spotOf(across).turn);
        run(it.rig, 3, 60);
        expect(it.rig.azimuth - start).toBeLessThan(-3); // clockwise seen from above, like the play
        it.rig.go(tileView(from), 0);
      }
    }
  });

  it('takes longer for a longer turn, so that the board never whirls past (AC-5.2)', () => {
    for (const to of [0, 9, 18, 27]) {
      const it = rig();
      it.rig.go(tableView(1.6), 0);
      it.rig.go(tileView(to), 0.5);
      for (let i = 0; i < 180; i++) {
        const before = sideOf(it);
        it.rig.update(1 / 60);
        expect(between(sideOf(it), before) * 60).toBeLessThan(4); // two thirds of a turn in a second
      }
      expect(between(sideOf(it), spotOf(to).turn)).toBeLessThan(1e-6);
    }
  });

  it('sees the dice from the side it is on, without turning (AC-5.2)', () => {
    for (const tile of [0, 9, 18, 27]) {
      const it = rig();
      it.rig.go(tileView(tile), 0);
      it.rig.go(diceView(spotOf(tile).turn), 0.5);
      for (let i = 0; i < 40; i++) {
        it.rig.update(1 / 60);
        expect(between(sideOf(it), spotOf(tile).turn)).toBeLessThan(1e-6);
      }
    }
  });

  it('gives way to any input at once (AC-5.2)', () => {
    const { camera, rig: r } = rig();
    r.go(tableView(1.6), 0);
    r.go(tileView(20), 1);
    run(r, 0.3, 60);
    r.orbit(0.1, 0);
    expect(r.moving).toBe(false);
    r.update(1 / 60);
    const here = camera.position.clone();
    run(r, 1, 60);
    expect(camera.position.distanceTo(here)).toBeLessThan(1e-6);
  });

  it('cuts instead of flying when the player asked for less motion', () => {
    const { camera, rig: r } = rig(true);
    r.go(tableView(1.6), 1);
    const { camera: goal, rig: other } = rig();
    other.go(tableView(1.6), 0);
    expect(camera.position.distanceTo(goal.position)).toBeLessThan(1e-6);
    r.follow({ x: -4, y: 0, z: 0 }, 0);
    r.update(1 / 60);
    expect(r.target.x).toBe(tableView(1.6).x);
  });

  it('stays above the table and out of buildings and jars, whatever the player does (AC-5.7)', () => {
    const { camera, rig: r } = rig();
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 4000; i++) {
      if (i % 40 === 0) r.go(tileView(ring[Math.floor(random() * ring.length)]!), 0);
      r.orbit((random() - 0.5) * 2, (random() - 0.5) * 2);
      r.zoom(0.6 + random() * 0.8);
      r.update(1 / 60);
      const { x, y, z } = camera.position;
      expect(y).toBeGreaterThan(0.94); // the mall is 0.86 high on its plate
      for (const thing of OBSTACLES)
        expect(Math.hypot(x - thing.x, z - thing.z) > thing.radius + 0.2 || y > thing.top).toBe(true);
    }
  });

  it('fits the whole board in view on a phone and on a wide screen (AC-1.6)', () => {
    for (const aspect of [360 / 800, 768 / 1024, 16 / 9, 21 / 9]) {
      const camera = new PerspectiveCamera(fovFor(aspect), aspect, 0.1, 100);
      new CameraRig(camera, () => false).go(tableView(aspect), 0);
      camera.updateMatrixWorld();
      expect(camera.fov).toBeGreaterThanOrEqual(35);
      expect(camera.fov).toBeLessThanOrEqual(50);
      for (const index of [0, 9, 18, 27]) {
        const { x, z } = spotOf(index);
        const corner = camera.position.clone().set(x * 1.1, 0, z * 1.1).project(camera);
        expect(Math.max(Math.abs(corner.x), Math.abs(corner.y))).toBeLessThanOrEqual(1);
      }
    }
    expect(tileView(0).distance).toBeLessThan(tableView(1).distance);
  });
});

describe('light', () => {
  it('runs from afternoon to night without a jump', () => {
    const steps = Array.from({ length: 201 }, (_, i) => ({ ...lightAt(i / 200) }));
    for (let i = 1; i < steps.length; i++) {
      expect(Math.abs(steps[i]!.sun - steps[i - 1]!.sun)).toBeLessThan(0.2);
      expect(Math.abs(steps[i]!.windows - steps[i - 1]!.windows)).toBeLessThan(0.2);
      expect(steps[i]!.height).toBeGreaterThan(2);
    }
    expect(steps[0]!.windows).toBe(0);
    expect(steps[100]!.windows).toBeGreaterThan(0.5); // dusk: the first windows
    expect(steps[150]!.windows).toBeGreaterThan(steps[100]!.windows);
    expect(lightAt(-1).sun).toBe(steps[0]!.sun);
    expect(lightAt(2).sun).toBe(steps[200]!.sun);
  });
});

describe('quality', () => {
  it('picks a level from the benchmark', () => {
    expect(pickLevel(16.8)).toBe('tinggi');
    expect(pickLevel(30)).toBe('sedang');
    expect(pickLevel(60)).toBe('rendah');
  });

  it('steps down only after three slow seconds, first the pixels, then the level (AC-9.5)', () => {
    const watch = new FrameWatch();
    const feed = (ms: number, seconds: number) => {
      let slow = false;
      for (let t = 0; t < seconds * 1000; t += ms) slow = watch.add(ms, 20) || slow;
      return slow;
    };
    expect(feed(16.7, 10)).toBe(false);
    expect(feed(30, 1.5)).toBe(false);
    expect(feed(16.7, 4)).toBe(false); // one busy moment is not a slow computer
    expect(feed(30, 7)).toBe(true);

    const seen: string[] = [];
    let now: { level: LevelName; scale: number } | null = { level: 'tinggi', scale: 1 };
    while (now) {
      seen.push(`${now.level} ${now.scale}`);
      now = slower(now);
    }
    expect(seen).toEqual(['tinggi 1', 'tinggi 0.75', 'sedang 1', 'sedang 0.75', 'rendah 1', 'rendah 0.75']);
    expect([LEVELS.tinggi.pixelRatio, LEVELS.sedang.pixelRatio, LEVELS.rendah.pixelRatio]).toEqual([2, 1.5, 1]);
  });

  /** A computer whose display ticks every `pace` ms and which needs `work` ms to draw at Tinggi. Returns where it ends up. */
  const settle = (pace: number, work: number, { hiddenFor = 0, seconds = 40 } = {}) => {
    const judge = new Judge();
    const cost = { tinggi: 1, sedang: 0.6, rendah: 0.2 };
    let now: { level: LevelName; scale: number } = { level: 'tinggi', scale: 1 };
    judge.start();
    if (hiddenFor) judge.add(hiddenFor);
    for (let t = 0; t < seconds * 1000; ) {
      const busy = judge.drawing ? work * cost[now.level] * now.scale ** 2 : 0;
      const ms = Math.max(1, Math.ceil(busy / pace - 1e-9)) * pace;
      now = judge.add(ms) ?? now;
      t += ms;
    }
    return `${now.level} ${now.scale}`;
  };

  it('gives a fast computer everything and a slow one less', () => {
    expect(settle(16.67, 8)).toBe('tinggi 1');
    expect(settle(16.67, 25)).toBe('sedang 1');
    expect(settle(16.67, 60)).toBe('rendah 1');
  });

  it('does not count the time in a background tab as a slow frame', () => {
    expect(settle(16.67, 8, { hiddenFor: 10_000 })).toBe('tinggi 1');
  });

  it('does not take a display that shows fewer pictures for a slow computer', () => {
    expect(settle(33.34, 8)).toBe('tinggi 1'); // battery saver
    expect(settle(20.83, 8)).toBe('tinggi 1'); // 48 Hz
    expect(settle(33.34, 120)).toBe('rendah 1'); // battery saver, and slow as well
  });

  it('ignores the gap after a hidden tab', () => {
    const watch = new FrameWatch();
    for (let i = 0; i < 400; i++) expect(watch.add(i % 50 === 0 ? 60_000 : 16.7, 20)).toBe(false);
  });
});

describe('assets', () => {
  it('counts references and frees an asset with the last one (AC-8.8)', async () => {
    const freed: string[] = [];
    const load = vi.fn(async (name: string) => name);
    const cache = new AssetCache(load, (name) => freed.push(name));
    expect(await Promise.all([cache.acquire('mal'), cache.acquire('mal')])).toEqual(['mal', 'mal']);
    expect(load).toHaveBeenCalledTimes(1);
    cache.release('mal');
    expect(freed).toEqual([]);
    cache.release('mal');
    await Promise.resolve();
    expect(freed).toEqual(['mal']);
    await cache.acquire('mal');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('frees an asset that arrives after everyone left', async () => {
    const freed: string[] = [];
    let arrive = (_: string) => {};
    const cache = new AssetCache(() => new Promise<string>((resolve) => (arrive = resolve)), (name) => freed.push(name));
    const waiting = cache.acquire('jar');
    cache.release('jar');
    arrive('jar');
    await waiting;
    await Promise.resolve();
    expect(freed).toEqual(['jar']);
  });

  it('tries three times with growing pauses, then gives up (AC-8.5)', async () => {
    const pauses: number[] = [];
    const wait = async (ms: number) => void pauses.push(ms);
    const flaky = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue('here');
    expect(await withRetries(flaky, wait)).toBe('here');
    const dead = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(withRetries(dead, wait)).rejects.toThrow('offline');
    expect(dead).toHaveBeenCalledTimes(3);
    expect(pauses).toHaveLength(3);
    expect(pauses[2]).toBeGreaterThan(pauses[1]!);
  });

  describe('downloads', () => {
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });
    /** A server that sends one piece and then nothing, until the browser gives up. */
    const stall = () =>
      vi.stubGlobal('fetch', async (_: string, { signal }: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(10));
            signal!.addEventListener('abort', () => controller.error(signal!.reason));
          },
        });
        return new Response(body);
      });

    it('gives up on a connection that hangs, so that it can be tried again (AC-8.5)', async () => {
      vi.useFakeTimers();
      stall();
      const seen: number[] = [];
      const result = download('mal.glb', (bytes) => seen.push(bytes)).catch((error: Error) => error.message);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(seen).toEqual([10]);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(await result).toContain('mal.glb');
    });

    it('waits patiently as long as any file is still arriving', async () => {
      vi.useFakeTimers();
      stall();
      let failed = false;
      download('mal.glb', () => {}).catch(() => (failed = true));
      for (let i = 0; i < 12; i++) {
        await vi.advanceTimersByTimeAsync(5_000);
        void download('jar.glb', () => {}).catch(() => {});
      }
      expect(failed).toBe(false);
    });

    it('unpacks gzip, whether or not the server already had the browser do it', async () => {
      const plain = new Uint8Array([0xab, 0x4b, 0x54, 0x58, 1, 2, 3]);
      for (const data of [plain, new Uint8Array(gzipSync(plain))]) expect(new Uint8Array(await unzip(data.buffer))).toEqual(plain);
    });
  });

  it('reports progress by bytes and never says 100% early (AC-8.4)', () => {
    const progress = new Progress([
      { name: 'a', bytes: 900, stage: 'board' },
      { name: 'b', bytes: 100, stage: 'tokens' },
    ]);
    const seen: number[] = [progress.percent];
    progress.received('a', 450);
    seen.push(progress.percent);
    expect(progress.stage).toBe('board');
    progress.received('a', 5000); // more than announced
    progress.received('b', 100);
    seen.push(progress.percent);
    expect(progress.percent).toBeLessThan(100); // downloaded, but not ready
    progress.done('a');
    expect(progress.stage).toBe('tokens');
    expect(progress.percent).toBeLessThan(100);
    progress.received('a', 0); // a retry starts over, the bar does not
    expect(progress.percent).toBeGreaterThanOrEqual(seen[2]!);
    progress.done('b');
    expect(progress.percent).toBe(100);
    expect(seen).toEqual([...seen].sort((x, y) => x - y));
  });
});
