// The Plaza as it is seen: a small square on the same table, with the tokens that walk on it and the camera behind ours.
import type RAPIER from '@dimforge/rapier3d-compat';
import { COIN_SPOTS, ENTRANCES, PLAZA, type ClientMessageInput, type Piece, type Pose, type ServerMessage } from '@juragan/protocol';
import { Color, Group, Matrix4, Mesh, Quaternion, Vector3, type InstancedBufferAttribute, type InstancedMesh } from 'three';
import type { Effect } from '../sound.ts';
import type { Asset } from './assets.ts';
import { Follower } from './follow.ts';
import { TABLE_Y, TILES } from './layout.ts';
import type { MaterialKind } from './materials.ts';
import { Motion } from './motion.ts';
import { CARTS, CRATE, CRATES, PLATFORM, PLAZA_UNITS, RAMP, Square, TREE, type Wish } from './square.ts';
import type { Stage } from './stage.ts';
import { Tokens } from './tokens.ts';
import { Trail } from './trail.ts';
import type { World } from './world.ts';

/** What the server is told: where our token is, and the crates it has pushed. */
export type Step = Omit<Extract<ClientMessageInput, { t: 'plazaMove' }>, 't'>;
export type News = Omit<Extract<ServerMessage, { t: 'plazaState' }>, 't'>;
export interface Guest {
  id: string;
  piece: Piece;
}
export interface Visit {
  /** Everybody in the room, on the Plaza or not. */
  guests: readonly Guest[];
  /** The id of the player at this screen. */
  me: string;
  tell(step: Step): void;
  hear(name: Effect): void;
}

/** The height of the paving. The model of the square is so much thick. */
const FLOOR = TABLE_Y + 0.06;
/** A token is as wide as the physics says. */
const SIZE = 0.75;
const PIECES_OF_FENCE = 12;
const AWNINGS = ['#C4311F', '#2F7D4F'];
/** Coins stand upright, turn, and float in the middle of a token. */
const UPRIGHT = new Matrix4().makeRotationX(Math.PI / 2).scale(new Vector3().setScalar(1.7));
const COIN_HEIGHT = 0.6;
/** The camera looks a little below the point it turns around, or the token would be at the bottom of the screen. */
const LOWER = 0.45;
/** The soft shadows of level Rendah: tokens, crates, and then what never moves. */
const BLOBS = 12;
/** Slower than this is standing, and faster up or down is a jump. In units a second. */
const WALKING = 0.8;
const JUMPING = 2.8;

/** A player, and where their token was in the last picture. */
interface Walker extends Pose {
  id: string;
  /** How high the ground is under it. */
  ground: number;
  /** Nothing for our own token, and for whoever is not on the Plaza. */
  trail: Trail | null;
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

export class Plaza {
  readonly #stage: Stage;
  readonly #world: World;
  readonly #files: ReadonlyMap<string, Asset>;
  readonly #visit: Visit;
  readonly #root = new Group();
  readonly #square: Square;
  readonly #follow: Follower;
  readonly #standing: InstancedMesh[] = [];
  readonly #crates: InstancedMesh;
  readonly #coins: InstancedMesh;
  readonly #wish: Wish = { x: 0, z: 0, jump: false };
  /** What the player wants, as it is on the screen. */
  #side = 0;
  #ahead = 0;
  #jump = false;
  /** Our token is on its way up, or down again. */
  #flying = false;
  #tokens: Tokens | null = null;
  /** In the order of the seats, like the tokens. */
  #walkers: Walker[] = [];
  readonly #boxes = CRATES.map(() => new Vector3(Infinity, 0, 0));
  #spots: readonly number[] = [];
  #spin = 0;
  /** When the server is told the next time, what it was told last, and whether it has heard that twice. */
  #due = 0;
  #told: Pose | null = null;
  #again = false;
  readonly #matrix = new Matrix4();
  readonly #at = new Vector3();
  readonly #turn = new Quaternion();
  readonly #one = new Vector3(1, 1, 1);

