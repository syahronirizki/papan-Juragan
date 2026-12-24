// Where another player's token is to be seen: a little in the past, between two things the server told.
import { PLAZA, type Pose } from '@juragan/protocol';

/** So many milliseconds in the past. */
export const LAG = 120;
/** So long a token keeps going when news is late. Longer would make it walk through things. */
const COAST = 50;
/** A longer way than this was not walked. */
const LEAP = 3;
/** Whoever is behind catches up at most this fast, in units a second, and does not leap. */
const HURRY = PLAZA.speed * 2;

interface Mark {
  pose: Pose;
  time: number;
}

export class Trail {
  /** The last three are enough: between the first two is where the token can still be. */
  readonly #marks: [Mark, Mark, Mark];
  readonly #shown: Pose;
  #seen: number;

  constructor(pose: Pose, time: number) {
    this.#marks = [{ pose, time: time - 2 }, { pose, time: time - 1 }, { pose, time }];
    this.#shown = { ...pose };
    this.#seen = time;
  }

  /** The newest place that was told. */
  get last(): Pose {
    return this.#marks[2].pose;
  }

  add(pose: Pose, now: number): void {
    const last = this.#marks[2];
    const from = last.pose;
    if (Math.hypot(pose.x - from.x, pose.y - from.y, pose.z - from.z) > LEAP) {
      for (const mark of this.#marks) Object.assign(mark, { pose, time: now });
      Object.assign(this.#shown, pose);
      return;
    }
    const due = last.time + PLAZA.beat;
    const before = this.#marks[1].pose;
    // Whoever stops says the last place twice. So this one stood still until now, and its beat begins again.
    if (now > due + COAST && before.x === from.x && before.y === from.y && before.z === from.z) {
      this.#push(from, now - PLAZA.beat);
      return this.#push(pose, now);
    }
    // News is sent in a steady beat, but does not arrive in one. The beat is what counts, as long as it can still be shown.
    this.#push(pose, Math.min(Math.max(due + (now - due) * 0.1, now - LAG), now + COAST));
  }

  /** Where it is to be seen now. The same object every time. */
  at(now: number): Pose {
    const time = now - LAG;
    const [a, b, c] = this.#marks;
    const [from, to] = time < b.time ? [a, b] : [b, c];
    const mix = Math.max((Math.min(time, to.time + COAST) - from.time) / Math.max(to.time - from.time, 1), 0);
    const shown = this.#shown;
    const x = from.pose.x + (to.pose.x - from.pose.x) * mix - shown.x;
    const y = Math.max(from.pose.y + (to.pose.y - from.pose.y) * mix, 0) - shown.y;
    const z = from.pose.z + (to.pose.z - from.pose.z) * mix - shown.z;
    const share = Math.min((HURRY * (now - this.#seen)) / 1000 / Math.max(Math.hypot(x, y, z), 1e-6), 1);
    this.#seen = now;
    shown.x += x * share;
    shown.y += y * share;
    shown.z += z * share;
    const turn = to.pose.turn - from.pose.turn;
    shown.turn = from.pose.turn + Math.atan2(Math.sin(turn), Math.cos(turn)) * mix;
    return shown;
  }

  #push(pose: Pose, time: number): void {
    const [oldest, middle, newest] = this.#marks;
    this.#marks[0] = middle;
    this.#marks[1] = newest;
    this.#marks[2] = Object.assign(oldest, { pose, time: Math.max(time, newest.time + 1) });
  }
}
