// The one place that makes sound. Nothing exists before the first tap or key, as browsers demand, and nothing is
// downloaded before the board is there.
import { effect, signal } from '@preact/signals';
import { settings } from './settings';
import { closeLoop, Voices, type Effect, type Piece } from './sound';
import list from './sounds/sounds.json';

const URLS = import.meta.glob<string>('./sounds/*.{wav,webm}', { query: '?url', import: 'default', eager: true });
type File = keyof typeof list;

/** One piece of music turns into the next in this time. */
const CROSS_FADE = 2.5;
/** Short enough to be silent within half a second of leaving the game. */
const HUSH = 0.25;
/** In milliseconds: how long to wait before asking again for music that did not arrive. */
const AGAIN = 5000;
/**
 * In milliseconds. Setting up the sound stops the page for up to 0.2 s, so it waits until the last press is answered.
 * Doing it before the first press would be better still, but then Firefox warns that the page tried to make sound.
 */
const CALM = 500;
/** Knocks and clinks sound alike but never the same. Anything with a melody stays in tune. */
const VARIED = new Set<Effect>(['die', 'hop', 'coin', 'stamp', 'gavel', 'bid', 'card', 'build', 'plate']);

// ---------------------------------------------------------------- Files

let open = () => {};
const boardReady = new Promise<void>((resolve) => (open = resolve));
const files = new Map<File, Promise<ArrayBuffer | null>>();

/** The bytes of a file, once the board is there. Null when it did not arrive; then the next request tries again. */
function fetched(name: File): Promise<ArrayBuffer | null> {
  let file = files.get(name);
  if (!file) {
    file = boardReady
      .then(() => fetch(URLS[`./sounds/${name}`]!))
      .then((answer) => (answer.ok ? answer.arrayBuffer() : null))
      .catch(() => null);
    files.set(name, file);
    void file.then((bytes) => bytes ?? files.delete(name));
  }
  return file;
}

/** The board is there, so the line is free: first what is heard first, and then the rest. */
export async function loadSounds(): Promise<void> {
  open();
  if (piece.value) await fetched(`${piece.value}.webm`);
  const names = Object.keys(list) as File[];
  await Promise.all(names.filter((name) => name.endsWith('.wav')).map(fetched));
  for (const name of names) await fetched(name);
}

// ---------------------------------------------------------------- The mixer

/** Goes there from wherever it is now, and is as good as there after this many seconds. */
function glide(value: AudioParam, to: number, seconds: number, now: number): void {
  value.cancelScheduledValues(now);
  value.setTargetAtTime(to, now, seconds / 5);
}

