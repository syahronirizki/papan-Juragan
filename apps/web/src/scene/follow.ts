// The camera behind our token on the Plaza. In the units of the square, like the physics it asks for room.
import { MathUtils } from 'three';
import type { Shown, Square, Wish } from './square.ts';

/** The camera turns around a point this high over the feet: above the posts of the fence, so it is never behind them. */
const OVER = 1.75;
/** Above the feet, and still inside the token. */
const HEAD = 0.9;
const [CLOSEST, USUAL, FARTHEST] = [4, 8, 13];
const [STEEPEST, FLATTEST] = [0.25, 1.35];
/** How fast it gets its distance back, and how fast it goes up and down with a token that jumps or climbs. */
const BACK = 3;
const LIFT = 6;
/** Whoever walks sideways turns, a little, so the keyboard alone is enough to look around. In radians a second. */
const TURN = 0.9;

export class Follower {
  /** 0 looks from the near side, and a quarter turn less from the left. */
  azimuth = 0;
  readonly eye: Shown = { x: 0, y: 0, z: 0 };
  readonly target: Shown = { x: 0, y: 0, z: 0 };
  readonly #square: Square;
  readonly #calm: () => boolean;
  #polar = 1.18;
  #wanted = USUAL;
  #distance = USUAL;
  #height = OVER;

  /** `calm` tells whether the player asked for less motion: then it only turns when it is told to. */
  constructor(square: Square, calm: () => boolean) {
    this.#square = square;
    this.#calm = calm;
    this.#height = square.me.y + OVER;
  }

  orbit(sideways: number, upwards: number): void {
    this.azimuth += sideways;
    this.#polar = MathUtils.clamp(this.#polar + upwards, STEEPEST, FLATTEST);
  }

  zoom(factor: number): void {
    this.#wanted = MathUtils.clamp(this.#wanted * factor, CLOSEST, FARTHEST);
  }

  /** From what the player sees, to the right and ahead, to where that is on the square. */
  steer(side: number, ahead: number, wish: Wish): void {
    const [sin, cos] = [Math.sin(this.azimuth), Math.cos(this.azimuth)];
    wish.x = side * cos - ahead * sin;
    wish.z = -side * sin - ahead * cos;
  }

  /** `side` is how much the token goes to the right, from -1 to 1. */
  update(delta: number, side: number): void {
    const { me } = this.#square;
    if (!this.#calm()) this.azimuth -= side * TURN * delta;
    // Never into what is above the token, such as the crown of the tree.
    const over = me.y + HEAD + this.#square.roomFor(0, 1, 0, OVER - HEAD, HEAD);
    this.#height = Math.min(MathUtils.damp(this.#height, me.y + OVER, LIFT, delta), over);
    const out = Math.sin(this.#polar);
    const [x, y, z] = [Math.sin(this.azimuth) * out, Math.cos(this.#polar), Math.cos(this.azimuth) * out];
    const room = this.#square.roomFor(x, y, z, this.#wanted, this.#height - me.y);
    this.#distance = Math.min(MathUtils.damp(this.#distance, this.#wanted, BACK, delta), room);
    this.target.x = me.x;
    this.target.y = this.#height;
    this.target.z = me.z;
    this.eye.x = me.x + x * this.#distance;
    this.eye.y = this.#height + y * this.#distance;
    this.eye.z = me.z + z * this.#distance;
  }
}
