import RAPIER from '@dimforge/rapier3d-compat';
import { COIN_SPOTS, ENTRANCES, inPlaza, PLAZA, type Crate, type Pose } from '@juragan/protocol';
import { beforeAll, describe, expect, it } from 'vitest';
import { newSquare, push } from '../../server/src/plaza.ts';
import { Trail } from '../src/scene/trail.ts';
import { Follower } from '../src/scene/follow.ts';
import { CART, CARTS, CRATE, JUMP, PLATFORM, RAMP, Square, TREE, type Shown, type Wish } from '../src/scene/square.ts';

beforeAll(() => RAPIER.init());

const STILL: Wish = { x: 0, z: 0, jump: false };
const wish = (x: number, z: number, jump = false): Wish => ({ x, z, jump });
const at = (x: number, z: number, y = 0) => ({ x, y, z, turn: 0 });
const DISPLAYS = [30, 60, 144];

/** Lets time pass as a display with this many pictures a second does, and looks at every picture. */
function pass(square: Square, seconds: number, hz: number, order: Wish | ((time: number) => Wish), look: (time: number) => void = () => {}): void {
  for (let i = 0; i < Math.round(seconds * hz); i++) {
    square.update(1 / hz, typeof order === 'function' ? order(i / hz) : order);
    look((i + 1) / hz);
  }
}

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** How deep a token is inside a crate, however that is turned. */
function depth(me: { x: number; y: number; z: number }, crate: Square['crates'][number]): number {
  const [qx, qy, qz, qw] = [-crate.turn[0], -crate.turn[1], -crate.turn[2], crate.turn[3]];
  let deepest = 0;
  for (const height of [0.45, 0.55, 0.65]) {
    const [x, y, z] = [me.x - crate.x, me.y + height - crate.y, me.z - crate.z];
    const [tx, ty, tz] = [2 * (qy * z - qz * y), 2 * (qz * x - qx * z), 2 * (qx * y - qy * x)];
    const inside = [x + qw * tx + qy * tz - qz * ty, y + qw * ty + qz * tx - qx * tz, z + qw * tz + qx * ty - qy * tx];
    deepest = Math.max(deepest, PLAZA.radius - Math.hypot(...inside.map((way) => Math.max(Math.abs(way) - CRATE / 2, 0))));
  }
  return deepest;
}

/** How many pictures in a row something was inside our token. */
const inside = new WeakMap<Square, number>();

/**
 * Everything that has to be true at any moment, whatever the players do. When somebody else pushes a crate into our
 * token, that gets out of the way, which takes a moment: then a sixth of its width may be covered, or more for
 * `patience` pictures.
 */
function sound(square: Square, patience = 0): void {
  const { me } = square;
  const edge = PLAZA.half - PLAZA.radius + 0.02;
  if (!inPlaza(me) || Math.abs(me.x) > edge || Math.abs(me.z) > edge) throw new Error(`outside: ${me.x} ${me.y} ${me.z}`);
  square.crates.forEach((crate, i) => {
    if (!inPlaza(crate) || crate.y < CRATE / 2 - 0.1) throw new Error(`crate ${i} outside: ${crate.x} ${crate.y} ${crate.z}`);
  });
  const deepest = Math.max(...square.crates.map((crate) => depth(me, crate)));
  inside.set(square, deepest > (patience ? 0.15 : 0.1) ? (inside.get(square) ?? 0) + 1 : 0);
  if (inside.get(square)! > patience) throw new Error(`a crate is ${deepest} inside the token`);
}

