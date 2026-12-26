import { createMatch, reduce, chooseMove, waitingFor, TILES, type MatchState } from '@juragan/engine';
import { PerspectiveCamera } from 'three';
import { describe, expect, test } from 'vitest';
import { seeded } from '../../../packages/engine/test/helpers';
import { CameraRig, tableView } from '../src/scene/camera.ts';
import { daytime, NIGHT } from '../src/scene/daytime.ts';
import { knocksOf, secondsOf, tumble } from '../src/scene/dice.ts';

const rolls = (seed: number) => () => 0 * seed;
const start = (mode: 'cepat' | 'normal' | 'tuntas' | 'klasik', players = 4) => createMatch({ mode, players: ['a', 'b', 'c', 'd'].slice(0, players) }, rolls(1));
const cities = TILES.flatMap(({ type }, index) => (type === 'city' ? [index] : []));
const own = (state: MatchState, count: number, seat: (i: number) => number): MatchState => ({
  ...state,
  tiles: state.tiles.map((tile, index) => (cities.indexOf(index) >= 0 && cities.indexOf(index) < count ? { ...tile, owner: seat(index) } : tile)),
});

describe('time of day', () => {
  test('follows the rounds when their number is known', () => {
    const state = start('normal');
    expect(daytime(state)).toBe(0);
    expect(daytime({ ...state, round: state.cap / 2 + 1 })).toBeCloseTo(0.5);
    expect(daytime({ ...state, round: state.cap * 0.75 + 1 })).toBeCloseTo(NIGHT);
    expect(daytime({ ...state, round: state.cap * 0.75, turn: 3 })).toBeLessThan(NIGHT);
  });

  test('in Tuntas selling all cities brings dusk, and the lead of one player brings the night', () => {
    const state = start('tuntas');
    expect(daytime(state)).toBeLessThan(0.02); // the cities that were dealt out do not count
    const most = daytime(own(state, cities.length * 0.75, (i) => i % 4));
    const all = own(state, cities.length, (i) => i % 4);
    expect(most).toBeGreaterThan(0.2);
    expect(daytime(all)).toBeGreaterThan(most);
    expect(daytime(all)).toBeLessThan(NIGHT);
    const rich = { ...all, players: all.players.map((player, seat) => ({ ...player, cash: seat ? 10 : 20_000 })) };
    expect(daytime(rich)).toBeGreaterThan(NIGHT);
  });

  test('in Klasik nobody starts with land, so every city that is sold counts', () => {
    const state = start('klasik');
    expect(daytime(state)).toBe(0);
    expect(daytime({ ...state, round: 30 })).toBe(0); // the rounds say nothing here
    expect(daytime(own(state, 4, (i) => i % 4))).toBeGreaterThan(0.05);
  });

  test('it is night when the match is over, however soon that was', () => {
    const state = start('tuntas', 2);
    expect(daytime({ ...state, step: { type: 'over', reason: 'lastStanding', ranking: [] } })).toBe(1);
  });

  test('every state of a whole Tuntas match has a time', () => {
    let seed = 7;
    const random = (limit: number) => (seed = (seed * 48_271) % 2_147_483_647) % limit;
    let state = createMatch({ mode: 'tuntas', players: ['a', 'b', 'c'] }, random);
    while (state.step.type !== 'over') {
      const seat = waitingFor(state)[0]!;
      const result = reduce(state, { ...chooseMove(state, seat, seat % 2 ? 'careful' : 'bold', random), seat }, random);
      if (!result.ok) throw new Error(result.error.move);
      state = result.state;
      const now = daytime(state);
      expect(now).toBeGreaterThanOrEqual(0);
      expect(now).toBeLessThanOrEqual(1);
    }
  });
});

test('the dice are heard when they hit the tray, softer every time', () => {
  const rolls = seeded(1);
  for (let i = 0; i < 100; i++) {
    const thrown = tumble(() => rolls(1000) / 1000);
    const knocks = knocksOf(thrown);
    expect(knocks.length).toBeGreaterThanOrEqual(4);
    expect(knocks.length).toBeLessThanOrEqual(16); // the most in 50,000 throws; one in 120 has more than 14
    knocks.forEach(({ at, loudness }, n) => {
      expect(at).toBeGreaterThanOrEqual(n ? knocks[n - 1]!.at : 0);
      expect(at).toBeLessThanOrEqual(secondsOf(thrown));
      expect(loudness).toBeGreaterThan(0);
      expect(loudness).toBeLessThanOrEqual(1);
    });
    expect(knocks.at(-1)!.loudness).toBeLessThan(Math.max(...knocks.map(({ loudness }) => loudness)));
  }
});

describe('the camera reacts to a big rent', () => {
  const rigFor = (calm: boolean) => {
    const camera = new PerspectiveCamera();
    const rig = new CameraRig(camera, () => calm);
    rig.go(tableView(1.6), 0);
    rig.update(0.016);
    return { rig, camera, far: () => camera.position.length() };
  };

  test('it comes a little closer and is back within a second, and no order was given', () => {
    const { rig, far } = rigFor(false);
    const [before, orders] = [far(), rig.orders];
    rig.jolt();
    let closest = Infinity;
    for (let i = 0; i < 60; i++) {
      rig.update(1 / 60);
      closest = Math.min(closest, far());
    }
    expect(closest).toBeLessThan(before * 0.97);
    expect(closest).toBeGreaterThan(before * 0.9);
    expect(far()).toBeCloseTo(before, 6);
    expect(rig.orders).toBe(orders);
  });

  test('not with less motion, and not any more once the player takes the camera', () => {
    const still = rigFor(true);
    const before = still.far();
    still.rig.jolt();
    still.rig.update(0.1);
    expect(still.far()).toBeCloseTo(before, 6);

    const { rig, far } = rigFor(false);
    rig.jolt();
    rig.update(0.1);
    rig.orbit(0.1, 0);
    expect(far()).toBeCloseTo(before, 6);
  });
});
