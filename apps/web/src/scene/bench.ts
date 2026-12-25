// ?bench: measures the stress scene of PRD section 6 on a real device. In a headless browser the numbers mean nothing.
import { LEVELS, type LevelName } from './quality.ts';
import type { Stage } from './stage.ts';
import type { Table } from './open.ts';

/** What the acceptance list asks of a level: 30 pictures a second on the phone, 60 elsewhere. In milliseconds. */
export const targetOf = (level: LevelName): number => 1000 / (level === 'rendah' ? 30 : 60);

export interface Summary {
  /** From the median. */
  fps: number;
  p95: number;
  p99: number;
  /** Most pictures in a row that took more than twice the target. */
  run: number;
  /** Share of the pictures that came at least one tick of the display too late. */
  late: number;
}

export function summarise(times: Float32Array, target: number): Summary {
  if (times.length === 0) return { fps: 0, p95: 0, p99: 0, run: 0, late: 0 };
  let [run, longest, late] = [0, 0, 0];
  for (const time of times) {
    run = time > target * 2 ? run + 1 : 0;
    longest = Math.max(longest, run);
    if (time > target * 1.5) late++;
  }
  const sorted = times.slice().sort();
  const at = (share: number) => sorted[Math.floor(sorted.length * share)]!;
  return { fps: 1000 / at(0.5), p95: at(0.95), p99: at(0.99), run: longest, late: late / times.length };
}

const median = (times: number[]): number => times.sort((a, b) => a - b)[times.length >> 1] ?? 0;

interface Kinds {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Asks the graphics card how long it worked on a picture. The answer comes a few pictures later. */
class CardClock {
  readonly #gl: WebGL2RenderingContext;
  readonly #kinds: Kinds;
  readonly #queries: WebGLQuery[];
  #asked = 0;
  #answered = 0;
  #running = false;

  private constructor(gl: WebGL2RenderingContext, kinds: Kinds) {
    this.#gl = gl;
    this.#kinds = kinds;
    this.#queries = Array.from({ length: 8 }, () => gl.createQuery()!);
  }

  /** Null where the browser does not tell, as in Safari. */
  static on(gl: WebGL2RenderingContext): CardClock | null {
    const kinds = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Kinds | null;
    return kinds && new CardClock(gl, kinds);
  }