describe('AC-3.3 walking and jumping', () => {
  it('gets faster until the top speed, and stops soon', () => {
    const square = new Square(RAPIER, at(0, 10));
    const speeds: number[] = [];
    let before = square.me.x;
    const speed = () => {
      speeds.push(Math.abs(square.me.x - before) * 60);
      before = square.me.x;
    };
    pass(square, 0.6, 60, wish(1, 0), speed);
    expect(speeds[2]).toBeGreaterThan(0);
    expect(speeds[2]).toBeLessThan(speeds[6]!);
    expect(speeds[6]).toBeLessThan(speeds[12]!);
    expect(Math.max(...speeds)).toBeLessThanOrEqual(PLAZA.speed * 1.01);
    expect(speeds.at(-1)).toBeCloseTo(PLAZA.speed, 1);
    pass(square, 0.4, 60, STILL, speed);
    expect(speeds.at(-1)).toBeLessThan(0.01);
    square.dispose();
  });

  it('is no faster on a slant, and a stick that is half pushed walks half as fast', () => {
    for (const [order, share] of [[wish(-1, -1), 1], [wish(0.5, 0), 0.5]] as const) {
      const square = new Square(RAPIER, at(0, 10));
      pass(square, 0.5, 60, order);
      const from = { ...square.me };
      pass(square, 0.5, 60, order);
      expect(flat(from, square.me) * 2).toBeCloseTo(PLAZA.speed * share, 1);
      square.dispose();
    }
  });

  it('turns to where it goes', () => {
    const square = new Square(RAPIER, at(0, 10));
    pass(square, 0.8, 60, wish(1, 0));
    expect(square.me.turn).toBeCloseTo(Math.PI / 2, 1);
    pass(square, 0.8, 60, wish(0, -1));
    expect(Math.cos(square.me.turn)).toBeCloseTo(-1, 1);
    square.dispose();
  });

  it.each(DISPLAYS)('AC-3.5 jumps equally high at %i pictures a second, within 2%%', (hz) => {
    const square = new Square(RAPIER, at(0, 10));
    pass(square, 0.5, hz, STILL);
    const floor = square.me.y;
    let [top, jumps, wasUp] = [0, 0, false];
    pass(square, 4, hz, wish(0, 0, true), () => {
      top = Math.max(top, square.me.y - floor);
      const up = square.me.y - floor > 0.2;
      if (up && !wasUp) jumps++;
      wasUp = up;
    });
    expect(Math.abs(floor)).toBeLessThan(0.03);
    expect(top / JUMP).toBeGreaterThan(0.98);
    expect(top / JUMP).toBeLessThan(1.02);
    expect(jumps).toBe(1); // holding the key is one jump
    square.dispose();
  });

  it('AC-3.5 ends in the same place on every display', () => {
    const ends = DISPLAYS.map((hz) => {
      const square = new Square(RAPIER, at(-1, 10));
      pass(square, 1, hz, wish(-0.6, -0.8));
      pass(square, 1, hz, wish(1, 0, true));
      pass(square, 1, hz, wish(-0.3, 0.6));
      const { x, y, z } = square.me;
      square.dispose();
      return { x, y, z };
    });
    for (const end of ends) {
      expect(flat(end, ends[1]!)).toBeLessThan(0.1);
      expect(Math.abs(end.y - ends[1]!.y)).toBeLessThan(0.05);
    }
  });

  it('still jumps a moment after walking over an edge, but not later', () => {
    for (const [late, allowed] of [[0.06, true], [0.25, false]] as const) {
      const square = new Square(RAPIER, at(PLATFORM.x, PLATFORM.z, PLATFORM.height));
      pass(square, 0.3, 60, STILL);
      const floor = square.me.y;
      expect(floor).toBeCloseTo(PLATFORM.height, 1);
      let left = Infinity;
      let top = 0;
      pass(square, 1.4, 60, (time) => wish(0, 1, time - left > late), (time) => {
        if (left === Infinity && square.me.z > PLATFORM.z + PLATFORM.depth / 2) left = time;
        if (time > left) top = Math.max(top, square.me.y - floor);
      });
      expect(left).toBeLessThan(1);
      if (allowed) expect(top).toBeGreaterThan(JUMP * 0.7);
      else expect(top).toBeLessThan(0.05);
      square.dispose();
    }
  });

  it('walks up the ramp, and not up a wall, a crate, a cart or the tree', () => {
    const ramp = new Square(RAPIER, at(1.5, PLATFORM.z));
    pass(ramp, 1.4, 60, wish(1, 0), () => sound(ramp));
    expect(ramp.me.y).toBeCloseTo(PLATFORM.height, 1);
    ramp.dispose();
    for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0.7, -0.7], [-0.7, -0.7], [-0.4, -0.9], [0.9, -0.4]] as const) {
      const square = new Square(RAPIER, at(-1, 10));
      let ramp = false; // over the ramp and down from it is fine
      pass(square, 6, 60, wish(x, z), () => {
        sound(square);
        const { me } = square;
        ramp = me.y > 0 && (ramp || (me.x > RAMP.from - 0.5 && Math.abs(me.z - PLATFORM.z) < PLATFORM.depth / 2 + 0.5));
        if (me.y > 0.12 && !ramp) throw new Error(`climbed to ${square.me.y} at ${square.me.x} ${square.me.z}`);
      });
      square.dispose();
    }
  });
});

