// The players' pieces: where they stand, how they get around the board, and what they do meanwhile.
import { tileAhead } from '@juragan/engine';
import { AnimationClip, AnimationMixer, CylinderGeometry, Group, LoopOnce, MathUtils, Mesh, type AnimationAction, type Vector3 } from 'three';
import { PLAYER_COLORS } from '../colors.ts';
import type { Asset } from './assets.ts';
import { facingOf, pointOn, PLATE_TOP, ring, TILES } from './layout.ts';
import { dyed } from './materials.ts';
import { arc, smooth, type Motion } from './motion.ts';
import type { World } from './world.ts';

export type Act = 'idle' | 'hop' | 'cheer' | 'slump';
const ACTS: Act[] = ['idle', 'hop', 'cheer', 'slump'];
const FADE = 0.15;
const HOP = 0.18;
const FASTEST_HOP = 0.09;
/** From here on a longer way does not take longer, down to the fastest hop. */
const LONG_WAY = 2.4;
/** Tokens on the move pass in front of the ones that stand. */
const LANE = 0.4;
const TURNING = 26;

/** Places on a tile for one, two, or three and four tokens: across, towards the reader, size. */
const PLACES = [
  [[0, 0.22, 1]],
  [[-0.23, 0.22, 0.85], [0.23, 0.22, 0.85]],
  [[-0.23, 0.13, 0.75], [0.23, 0.13, 0.75], [-0.23, 0.36, 0.75], [0.23, 0.36, 0.75]],
] as const;

export interface Token {
  readonly root: Group;
  readonly model: Group;
  readonly mixer: AnimationMixer;
  readonly actions: Record<Act, AnimationAction>;
  readonly weights: Record<Act, number>;
  acting: Act;
  /** null once bankrupt. */
  tile: number | null;
  /** Which way it is turning to. */
  yaw: number;
  readonly goal: Place;
  readonly from: Place;
}
interface Place {
  x: number;
  z: number;
  size: number;
}

export class Tokens {
  readonly list: Token[];
  readonly #world: Pick<World, 'group' | 'adopt' | 'setBlob'>;
  readonly #motion: Motion;

  constructor(world: Pick<World, 'group' | 'adopt' | 'setBlob'>, files: ReadonlyMap<string, Asset>, motion: Motion, pieces: readonly string[]) {
    this.#world = world;
    this.#motion = motion;
    this.list = pieces.map((piece, seat) => {
      // Until the file is there, the token is a base in the colour of the player.
      const { scene: model, clips } = files.get(`${piece}.glb`) ?? { scene: new Group(), clips: [] };
      const base = new Mesh(dyed(new CylinderGeometry(0.18, 0.2, 0.025, 28).translate(0, 0.0125, 0), PLAYER_COLORS[seat]!));
      model.position.set(0, 0.025, 0);
      const root = new Group().add(base, model);
      root.name = `token-${seat}`;
      world.adopt(root);
      const mixer = new AnimationMixer(model);
      const actions = Object.fromEntries(
        ACTS.map((act) => {
          // The plain box that replaces a missing file has no clips; it just stands still.
          const action = mixer.clipAction(clips.find(({ name }) => name === act) ?? new AnimationClip(act, 1, []));
          if (act === 'cheer' || act === 'slump') action.setLoop(LoopOnce, 1).clampWhenFinished = true;
          return [act, action];
        }),
      ) as Record<Act, AnimationAction>;
      actions.idle.play();
      return { root, model, mixer, actions, weights: { idle: 1, hop: 0, cheer: 0, slump: 0 }, acting: 'idle', tile: null, yaw: 0, goal: { x: 0, z: 0, size: 1 }, from: { x: 0, z: 0, size: 1 } };
    });
  }

  at(seat: number): Vector3 {
    return this.list[seat]!.root.position;
  }

  /** Puts every token on its tile at once; null takes it off the board. */
  place(tiles: readonly (number | null)[]): void {
    this.list.forEach((token, seat) => (token.tile = tiles[seat] ?? null));
    this.#arrange();
    this.list.forEach((token, seat) => {
      token.root.visible = token.tile !== null;
      if (token.tile === null) return this.#world.setBlob(TILES + seat, 0, 0, 0, 0);
      token.root.rotation.y = token.yaw = facingOf(token.tile);
      this.#move(seat, token.goal.x, PLATE_TOP, token.goal.z, token.goal.size);
      if (token.acting === 'hop') this.act(seat, 'idle');
    });
  }

