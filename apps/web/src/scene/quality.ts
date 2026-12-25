// Quality levels and their budgets (PRD 5.7), and when to leave one for the next.

export type LevelName = 'tinggi' | 'sedang' | 'rendah';

export interface Level {
  /** Most device pixels per CSS pixel. */
  pixelRatio: number;
  /** Shadow map size; 0 draws soft blobs instead. */
  shadow: number;
  post: 'full' | 'smaa' | 'none';
  /** Clearcoat on enamel, dice and water. */
  clearcoat: boolean;
  /** Milliseconds a frame may take. */
  frame: number;
  calls: number;
  triangles: number;
  textureMB: number;
}

export const LEVELS: Record<LevelName, Level> = {
  tinggi: { pixelRatio: 2, shadow: 2048, post: 'full', clearcoat: true, frame: 20, calls: 150, triangles: 250_000, textureMB: 96 },
  sedang: { pixelRatio: 1.5, shadow: 1024, post: 'smaa', clearcoat: true, frame: 20, calls: 120, triangles: 160_000, textureMB: 64 },
  rendah: { pixelRatio: 1, shadow: 0, post: 'none', clearcoat: false, frame: 36, calls: 80, triangles: 90_000, textureMB: 32 },
};

/** From the 95th-percentile frame time of the start-up benchmark, which runs at Tinggi. */
export function pickLevel(milliseconds: number): LevelName {
  if (milliseconds <= 22) return 'tinggi';
  return milliseconds <= 40 ? 'sedang' : 'rendah';
}

export interface Setting {
  level: LevelName;
  scale: number;
}

/** The next lighter setting: fewer pixels first, because that is the smaller change. Null at the bottom. */
export function slower({ level, scale }: Setting): Setting | null {
  if (scale === 1) return { level, scale: 0.75 };
  if (level === 'rendah') return null;
  return { level: level === 'tinggi' ? 'sedang' : 'rendah', scale: 1 };
}

const WINDOW = 1000;
const PATIENCE = 3000;
const LONGEST = 250; // anything longer is a hidden tab or a loading hitch, not the speed of the scene

/** Says when frames have been too slow for three seconds in a row, judged by the 95th percentile of the last second. */
export class FrameWatch {
  readonly #times = new Float32Array(512);
  #first = 0;
  #count = 0;
  #sum = 0;
  #slow = 0;
  #over = 0;

  add(milliseconds: number, budget: number): boolean {
    if (milliseconds > LONGEST) {
      this.reset();
      return false;
    }
    while (this.#count > 0 && (this.#sum > WINDOW || this.#count === this.#times.length)) {
      const oldest = this.#times[this.#first]!;
      this.#first = (this.#first + 1) % this.#times.length;
      this.#count--;
      this.#sum -= oldest;
      if (oldest > budget) this.#slow--;
    }
    this.#times[(this.#first + this.#count++) % this.#times.length] = milliseconds;
    this.#sum += milliseconds;
    if (milliseconds > budget) this.#slow++;
    // More than 5% over budget is the same as a 95th percentile over budget, without sorting.
    this.#over = this.#slow > this.#count * 0.05 ? this.#over + milliseconds : 0;
    if (this.#over < PATIENCE) return false;
    this.reset();
    return true;
  }

  reset(): void {
    this.#first = this.#count = this.#sum = this.#slow = this.#over = 0;
  }
}

const AWAY = 1000; // longer than any frame: the tab was in the background
const SETTLING = 300; // the first moments after loading say nothing
const BENCHMARK = 2000;
const TICKS = 16;
const DRAINING = 4; // these still wait for the last picture

const at = (times: Float32Array, share: number) => times.sort()[Math.floor(times.length * share)] ?? 0;

/**
 * Finds the level this computer can keep up, first with a benchmark and then by watching. Before it asks for less, it
 * stops drawing for a moment: if the display ticks no faster then, as in a battery saver, less would not help.
 */
export class Judge {
  /** While this is false, draw nothing. The last picture stays on the screen. */
  drawing = true;
  #now: Setting = { level: 'tinggi', scale: 1 };
  /** Milliseconds between two ticks of the display itself; 0 while there was no reason to find out. */
  #pace = 0;
  #slow = 0;
  #time = BENCHMARK;
  #count = 0;
  readonly #frames = new Float32Array(600);
  readonly #ticks = new Float32Array(TICKS);
  readonly #watch = new FrameWatch();

  /** It needs the time of every single picture. */
  get measuring(): boolean {
    return !this.drawing || this.#time < BENCHMARK;
  }

  /** Starts the benchmark. */
  start(): void {
    this.#time = -SETTLING;
    this.#count = 0;
  }

  /** Takes the time of one frame. Returns the setting to change to, or null to go on like this. */
  add(milliseconds: number): Setting | null {
    if (milliseconds > AWAY) return null;
    if (!this.drawing) return this.#tick(milliseconds);
    if (this.#time < BENCHMARK) {
      this.#time += milliseconds;
      if (this.#time > 0 && this.#count < this.#frames.length) this.#frames[this.#count++] = milliseconds;
      if (this.#time < BENCHMARK) return null;
      const slow = at(this.#frames.slice(0, this.#count), 0.95);
      if (pickLevel(slow) !== this.#now.level) this.#pause(slow);
    } else if (this.#watch.add(milliseconds, this.#budget) && slower(this.#now)) this.#pause(0);
    return null;
  }

  get #budget(): number {
    return Math.max(LEVELS[this.#now.level].frame, this.#pace * 1.2);
  }

  #pause(slow: number): void {
    this.#slow = slow;
    this.#count = 0;
    this.drawing = false;
  }

  #tick(milliseconds: number): Setting | null {
    this.#ticks[this.#count++] = milliseconds;
    if (this.#count < TICKS) return null;
    this.drawing = true;
    const before = this.#budget;
    this.#pace = at(this.#ticks.slice(DRAINING), 0.5);
    let next: Setting | null = null;
    // The benchmark knows displays of 60 pictures a second, so its result is compared as if this were one.
    if (this.#slow) next = { level: pickLevel(this.#slow * Math.min(1, 1000 / 60 / this.#pace)), scale: 1 };
    else if (this.#budget < before * 1.1) next = slower(this.#now);
    if (next) this.#now = next;
    return next;
  }
}
