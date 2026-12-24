// The Plaza as the physics engine sees it: what is solid, how a token walks and jumps, and how crates are pushed.
// No three.js in here. Units are those of the protocol, 24 by 24; the floor is at height 0.
import type RAPIER from '@dimforge/rapier3d-compat';
import { PLAZA, type Crate, type Pose } from '@juragan/protocol';
import { STEP } from './throw.ts';

/** So many units of the Plaza are one tile of the board. */
export const PLAZA_UNITS = 3;

// ---------------------------------------------------------------- What stands on the square

export const TREE = { x: 0, z: -1.5, trunk: 0.7, height: 5, planter: 1.7, wall: 0.45, crown: 2.7, crownY: 5.3 } as const;
export const CARTS = [{ x: -7.5, z: -6, turn: 0.5 }, { x: 7, z: -7, turn: -0.4 }] as const;
export const CART = { width: 2.4, height: 2.3, depth: 1.3 } as const;
export const PLATFORM = { x: 8, z: 7, width: 3, depth: 3, height: 1.6 } as const;
/** Goes up to the platform from the left. */
export const RAMP = { from: 2.5, to: 6.5 } as const;
/** The side of a crate. */
export const CRATE = 1.1;
/** Where the crates are at first: two with one on top, and two alone. */
export const CRATES = [[-7.1, CRATE / 2, 3], [-5.9, CRATE / 2, 3], [-6.5, CRATE * 1.5, 3], [-8.5, CRATE / 2, 7.5], [9.5, CRATE / 2, 2.5]] as const;

// ---------------------------------------------------------------- How a token moves

const GRAVITY = 22;
/** How high a token jumps. */
export const JUMP = 1.3;
const TAKE_OFF = Math.sqrt(2 * GRAVITY * JUMP);
/** How quickly it changes its speed, on the ground and in the air. */
const GRIP = 32;
const AIR = 14;
const TURNING = 14;
/** So long after walking over an edge a jump still counts, and so long before landing it is remembered. In seconds. */
const LATE = 0.1;
const EARLY = 0.12;
/** How fast a token pushes a crate. */
const PUSH = 2.8;
/** How long a crate still moves by itself after our token let go of it, in seconds. It has to come to rest first. */
const HOLD = 0.6;
/** Crates this close to one that is pushed come along if they have to. */
const NEAR = 2.3;

const RADIUS = PLAZA.radius;
const HALF_HEIGHT = 0.55;
/** The controller keeps this distance to everything. */
const SKIN = 0.02;
/** What is this little above the ground stays on it. */
const STICK = 0.2;
/** Who can touch what: first what it is, then what it meets. Other tokens only meet crates, and our own by hand. */
const SOLID = 0x0001_ffff;
const FLOOR = 0x0002_ffff;
const OTHER = 0x0004_0008;
const LOOSE = 0x0008_ffff;
const FENCE = 0x0010_ffff;
/** The floor is only there for crates. The controller now and then stumbles over a flat one. */
const ALL_BUT_FLOOR = 0xffff_fffd;
/** What the camera cannot see through. It looks over the fence, which goes on upwards only for tokens and crates. */
const OPAQUE = 0xffff_0001;
const LONGEST = 0.1;
const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 };
/** What looks up more than this is something to stand on, not to run into. */
const FLAT = 0.7;
/** So close a crate counts as something that is in the way. */
const BESIDE = 0.05;
/** How far a token is moved out of the way in one step. */
const ASIDE = 0.2;
/** Steps between two words about a crate. */
const BEAT = Math.round(PLAZA.beat / 1000 / STEP);

export interface Wish {
  /** Where to, at most 1 long. */
  x: number;
  z: number;
  jump: boolean;
}

export interface Shown {
  x: number;
  y: number;
  z: number;
}
interface Box extends Shown {
  turn: [number, number, number, number];
}
interface OwnCrate {
  body: RAPIER.RigidBody;
  before: Box;
  now: Box;
  /** The last word of the server, or null while there was none. */
  said: Box | null;
  /** What was told to the server last. */
  told: Box;
  /** So many steps are left until it is there. */
  left: number;
  /** While this is above 0 the crate moves by its own weight, because our token pushed it. */
  mine: number;
  /** While this is above 0 somebody else pushes it. Then it is a thing that moves, but not by us. */
  theirs: number;
}