  /** Hops from tile to tile along the ring, backwards when `steps` is negative. */
  async walk(seat: number, steps: number, signal: AbortSignal, landed: () => void = () => {}): Promise<void> {
    const token = this.list[seat]!;
    if (steps === 0 || token.tile === null) return;
    const [way, count] = [Math.sign(steps), Math.abs(steps)];
    const path = new Float32Array((count + 1) * 2);
    path.set([token.root.position.x, token.root.position.z]);
    for (let i = 1; i < count; i++) {
      const { x, z } = pointOn(tileAhead(ring, token.tile, way * i), 0, LANE);
      path.set([x, z], i * 2);
    }
    const from = token.root.scale.x;
    token.tile = tileAhead(ring, token.tile, steps);
    this.#arrange();
    path.set([token.goal.x, token.goal.z], count * 2);

    const hop = MathUtils.clamp(LONG_WAY / count, FASTEST_HOP, HOP);
    this.act(seat, 'hop', token.actions.hop.getClip().duration / hop);
    let done = 0;
    await Promise.all([
      this.#motion.run(count * hop, (t) => {
        const hops = Math.min(Math.floor(t * count), count - 1);
        const part = t * count - hops;
        const mix = smooth(part);
        const x = path[hops * 2]!;
        const z = path[hops * 2 + 1]!;
        const nextX = path[hops * 2 + 2]!;
        const nextZ = path[hops * 2 + 3]!;
        token.yaw = Math.atan2(nextX - x, nextZ - z);
        for (; done < (t < 1 ? hops : count); done++) landed();
        this.#move(seat, x + (nextX - x) * mix, PLATE_TOP + arc(part) * 0.12, z + (nextZ - z) * mix, from + (token.goal.size - from) * t);
      }, signal),
      this.#makeRoom(token, signal),
    ]);
    token.yaw = facingOf(token.tile);
    this.act(seat, 'idle');
  }

  /** Through the air, straight to a tile. */
  async fly(seat: number, tile: number, height: number, seconds: number, signal: AbortSignal): Promise<void> {
    const token = this.list[seat]!;
    const { x, z } = token.root.position;
    const size = token.root.scale.x;
    token.tile = tile;
    this.#arrange();
    const { goal } = token;
    token.yaw = Math.atan2(goal.x - x, goal.z - z);
    await Promise.all([
      this.#motion.run(seconds, (t) => {
        const mix = smooth(t);
        this.#move(seat, x + (goal.x - x) * mix, PLATE_TOP + arc(t) * height, z + (goal.z - z) * mix, size + (goal.size - size) * t);
      }, signal),
      this.#makeRoom(token, signal),
    ]);
    token.yaw = facingOf(tile);
  }

  /** Shrinks away, for whoever is out of the match. */
  async leave(seat: number, signal: AbortSignal): Promise<void> {
    const { x, y, z } = this.at(seat);
    const size = this.list[seat]!.root.scale.x;
    await this.#motion.run(0.4, (t) => this.#move(seat, x, y, z, Math.max(size * (1 - t), 0.001)), signal);
    this.list[seat]!.tile = null;
    this.list[seat]!.root.visible = false;
    this.#arrange();
    await this.#makeRoom(null, signal);
  }

  act(seat: number, act: Act, speed = 1): void {
    const token = this.list[seat]!;
    token.acting = act;
    const action = token.actions[act];
    // From the start, unless it is still fading out: then it takes up where it was.
    if (token.weights[act] === 0) action.reset().play();
    action.setEffectiveTimeScale(speed);
  }

  /** Cross-fades by hand, so that a change in the middle of another change is no special case. */
  /** Says whether a token does more than breathe where it stands. */
  update(delta: number): boolean {
    let busy = false;
    for (const token of this.list) {
      if (token.acting === 'hop' || token.acting === 'cheer') busy = true;
      for (const act of ACTS) {
        const before = token.weights[act];
        const weight = MathUtils.clamp(before + (act === token.acting ? delta : -delta) / FADE, 0, 1);
        if (weight === before) continue;
        busy = true;
        token.weights[act] = weight;
        token.actions[act].setEffectiveWeight(weight);
        if (weight === 0) token.actions[act].stop();
      }
      token.mixer.update(delta);
      const off = Math.atan2(Math.sin(token.yaw - token.root.rotation.y), Math.cos(token.yaw - token.root.rotation.y));
      token.root.rotation.y += off * (1 - Math.exp(-TURNING * delta));
      if (Math.abs(off) > 0.01) busy = true;
    }
    return busy;
  }

  dispose(): void {
    for (const { root, model, mixer } of this.list) {
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      this.#world.group.remove(root);
      root.remove(model); // it belongs to the asset cache
      (root.children[0] as Mesh).geometry.dispose();
    }
    this.list.forEach((_, seat) => this.#world.setBlob(TILES + seat, 0, 0, 0, 0));
  }

  /** Gives everyone a place on their tile. */
  #arrange(): void {
    for (const token of this.list) {
      if (token.tile === null) continue;
      const here = this.list.filter(({ tile }) => tile === token.tile);
      const [across, near, size] = PLACES[Math.min(here.length, 3) - 1]![here.indexOf(token)]!;
      Object.assign(token.goal, pointOn(token.tile, across, near), { size });
    }
  }

  /** The others step aside, or close up again. */
  async #makeRoom(except: Token | null, signal: AbortSignal): Promise<void> {
    const movers = this.list.flatMap((token, seat) => {
      const { x, z } = token.root.position;
      return token !== except && token.tile !== null && Math.hypot(token.goal.x - x, token.goal.z - z) > 0.001 ? [seat] : [];
    });
    if (movers.length === 0) return;
    for (const seat of movers) {
      const { from, root } = this.list[seat]!;
      Object.assign(from, { x: root.position.x, z: root.position.z, size: root.scale.x });
    }
    await this.#motion.run(0.2, (t) => {
      const mix = smooth(t);
      for (const seat of movers) {
        const { from, goal } = this.list[seat]!;
        this.#move(seat, from.x + (goal.x - from.x) * mix, PLATE_TOP, from.z + (goal.z - from.z) * mix, from.size + (goal.size - from.size) * mix);
      }
    }, signal);
  }

  #move(seat: number, x: number, y: number, z: number, size: number): void {
    const { root } = this.list[seat]!;
    root.position.set(x, y, z);
    root.scale.setScalar(size);
    this.#world.setBlob(TILES + seat, x, PLATE_TOP + 0.004, z, 0.24 * size);
  }
}
