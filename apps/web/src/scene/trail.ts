// Where another player's token is to be seen: a little in the past, between two things the server told.
import { PLAZA, type Pose } from '@juragan/protocol';

/** So many milliseconds in the past. */
export const LAG = 120;
/** So long a token keeps going when news is late. Longer would make it walk through things. */
const COAST = 50;
/** A longer way than this was not walked. */
const LEAP = 3;

interface Mark {
  pose: Pose;
  time: number;
}

export class Trail {
  /** The last three are enough: between the first two is where the token can still be. */
  readonly #marks: [Mark, Mark, Mark];
  readonly #shown: Pose;

  constructor(pose: Pose, time: number) {
    this.#marks = [{ pose, time: time - 2 }, { pose, time: time - 1 }, { pose, time }];
    this.#shown = { ...pose };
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
      return;
    }
    // News is sent in a steady beat, but does not arrive in one. The beat is what counts, unless it is far off.
    const due = last.time + PLAZA.beat;
    const time = Math.abs(now - due) <= COAST ? due + (now - due) * 0.1 : now;
    if (now > due + COAST) this.#push(from, time - PLAZA.beat); // it stood still until now
    this.#push(pose, time);
  }

  /** Where it is to be seen now. The same object every time. */
  at(now: number): Pose {
    const time = now - LAG;
    const [a, b, c] = this.#marks;
    const [from, to] = time < b.time ? [a, b] : [b, c];
    const mix = Math.max((Math.min(time, to.time + COAST) - from.time) / Math.max(to.time - from.time, 1), 0);
    const shown = this.#shown;
    shown.x = from.pose.x + (to.pose.x - from.pose.x) * mix;
    shown.y = Math.max(from.pose.y + (to.pose.y - from.pose.y) * mix, 0);
    shown.z = from.pose.z + (to.pose.z - from.pose.z) * mix;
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