describe('AC-3.4 nothing passes through what is solid', () => {
  const WAYS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
  it.each(WAYS)('ramming the fence towards %i, %i at top speed for a minute never leaves the square', (x, z) => {
    for (const hz of DISPLAYS) {
      const square = new Square(RAPIER, at(x * 11, z * 11));
      // Backwards for a moment every second, to hit it at full speed, and jumping half of the time.
      pass(square, 60, hz, (time) => (time % 1 < 0.3 ? wish(-x, -z) : wish(x, z, time % 2 > 1.4)), () => sound(square));
      square.dispose();
    }
  });

  it('a picture that takes very long does not help either', () => {
    const square = new Square(RAPIER, at(11, 0));
    for (let i = 0; i < 200; i++) {
      square.update(i % 5 ? 0.1 : 3, wish(1, 0.1, i % 7 === 0));
      sound(square);
    }
    square.dispose();
  });

  it('coins lie where a token can stand', () => {
    for (const [x, y, z] of COIN_SPOTS) {
      const square = new Square(RAPIER, at(x, z, y + 0.05));
      pass(square, 0.5, 60, STILL);
      const { me } = square;
      expect(Math.hypot(me.x - x, me.y - y, me.z - z), `coin at ${x} ${y} ${z}`).toBeLessThan(0.25);
      square.dispose();
    }
  });

  it('nobody starts inside of something', () => {
    for (const [x, z] of ENTRANCES) {
      const square = new Square(RAPIER, at(x, z));
      pass(square, 0.5, 60, STILL);
      expect(flat(square.me, { x, z })).toBeLessThan(0.02);
      square.dispose();
    }
  });
});