  constructor(stage: Stage, world: World, files: ReadonlyMap<string, Asset>, rapier: typeof RAPIER, visit: Visit) {
    this.#stage = stage;
    this.#world = world;
    this.#files = files;
    this.#visit = visit;
    this.#root.name = 'plaza';
    this.#root.position.y = FLOOR;

    const { half } = PLAZA;
    const ground = this.#stand('alun.glb', [[0, 0, 0]]);
    ground.position.y = -0.06;
    ground.castShadow = false;
    this.#stand('banyan.glb', [[TREE.x, TREE.z, 0]]);
    this.#stand('ramp.glb', [[(RAMP.from + PLATFORM.x + PLATFORM.width / 2) / 2, PLATFORM.z, 0]]);
    const awnings = this.#stand('stall.glb', CARTS.map(({ x, z, turn }) => [x, z, turn])).geometry.getAttribute('tint') as InstancedBufferAttribute;
    AWNINGS.forEach((color, i) => awnings.set(new Color(color).toArray(), i * 3));
    const long = (half * 2) / PIECES_OF_FENCE;
    const line = half + 0.15; // half as thick as it is
    this.#stand('fence.glb', Array.from({ length: 4 * PIECES_OF_FENCE }, (_, i) => {
      const [along, side] = [(i % PIECES_OF_FENCE) * long + long / 2 - half, Math.floor(i / PIECES_OF_FENCE)];
      const turn = (side * Math.PI) / 2;
      // Each side goes on to where the next one begins, so there is a post in every corner.
      return [Math.cos(turn) * along - Math.sin(turn) * line, -Math.sin(turn) * along - Math.cos(turn) * line, turn] as const;
    }));
    this.#crates = this.#stand('crate.glb', CRATES.map(([x, , z]) => [x, z, 0]));
    this.#coins = this.#stand('coin.glb', Array.from({ length: PLAZA.coins }, () => [0, 0, 0]), 'gloss');
    this.#coins.castShadow = false; // it would have to be drawn again with every turn of a coin
    this.#coins.count = 0;
    for (const mesh of [this.#crates, this.#coins]) mesh.frustumCulled = false; // they move

    this.#square = new Square(rapier, { x: 0, y: 0, z: 0, turn: 0 });
    this.#follow = new Follower(this.#square, () => stage.rig.calm);
    this.start(visit.guests);
    // Only now, so that the board is still there if something went wrong up to here.
    world.group.add(this.#root);
    world.clear(true);
    this.#blob(9, TREE.x, 0, TREE.z, TREE.crown);
    CARTS.forEach(({ x, z }, i) => this.#blob(10 + i, x, 0, z, 1.4));
    stage.rig.orbit(0, 0); // or the table would come back into view with the next change of the window
    this.update(0, 0);
    stage.touch();
  }

  /** To the entrance. Nobody else is here until the server says so. */
  start(guests: readonly Guest[]): void {
    for (const walker of this.#walkers) this.#leave(walker);
    this.cast(guests);
    const place = Math.max(guests.findIndex(({ id }) => id === this.#visit.me), 0);
    const [x, z] = ENTRANCES[place % ENTRANCES.length]!;
    this.#square.put({ x, y: 0, z, turn: Math.PI });
    // Where every crate starts. The server only names those that were pushed since.
    CRATES.forEach(([x, y, z], i) => this.#square.place({ i, x, y, z, turn: [0, 0, 0, 1] }));
    this.#told = null;
  }

  /** Who is in the room, and with which token. */
  cast(guests: readonly Guest[]): void {
    const same = guests.length === this.#walkers.length && guests.every(({ id }, i) => id === this.#walkers[i]!.id);
    if (same && this.#tokens && guests.every(({ piece }, i) => this.#tokens!.list[i]!.model === this.#files.get(`${piece}.glb`)!.scene)) return;
    for (const walker of this.#walkers) if (!guests.some(({ id }) => id === walker.id)) this.#leave(walker);
    const before = this.#walkers;
    this.#walkers = guests.map(({ id }) => before.find((walker) => walker.id === id) ?? { id, trail: null, ground: 0, x: Infinity, y: 0, z: 0, turn: 0 });
    this.#dropTokens();
    const world = { group: this.#root, adopt: (root: Group) => this.#world.adopt(root, this.#root), setBlob: this.#world.setBlob.bind(this.#world) };
    this.#tokens = new Tokens(world, this.#files, new Motion(), guests.map(({ piece }) => piece));
    for (const { root } of this.#tokens.list) {
      root.scale.setScalar(SIZE);
      root.children[0]!.castShadow = false; // the base is too flat for one, and there are at most 60 draw calls
      root.visible = false;
    }
    for (const walker of this.#walkers) walker.x = Infinity; // draw them again, wherever they are
  }

  /** To the right and ahead, as it is on the screen, each from -1 to 1. It goes on until the next word. */
  walk(side: number, ahead: number): void {
    this.#side = side;
    this.#ahead = ahead;
  }

  jump(): void {
    this.#jump = true;
  }

  orbit(sideways: number, upwards: number): void {
    this.#follow.orbit(sideways, upwards);
  }

  zoom(factor: number): void {
    this.#follow.zoom(factor);
  }

  /** What the server says. Our own token is in it only when it has to go back. */
  news({ tokens, crates, coins }: News): void {
    for (const { seat, at } of tokens) {
      const walker = this.#walkers.find(({ id }) => id === seat);
      if (!walker) continue;
      if (seat === this.#visit.me) {
        if (at) this.#square.put(at);
      } else if (!at) this.#leave(walker);
      else if (walker.trail) walker.trail.add(at, this.#now);
      else walker.trail = new Trail(at, this.#now);
    }
    for (const crate of crates) this.#square.place(crate);
    if (!coins) return;
    this.#spots = coins;
    this.#coins.count = coins.length;
    this.#layCoins();
  }
  #now = 0;

  update(delta: number, now: number): void {
    this.#now = now;
    const [square, wish] = [this.#square, this.#wish];
    for (const { id, trail } of this.#walkers) if (trail) square.setOther(id, trail.at(now));
    this.#follow.steer(this.#side, this.#ahead, wish);
    wish.jump = this.#jump;
    this.#jump = false;
    const height = square.me.y;
    square.update(delta, wish);
    if (square.grounded) this.#flying = false;
    else if (!this.#flying && square.me.y - height > JUMPING * delta) {
      this.#flying = true;
      this.#visit.hear('hop');
    }

    let moved = false;
    for (let seat = 0; seat < this.#walkers.length; seat++) moved = this.#draw(seat, delta) || moved;
    for (let i = 0; i < square.crates.length; i++) moved = this.#carry(i) || moved;
    if (moved) this.#stage.touch();
    this.#tokens!.update(delta);
    if (!this.#stage.rig.calm && this.#spots.length > 0) {
      this.#spin += delta * 2.4;
      this.#layCoins();
    }

    this.#follow.update(delta, this.#side);
    const { eye, target } = this.#follow;
    const { camera } = this.#stage;
    camera.position.set(eye.x / PLAZA_UNITS, eye.y / PLAZA_UNITS + FLOOR, eye.z / PLAZA_UNITS);
    camera.lookAt(target.x / PLAZA_UNITS, (target.y - LOWER) / PLAZA_UNITS + FLOOR, target.z / PLAZA_UNITS);
    if (now >= this.#due) this.#report(now);
  }

  dispose(): void {
    this.#dropTokens();
    for (const mesh of this.#standing) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.#square.dispose();
    this.#world.group.remove(this.#root);
    this.#world.clear(false);
    for (let i = 0; i < BLOBS; i++) this.#world.setBlob(TILES + i, 0, 0, 0, 0);
    this.#stage.showTable(0);
    this.#stage.touch();
  }

  // ---------------------------------------------------------------- Showing it

  /** Copies of one model, each with its place and turn. */
  #stand(file: string, places: readonly (readonly [x: number, z: number, turn: number])[], kind: MaterialKind = 'paint'): InstancedMesh {
    const mesh = this.#world.many(file, kind, places.length, { files: this.#files, to: this.#root });
    places.forEach(([x, z, turn], i) => mesh.setMatrixAt(i, this.#matrix.makeRotationY(turn).setPosition(x / PLAZA_UNITS, 0, z / PLAZA_UNITS)));
    mesh.count = places.length;
    mesh.visible = true;
    this.#standing.push(mesh);
    return mesh;
  }

  /** One token. Returns whether it moved. */
  #draw(seat: number, delta: number): boolean {
    const walker = this.#walkers[seat]!;
    const mine = walker.id === this.#visit.me;
    const { root } = this.#tokens!.list[seat]!;
    if (!mine && !walker.trail) {
      if (!root.visible) return false;
      root.visible = false;
      this.#blob(seat, 0, 0, 0, 0);
      return true;
    }
    const { x, y, z, turn } = mine ? this.#square.me : walker.trail!.at(this.#now);
    const far = Math.hypot(x - walker.x, z - walker.z);
    const up = Math.abs(y - walker.y);
    const act = far > WALKING * delta && far < Infinity && up < JUMPING * delta ? 'hop' : 'idle';
    if (this.#tokens!.list[seat]!.acting !== act) this.#tokens!.act(seat, act);
    if (far === 0 && up === 0 && walker.turn === turn && root.visible) return false;
    root.visible = true;
    root.position.set(x / PLAZA_UNITS, y / PLAZA_UNITS, z / PLAZA_UNITS);
    root.rotation.y = this.#tokens!.list[seat]!.yaw = turn;
    walker.ground = up < 0.001 ? y : Math.min(walker.ground, y);
    this.#blob(seat, x, walker.ground, z, PLAZA.radius * 1.5);
    walker.x = x;
    walker.y = y;
    walker.z = z;
    walker.turn = turn;
    return true;
  }

  /** One crate. Returns whether it moved. */
  #carry(i: number): boolean {
    const { x, y, z, turn } = this.#square.crates[i]!;
    const last = this.#boxes[i]!;
    if (last.x === x && last.y === y && last.z === z) return false;
    last.set(x, y, z);
    this.#crates.setMatrixAt(i, this.#matrix.compose(this.#at.set(x, y, z).divideScalar(PLAZA_UNITS), this.#turn.fromArray(turn), this.#one));
    this.#crates.instanceMatrix.needsUpdate = true;
    this.#blob(4 + i, x, y - CRATE / 2, z, CRATE * 0.8);
    return true;
  }

  #layCoins(): void {
    for (let i = 0; i < this.#spots.length; i++) {
      const [x, y, z] = COIN_SPOTS[this.#spots[i]!]!;
      this.#matrix.makeRotationY(this.#spin + i).multiply(UPRIGHT);
      this.#coins.setMatrixAt(i, this.#matrix.setPosition(x / PLAZA_UNITS, (y + COIN_HEIGHT) / PLAZA_UNITS, z / PLAZA_UNITS));
    }
    this.#coins.instanceMatrix.needsUpdate = true;
  }

  #blob(slot: number, x: number, y: number, z: number, radius: number): void {
    this.#world.setBlob(TILES + slot, x / PLAZA_UNITS, FLOOR + y / PLAZA_UNITS + 0.004, z / PLAZA_UNITS, radius / PLAZA_UNITS);
  }

  #leave(walker: Walker): void {
    walker.trail = null;
    this.#square.setOther(walker.id, null);
  }

  #dropTokens(): void {
    // The models belong to the table, but what the graphics card holds of them is only needed while they are shown.
    for (const { root } of this.#tokens?.list ?? []) root.traverse((part) => part instanceof Mesh && part.geometry.dispose());
    this.#tokens?.dispose();
    this.#tokens = null;
  }

  // ---------------------------------------------------------------- Telling the server

  /** Tells where our token is, as long as it moves. The last place goes out twice: that is how the others see it stop. */
  #report(now: number): void {
    this.#due = now - this.#due > PLAZA.beat ? now + PLAZA.beat : this.#due + PLAZA.beat;
    const { me } = this.#square;
    const at = { x: round(me.x), y: round(me.y), z: round(me.z), turn: round(me.turn) };
    const crates = this.#square.pushed();
    const told = this.#told;
    const still = told !== null && crates.length === 0 && told.x === at.x && told.y === at.y && told.z === at.z && told.turn === at.turn;
    if (still && !this.#again) return;
    this.#again = !still;
    this.#told = at;
    this.#visit.tell({ at, crates });
  }
}
