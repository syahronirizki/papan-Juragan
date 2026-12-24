// Hears what a page plays. Nothing in the game helps with this: it is listened to at the way out to the loudspeaker.
import type { Page } from '@playwright/test';
import list from '../apps/web/src/sounds/sounds.json' with { type: 'json' };

interface Ears {
  /** Every AudioContext, and whether anybody had touched the page by then. */
  contexts: { context: AudioContext; touched: boolean }[];
  /** Every file that was started, in order. */
  played: { name: string; at: number }[];
  /** The loudest point of the last 40 milliseconds, from 0 to 1. */
  level(): number;
  /** The same sound, for a recording. */
  stream(): MediaStream;
}
declare global {
  interface Window {
    __ears: Ears;
  }
}

/** Before the page is opened. */
export async function listen(page: Page): Promise<void> {
  // The page only sees bytes, so a file is known by its size. All of them differ.
  const names = Object.fromEntries(Object.entries(list).map(([name, { bytes }]) => [bytes, name]));
  await page.addInitScript((names) => {
    let tap: AnalyserNode | null = null;
    let wave = new Float32Array(0);
    let copy: MediaStreamAudioDestinationNode | null = null;
    const ears: Ears = {
      contexts: [],
      played: [],
      level() {
        if (!tap) return 0;
        tap.getFloatTimeDomainData(wave as Float32Array<ArrayBuffer>);
        return wave.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
      },
      stream: () => copy!.stream,
    };
    window.__ears = ears;
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        ears.contexts.push({ context: this, touched: navigator.userActivation.hasBeenActive });
      }
    };
    const files = new WeakMap<AudioBuffer, string>();
    const { decodeAudioData } = BaseAudioContext.prototype;
    BaseAudioContext.prototype.decodeAudioData = async function (bytes: ArrayBuffer) {
      const name = names[bytes.byteLength]!;
      const buffer = await decodeAudioData.call(this, bytes);
      files.set(buffer, name);
      return buffer;
    };
    const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
      if (to instanceof AudioDestinationNode) {
        tap = new AnalyserNode(this.context, { fftSize: 2048 });
        wave = new Float32Array(tap.fftSize);
        connect.call(this, tap);
        copy = new MediaStreamAudioDestinationNode(this.context as AudioContext);
        connect.call(this, copy);
      }
      return connect.call(this, to);
    } as typeof AudioNode.prototype.connect;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      ears.played.push({ name: files.get(this.buffer!)!, at: performance.now() });
      return start.apply(this, when);
    };
  }, names);
}

/** What was started since the last time this was asked. */
export const played = (page: Page): Promise<string[]> => page.evaluate(() => window.__ears.played.splice(0).map(({ name }) => name));

/** The loudest moment of the next half second. Music has rests, so one look is not enough. */
export const loudest = (page: Page, seconds = 0.5): Promise<number> =>
  page.evaluate(async (seconds) => {
    let most = 0;
    for (const end = performance.now() + seconds * 1000; performance.now() < end; ) {
      most = Math.max(most, window.__ears.level());
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return most;
  }, seconds);

/** Quieter than this is silence: 60 dB below full. */
export const SILENT = 0.001;
