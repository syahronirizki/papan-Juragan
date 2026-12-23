// Plays what happened, one event at a time. The server is always ahead of the picture: this is the gap between the two.
import type { GameEvent, PublicState } from '@juragan/engine';

export interface Batch {
  events: GameEvent[];
  /** The state these events lead to. */
  match: PublicState;
}

export interface Reader {
  /** An event is over, played or skipped. */
  passed(event: GameEvent): void;
  /** From now on this is what players see. `played` is false when the way there was not shown. */
  reached(match: PublicState | null, played: boolean): void;
}

const MOST_WAITING = 12;
/** Longer than any animation. It only ends one that got stuck. */
const LIMIT = 8000;

export class EventQueue {
  /** Shows one event, until it is over or the signal says stop. Without one there is no scene, and nothing to wait for. */
  play: ((event: GameEvent, signal: AbortSignal) => Promise<void>) | null = null;
  readonly #reader: Reader;
  readonly #hidden: () => boolean;
  #waiting: Batch[] = [];
  #playing: AbortController | null = null;
  /** Changes with every skip, so that a cancelled run knows it is not the current one any more. */
  #run = 0;

  constructor(reader: Reader, hidden: () => boolean = () => document.hidden) {
    this.#reader = reader;
    this.#hidden = hidden;
  }

  get idle(): boolean {
    return this.#waiting.length === 0;
  }

  /** How many events the picture is behind. */
  get behind(): number {
    return this.#waiting.reduce((sum, { events }) => sum + events.length, 0);
  }

  push({ events, match }: Batch): void {
    const running = !this.idle;
    this.#waiting.push({ events: [...events], match });
    if (!this.play || this.#hidden() || this.behind > MOST_WAITING) this.skip();
    else if (!running) void this.#start();
  }

  /** Leaves out everything that is waiting and goes to the state after it. */
  skip(): void {
    const last = this.#waiting.at(-1);
    if (last) this.jump(last.match);
  }

  /** Goes to this state, whatever was waiting. */
  jump(match: PublicState | null): void {
    const left = this.#waiting;
    this.#waiting = [];
    this.#run++;
    this.#playing?.abort();
    for (const { events } of left) for (const event of events) this.#reader.passed(event);
    this.#reader.reached(match, false);
  }

  async #start(): Promise<void> {
    const mine = ++this.#run;
    for (let batch; (batch = this.#waiting[0]); ) {
      for (let event; (event = batch.events[0]); ) {
        await this.#show(event, () => mine === this.#run);
        if (mine !== this.#run) return;
        batch.events.shift();
        this.#reader.passed(event);
      }
      this.#waiting.shift();
      this.#reader.reached(batch.match, true);
    }
  }

  /** Always ends: a hidden tab, a lost frame or a mistake in one animation may not stop the match. */
  async #show(event: GameEvent, wanted: () => boolean): Promise<void> {
    const abort = (this.#playing = new AbortController());
    const { signal } = abort;
    const late = setTimeout(() => abort.abort(new Error(`Showing ${event.type} took too long`)), LIMIT);
    try {
      await new Promise<void>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason as Error));
        this.play!(event, signal).then(resolve, reject);
      });
    } catch (error) {
      if (wanted()) console.error(error);
    } finally {
      clearTimeout(late);
    }
  }
}
