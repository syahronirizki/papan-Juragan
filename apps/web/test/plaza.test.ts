// The Plaza without a graphics card: what it tells the server and when, and what it does with what it hears.
import RAPIER from '@dimforge/rapier3d-compat';
import { COIN_SPOTS, ENTRANCES, type Piece } from '@juragan/protocol';
import { AnimationClip, BoxGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Asset } from '../src/scene/assets.ts';
import { TILES } from '../src/scene/layout.ts';
import { Plaza, type Step } from '../src/scene/plaza.ts';
import type { Stage } from '../src/scene/stage.ts';
import { CRATES, PLAZA_UNITS } from '../src/scene/square.ts';
import type { World } from '../src/scene/world.ts';

beforeAll(() => RAPIER.init());

const PIECES: Piece[] = ['becak', 'pinisi', 'ayam', 'kancil'];
const GUESTS = PIECES.map((piece, i) => ({ id: `s${i}`, piece }));
const NOTHING = { tokens: [], crates: [], coins: null, purses: [] };

function visit(me = 's0', guests = GUESTS) {
  const group = new Group();
  const blobs = new Map<number, number>();
  const world = {
    group,
    adopt: (object: Group, parent = group) => void parent.add(object),
    clear: (away: boolean) => (seen.board = !away),
    setBlob: (slot: number, _x: number, _y: number, _z: number, radius: number) => void blobs.set(slot, radius),
    many(file: string, _kind: string, capacity: number, { to = group }: { to?: Group }) {
      const mesh = new InstancedMesh(new BoxGeometry(), undefined, capacity);
      mesh.geometry.setAttribute('tint', new InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
      mesh.name = file.split('.')[0]!;
      to.add(mesh);
      return mesh;
    },
  } as unknown as World;
  const seen = { shadows: 0, table: 0, board: true };
  const stage = { camera: new PerspectiveCamera(), rig: { calm: false, orbit() {} }, touch: () => seen.shadows++, showTable: () => seen.table++ } as unknown as Stage;
  const files = new Map(
    PIECES.map((piece) => {
      const scene = new Group().add(Object.assign(new Mesh(new BoxGeometry()), { name: 'body' }));
      return [`${piece}.glb`, { scene, clips: [] as AnimationClip[], texture: null, standIn: false } as Asset];
    }),
  );
  const [said, sounds]: [(Step & { time: number })[], string[]] = [[], []];
  let time = 1000;
  const plaza = new Plaza(stage, world, files, RAPIER, { guests, me, tell: (step) => said.push({ ...step, time }), hear: (name) => sounds.push(name) });
  /** Lets time pass at 60 pictures a second. */
  const pass = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) plaza.update(1 / 60, (time += 1000 / 60));
  };
  const root = group.getObjectByName('plaza')!;
  const token = (seat: number) => root.getObjectByName(`token-${seat}`)!;
  /** Where one of many stands, in the units of the square. */
  const one = (name: string, index: number) => {
    const matrix = new Matrix4();
    (root.getObjectByName(name) as InstancedMesh).getMatrixAt(index, matrix);
    return new Vector3().setFromMatrixPosition(matrix).multiplyScalar(PLAZA_UNITS);
  };
  return { plaza, said, sounds, pass, token, one, blobs, group, seen };
}

describe('what the server is told', () => {
  it('is the entrance first, and then nothing while the token stands still', () => {
    for (const me of [0, 3]) {
      const { said, pass } = visit(`s${me}`);
      pass(5);
      const [x, z] = ENTRANCES[me]!;
      expect(said.map(({ at, crates }) => ({ at, crates }))).toEqual(Array.from({ length: 2 }, () => ({ at: { x, y: 0, z, turn: 3.142 }, crates: [] })));
    }
  });

  it('is ten places a second while it walks, and the last one twice, so that the others see it stop', () => {
    const { plaza, said, pass } = visit();
    pass(1);
    said.length = 0;
    plaza.walk(0, 1);
    pass(2);
    expect(said.length).toBeGreaterThanOrEqual(19);
    expect(said.length).toBeLessThanOrEqual(21);
    for (let i = 1; i < said.length; i++) expect(said[i]!.time - said[i - 1]!.time).toBeGreaterThan(80);
    plaza.walk(0, 0);
    pass(1);
    const end = said.length;
    expect(said[end - 1]!.at).toEqual(said[end - 2]!.at);
    expect(said[end - 2]!.at).not.toEqual(said[end - 3]!.at);
    pass(5);
    expect(said).toHaveLength(end);
  });

  it('is a jump on the spot as well', () => {
    const { plaza, said, sounds, pass } = visit();
    pass(1);
    said.length = 0;
    plaza.jump();
    pass(1);
    expect(Math.max(...said.map(({ at }) => at!.y))).toBeGreaterThan(1);
    expect(sounds).toEqual(['hop']);
  });

  it('is a crate as long as it moves, together with the token that pushes it', () => {
    const { plaza, said, pass } = visit();
    const [x, y, z] = CRATES[4]!;
    plaza.news({ ...NOTHING, tokens: [{ seat: 's0', at: { x, y: 0, z: z + 2, turn: 0 } }] });
    plaza.walk(0, 1);
    pass(1.5);
    const crates = said.flatMap((step) => step.crates);
    expect(crates.length).toBeGreaterThan(3);
    expect(crates.every(({ i }) => i === 4)).toBe(true);
    expect(crates.at(-1)!.z).toBeLessThan(z - 1);
    expect(crates.at(-1)!.y).toBeCloseTo(y, 1);
  });
});