describe('AC-3.2 AC-11.3 crates and other tokens', () => {
  /** Beside a crate, on the side that looks to `x`, `z`. */
  const beside = (crate: { x: number; z: number }, x: number, z: number) => at(crate.x - x * 1.4, crate.z - z * 1.4);
  const single = 3; // stands alone

  it('a token pushes a crate, and tells about it', () => {
    const start = { ...new Square(RAPIER, at(0, 10)).crates[single]! };
    const square = new Square(RAPIER, beside(start, 1, 0));
    pass(square, 0.3, 60, STILL);
    expect(square.pushed()).toEqual([]);
    pass(square, 1.5, 60, wish(1, 0), () => sound(square));
    const crate = square.crates[single]!;
    expect(crate.x - start.x).toBeGreaterThan(1);
    expect(Math.abs(crate.z - start.z)).toBeLessThan(0.5);
    const told = square.pushed();
    expect(told.map(({ i }) => i)).toEqual([single]);
    expect(told[0]!.x).toBeCloseTo(crate.x, 1);
    pass(square, 2, 60, STILL);
    square.pushed();
    pass(square, 1, 60, STILL);
    expect(square.pushed()).toEqual([]); // at rest there is nothing to tell
    square.dispose();
  });

  it('a crate in a corner stays there, and the token gets away again', () => {
    const square = new Square(RAPIER, at(9, -9));
    square.place({ i: single, x: 10.4, y: CRATE / 2, z: -10.4, turn: [0, 0, 0, 1] });
    pass(square, 0.5, 60, STILL);
    pass(square, 6, 60, (time) => wish(1, -1, time % 1.5 > 1.3), () => {
      square.pushed();
      sound(square);
    });
    const crate = square.crates[single]!;
    expect(Math.min(crate.x, -crate.z)).toBeGreaterThan(10.8);
    const from = { ...square.me };
    pass(square, 1, 60, wish(-1, 1), () => sound(square));
    expect(flat(from, square.me)).toBeGreaterThan(3);
    square.dispose();
  });

  it('stacked crates fall or come along, but not into each other, the ground or the token', () => {
    const probe = new Square(RAPIER, at(0, 10));
    const [left, right, top] = [0, 1, 2].map((i) => ({ ...probe.crates[i]! }));
    probe.dispose();
    expect(top!.y).toBeCloseTo(CRATE * 1.5, 1);
    for (const [target, x, z] of [[left!, 1, 0], [right!, -1, 0], [left!, 0, 1], [right!, 0, -1]] as const) {
      const square = new Square(RAPIER, beside(target, x, z));
      pass(square, 0.3, 60, STILL);
      pass(square, 3, 60, wish(x, z), () => sound(square));
      pass(square, 2, 60, STILL, () => sound(square));
      square.crates.forEach((a, i) => square.crates.forEach((b, j) => i < j && expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), `crates ${i} and ${j}`).toBeGreaterThan(CRATE * 0.93)));
      expect(square.crates.some((crate, i) => i < 3 && Math.hypot(crate.x - probe.crates[i]!.x, crate.z - probe.crates[i]!.z) > 0.5)).toBe(true);
      square.dispose();
    }
  });

  // Everyone has a square of their own, in which only the own token is up to date. What the others do comes late.
  it.each([
    ['in the open', 0, 6, 30], ['in the open', 0, 6, 150], ['in the open', 0, 6, 300],
    ['at the fence', 11, 0, 30], ['at the fence', 11, 0, 150], ['at the fence', 11, 0, 300],
    ['in the corner', 11, 11, 30], ['in the corner', 11, 11, 150], ['in the corner', 11, 11, 300],
  ])('four tokens pushing one crate %s: nothing gets stuck in anything, and all end up seeing the same (%i, %i, %i ms late)', (_, x, z, late) => {
    const from = [at(x - 2, z), at(x, z - 2), at(Math.min(x + 1.3, 11.5), z - 1), at(x - 1, Math.min(z + 1.3, 11.5))];
    const crate: Crate = { i: single, x, y: CRATE / 2, z, turn: [0, 0, 0, 1] };
    const server = newSquare();
    const players = from.map((pose) => ({ square: new Square(RAPIER, pose), trails: new Map(from.map((start, seat) => [seat, new Trail(start, 0)])) }));
    for (const { square } of players) square.place(crate);
    const up: { time: number; from: number; pose: Pose; crates: Crate[] }[] = [];
    const down: { time: number; to: number; from: number; pose: Pose | null; crates: Crate[] }[] = [];
    for (let i = 0; i < 60 * 14; i++) {
      const now = (i * 1000) / 60;
      while (up[0] && up[0].time <= now) {
        const { from: sender, pose, crates } = up.shift()!;
        const { pushed, refused } = push(server, crates, pose, `s${sender}`, now);
        players.forEach((_, to) => down.push({ time: now + late / 2, to, from: sender, pose: to === sender ? null : pose, crates: to === sender ? refused : pushed }));
      }
      while (down[0] && down[0].time <= now) {
        const { to, from: sender, pose, crates } = down.shift()!;
        if (pose) players[to]!.trails.get(sender)!.add(pose, now);
        for (const pushed of crates) players[to]!.square.place(pushed);
      }
      players.forEach(({ square, trails }, seat) => {
        for (const [other, trail] of trails) if (other !== seat) square.setOther(`s${other}`, trail.at(now));
        // Towards the crate for ten seconds, each a little different, then away from it.
        const target = square.crates[single]!;
        const far = flat(target, square.me);
        const [dx, dz] = [(target.x - square.me.x) / far, (target.z - square.me.z) / far];
        square.update(1 / 60, now < 10_000 ? wish(dx, dz, i % (97 + seat * 13) === 0) : now < 10_500 ? wish(-dx, -dz) : STILL);
        sound(square, 30); // half a second: a crate that falls off the platform can land on somebody
        if (i % 6 === seat) up.push({ time: now + late / 2, from: seat, pose: { ...square.me }, crates: square.pushed() });
      });
    }
    for (const { square } of players) {
      expect(flat(square.crates[single]!, players[0]!.square.crates[single]!)).toBeLessThan(0.02);
      square.dispose();
    }
  });

  it('another token that walks into ours does not press it into a crate', () => {
    const square = new Square(RAPIER, at(0, 10));
    const crate: Crate = { i: single, x: 0, y: CRATE / 2, z: 6, turn: [0, 0, 0, 1] };
    square.place(crate);
    square.put(at(0, 6 + CRATE / 2 + PLAZA.radius + 0.02));
    square.setOther('s2', at(0, 7.95));
    pass(square, 1.5, 60, STILL, () => {
      crate.z = Math.min(crate.z + 0.02, 6.6); // somebody pushes it, with our token before it and another one behind that
      square.place(crate);
      sound(square, 10);
    });
    square.dispose();
  });

  it('two tokens cannot be in the same place', () => {
    const square = new Square(RAPIER, at(0, 10));
    square.setOther('s2', { ...at(2, 10) });
    pass(square, 2, 60, wish(1, 0), () => {
      expect(flat(square.me, { x: 2, z: 10 })).toBeGreaterThan(PLAZA.radius * 2 - 0.1);
    });
    // The other one walks into us and pushes us along, up to the fence and no further.
    let x = 2;
    pass(square, 5, 60, STILL, () => {
      x = Math.max(x - PLAZA.speed / 60, -10);
      square.setOther('s2', { ...at(x, 10) });
      sound(square);
    });
    expect(square.me.x).toBeLessThan(-10);
    square.setOther('s2', null);
    pass(square, 1, 60, wish(1, 0));
    expect(square.me.x).toBeGreaterThan(-8);
    square.dispose();
  });

  it('a crate goes where the server says, also while this token pushes it', () => {
    const square = new Square(RAPIER, at(0, 10));
    const there: Crate = { i: single, x: 2, y: CRATE / 2, z: -6, turn: [0, 0, 0, 1] };
    square.place(there);
    pass(square, 0.2, 60, STILL);
    expect(flat(square.crates[single]!, there)).toBeLessThan(0.01);
    square.put(beside(there, 1, 0));
    pass(square, 0.6, 60, wish(1, 0));
    const mine = square.crates[single]!.x;
    expect(mine).toBeGreaterThan(2.1);
    // Somebody else pushes it too, and was first: their word counts, and it glides there. Meanwhile it is solid for us.
    square.place(there);
    let before = mine;
    pass(square, 0.25, 60, wish(1, 0), () => {
      expect(Math.abs(square.crates[single]!.x - before)).toBeLessThan(0.3);
      before = square.crates[single]!.x;
    });
    expect(square.crates[single]!.x).toBeCloseTo(there.x, 2);
    expect(square.pushed()).toEqual([]);
    // They have let go: ours again.
    pass(square, 1, 60, wish(1, 0));
    expect(square.crates[single]!.x).toBeGreaterThan(there.x + 0.5);
    square.dispose();
  });

  it('is put back where the server says', () => {
    const square = new Square(RAPIER, at(0, 10));
    pass(square, 1, 60, wish(1, 0, true));
    square.put(at(-3, 9));
    square.update(1 / 60, STILL);
    expect(flat(square.me, { x: -3, z: 9 })).toBeLessThan(0.2);
    square.dispose();
  });
});

