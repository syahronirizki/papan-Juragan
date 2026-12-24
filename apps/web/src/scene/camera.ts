// The camera as a view: what it looks at, from how far, how high and from which side.
import { MathUtils, type PerspectiveCamera } from 'three';
import { DISH, EDGE, OBSTACLES, spotOf } from './layout.ts';

export interface Point {
  x: number;
  y: number;
  z: number;
}

export interface View extends Point {
  distance: number;
  /** 0 is straight above, a quarter turn is level with the table. */
  polar: number;
  /** 0 looks from the near side, where tile 0 to 9 are. */
  azimuth: number;
}

const CLOSEST = 1.6;
const FARTHEST = 40;
const LOWEST = 1.2;
/** Above the tallest building, which is 0.86 high on its plate. */
const CLEARANCE = 0.95;
const FOLLOW_SPEED = 4;
/** How long a jolt takes, in seconds, and which part of the way to the table it goes. */
const JOLT = 0.55;
const JOLT_DEPTH = 0.06;

/** Narrow screens need a wider angle to keep the board from becoming tiny. */
export const fovFor = (aspect: number): number => MathUtils.clamp(56 - aspect * 12, 35, 50);

/** The whole board, as close as this screen shape allows. */
export function tableView(aspect: number): View {
  const polar = MathUtils.clamp(0.42 + aspect * 0.2, 0.5, 0.78);
  const up = Math.tan(MathUtils.degToRad(fovFor(aspect)) / 2);
  const side = up * aspect;
  const reach = EDGE + 0.75;
  let distance = 0;
  for (const z of [-reach, reach]) {
    const towards = z * Math.sin(polar);
    distance = Math.max(distance, towards + reach / side, towards + Math.abs(z * Math.cos(polar)) / up);
  }
  return { x: 0, y: 0, z: 0, distance, polar, azimuth: 0 };
}

/** One tile, from the side it is read from. */
export function tileView(index: number): View {
  const { x, z, turn } = spotOf(index);
  return { x: x * 0.98, y: 0.1, z: z * 0.98, distance: 2.7, polar: 0.8, azimuth: turn };
}

export const diceView = (): View => ({ x: DISH.x, y: DISH.y, z: DISH.z, distance: 4.4, polar: 0.62, azimuth: 0 });

const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const PARTS = ['x', 'y', 'z', 'distance', 'polar', 'azimuth'] as const;
const blank = (): View => ({ x: 0, y: 0, z: 0, distance: 10, polar: 0.7, azimuth: 0 });

export class CameraRig {
  readonly #camera: PerspectiveCamera;
  readonly #calm: () => boolean;
  readonly #now = blank();
  readonly #from = blank();
  readonly #goal = blank();
  #time = 0;
  #duration = 0;
  #followed: Point | null = null;
  #orders = 0;
  /** Seconds that are left of the jolt. */
  #jolt = 0;

  /** `calm` tells whether the player asked for less motion: then the camera cuts, and never follows. */
  constructor(camera: PerspectiveCamera, calm: () => boolean) {
    this.#camera = camera;
    this.#calm = calm;
  }

  /** The player asked for less motion, so there are no close-ups either. */
  get calm(): boolean {
    return this.#calm();
  }

  /** What the camera looks at right now. */
  get target(): Readonly<Point> {
    return this.#now;
  }

  get distance(): number {
    return this.#now.distance;
  }

  /** Goes up with everything that tells the camera where to be, so others can see whether it was theirs. */
  get orders(): number {
    return this.#orders;
  }

  get moving(): boolean {
    return this.#time < this.#duration;
  }

  go(view: View, seconds: number): void {
    this.#orders++;
    this.#followed = null;
    this.#aim(view, seconds);
  }

  /** Stays with something that moves. The point is read again every frame. */
  follow(point: Point): void {
    this.#orders++;
    if (this.#calm()) return;
    const { azimuth } = this.#now;
    this.#aim({ x: point.x, y: point.y, z: point.z, distance: 7, polar: 0.75, azimuth: Math.round(azimuth / (Math.PI * 2)) * Math.PI * 2 }, 0.0001);
    this.#time = this.#duration; // no flight: catch up at the following speed
    this.#followed = point;
  }

  /** Starts towards the table and comes back. It is added to wherever the camera is, and changes nothing about that. */
  jolt(): void {
    if (!this.#calm()) this.#jolt = JOLT;
  }

  orbit(sideways: number, upwards: number): void {
    this.#stop();
    this.#now.azimuth += sideways;
    this.#now.polar += upwards;
    this.#apply();
  }

  zoom(factor: number): void {
    this.#stop();
    this.#now.distance *= factor;
    this.#apply();
  }

  update(delta: number): void {
    const jolted = this.#jolt > 0;
    this.#jolt = Math.max(this.#jolt - delta, 0);
    if (this.#followed) {
      this.#goal.x = this.#followed.x;
      this.#goal.y = this.#followed.y;
      this.#goal.z = this.#followed.z;
    }
    if (this.moving) {
      this.#time = Math.min(this.#time + delta, this.#duration);
      const mix = ease(this.#time / this.#duration);
      for (const part of PARTS) this.#now[part] = MathUtils.lerp(this.#from[part], this.#goal[part], mix);
    } else if (this.#followed) {
      for (const part of PARTS) this.#now[part] = MathUtils.damp(this.#now[part], this.#goal[part], FOLLOW_SPEED, delta);
    } else if (!jolted) return;
    this.#apply();
  }

  #aim(view: View, seconds: number): void {
    Object.assign(this.#from, this.#now);
    Object.assign(this.#goal, view);
    // The short way round.
    const turn = Math.PI * 2;
    this.#goal.azimuth += Math.round((this.#now.azimuth - view.azimuth) / turn) * turn;
    this.#time = 0;
    this.#duration = this.#calm() ? 0 : seconds;
    if (this.#duration > 0) return;
    Object.assign(this.#now, this.#goal);
    this.#apply();
  }

  /** The player takes over. */
  #stop(): void {
    this.#orders++;
    this.#time = this.#duration = this.#jolt = 0;
    this.#followed = null;
  }

  #apply(): void {
    const view = this.#now;
    view.distance = MathUtils.clamp(view.distance, CLOSEST, FARTHEST);
    view.polar = MathUtils.clamp(view.polar, 0.05, Math.min(LOWEST, Math.acos(Math.min(1, (CLEARANCE - view.y) / view.distance))));
    this.#place();
    // Rather look down on a jar than out of it.
    while (this.#blocked() && view.polar > 0.05) {
      view.polar -= 0.02;
      this.#place();
    }
    this.#camera.lookAt(view.x, view.y, view.z);
  }

  #place(): void {
    const { x, y, z, polar, azimuth } = this.#now;
    // Quickly there, slowly back.
    const distance = this.#now.distance * (1 - JOLT_DEPTH * Math.sin(Math.PI * Math.sqrt(1 - this.#jolt / JOLT)));
    const out = Math.sin(polar) * distance;
    this.#camera.position.set(x + Math.sin(azimuth) * out, y + Math.cos(polar) * distance, z + Math.cos(azimuth) * out);
  }

  #blocked(): boolean {
    const { x, y, z } = this.#camera.position;
    for (const thing of OBSTACLES) if (y <= thing.top + 0.15 && Math.hypot(x - thing.x, z - thing.z) <= thing.radius + 0.25) return true;
    return false;
  }
}