describe('what the server tells', () => {
  it('puts the others where they are, a moment later, and takes them away again', () => {
    const { plaza, token, pass, blobs } = visit();
    pass(0.5);
    expect(token(0).visible).toBe(true);
    expect(token(1).visible).toBe(false);
    const tell = (x: number) => plaza.news({ ...NOTHING, tokens: [{ seat: 's1', at: { x, y: 0, z: 0, turn: 1 } }] });
    tell(2);
    pass(0.1);
    expect(token(1).visible).toBe(true);
    expect(token(1).position.x * PLAZA_UNITS).toBeCloseTo(2);
    expect(token(1).rotation.y).toBeCloseTo(1);
    for (let i = 1; i <= 5; i++) {
      tell(2 + i * 0.4);
      pass(0.1);
    }
    // 120 ms behind the newest word, which came 100 ms ago.
    expect(token(1).position.x * PLAZA_UNITS).toBeCloseTo(4 - 0.4 * 0.2, 1);
    plaza.news({ ...NOTHING, tokens: [{ seat: 's1', at: null }] });
    pass(0.1);
    expect(token(1).visible).toBe(false);
    expect(blobs.get(TILES + 1)).toBe(0);
  });

  it('puts our own token back', () => {
    const { plaza, token, pass } = visit();
    pass(0.5);
    plaza.news({ ...NOTHING, tokens: [{ seat: 's0', at: { x: -4, y: 0, z: 6, turn: 0 } }] });
    pass(0.1);
    expect(token(0).position.x * PLAZA_UNITS).toBeCloseTo(-4);
    expect(token(0).position.z * PLAZA_UNITS).toBeCloseTo(6);
  });

  it('moves the crates and lays out the coins', () => {
    const { plaza, one, pass } = visit();
    pass(0.1);
    plaza.news({ ...NOTHING, coins: [4, 7], crates: [{ i: 3, x: -3, y: 0.55, z: 8, turn: [0, 0, 0, 1], by: 's1' }] });
    pass(0.5);
    expect(one('crate', 3).x).toBeCloseTo(-3);
    expect(one('crate', 3).z).toBeCloseTo(8);
    for (const [index, spot] of [4, 7].entries()) {
      expect(one('coin', index).x).toBeCloseTo(COIN_SPOTS[spot]![0]);
      expect(one('coin', index).z).toBeCloseTo(COIN_SPOTS[spot]![2]);
    }
  });
});

it('draws no shadows again while nothing moves', () => {
  const { plaza, pass, seen } = visit();
  pass(1);
  seen.shadows = 0;
  pass(1);
  expect(seen.shadows).toBe(0);
  plaza.walk(1, 0);
  pass(0.5);
  expect(seen.shadows).toBeGreaterThan(20);
});

it('starts again at the entrance after the connection was gone, with nobody it does not know of', () => {
  const { plaza, said, pass, token, one } = visit();
  plaza.walk(0, 1);
  plaza.news({ ...NOTHING, tokens: [{ seat: 's1', at: { x: 0, y: 0, z: 0, turn: 0 } }] });
  pass(1);
  plaza.walk(0, 0);
  said.length = 0;
  plaza.news({ ...NOTHING, crates: [{ i: 3, x: -3, y: 0.55, z: 8, turn: [0, 0, 0, 1], by: 's1' }] });
  pass(0.5);
  said.length = 0;
  plaza.start(GUESTS);
  pass(0.2);
  // The server only names the crates that were pushed, so the others have to be where they always start.
  expect(one('crate', 3).x).toBeCloseTo(CRATES[3][0]);
  expect(one('crate', 3).z).toBeCloseTo(CRATES[3][2]);
  expect(said[0]!.at).toMatchObject({ x: ENTRANCES[0][0], z: ENTRANCES[0][1] });
  expect(token(1).visible).toBe(false);
});

it('keeps everybody where they are when somebody else takes a seat', () => {
  const { plaza, pass, token } = visit('s0', GUESTS.slice(0, 2));
  plaza.news({ ...NOTHING, tokens: [{ seat: 's1', at: { x: 5, y: 0, z: 0, turn: 0 } }] });
  pass(0.5);
  plaza.cast(GUESTS);
  pass(0.1);
  expect([0, 1, 2, 3].map((seat) => token(seat).visible)).toEqual([true, true, false, false]);
  expect(token(1).position.x * PLAZA_UNITS).toBeCloseTo(5);
});

it('leaves no shadow behind when a seat goes away', () => {
  const { plaza, pass, blobs } = visit();
  plaza.news({ ...NOTHING, tokens: [{ seat: 's3', at: { x: 5, y: 0, z: 0, turn: 0 } }] });
  pass(0.5);
  expect(blobs.get(TILES + 3)).toBeGreaterThan(0);
  plaza.cast(GUESTS.slice(0, 3));
  pass(0.1);
  expect(blobs.get(TILES + 3)).toBe(0);
});

it('AC-8.8 gives everything back', () => {
  const { plaza, group, blobs, seen, pass } = visit();
  pass(0.2);
  expect(seen.board).toBe(false);
  plaza.dispose();
  expect(seen.board).toBe(true);
  expect(group.children).toEqual([]);
  expect(seen.table).toBe(1);
  expect([...blobs.values()].every((radius) => radius === 0)).toBe(true);
});