const box = (x: number, y: number, z: number): Box => ({ x, y, z, turn: [0, 0, 0, 1] });
const round = (value: number): number => Math.round(value * 1000) / 1000;

function copy(from: Box, to: Box): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
  for (let i = 0; i < 4; i++) to.turn[i] = from.turn[i]!;
}

function set(to: Shown, x: number, y: number, z: number): Shown {
  to.x = x;
  to.y = y;
  to.z = z;
  return to;
}

/** 1 when two things are turned the same way. */
const alike = (a: Box, b: Box): number => a.turn[0] * b.turn[0] + a.turn[1] * b.turn[1] + a.turn[2] * b.turn[2] + a.turn[3] * b.turn[3];

const differs = (a: Box, b: Box, much: number): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > much || 1 - Math.abs(alike(a, b)) > much / 20;

export class Square {
  /** Our token, as it is to be drawn: between two steps of the simulation. */
  readonly me: Pose = { x: 0, y: 0, z: 0, turn: 0 };
  /** The crates, as they are to be drawn: the middle of each. */
  readonly crates: readonly Box[];
  /** Whether our token stands on something. */
  grounded = false;

  readonly #rapier: typeof RAPIER;
  readonly #world: RAPIER.World;
  readonly #control: RAPIER.KinematicCharacterController;
  readonly #body: RAPIER.RigidBody;
  readonly #collider: RAPIER.Collider;
  readonly #others = new Map<string, { body: RAPIER.RigidBody; at: Shown }>();
  readonly #crates: OwnCrate[];
  readonly #eye: RAPIER.Ball;
  /** The feet of our token, after the last step and the one before. */
  readonly #before: Shown = { x: 0, y: 0, z: 0 };
  readonly #now: Shown = { x: 0, y: 0, z: 0 };
  readonly #speed: Shown = { x: 0, y: 0, z: 0 };
  readonly #way: Shown = { x: 0, y: 0, z: 0 };
  readonly #out: Shown = { x: 0, y: 0, z: 0 };
  readonly #moved: Shown = { x: 0, y: 0, z: 0 };
  // For a moment only, so that no step makes new objects.
  readonly #spot: Shown = { x: 0, y: 0, z: 0 };
  readonly #swing = { x: 0, y: 0, z: 0, w: 1 };
  readonly #hit: RAPIER.CharacterCollision;
  readonly #contact: RAPIER.ShapeContact;
  /** What our token is in right now, because it was moved there. The controller cannot find a way out of anything. */
  readonly #inside: number[] = [];
  readonly #isOutside = (collider: RAPIER.Collider): boolean => !this.#inside.includes(collider.handle);
  #rest = 0;
  /** Seconds since our token stood on something, and since a jump was asked for. */
  #loose = 0;
  #asked = Infinity;
  #held = false;

