import { routeFor, tileAhead } from '@juragan/engine';
import { AnimationClip, Group, Mesh, NumberKeyframeTrack, Vector3 } from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Asset } from '../src/scene/assets.ts';
import { facingOf, layOut, pointOn, PLATE_TOP, ring, spotOf, tileAt } from '../src/scene/layout.ts';
import { Motion } from '../src/scene/motion.ts';
import { Tokens } from '../src/scene/tokens.ts';

const CLIPS = { idle: 2.4, hop: 0.3, cheer: 1.4, slump: 1.2 };
const never = new AbortController().signal;

function table(count = 4, animated = true, missing = '') {
  const world = { group: new Group(), adopt: (object: Group) => void world.group.add(object), setBlob: () => undefined };
  const pieces = (['becak', 'pinisi', 'ayam', 'kancil'] as const).slice(0, count);
  const files = new Map(
    pieces.map((piece) => {
      const scene = new Group().add(Object.assign(new Mesh(), { name: 'body' }));
      const clips = Object.entries(animated ? CLIPS : {}).map(([name, seconds]) => new AnimationClip(name, seconds, [new NumberKeyframeTrack('body.position', [0, seconds], [0, 0, 0, 0, 0.1, 0])]));
      return [`${piece}.glb`, { scene, clips, texture: null, standIn: false } as Asset];
    }),
  );
  files.delete(`${missing}.glb`);
  const motion = new Motion();
  const tokens = new Tokens(world, files, motion, [...pieces]);
  const frame = (delta: number) => {
    motion.update(delta);
    tokens.update(delta);
  };
  const facing = (seat: number) => tokens.list[seat]!.root.rotation.y;
  /** How much each clip counts right now; the ones that do not count are left out. */
  const weights = (seat: number) => Object.fromEntries(Object.entries(tokens.list[seat]!.actions).flatMap(([name, action]) => (action.isScheduled() && action.getEffectiveWeight() > 0 ? [[name, action.getEffectiveWeight()]] : [])));
  /** Runs until the promise is settled, one frame at a time. */
  const play = async (work: Promise<void>, hz = 60, each = () => {}) => {
    let done = false;
    void work.then(() => (done = true));
    let frames = 0;
    while (!done && frames < hz * 20) {
      frame(1 / hz);
      each();
      await Promise.resolve();
      await Promise.resolve();
      frames++;
    }
    expect(done).toBe(true);
    return frames / hz;
  };
  return { tokens, motion, play, frame, facing, weights };
}

const BOARDS = [routeFor('normal'), routeFor('klasik')].map((route) => [route.length, route] as const);
afterAll(() => layOut(routeFor('normal')));

describe.each(BOARDS)('places on a board of %i tiles', (_, route) => {
  beforeAll(() => layOut(route));
  it('finds the tile under a point, and nothing beside the board', () => {
    for (const tile of ring) {
      const { x, z } = pointOn(tile, 0.2, 0.25);
      expect(tileAt(x, z)).toBe(tile);
    }
    expect(tileAt(0, 0)).toBeNull();
    expect(tileAt(6, 0)).toBeNull();
  });
});

describe('a token whose file did not load', () => {
  it('stands and moves without its animations', async () => {
    const { tokens, play } = table(2, false);
    tokens.place([0, 0]);
    await play(tokens.walk(0, 3, never));
    tokens.act(0, 'cheer');
    const { x, z } = tokens.at(0);
    expect(tileAt(x, z)).toBe(3);
  });
});

describe('a token whose character is still on its way', () => {
  it('is a base that stands and moves like the others', async () => {
    const { tokens, play } = table(2, true, 'pinisi');
    tokens.place([0, 0]);
    expect(tokens.list.map(({ model }) => model.children.length)).toEqual([1, 0]);
    await play(tokens.walk(1, 3, never));
    expect(tileAt(tokens.at(1).x, tokens.at(1).z)).toBe(3);
  });
});

describe('motion', () => {
  it('takes the same time at any frame rate and ends exactly at the end (AC-2.3)', async () => {
    for (const hz of [30, 60, 144]) {
      const motion = new Motion();
      let at = -1;
      let over = false;
      void motion.run(0.5, (t) => (at = t), never).then(() => (over = true));
      for (let i = 0; i < hz * 0.4; i++) motion.update(1 / hz);
      await Promise.resolve();
      expect(over).toBe(false);
      expect(at).toBeGreaterThan(0.7);
      for (let i = 0; i < hz * 0.2; i++) motion.update(1 / hz);
      await Promise.resolve();
      expect(over).toBe(true);
      expect(at).toBe(1);
      expect(motion.busy).toBe(false);
    }
  });

  it('stops where it is when cancelled, and a cancelled one never starts', async () => {
    const motion = new Motion();
    const abort = new AbortController();
    let at = 0;
    const work = motion.run(1, (t) => (at = t), abort.signal);
    motion.update(0.25);
    abort.abort();
    await expect(work).rejects.toThrow();
    motion.update(0.25);
    expect(at).toBe(0.25);
    await expect(motion.run(1, (t) => (at = t), abort.signal)).rejects.toThrow();
  });
});

