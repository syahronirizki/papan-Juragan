// The four pieces of music, as scores. All melodies are written for this game.
import { angklung, cak, cello, cricket, cuk, filter, gender, gong, guitar, hz, kalimba, kendang, noise, RATE, shaker, suling, type Wave } from './instruments.ts';

export interface Piece {
  about: string;
  /** Loudness in LUFS, so that one piece can fade into another. */
  loudness: number;
  make(): Loop;
}

/** A piece without beginning or end: whatever rings on after the last bar is heard in the first. */
export class Loop {
  readonly left: Wave;
  readonly right: Wave;
  readonly bars: number;
  readonly #beat: number;
  readonly #next = noise(99);

  constructor(bpm: number, bars: number) {
    this.bars = bars;
    this.#beat = 60 / bpm;
    this.left = new Float32Array(Math.round(bars * 4 * this.#beat * RATE));
    this.right = this.left.slice();
  }

  seconds(beats: number): number {
    return beats * this.#beat;
  }

  /** `side` goes from -1 (left) to 1 (right). Nobody plays exactly on the beat, or equally loud twice. */
  add(wave: Wave, beat: number, gain: number, side = 0, loose = 0.006): void {
    const from = Math.round((beat * this.#beat + (this.#next() + 1) * 0.5 * loose) * RATE);
    const loud = gain * (1 + 0.1 * this.#next());
    const [l, r] = [loud * Math.cos(((side + 1) * Math.PI) / 4), loud * Math.sin(((side + 1) * Math.PI) / 4)];
    for (let i = 0; i < wave.length; i++) {
      const at = (from + i) % this.left.length;
      this.left[at]! += wave[i]! * l;
      this.right[at]! += wave[i]! * r;
    }
  }

  /** A small room around everything (Schroeder). Goes round twice, so that the echo of the end is in the beginning. */
  room(amount: number): this {
    const [wetL, wetR] = [echo(this.left, this.right, 0), echo(this.left, this.right, 23)];
    for (let i = 0; i < this.left.length; i++) {
      this.left[i]! += wetL[i]! * amount;
      this.right[i]! += wetR[i]! * amount;
    }
    return this;
  }
}

function echo(left: Wave, right: Wave, spread: number): Wave {
  const size = left.length;
  const out = new Float32Array(size);
  const input = left.map((x, i) => (x + right[i]!) * 0.5);
  for (const length of [1687, 1811, 1951, 2089, 2239, 2371]) {
    const line = new Float32Array(length + spread);
    let [at, soft] = [0, 0];
    for (let i = 0; i < size * 2; i++) {
      const heard = line[at]!;
      soft += 0.55 * (heard - soft);
      line[at] = input[i % size]! * 0.16 + soft * 0.8;
      at = (at + 1) % line.length;
      if (i >= size) out[i - size]! += heard;
    }
  }
  for (const length of [601, 480]) {
    const line = new Float32Array(length + spread);
    let at = 0;
    const dry = out.slice();
    for (let i = 0; i < size * 2; i++) {
      const [x, heard] = [dry[i % size]!, line[at]!];
      line[at] = x + heard * 0.5;
      at = (at + 1) % line.length;
      if (i >= size) out[i - size] = heard - x * 0.5;
    }
  }
  return filter(out, 'high', 220);
}

// ---------------------------------------------------------------- Reading a score

/** 'G5 1 r .5' is a G for one beat and then half a beat of silence. Every bar has four beats, or the score is wrong. */
export function read(score: string): { note: string; at: number; beats: number }[] {
  let at = 0;
  return score.split('|').flatMap((bar, number) => {
    const words = bar.trim().split(/\s+/);
    const notes = [];
    for (let i = 0; i < words.length; i += 2) {
      const beats = Number(words[i + 1]);
      if (words[i] !== 'r') notes.push({ note: words[i]!, at, beats });
      at += beats;
    }
    if (Math.abs(at - (number + 1) * 4) > 1e-6) throw new Error(`Bar ${number + 1} does not have four beats: ${bar}`);
    return notes;
  });
}

type Player = (f: number, seconds: number, seed: number) => Wave;
function sing(loop: Loop, player: Player, score: string, gain: number, side: number, { ringing = 0, from = 0 } = {}): void {
  for (const { note, at, beats } of read(score)) loop.add(player(hz(note), loop.seconds(beats) * 0.96 + ringing, Math.round(at * 100) + 5), from * 4 + at, gain, side, 0.012);
}

/** Notes of each chord from low to high, the way they lie on a small guitar. */
const CHORDS: Record<string, string[]> = {
  G: ['G3', 'B3', 'D4', 'G4', 'B4'], G7: ['G3', 'B3', 'D4', 'F4', 'B4'], C: ['G3', 'C4', 'E4', 'G4', 'C5'], Cm: ['G3', 'C4', 'Eb4', 'G4', 'C5'],
  D: ['A3', 'D4', 'F#4', 'A4', 'D5'], D7: ['A3', 'C4', 'F#4', 'A4', 'D5'], A7: ['A3', 'C#4', 'E4', 'G4', 'A4'], Em: ['G3', 'B3', 'E4', 'G4', 'B4'],
  Am: ['A3', 'C4', 'E4', 'A4', 'C5'], F: ['A3', 'C4', 'F4', 'A4', 'C5'], Dm: ['A3', 'D4', 'F4', 'A4', 'D5'],
};
const ROOTS: Record<string, [string, string]> = {
  G: ['G2', 'D2'], G7: ['G2', 'B2'], C: ['C2', 'G2'], Cm: ['C2', 'G2'], D: ['D2', 'A2'], D7: ['D2', 'A2'], A7: ['A2', 'E2'], Em: ['E2', 'B2'], Am: ['A2', 'E2'], F: ['F2', 'C2'], Dm: ['D2', 'A2'],
};
const chordAt = (chords: string[], bar: number, beat: number): string => chords[bar]!.split('/')[chords[bar]!.includes('/') && beat >= 2 ? 1 : 0]!;

/** The two small guitars of keroncong: one walks through the chord, the other answers between its steps. */
function strum(loop: Loop, chords: string[], gain: number): void {
  const walk = [1, 3, 2, 4, 1, 3, 2, 3];
  for (let bar = 0; bar < loop.bars; bar++)
    for (let i = 0; i < 8; i++) {
      const notes = CHORDS[chordAt(chords, bar, i / 2)]!;
      const beat = bar * 4 + i / 2;
      const seed = bar * 16 + i;
      loop.add(cuk(hz(notes[walk[i]!]!), 0.9, seed), beat, gain * (i % 4 === 0 ? 1 : 0.8), -0.45);
      if (i % 2) for (const [n, note] of notes.slice(2).entries()) loop.add(cak(hz(note) * 2, 0.3, seed + n * 7 + 300), beat + 0.012 * n, gain * 0.75, 0.5);
      if (i % 2) loop.add(cak(hz(notes[4]!) * 2, 0.22, seed + 600), beat + 0.25, gain * 0.5, 0.5);
    }
}

function bass(loop: Loop, chords: string[], gain: number, steps: [beat: number, which: 0 | 1, beats: number][]): void {
  for (let bar = 0; bar < loop.bars; bar++)
    for (const [beat, which, beats] of steps) loop.add(cello(hz(ROOTS[chordAt(chords, bar, beat)]![which]), loop.seconds(beats), bar * 8 + beat * 2 + 900), bar * 4 + beat, gain, 0.08);
}

function drum(loop: Loop, bar: number, pattern: string, gain: number): void {
  const kinds = { d: 'dung', t: 'tung', k: 'tak' } as const;
  [...pattern].forEach((kind, i) => kind in kinds && loop.add(kendang(kinds[kind as keyof typeof kinds], bar * 16 + i), bar * 4 + (i * 4) / pattern.length, gain * (kind === 'k' ? 1.6 : 1), kind === 'k' ? 0.25 : -0.1));
}

// ---------------------------------------------------------------- The pieces

export const MUSIC: Record<string, Piece> = {
  menu: {
    about: 'Menu and lobby: a kalimba and a guitar, waiting for company',
    loudness: -21,
    make() {
      const loop = new Loop(88, 12);
      const chords = ['C', 'Am', 'F', 'G', 'C', 'Am', 'Dm', 'G', 'F', 'G', 'Em/Am', 'Dm/G'];
      for (let bar = 0; bar < loop.bars; bar++)
        for (let i = 0; i < 8; i++) loop.add(guitar(hz(CHORDS[chordAt(chords, bar, i / 2)]![[0, 2, 3, 2, 4, 2, 3, 1][i]!]!), 1.8, bar * 8 + i), bar * 4 + i / 2, i % 4 ? 0.2 : 0.27, -0.3);
      bass(loop, chords, 0.45, [[0, 0, 1.8], [2, 1, 1.6]]);
      sing(loop, kalimba, 'E5 1 G5 .5 A5 .5 G5 2 | E5 1 C5 1 E5 2 | F5 1 A5 .5 G5 .5 F5 2 | D5 3 r 1 | E5 1 G5 .5 A5 .5 C6 2 | A5 1 G5 1 E5 2 | F5 1 E5 .5 D5 .5 F5 2 | D5 1 E5 1 G5 2 | A5 1.5 G5 .5 F5 1 A5 1 | G5 1.5 F5 .5 D5 2 | G5 1 E5 1 C5 1 E5 1 | F5 1 D5 1 B4 1 D5 1', 0.42, 0.25, { ringing: 0.6 });
      return loop.room(0.5);
    },
  },
  siang: {
    about: 'Afternoon: small guitars, plucked cello, flute and angklung, as in keroncong',
    loudness: -21,
    make() {
      const loop = new Loop(92, 24);
      const chords = 'G G C G D7 D7 G G C C G G A7 A7 D7 D7 G G7 C Cm G D7 G D7'.split(' ');
      strum(loop, chords, 0.26);
      bass(loop, chords, 0.44, [[0, 0, 0.9], [1.5, 0, 0.45], [2, 1, 0.9], [3.5, 1, 0.45]]);
      for (let bar = 0; bar < 24; bar++) drum(loop, bar, bar % 8 === 7 ? 'd-kt-tdt' : bar % 2 ? 'd--t-kd-' : 'd--k-td-', 0.32);
      for (let bar = 8; bar < 24; bar++) for (let i = 0; i < 8; i++) loop.add(shaker(bar * 8 + i), bar * 4 + i / 2, i % 2 ? 0.22 : 0.12, 0.6);
      sing(loop, suling, 'r .5 B4 .5 D5 .5 G5 .5 F#5 .5 G5 1.5 | E5 1 D5 2 r 1 | r .5 C5 .5 E5 .5 G5 .5 A5 1 G5 1 | D5 1.5 B4 .5 D5 2 | r .5 A4 .5 C5 .5 F#5 .5 E5 1 D5 1 | C5 1 A4 .5 B4 .5 C5 2 | B4 .5 D5 .5 G5 1 E5 .5 D5 .5 B4 1 | G4 3 r 1', 0.155, 0.12);
      sing(loop, angklung, 'E5 1 G5 1 E5 1 C5 1 | E5 1.5 D5 .5 C5 2 | D5 1 G5 1 D5 1 B4 1 | D5 3 r 1 | C#5 1 E5 1 A5 1 G5 1 | E5 1.5 F#5 .5 E5 2 | F#5 1 A5 1 C6 1 A5 1 | F#5 1 E5 .5 F#5 .5 D5 2', 0.33, -0.15, { from: 8 });
      sing(loop, suling, 'r .5 B4 .5 D5 .5 G5 .5 B5 1 A5 1 | G5 1 F5 1 D5 2 | E5 .5 G5 .5 C6 1 B5 .5 A5 .5 G5 1 | Eb5 1 G5 1 Eb5 1 C5 1 | D5 1.5 E5 .5 D5 1 B4 1 | C5 .5 B4 .5 A4 1 F#5 1 E5 .5 D5 .5 | G5 3 r 1 | A4 .5 B4 .5 C5 .5 D5 .5 F#5 1 r 1', 0.155, 0.12, { from: 16 });
      return loop.room(0.42);
    },
  },
  malam: {
    about: 'Night: bronze bars, a low gong, a flute far away, and crickets',
    loudness: -23,
    make() {
      const loop = new Loop(76, 20);
      const chords = [['E3', 'B3', 'E4', 'G4'], ['C3', 'G3', 'C4', 'E4'], ['F3', 'C4', 'E4', 'F4'], ['E3', 'B3', 'E4', 'G4']];
      for (let bar = 0; bar < 20; bar++) {
        const notes = chords[bar % 4]!;
        for (const [i, which] of [0, 1, 2, 3, 2, 1].entries()) loop.add(guitar(hz(notes[which]!), 2, bar * 6 + i), bar * 4 + (i * 2) / 3, i ? 0.17 : 0.25, -0.35);
        loop.add(cello(hz(notes[0]!.replace('3', '2')), loop.seconds(2.6), bar + 50), bar * 4, 0.4, 0.05);
        if (bar % 4 === 0) loop.add(gong(hz('E2'), 6), bar * 4, 0.2, 0, 0);
        if (bar >= 8 && bar < 16) drum(loop, bar, 'd---t---', 0.3);
      }
      sing(loop, gender, 'E5 1 G5 1 B5 2 | C6 1.5 B5 .5 G5 2 | F5 1 G5 1 F5 .5 E5 1.5 | E5 3 r 1 | B4 1 E5 1 G5 2 | C5 1 E5 1 G5 1 B5 1 | C6 1 G5 1 F5 2 | E5 4', 0.3, 0.3, { ringing: 1.6 });
      sing(loop, suling, 'r 1 B5 1.5 C6 .5 B5 1 | G5 3 r 1 | r 1 F5 1 G5 1 C6 1 | B5 3.5 r .5 | E6 1.5 C6 .5 B5 2 | C6 .5 B5 .5 G5 3 | F5 1 E5 .5 F5 .5 G5 2 | E5 3.5 r .5', 0.1, -0.2, { from: 8 });
      sing(loop, gender, 'E5 .5 G5 .5 B5 1 G5 2 | E5 .5 G5 .5 C6 1 G5 2 | F5 1 C5 1 F5 2 | E5 2 B4 2', 0.28, 0.3, { from: 16, ringing: 1.6 });
      const next = noise(7);
      for (let beat = 0; beat < 80; beat += 1.25) loop.add(cricket(4300), beat, 0.045 + 0.015 * next(), -0.8, 0.05);
      for (let beat = 0.7; beat < 79; beat += 1.9) loop.add(cricket(4750), beat, 0.03 + 0.012 * next(), 0.85, 0.05);
      return loop.room(0.75);
    },
  },
  hasil: {
    about: 'Results: angklung, flute and drums',
    loudness: -20,
    make() {
      const loop = new Loop(112, 12);
      const chords = 'G C D G G C D G Em C D D'.split(' ');
      strum(loop, chords, 0.24);
      bass(loop, chords, 0.44, [[0, 0, 0.9], [1, 1, 0.9], [2, 0, 0.9], [3, 1, 0.9]]);
      for (let bar = 0; bar < 12; bar++) {
        drum(loop, bar, bar % 4 === 3 ? 'd-ktdktt' : 'd-kt-dkt', 0.36);
        for (let i = 0; i < 8; i++) loop.add(shaker(bar * 8 + i), bar * 4 + i / 2, i % 2 ? 0.26 : 0.13, 0.6);
      }
      sing(loop, angklung, 'G5 .5 B5 .5 D6 1 B5 1 G5 1 | A5 .5 G5 .5 E5 1 G5 2 | F#5 .5 G5 .5 A5 1 F#5 1 D5 1 | G5 3 r 1 | G5 .5 B5 .5 D6 1 E6 1 D6 1 | C6 .5 B5 .5 G5 1 E5 2 | D5 .5 F#5 .5 A5 1 C6 1 A5 1 | B5 1 G5 2 r 1', 0.36, -0.12);
      sing(loop, suling, 'E5 1 G5 1 B5 1.5 A5 .5 | G5 1 E5 1 C5 2 | D5 .5 E5 .5 F#5 1 A5 1 F#5 1 | A5 1 B5 .5 C6 .5 A5 1 r 1', 0.15, 0.12, { from: 8 });
      return loop.room(0.38);
    },
  },
};