class Mixer {
  readonly context = new AudioContext();
  /** Closed while the game is paused or out of sight. */
  readonly #gate = new GainNode(this.context, { gain: 0 });
  readonly #master = new GainNode(this.context, { gain: 0 });
  readonly #music = new GainNode(this.context, { gain: 0 });
  readonly #effects = new GainNode(this.context, { gain: 0 });
  readonly #buffers = new Map<Effect, AudioBuffer | Promise<void>>();
  readonly #voices = new Voices();
  #piece: Piece | null = null;
  #playing: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  #sleep: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    // Many sounds at the same moment are pressed together a little instead of being cut off.
    const limiter = new DynamicsCompressorNode(this.context, { threshold: -6, ratio: 12, attack: 0.002, release: 0.15 });
    this.#music.connect(this.#master);
    this.#effects.connect(this.#master);
    this.#master.connect(limiter).connect(this.#gate).connect(this.context.destination);
    for (const file of Object.keys(list)) if (file.endsWith('.wav')) void this.#prepare(file.slice(0, -4) as Effect);
  }

  setVolumes(master: number, music: number, effects: number): void {
    glide(this.#master.gain, master, 0.1, this.context.currentTime);
    glide(this.#music.gain, music, 0.1, this.context.currentTime);
    glide(this.#effects.gain, effects, 0.1, this.context.currentTime);
  }

  /** Fades out and then stops the clock, so that the music later goes on where it was. */
  hush(quiet: boolean): void {
    clearTimeout(this.#sleep);
    glide(this.#gate.gain, quiet ? 0 : 1, HUSH, this.context.currentTime);
    if (quiet) this.#sleep = setTimeout(() => void this.context.suspend(), HUSH * 2000);
    else this.context.resume().catch(() => undefined); // not allowed yet; the next tap tries again
  }

  play(name: Effect, loudness: number): void {
    const buffer = this.#buffers.get(name);
    if (!buffer) void this.#prepare(name); // it did not arrive before; perhaps it does for the next time
    if (!(buffer instanceof AudioBuffer)) return;
    const { currentTime } = this.context;
    const playbackRate = VARIED.has(name) ? 0.95 + Math.random() * 0.1 : 1;
    if (!this.#voices.take(name, currentTime, buffer.duration / playbackRate)) return;
    const source = new AudioBufferSourceNode(this.context, { buffer, playbackRate });
    source.connect(new GainNode(this.context, { gain: loudness })).connect(this.#effects);
    source.start();
  }

  /** Music is unpacked when it is needed: a minute of it takes 24 MB of memory. */
  async setMusic(name: Piece | null): Promise<void> {
    if (name === this.#piece) return;
    this.#piece = name;
    const buffer = name && (await this.#unpack(`${name}.webm`));
    if (name !== this.#piece) return; // changed again in the meantime
    if (name && !buffer) {
      this.#piece = null;
      // Only if it did not arrive. What this browser cannot read, it cannot read the next time either.
      if (!files.has(`${name}.webm`)) setTimeout(() => piece.value === name && void this.setMusic(name), AGAIN);
    }
    if (this.#playing) {
      glide(this.#playing.gain.gain, 0, CROSS_FADE, this.context.currentTime);
      this.#playing.source.stop(this.context.currentTime + CROSS_FADE * 1.5);
      this.#playing = null;
    }
    if (!name || !buffer) return;
    const [loopStart, loopEnd] = list[`${name}.webm`].loop as [number, number];
    closeLoop([buffer.getChannelData(0), buffer.getChannelData(1)], buffer.sampleRate, [loopStart, loopEnd]);
    const source = new AudioBufferSourceNode(this.context, { buffer, loop: true, loopStart, loopEnd });
    const gain = new GainNode(this.context, { gain: 0 });
    source.connect(gain).connect(this.#music);
    source.start(0, loopStart);
    glide(gain.gain, 1, CROSS_FADE, this.context.currentTime);
    this.#playing = { source, gain };
  }

  #prepare(name: Effect): Promise<void> {
    const work = this.#unpack(`${name}.wav`).then((buffer) => void (buffer ? this.#buffers.set(name, buffer) : this.#buffers.delete(name)));
    this.#buffers.set(name, work);
    return work;
  }

  /** Null when it did not arrive or when this browser cannot read it. Then it stays silent, and the game goes on. */
  async #unpack(name: File): Promise<AudioBuffer | null> {
    const bytes = await fetched(name);
    return bytes && this.context.decodeAudioData(bytes.slice(0)).catch(() => null); // it keeps what it is given
  }
}

// ---------------------------------------------------------------- What the rest of the game uses

let mixer: Mixer | null = null;
const awake = signal(false);
/** Nobody can see the page: another tab is in front, or the phone is locked. */
export const hidden = signal(document.hidden);
/** The music that belongs to this moment. */
export const piece = signal<Piece | null>(null);
/** The match stands still. */
export const quiet = signal(false);

/** Plays this effect if there is room for it. Quieter below 1. */
export function hear(name: Effect, loudness = 1): void {
  if (!hidden.peek() && !quiet.peek()) mixer?.play(name, loudness);
}

document.addEventListener('visibilitychange', () => (hidden.value = document.hidden));

let setUp: ReturnType<typeof setTimeout> | undefined;

/** Browsers allow sound from the first tap or key on. Some take it away again, for a phone call for example. */
function wake(event: Event): void {
  if ('repeat' in event && event.repeat) return; // a key that is held is one press, or it would put the sound off again and again
  if (navigator.userActivation?.isActive === false) return; // Escape, or a finger that has only just come down
  if (!mixer) {
    clearTimeout(setUp);
    setUp = setTimeout(() => {
      if (!('AudioContext' in globalThis)) return; // then the game is silent
      mixer = new Mixer();
      awake.value = true;
    }, CALM);
  } else if (!hidden.value && !quiet.value && mixer.context.state !== 'running') mixer.hush(false);
}
for (const event of ['pointerdown', 'pointerup', 'keydown'] as const) addEventListener(event, wake, { capture: true, passive: true });

effect(() => {
  const { mute, master, music, effects } = settings.value;
  if (awake.value) mixer!.setVolumes(mute ? 0 : master, music, effects);
});
effect(() => {
  if (awake.value) mixer!.hush(hidden.value || quiet.value);
});
effect(() => {
  if (awake.value) void mixer!.setMusic(piece.value);
});
