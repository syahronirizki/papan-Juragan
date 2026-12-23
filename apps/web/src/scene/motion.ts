// Things that move for a while and then stop. They all run on the stage's one clock.

interface Run {
  seconds: number;
  time: number;
  step: (t: number) => void;
  done: () => void;
}

export class Motion {
  /** Above 1 when the match is ahead of the picture. */
  speed = 1;
  readonly #running: Run[] = [];

  get busy(): boolean {
    return this.#running.length > 0;
  }

  /** Calls `step` every frame with 0 to 1, and always with exactly 1 at the end. Rejects when it is cancelled. */
  run(seconds: number, step: (t: number) => void, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const run: Run = { seconds, time: 0, step, done: resolve };
      this.#running.push(run);
      signal.addEventListener('abort', () => {
        const index = this.#running.indexOf(run);
        if (index >= 0) this.#running.splice(index, 1);
        reject(signal.reason as Error);
      }, { once: true });
    });
  }

  update(delta: number): void {
    for (let i = this.#running.length - 1; i >= 0; i--) {
      const run = this.#running[i]!;
      run.time += delta * this.speed;
      if (run.time >= run.seconds) this.#running.splice(i, 1);
      run.step(Math.min(run.time / run.seconds, 1));
      if (run.time >= run.seconds) run.done();
    }
  }
}

/** Shoots a little past the end and comes back, like something that pops up. */
export const pop = (t: number): number => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
export const smooth = (t: number): number => t * t * (3 - 2 * t);
/** 0 at both ends, 1 in the middle. */
export const arc = (t: number): number => 4 * t * (1 - t);