  constructor(rapier: typeof RAPIER, at: Pose) {
    this.#rapier = rapier;
    const world = (this.#world = new rapier.World({ x: 0, y: -GRAVITY, z: 0 }));
    world.timestep = STEP;
    const { ColliderDesc, RigidBodyDesc } = rapier;
    const { half } = PLAZA;

    // ---- What never moves
    const solid = (shape: RAPIER.ColliderDesc, x: number, y: number, z: number, turn = 0) =>
      world.createCollider(shape.setTranslation(x, y, z).setRotation({ x: 0, y: Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) }).setFriction(0.6).setCollisionGroups(SOLID));
    solid(ColliderDesc.cuboid(half + 4, 1, half + 4), 0, -1, 0).setCollisionGroups(FLOOR);
    // The fence goes on upwards, unseen, so that nobody gets over it, and is as thick as a crate could ever be pressed in.
    for (const side of [-1, 1]) {
      solid(ColliderDesc.cuboid(2, 12, half + 4), side * (half + 2), 10, 0).setCollisionGroups(FENCE);
      solid(ColliderDesc.cuboid(half + 4, 12, 2), 0, 10, side * (half + 2)).setCollisionGroups(FENCE);
    }
    solid(ColliderDesc.cylinder(TREE.height / 2, TREE.trunk), TREE.x, TREE.height / 2, TREE.z);
    solid(ColliderDesc.cylinder(TREE.wall / 2, TREE.planter), TREE.x, TREE.wall / 2, TREE.z);
    solid(ColliderDesc.ball(TREE.crown), TREE.x, TREE.crownY, TREE.z);
    for (const { x, z, turn } of CARTS) solid(ColliderDesc.cuboid(CART.width / 2, CART.height / 2, CART.depth / 2), x, CART.height / 2, z, turn);
    const [near, far, top] = [PLATFORM.z + PLATFORM.depth / 2, PLATFORM.z - PLATFORM.depth / 2, PLATFORM.height];
    const end = PLATFORM.x + PLATFORM.width / 2;
    solid(ColliderDesc.convexHull(new Float32Array([near, far].flatMap((z) => [RAMP.from, 0, z, RAMP.to, top, z, end, top, z, end, 0, z])))!, 0, 0, 0);

    // ---- What does
    this.#crates = CRATES.map(([x, y, z]) => {
      const body = world.createRigidBody(RigidBodyDesc.kinematicPositionBased().setTranslation(x, y, z).setLinearDamping(0.6).setAngularDamping(0.8).setCcdEnabled(true));
      const edge = 0.03;
      world.createCollider(ColliderDesc.roundCuboid(CRATE / 2 - edge, CRATE / 2 - edge, CRATE / 2 - edge, edge).setFriction(0.5).setRestitution(0).setDensity(1).setCollisionGroups(LOOSE), body);
      return { body, before: box(x, y, z), now: box(x, y, z), said: null, told: box(x, y, z), left: 0, mine: 0, theirs: 0 };
    });
    this.crates = CRATES.map(([x, y, z]) => box(x, y, z));

    this.#body = world.createRigidBody(RigidBodyDesc.kinematicPositionBased());
    this.#collider = world.createCollider(this.#token().setCollisionGroups(SOLID), this.#body);
    this.#control = world.createCharacterController(SKIN);
    this.#control.setMaxSlopeClimbAngle((40 * Math.PI) / 180);
    this.#control.setMinSlopeSlideAngle((40 * Math.PI) / 180);
    this.#eye = new rapier.Ball(0.25);
    this.#hit = new rapier.CharacterCollision();
    const none = () => ({ x: 0, y: 0, z: 0 });
    this.#contact = new rapier.ShapeContact(0, none(), none(), none(), none());
    this.put(at);
    world.step(); // so that the first question about what is where gets an answer
  }

  /** Puts our token somewhere, at once. */
  put({ x, y, z, turn }: Pose): void {
    for (const place of [this.#before, this.#now, this.me]) Object.assign(place, { x, y, z });
    this.me.turn = turn;
    this.#speed.x = this.#speed.y = this.#speed.z = 0;
    this.#body.setTranslation({ x, y: y + HALF_HEIGHT + SKIN, z }, true);
  }

  /** Another player's token, wherever it is to be seen now, or null when it has left. */
  setOther(seat: string, at: Shown | null): void {
    const known = this.#others.get(seat);
    if (!at) {
      if (known) this.#world.removeRigidBody(known.body);
      this.#others.delete(seat);
      return;
    }
    if (known) return void set(known.at, at.x, at.y, at.z);
    // Heavy, but with a weight: something that cannot be stopped would press a crate into the fence.
    const body = this.#world.createRigidBody(this.#rapier.RigidBodyDesc.dynamic().setTranslation(at.x, at.y + HALF_HEIGHT, at.z).lockRotations().setGravityScale(0).setCanSleep(false));
    this.#world.createCollider(this.#token().setDensity(6).setCollisionGroups(OTHER), body);
    this.#others.set(seat, { body, at: { x: at.x, y: at.y, z: at.z } });
  }

  /** Somebody else has pushed a crate, says the server. That counts, even if our token pushes it as well. */
  place({ i, x, y, z, turn }: Crate): void {
    const crate = this.#crates[i]!;
    crate.said ??= box(x, y, z);
    copy({ x, y, z, turn }, crate.said);
    if (crate.mine > 0) this.#letGo(crate);
    crate.left = differs(crate.now, crate.said, 2) ? 1 : BEAT;
    crate.theirs = PLAZA.hold / 1000;
  }

  /** The crates that our token has moved since the last time this was asked. */
  pushed(): Crate[] {
    return this.#crates.flatMap(({ now, told, mine }, i) => {
      if (mine <= 0 || !differs(now, told, 0.004)) return [];
      copy(now, told);
      const [a, b, c, d] = now.turn;
      return [{ i, x: round(now.x), y: round(now.y), z: round(now.z), turn: [round(a), round(b), round(c), round(d)] }];
    });
  }

  /** Lets time pass. The simulation goes in steps of its own, so it does not matter how fast the display is. */
  update(delta: number, wish: Wish): void {
    this.#rest += Math.min(delta, LONGEST);
    if (wish.jump && !this.#held) this.#asked = 0;
    this.#held = wish.jump;
    while (this.#rest >= STEP - 1e-9) {
      this.#rest -= STEP;
      this.#step(wish);
    }
    const mix = Math.max(this.#rest / STEP, 0);
    const [from, to] = [this.#before, this.#now];
    this.me.x = from.x + (to.x - from.x) * mix;
    this.me.y = from.y + (to.y - from.y) * mix;
    this.me.z = from.z + (to.z - from.z) * mix;
    for (let i = 0; i < this.#crates.length; i++) blend(this.#crates[i]!.before, this.#crates[i]!.now, mix, this.crates[i]!);
  }

  /** How far the camera can go in this direction before something is in the way, from so high over our token's feet. */
  roomFor(x: number, y: number, z: number, distance: number, height: number): number {
    const length = Math.hypot(x, y, z);
    const hit = this.#world.castShape(
      set(this.#spot, this.me.x, this.me.y + height, this.me.z),
      UPRIGHT,
      set(this.#way, x / length, y / length, z / length),
      this.#eye,
      0,
      distance,
      true,
      this.#rapier.QueryFilterFlags.ONLY_FIXED,
      OPAQUE,
    );
    return hit ? hit.time_of_impact : distance;
  }

  dispose(): void {
    this.#world.free();
  }

  /** Smooth, or a jump would pull along the crate beside it. */
  #token(): RAPIER.ColliderDesc {
    return this.#rapier.ColliderDesc.capsule(HALF_HEIGHT - RADIUS, RADIUS).setFriction(0).setFrictionCombineRule(this.#rapier.CoefficientCombineRule.Min);
  }

  #step(wish: Wish): void {
    this.#moveOthers();
    this.#walk(wish);
    this.#world.step();
    this.#readCrates();
  }

  #moveOthers(): void {
    for (const { body, at } of this.#others.values()) {
      const is = body.translation(this.#spot);
      const way = set(this.#way, at.x - is.x, at.y + HALF_HEIGHT - is.y, at.z - is.z);
      const far = Math.hypot(way.x, way.y, way.z);
      // What is far away does not sweep the square on its way.
      if (far > 1) body.setTranslation(set(this.#spot, at.x, at.y + HALF_HEIGHT, at.z), true);
      const speed = far > 1 ? 0 : Math.min(1 / STEP, (PLAZA.speed * 2) / far);
      body.setLinvel(set(way, way.x * speed, way.y * speed, way.z * speed), true);
    }
  }

  #walk(wish: Wish): void {
    const [speed, way, now, out] = [this.#speed, this.#way, this.#now, this.#out];
    const wanted = Math.min(Math.hypot(wish.x, wish.z), 1);
    const share = wanted > 0 ? (wanted * PLAZA.speed) / Math.hypot(wish.x, wish.z) : 0;
    const [aheadX, aheadZ] = [wish.x * share - speed.x, wish.z * share - speed.z];
    const change = Math.min((this.grounded ? GRIP : AIR) * STEP, Math.hypot(aheadX, aheadZ));
    if (change > 0) {
      speed.x += (aheadX / Math.hypot(aheadX, aheadZ)) * change;
      speed.z += (aheadZ / Math.hypot(aheadX, aheadZ)) * change;
    }
    if (wanted > 0.05) {
      const off = Math.atan2(wish.x, wish.z) - this.me.turn;
      this.me.turn += Math.atan2(Math.sin(off), Math.cos(off)) * (1 - Math.exp(-TURNING * STEP));
    }

    if (this.#asked <= EARLY && this.#loose <= LATE) {
      speed.y = TAKE_OFF;
      this.#asked = this.#loose = Infinity;
    }
    this.#asked += STEP;

    this.#stepAside(wish);
    const stands = this.grounded && speed.y <= 0;
    way.x = speed.x * STEP + out.x;
    way.y = (stands ? 0 : speed.y * STEP - (GRAVITY * STEP * STEP) / 2) + out.y;
    way.z = speed.z * STEP + out.z;
    speed.y = stands ? 0 : speed.y - GRAVITY * STEP;
    if (stands) this.#control.enableSnapToGround(STICK);
    else this.#control.disableSnapToGround();
    this.#control.computeColliderMovement(this.#collider, way, undefined, ALL_BUT_FLOOR, this.#inside.length > 0 ? this.#isOutside : undefined);
    const moved = this.#control.computedMovement(this.#moved);
    for (let i = 0; i < this.#control.numComputedCollisions(); i++) {
      const hit = this.#control.computedCollision(i, this.#hit);
      if (hit) this.#bump(wish, hit.normal1.x, hit.normal1.y, hit.normal1.z, this.#crateOf(hit.collider));
    }

    set(this.#before, now.x, now.y, now.z);
    // The fence stops our own steps, but not always what others press us into.
    const edge = PLAZA.half - RADIUS;
    now.x = Math.max(-edge, Math.min(now.x + moved.x, edge));
    now.y += moved.y;
    now.z = Math.max(-edge, Math.min(now.z + moved.z, edge));
    this.grounded = this.#control.computedGrounded() && speed.y <= 0;
    if (now.y <= (stands && !this.grounded ? STICK : 0)) {
      now.y = 0;
      this.grounded = true;
    }
    if (this.grounded) speed.y = 0;
    this.#loose = this.grounded ? 0 : this.#loose + STEP;
    this.#body.setNextKinematicTranslation(set(this.#spot, now.x, now.y + HALF_HEIGHT + SKIN, now.z));
  }

  #crateOf(collider: RAPIER.Collider | null): OwnCrate | undefined {
    for (const crate of this.#crates) if (crate.body.collider(0).handle === collider?.handle) return crate;
    return undefined;
  }

  /** Out of the way of tokens and crates that others move into ours. The controller only knows our own steps. */
  #stepAside(wish: Wish): void {
    const { x, y, z } = this.#now;
    const out = this.#out;
    out.x = out.y = out.z = 0;
    this.#inside.length = 0;
    let nearest = BESIDE;
    let awayX = 0;
    let awayZ = 0;
    for (const crate of this.#crates) {
      if (Math.hypot(crate.now.x - x, crate.now.z - z) > 1.4 || Math.abs(crate.now.y - y - HALF_HEIGHT) > 1.4) continue;
      const contact = this.#collider.contactCollider(crate.body.collider(0), BESIDE, this.#contact);
      if (!contact) continue;
      const { x: outX, y: outY, z: outZ } = contact.normal2;
      if (contact.distance < nearest && outY < FLAT) {
        nearest = contact.distance;
        awayX = outX;
        awayZ = outZ;
      }
      if (contact.distance >= 0) continue;
      out.x -= outX * contact.distance;
      out.y -= Math.max(outY, 0) * contact.distance;
      out.z -= outZ * contact.distance;
      if (outY < FLAT) this.#inside.push(crate.body.collider(0).handle);
      this.#bump(wish, outX, outY, outZ, crate);
    }
    for (const { body } of this.#others.values()) {
      const at = body.translation(this.#spot);
      const apart = Math.hypot(x - at.x, z - at.z);
      const into = Math.max(RADIUS * 2 - apart, 0);
      // Whoever is inside a crate gets away from it past a token that stands in the way.
      if (apart > RADIUS * 2 + (nearest < 0 ? ASIDE : 0) || Math.abs(y + HALF_HEIGHT - at.y) > HALF_HEIGHT * 1.6) continue;
      const outX = apart > 0.001 ? (x - at.x) / apart : 1;
      const outZ = apart > 0.001 ? (z - at.z) / apart : 0;
      // And it is not pressed into the crate, only out sideways.
      const press = Math.min(outX * awayX + outZ * awayZ, 0);
      out.x += (outX - awayX * press) * into;
      out.z += (outZ - awayZ * press) * into;
      this.#inside.push(body.collider(0).handle);
      this.#bump(wish, outX, 0, outZ, undefined);
    }
    const far = Math.hypot(out.x, out.y, out.z);
    if (far <= ASIDE) return;
    out.x *= ASIDE / far;
    out.y *= ASIDE / far;
    out.z *= ASIDE / far;
  }

  /** What our token runs into takes the speed in that direction. A crate gives way. The direction is out of the thing. */
  #bump(wish: Wish, outX: number, outY: number, outZ: number, crate: OwnCrate | undefined): void {
    const speed = this.#speed;
    if (outY < -FLAT) speed.y = Math.min(speed.y, 0);
    if (Math.abs(outY) > FLAT) return;
    const flat = Math.hypot(outX, outZ);
    const x = -outX / flat;
    const z = -outZ / flat;
    let strength = 0;
    if (crate && crate.theirs <= 0) {
      strength = Math.max(Math.min((wish.x * x + wish.z * z) * PLAZA.speed, PUSH), 0);
      if (strength > 0) {
        this.#take(crate);
        const goes = crate.body.linvel(this.#spot);
        const missing = strength - (goes.x * x + goes.z * z);
        if (missing > 0) crate.body.setLinvel(set(goes, goes.x + x * missing, goes.y, goes.z + z * missing), true);
      }
    }
    const lost = speed.x * x + speed.z * z - strength;
    if (lost <= 0) return;
    speed.x -= x * lost;
    speed.z -= z * lost;
  }

  /** From now on this crate and those around it move by their own weight. */
  #take({ now: { x, y, z } }: OwnCrate): void {
    for (const crate of this.#crates) {
      if (Math.hypot(crate.now.x - x, crate.now.y - y, crate.now.z - z) > NEAR) continue;
      if (crate.theirs > 0) continue;
      if (crate.mine <= 0) crate.body.setBodyType(this.#rapier.RigidBodyType.Dynamic, true);
      crate.mine = HOLD;
    }
  }

  #letGo(crate: OwnCrate): void {
    crate.mine = 0;
    crate.body.setBodyType(this.#rapier.RigidBodyType.KinematicPositionBased, false);
  }

  #readCrates(): void {
    for (const crate of this.#crates) {
      const { body, before, now, said } = crate;
      copy(now, before);
      crate.theirs -= STEP;
      if (crate.mine > 0) {
        body.translation(now);
        const turn = body.rotation(this.#swing);
        now.turn[0] = turn.x;
        now.turn[1] = turn.y;
        now.turn[2] = turn.z;
        now.turn[3] = turn.w;
        crate.mine = differs(before, now, 0.0005) ? Math.max(crate.mine, HOLD / 2) : crate.mine - STEP;
        if (crate.mine <= 0) this.#letGo(crate);
      } else if (said && crate.left > 0) {
        blend(before, said, 1 / crate.left--, now);
        const swing = this.#swing;
        swing.x = now.turn[0];
        swing.y = now.turn[1];
        swing.z = now.turn[2];
        swing.w = now.turn[3];
        body.setNextKinematicTranslation(now);
        body.setNextKinematicRotation(swing);
      }
    }
  }
}

/** Between two steps. The turns are so close to each other that a straight line does. */
function blend(from: Box, to: Box, mix: number, out: Box): void {
  out.x = from.x + (to.x - from.x) * mix;
  out.y = from.y + (to.y - from.y) * mix;
  out.z = from.z + (to.z - from.z) * mix;
  const same = alike(from, to) < 0 ? -1 : 1;
  let length = 0;
  for (let i = 0; i < 4; i++) {
    out.turn[i] = from.turn[i]! + (to.turn[i]! * same - from.turn[i]!) * mix;
    length += out.turn[i]! ** 2;
  }
  for (let i = 0; i < 4; i++) out.turn[i]! /= Math.sqrt(length);
}