describe.each(BOARDS)('tokens on a board of %i tiles', (_, route) => {
  beforeAll(() => layOut(route));

  it('walk along the ring and stand on the right tile, however often a frame comes (AC-5.4)', async () => {
    const times: number[] = [];
    for (const hz of [30, 60, 144]) {
      const { tokens, play } = table(1);
      const way = Array.from({ length: 8 }, (_, i) => tileAhead(ring, 0, i - 3));
      tokens.place([way[0]!]);
      const visited = new Set<number>();
      times.push(
        await play(tokens.walk(0, 7, never), hz, () => {
          const { x, z } = tokens.at(0);
          const tile = tileAt(x, z);
          if (tile !== null) visited.add(tile);
        }),
      );
      expect(tileAt(tokens.at(0).x, tokens.at(0).z)).toBe(way[7]);
      expect([...visited]).toEqual(way);
    }
    for (const time of times) expect(time).toBeCloseTo(7 * 0.18, 1);
  });

  it('hop faster on long ways', async () => {
    const { tokens, play } = table(1);
    tokens.place([0]);
    const time = await play(tokens.walk(0, ring.length - 1, never));
    expect(time).toBeLessThan(3.6);
    expect(tileAt(tokens.at(0).x, tokens.at(0).z)).toBe(tileAhead(ring, 0, -1));
  });

  it('look where they are going: along the edge, around corners, and backwards too (AC-5.6)', async () => {
    // Over each corner, and back over one.
    for (const [corner, start, steps] of [[9, -4, 9], [18, -2, 5], [27, -1, 3], [0, -2, 4], [0, 2, -3]] as const) {
      const from = tileAhead(ring, corner, start);
      const { tokens, play, frame, facing } = table(1);
      tokens.place([from]);
      const before = tokens.at(0).clone();
      const ahead = new Vector3();
      let checked = 0;
      await play(tokens.walk(0, steps, never), 120, () => {
        const now = tokens.at(0);
        const [dx, dz] = [now.x - before.x, now.z - before.z];
        const speed = Math.hypot(dx, dz);
        // In the second half of a hop the turn is over; near the ground there is no direction to speak of.
        if (speed > 0.03 && now.y < before.y) {
          ahead.set(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), facing(0));
          expect((ahead.x * dx + ahead.z * dz) / speed).toBeGreaterThan(0.97);
          checked++;
        }
        before.copy(now);
      });
      expect(checked).toBeGreaterThan(5);
      // Afterwards they look towards the next tile again.
      for (let i = 0; i < 40; i++) frame(1 / 60);
      const end = tileAhead(ring, from, steps);
      expect(Math.cos(facing(0) - facingOf(end))).toBeCloseTo(1, 5);
    }
  });

  it('face the next tile, also on the corners', () => {
    for (const tile of ring) {
      const [a, b] = [spotOf(tile), spotOf(tileAhead(ring, tile, 1))];
      expect(Math.sin(facingOf(tile))).toBeCloseTo(b.x - a.x);
      expect(Math.cos(facingOf(tile))).toBeCloseTo(b.z - a.z);
    }
  });

  it('make room for each other on one tile', async () => {
    const { tokens, play } = table(4);
    tokens.place([3, 3, 3, 1]);
    const apart = (seats: number[]) => {
      for (const a of seats) for (const b of seats) if (a < b) expect(tokens.at(a).distanceTo(tokens.at(b))).toBeGreaterThan(0.2);
    };
    apart([0, 1, 2]);
    await play(tokens.walk(3, 2, never));
    apart([0, 1, 2, 3]);
    for (const seat of [0, 1, 2, 3]) expect(tileAt(tokens.at(seat).x, tokens.at(seat).z)).toBe(3);
    await play(tokens.walk(0, 1, never));
    const alone = pointOn(tileAhead(ring, 3, 1), 0, 0.22);
    expect(tokens.at(0).distanceTo(new Vector3(alone.x, PLATE_TOP, alone.z))).toBeLessThan(0.01);
  });

  it('do one thing at a time, and fade from one to the next in 0.15 s (AC-5.3, AC-5.5)', () => {
    const { tokens, frame, weights: all } = table(1);
    tokens.place([0]);
    const weights = () => all(0);
    expect(weights()).toEqual({ idle: 1 });
    tokens.act(0, 'hop');
    frame(0.075);
    expect(weights().idle).toBeCloseTo(0.5, 1);
    expect(weights().hop).toBeCloseTo(0.5, 1);
    frame(0.08);
    expect(weights()).toEqual({ hop: 1 });
    tokens.act(0, 'slump');
    frame(0.05);
    tokens.act(0, 'idle'); // before the last change is over
    for (let i = 0; i < 12; i++) frame(1 / 60);
    expect(weights()).toEqual({ idle: 1 });
  });

  it('leave nothing behind when a walk is cancelled: the state decides where they are', async () => {
    const { tokens, frame, weights } = table(2);
    tokens.place([0, 0]);
    const abort = new AbortController();
    const work = tokens.walk(0, 9, abort.signal);
    for (let i = 0; i < 30; i++) frame(1 / 60);
    abort.abort();
    tokens.place([8, 0]);
    await expect(work).rejects.toThrow();
    for (let i = 0; i < 30; i++) frame(1 / 60);
    expect(tileAt(tokens.at(0).x, tokens.at(0).z)).toBe(8);
    expect(tokens.at(0).y).toBeCloseTo(PLATE_TOP);
    expect(weights(0)).toEqual({ idle: 1 });
  });
});

describe('sound of a walk', () => {
  it('has one landing for every hop, also when frames are slow', async () => {
    for (const hz of [60, 12]) {
      const { tokens, play } = table();
      tokens.place([0, 0, 0, 0]);
      let landed = 0;
      await play(tokens.walk(0, 9, never, () => landed++), hz);
      expect(landed).toBe(9);
    }
  });
});