  begin(): void {
    if (this.#asked - this.#answered === this.#queries.length) return;
    this.#gl.beginQuery(this.#kinds.TIME_ELAPSED_EXT, this.#queries[this.#asked % this.#queries.length]!);
    this.#running = true;
  }

  end(tell: (milliseconds: number) => void): void {
    const gl = this.#gl;
    if (this.#running) {
      gl.endQuery(this.#kinds.TIME_ELAPSED_EXT);
      this.#asked++;
      this.#running = false;
    }
    while (this.#answered < this.#asked) {
      const query = this.#queries[this.#answered % this.#queries.length]!;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
      if (!gl.getParameter(this.#kinds.GPU_DISJOINT_EXT)) tell(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
      this.#answered++;
    }
  }
}

/** The level picks itself in the first moments, and the scene needs some to calm down. In seconds. */
const SETTLING = 4;
/** With the effects, then without, and so on, because a laptop gets warmer and slower. In seconds, the first one unused. */
const PART = 3;

/** Resolves to what was measured, as names and values. `left` hears every second how many are still to come. */
export async function measure(stage: Stage, table: Table, seconds: number, left: (seconds: number) => void): Promise<Record<string, string>> {
  const gl = stage.renderer.getContext() as WebGL2RenderingContext;
  const clock = CardClock.on(gl);
  let timed = false;
  let began = 0;
  let picture: ((milliseconds: number, work: number) => void) | null = null;
  let answers: number[] | null = null;
  const tellCard = (milliseconds: number) => void answers?.push(milliseconds);
  // A microtask runs as soon as the stage has finished this picture, drawing included.
  const end = () => {
    const work = performance.now() - began;
    if (timed) clock!.end(tellCard);
    picture?.(stage.metrics.frame, work);
  };
  const inner = stage.onFrame!;
  stage.onFrame = (delta) => {
    began = performance.now();
    if (timed) clock!.begin();
    queueMicrotask(end);
    return inner(delta);
  };

  const parts = !clock ? 0 : LEVELS[stage.metrics.level].post === 'none' ? 1 : 4;
  let rest = SETTLING + seconds + parts * PART;
  /** Resolves after so many seconds of pictures. */
  const during = (length: number, each: (milliseconds: number, work: number, time: number) => void = () => {}) =>
    new Promise<number>((done) => {
      let time = 0;
      let told = 0;
      left(rest);
      picture = (milliseconds, work) => {
        time += milliseconds / 1000;
        each(milliseconds, work, time);
        if (time >= length) {
          picture = null;
          rest -= length;
          done(time);
        } else if (time >= told + 1) left(rest - (told = Math.floor(time)));
      };
    });

  await during(SETTLING);
  const { level } = stage.metrics;
  stage.choose(level); // and it stays there from now on
  const times = new Float32Array(Math.ceil(seconds + 1) * 250);
  const works = new Float32Array(times.length);
  let [count, calls, triangles] = [0, 0, 0];
  const took = await during(seconds, (milliseconds, work) => {
    if (count === times.length) return;
    works[count] = work;
    times[count++] = milliseconds;
    calls = Math.max(calls, stage.metrics.calls);
    triangles = Math.max(triangles, stage.metrics.triangles);
  });
  const { fps, p95, p99, run, late } = summarise(times.subarray(0, count), targetOf(level));
  const work = works.subarray(0, count).sort();

  // Asking the card costs a little as well, so that comes after the real measurement.
  const own = LEVELS[level];
  const { post } = own;
  const [withEffects, without]: [number[], number[]] = [[], []];
  timed = parts > 0;
  for (let part = 0; part < parts; part++) {
    const isPlain = part % 2 === 1;
    own.post = isPlain ? 'none' : post;
    if (parts > 1) stage.setLevel(level);
    await during(PART, (_, __, time) => {
      if (time >= 1) answers = isPlain ? without : withEffects;
    });
    answers = null;
  }
  timed = false;
  own.post = post;
  if (parts > 1) stage.setLevel(level);

  const card = median(withEffects);
  const { memory } = performance as { memory?: { usedJSHeapSize: number } };
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  const { clientWidth, clientHeight } = stage.renderer.domElement;
  const unknown = 'this browser does not tell';
  return {
    level,
    frames: `${count} in ${took.toFixed(1)} s`,
    fps: fps.toFixed(1),
    p95: `${p95.toFixed(2)} ms, target ${targetOf(level).toFixed(1)}`,
    p99: `${p99.toFixed(2)} ms`,
    late: `${(late * 100).toFixed(2)}% of the frames`,
    'slow run': `${run} frames over ${(targetOf(level) * 2).toFixed(1)} ms`,
    cpu: `${(work[count >> 1] ?? 0).toFixed(1)} ms, p95 ${(work[Math.floor(count * 0.95)] ?? 0).toFixed(1)}`,
    gpu: withEffects.length ? `${card.toFixed(1)} ms` : unknown,
    effects: post === 'none' ? 'off' : without.length && withEffects.length ? `${(card - median(without)).toFixed(1)} ms` : unknown,
    calls: String(calls),
    triangles: String(triangles),
    textures: `${table.report().textureMB.toFixed(1)} MB`,
    heap: memory ? `${(memory.usedJSHeapSize / 1024 / 1024).toFixed(0)} MB` : unknown,
    window: `${clientWidth}×${clientHeight}, ${stage.metrics.pixelRatio} pixels per point`,
    card: String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    browser: navigator.userAgent,
    date: new Date().toISOString().slice(0, 10),
  };
}
