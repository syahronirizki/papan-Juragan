// Everything that makes a sound, as arithmetic. No recordings: each instrument returns one note as plain samples.

export const RATE = 48_000;
export type Wave = Float32Array<ArrayBuffer>;

/** Repeatable noise from -1 to 1, so that the same code always writes the same files. */
export function noise(seed: number): () => number {
  let a = seed * 7919 + 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 31 - 1;
  };
}

/** 'F#5' or 'Eb4' as a frequency. */
export function hz(note: string): number {
  const [, letter, sign, octave] = /^([A-G])([#b]?)(\d)$/.exec(note)!;
  const step = 'C D EF G A B'.indexOf(letter!) + (sign === '#' ? 1 : sign === 'b' ? -1 : 0);
  return 440 * 2 ** ((step - 9) / 12 + Number(octave) - 4);
}

/** Samples from a function of the time in seconds. */
export function draw(seconds: number, value: (t: number, i: number) => number): Wave {
  const wave = new Float32Array(Math.round(seconds * RATE));
  for (let i = 0; i < wave.length; i++) wave[i] = value(i / RATE, i);
  return wave;
}

/** Falls to a thousandth after this many seconds. */
export const fade = (t: number, seconds: number): number => (t < 0 ? 0 : Math.exp((-6.9 * t) / seconds));
const sine = (cycles: number): number => Math.sin(2 * Math.PI * cycles);

type Shape = 'low' | 'high' | 'band';
/** A second-order filter, in place. */
export function filter(wave: Wave, shape: Shape, frequency: number, q = 0.707): Wave {
  const w = (2 * Math.PI * Math.min(frequency, RATE * 0.45)) / RATE;
  const [cos, alpha] = [Math.cos(w), Math.sin(w) / (2 * q)];
  const [b0, b1, b2] = shape === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : shape === 'high' ? [(1 + cos) / 2, -1 - cos, (1 + cos) / 2] : [alpha, 0, -alpha];
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < wave.length; i++) {
    const x = wave[i]!;
    const y = (b0! * x + b1! * x1 + b2! * x2 + 2 * cos * y1 - (1 - alpha) * y2) / (1 + alpha);
    [x2, x1, y2, y1] = [x1, x, y1, y];
    wave[i] = y;
  }
  return wave;
}

export const hiss = (seconds: number, seed: number, level: (t: number) => number): Wave => {
  const next = noise(seed);
  return draw(seconds, (t) => next() * level(t));
};

/** Puts waves on top of each other: [wave, when, how loud]. */
export function mix(...parts: [wave: Wave, at?: number, gain?: number][]): Wave {
  const start = (at: number) => Math.round(at * RATE);
  const sum = new Float32Array(Math.max(...parts.map(([wave, at = 0]) => start(at) + wave.length)));
  for (const [wave, at = 0, gain = 1] of parts) for (let i = 0, from = start(at); i < wave.length; i++) sum[from + i]! += wave[i]! * gain;
  return sum;
}

/** Things that ring: [frequency, loudness, seconds to fade]. */
export const ring = (seconds: number, partials: readonly (readonly [number, number, number])[]): Wave =>
  draw(seconds, (t) => partials.reduce((sum, [f, gain, long]) => sum + gain * sine(f * t) * fade(t, long), 0));

// ---------------------------------------------------------------- Instruments

interface Pluck {
  /** Seconds until the string is still. */
  long?: number;
  /** How hard the finger is, as the highest frequency it sets off. */
  bright?: number;
  /** Where it is plucked: 0.5 is the middle of the string. */
  spot?: number;
  /** The box it stands on: frequencies that ring along. */
  body?: readonly number[];
}

/** A plucked string: a burst of noise that goes round and round and loses its edge (Karplus and Strong). */
export function pluck(frequency: number, seconds: number, seed: number, { long = 1.6, bright = 5000, spot = 0.2, body = [] }: Pluck = {}): Wave {
  const period = RATE / frequency - 0.5;
  const whole = Math.floor(period);
  const part = period - whole;
  const keep = 10 ** (-3 / (frequency * long));
  const burst = filter(hiss((whole * 1.5) / RATE, seed, (t) => (t * RATE < whole ? 1 : 0)), 'low', bright);
  const away = Math.round(whole * spot);
  const wave = new Float32Array(Math.round(seconds * RATE));
  const at = (i: number) => (i < 0 ? 0 : wave[i]!);
  for (let i = 0; i < wave.length; i++) {
    const push = (burst[i] ?? 0) - (burst[i - away] ?? 0);
    const [a, b, c] = [at(i - whole), at(i - whole - 1), at(i - whole - 2)];
    wave[i] = push + keep * 0.5 * ((1 - part) * a + part * b + (1 - part) * b + part * c);
  }
  filter(wave, 'high', frequency * 0.6);
  const dry = wave.slice();
  for (const f of body) mixInto(wave, filter(dry.slice(), 'band', f, 3), 0.8);
  return release(level(wave), 0.03);
}

function mixInto(wave: Wave, other: Wave, gain: number): void {
  for (let i = 0; i < wave.length; i++) wave[i]! += other[i]! * gain;
}

const UKULELE = [280, 450, 900];
/** Cuk: the small guitar of a keroncong band that plays the chords. */
export const cuk = (f: number, seconds: number, seed: number): Wave => pluck(f, seconds, seed, { long: 1.1, bright: 4200, spot: 0.24, body: UKULELE });
/** Cak: its brighter sister, which answers between the beats. */
export const cak = (f: number, seconds: number, seed: number): Wave => pluck(f, seconds, seed, { long: 0.45, bright: 7500, spot: 0.12, body: [450, 1100] });
export const guitar = (f: number, seconds: number, seed: number): Wave => pluck(f, seconds, seed, { long: 2.6, bright: 3000, spot: 0.3, body: [110, 220] });
/** A plucked cello, which is bass and drum in one. */
export function cello(f: number, seconds: number, seed: number): Wave {
  return mix([pluck(f, seconds, seed, { long: 0.9, bright: 1100, spot: 0.35, body: [100, 190] }), 0, 0.7], [draw(seconds, (t) => sine(f * t) * fade(t, 0.8) * Math.min(t / 0.004, 1)), 0, 0.5]);
}

/** Bamboo tubes, shaken for as long as the note lasts. */
export function angklung(f: number, seconds: number, seed: number): Wave {
  const next = noise(seed);
  const parts: [Wave, number, number][] = [];
  for (let at = 0; at < seconds - 0.03; at += 0.082 + next() * 0.012) {
    const swell = 0.75 + 0.25 * Math.sin((Math.PI * at) / seconds);
    const one = ring(0.26, [[f, 1, 0.24], [f * 2.003, 0.6, 0.17], [f * 4.02, 0.12, 0.06]]);
    parts.push([one, at, swell * (0.8 + 0.2 * next())], [filter(hiss(0.02, seed + parts.length, (t) => fade(t, 0.012)), 'band', 2600, 1.2), at, 0.35 * swell]);
  }
  return level(mix(...parts));
}

/** Small tongues of metal on a wooden box. */
export const kalimba = (f: number, seconds: number, seed: number): Wave =>
  level(mix([ring(seconds, [[f, 1, 1.3], [f * 2.01, 0.14, 0.5], [f * 5.4, 0.12, 0.09]])], [filter(hiss(0.012, seed, (t) => fade(t, 0.01)), 'band', 900, 1), 0, 0.5]));

/** Bronze bars in pairs. The two are a little apart, and the difference is what shimmers. */
export const gender = (f: number, seconds: number, seed: number): Wave =>
  level(mix([ring(seconds, [[f, 1, 3.2], [f + 2.6, 0.7, 2.8], [f * 2.76, 0.16, 0.7], [f * 5.4, 0.05, 0.2]])], [filter(hiss(0.015, seed, (t) => fade(t, 0.012)), 'low', 1400), 0, 0.25]));

/** A bamboo flute: starts a little low, settles, and then trembles. */
export function suling(f: number, seconds: number, seed: number): Wave {
  let turn = 0;
  const loud = (t: number) => Math.min(t / 0.06, 1) * Math.min((seconds - t) / 0.09, 1);
  const tone = draw(seconds, (t) => {
    const tremble = Math.min(Math.max(t - 0.22, 0) / 0.3, 1);
    turn += (f * (1 - 0.022 * Math.exp(-t / 0.03) + 0.006 * tremble * sine(5.3 * t))) / RATE;
    return loud(t) * (1 + 0.08 * tremble * sine(5.3 * t)) * (sine(turn) + 0.22 * sine(turn * 2) + 0.1 * sine(turn * 3) + 0.03 * sine(turn * 4));
  });
  const breath = filter(hiss(seconds, seed, (t) => loud(t) * (1 + 2.5 * Math.exp(-t / 0.035))), 'band', f * 1.5, 1.6);
  return level(mix([tone], [breath, 0, 0.28]));
}

/** A two-headed drum: the deep side, the open side and the slap. */
export function kendang(kind: 'dung' | 'tung' | 'tak', seed: number): Wave {
  if (kind === 'tak') return level(mix([filter(hiss(0.09, seed, (t) => fade(t, 0.07)), 'band', 1900, 0.9)], [ring(0.09, [[620, 1, 0.05], [940, 0.5, 0.04]]), 0, 0.5]));
  const [from, to, long] = kind === 'dung' ? [118, 78, 0.42] : [255, 205, 0.24];
  let turn = 0;
  const skin = draw(long!, (t) => {
    turn += (to! + (from! - to!) * Math.exp(-t / 0.035)) / RATE;
    return (sine(turn) + 0.25 * sine(turn * 1.59) * fade(t, 0.12)) * fade(t, long!) * Math.min(t / 0.002, 1);
  });
  return level(mix([skin], [filter(hiss(0.02, seed, (t) => fade(t, 0.015)), 'low', 1500), 0, 0.3]));
}

export const shaker = (seed: number): Wave => filter(hiss(0.07, seed, (t) => Math.min(t / 0.012, 1) * fade(t, 0.06)), 'high', 6500);

export const gong = (f: number, seconds: number): Wave =>
  release(ring(seconds, [[f, 1, 6], [f + 0.7, 0.8, 6], [f * 1.52, 0.35, 3.5], [f * 2.01, 0.3, 3], [f * 2.68, 0.16, 1.6], [f * 3.9, 0.07, 0.8]]).map((x, i) => x * Math.min(i / (0.012 * RATE), 1)), 0.5);

/** One chirp of a cricket. */
export const cricket = (f: number): Wave => draw(0.13, (t) => sine(f * t) * Math.max(Math.sin(2 * Math.PI * 27 * t), 0) ** 1.5 * Math.sin((Math.PI * t) / 0.13));

// ---------------------------------------------------------------- Finishing

export const peak = (wave: Wave): number => wave.reduce((most, x) => Math.max(most, Math.abs(x)), 0);

/** Makes the loudest moment this loud, in place. */
export function level(wave: Wave, to = 1): Wave {
  const by = to / (peak(wave) || 1);
  for (let i = 0; i < wave.length; i++) wave[i]! *= by;
  return wave;
}

/** Ends in silence and not in a click, in place. */
export function release(wave: Wave, seconds: number): Wave {
  const count = Math.min(Math.round(seconds * RATE), wave.length);
  for (let i = 0; i < count; i++) wave[wave.length - 1 - i]! *= i / count;
  return wave;
}