describe('the camera', () => {
  /** Whether a straight line meets something that can be seen through nowhere. Looks at a point every tenth of a unit. */
  const meets = (from: Shown, to: Shown): string | null => {
    const long = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    for (let i = 0; i <= long * 10; i++) {
      const share = Math.min(i / Math.max(long * 10, 0.001), 1);
      const [x, y, z] = [from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share, from.z + (to.z - from.z) * share];
      if (Math.abs(Math.max(Math.abs(x), Math.abs(z)) - 12.1) < 0.2 && y < 1.4) return `the fence at ${x}, ${y}, ${z}`;
      if (Math.hypot(x - TREE.x, z - TREE.z) < TREE.trunk && y < TREE.height) return `the trunk at ${x}, ${y}, ${z}`;
      if (Math.hypot(x - TREE.x, y - TREE.crownY, z - TREE.z) < TREE.crown) return `the crown at ${x}, ${y}, ${z}`;
      for (const cart of CARTS) if (Math.hypot(x - cart.x, z - cart.z) < CART.depth / 2 && y < CART.height) return `a cart at ${x}, ${y}, ${z}`;
    }
    return null;
  };

  it('never goes through the fence, the tree or a cart, wherever the token is and whichever way one looks', () => {
    const square = new Square(RAPIER, at(0, 11));
    const follow = new Follower(square, () => false);
    let looked = 0;
    for (let x = -11.55; x <= 11.55; x += 2.31)
      for (let z = -11.55; z <= 11.55; z += 2.31) {
        if (Math.hypot(x - TREE.x, z - TREE.z) < TREE.planter + 0.5 || CARTS.some((cart) => Math.hypot(x - cart.x, z - cart.z) < 2)) continue;
        square.put(at(x, z));
        for (let turn = 0; turn < 12; turn++) {
          follow.orbit(Math.PI / 6, turn % 2 ? 9 : -0.7);
          follow.update(1 / 60, 0);
          expect(meets(follow.eye, follow.target)).toBeNull();
          looked++;
        }
      }
    expect(looked).toBeGreaterThan(1000);
    square.dispose();
  });

  it('stays out of the tree while the token walks and jumps around it', () => {
    const square = new Square(RAPIER, at(0, 4));
    const follow = new Follower(square, () => false);
    for (let i = 0; i < 60 * 20; i++) {
      const [x, z] = [TREE.x - square.me.x, TREE.z - square.me.z];
      square.update(1 / 60, { x: x * 0.2 + z * 0.3, z: z * 0.2 - x * 0.3, jump: i % 40 < 5 }); // around it, and up the wall
      follow.update(1 / 60, 0);
      expect(meets(follow.eye, follow.target)).toBeNull();
    }
    square.dispose();
  });

  it('stays below the crown when the token has climbed up under it', () => {
    const square = new Square(RAPIER, at(TREE.x + 1.5, TREE.z, 1.4));
    const follow = new Follower(square, () => false);
    for (let i = 0; i < 60; i++) follow.update(1 / 60, 0);
    expect(meets(follow.eye, follow.target)).toBeNull();
    square.dispose();
  });

  it('comes closer at once and goes back slowly', () => {
    const square = new Square(RAPIER, at(0, 5));
    const follow = new Follower(square, () => false);
    const away = () => Math.hypot(follow.eye.x - follow.target.x, follow.eye.y - follow.target.y, follow.eye.z - follow.target.z);
    follow.update(1 / 60, 0);
    const far = away();
    square.put(at(0, -5)); // the tree is between here and where the camera wants to be
    follow.update(1 / 60, 0);
    expect(away()).toBeLessThan(far - 2);
    square.put(at(0, 5));
    follow.update(1 / 60, 0);
    expect(away()).toBeLessThan(far - 1);
    for (let i = 0; i < 120; i++) follow.update(1 / 60, 0);
    expect(away()).toBeCloseTo(far, 1);
    square.dispose();
  });

  it('turns along with whoever walks sideways, unless they want less motion', () => {
    const square = new Square(RAPIER, at(0, 5));
    for (const calm of [false, true]) {
      const follow = new Follower(square, () => calm);
      for (let i = 0; i < 60; i++) follow.update(1 / 60, 1);
      if (calm) expect(follow.azimuth).toBe(0);
      else expect(follow.azimuth).toBeLessThan(-0.3); // to the right
    }
    square.dispose();
  });

  it('takes "ahead" and "to the right" as they are on the screen', () => {
    const square = new Square(RAPIER, at(0, 5));
    const follow = new Follower(square, () => true);
    const wish = { x: 0, z: 0, jump: false };
    follow.steer(0, 1, wish);
    expect([wish.x, wish.z]).toEqual([expect.closeTo(0), expect.closeTo(-1)]);
    follow.steer(1, 0, wish);
    expect([wish.x, wish.z]).toEqual([expect.closeTo(1), expect.closeTo(0)]);
    follow.orbit(-Math.PI / 2, 0); // now it looks along x
    follow.steer(0, 1, wish);
    expect([wish.x, wish.z]).toEqual([expect.closeTo(1), expect.closeTo(0)]);
    square.dispose();
  });
});
