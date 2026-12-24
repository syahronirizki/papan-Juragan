// Writes every sound of the game, as the first part of npm run assets. Effects become small WAV files, music becomes Opus in WebM.
import { chromium } from '@playwright/test';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { EFFECTS } from './effects.ts';
import { filter, peak, RATE, release, type Wave } from './instruments.ts';
import { burst, energy, heard, lufs } from './loudness.ts';
import { MUSIC } from './music.ts';
import { packWebm } from './webm.ts';

const out = fileURLToPath(new URL('../../../apps/web/src/sounds/', import.meta.url));
type Stereo = Record<'left' | 'right', Wave>;

/**
 * A piece starts a little before its beginning and goes on a little after its end. Browsers disagree by a few
 * milliseconds about where a compressed file starts, and this way every stretch of the right length closes the circle.
 * The game blends the very end into what comes before the beginning (closeLoop in apps/web/src/sound.ts).
 */
const PAD = RATE / 10;

interface Info {
  bytes: number;
  /** Only for music: play this piece from the first to the second, in seconds, for ever. */
  loop?: [from: number, to: number];
}

/** Sets how loud something is heard, in place. */
function louder(name: string, waves: Wave[], measure: (...waves: Wave[]) => number, wanted: number): Wave[] {
  const gain = 10 ** ((wanted - measure(...waves)) / 20);
  for (const wave of waves) for (let i = 0; i < wave.length; i++) wave[i]! *= gain;
  const most = Math.max(...waves.map(peak));
  if (most > 0.92) throw new Error(`${name} would be distorted: ${most.toFixed(2)}`);
  return waves;
}

/** Takes away what is higher than this, steeply. */
const below = (wave: Wave, frequency: number): Wave => filter(filter(wave.slice(), 'low', frequency, 0.54), 'low', frequency, 1.31);

/** With as few samples as the sound can do with: a dull one needs a quarter of what a bright one needs. */
function wav(wave: Wave): Buffer {
  const all = energy(heard(wave));
  const every = [6, 4, 3].find((step) => energy(heard(filter(filter(wave.slice(), 'high', (RATE / step) * 0.42), 'high', (RATE / step) * 0.42))) < all * 0.001) ?? 2;
  const rate = RATE / every;
  let small: Wave = below(wave, rate * 0.43).filter((_, i) => i % every === 0);
  const quiet = peak(small) * 0.0025;
  small = release(small.slice(0, small.findLastIndex((x) => Math.abs(x) > quiet) + 1), 0.024 / every);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + small.length * 2, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(small.length * 2, 40);
  return Buffer.concat([head, Buffer.from(Int16Array.from(small, (x) => Math.round(x * 32_767)).buffer)]);
}

/** Left and right in turns, as 32-bit numbers, with the padding on both sides. */
function padded({ left, right }: Stereo): string {
  const both = new Float32Array((left.length + 2 * PAD) * 2);
  for (let i = 0; i < both.length / 2; i++) {
    const at = (i - PAD + left.length) % left.length;
    both[i * 2] = left[at]!;
    both[i * 2 + 1] = right[at]!;
  }
  return Buffer.from(both.buffer).toString('base64');
}

/** Runs inside Chromium, which has an encoder for Opus. */
async function encode(data: string): Promise<{ head: string; packets: string[] }> {
  const pcm = new Float32Array(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
  const text = (chunk: ArrayBuffer) => btoa(Array.from(new Uint8Array(chunk), (b) => String.fromCharCode(b)).join(''));
  const packets: string[] = [];
  let head = '';
  const encoder = new AudioEncoder({
    output(chunk, extra) {
      const packet = new ArrayBuffer(chunk.byteLength);
      chunk.copyTo(packet);
      packets.push(text(packet));
      const description = extra?.decoderConfig?.description;
      if (description) head = text(description instanceof ArrayBuffer ? description : new Uint8Array((description as Uint8Array).buffer, (description as Uint8Array).byteOffset, (description as Uint8Array).byteLength).slice().buffer);
    },
    error(problem) {
      throw problem;
    },
  });
  encoder.configure({ codec: 'opus', sampleRate: 48_000, numberOfChannels: 2, bitrate: 40_000, bitrateMode: 'variable', opus: { application: 'audio', signal: 'music', complexity: 10, frameDuration: 20_000 } } as AudioEncoderConfig);
  for (let at = 0; at < pcm.length / 2; at += 48_000) {
    const part = pcm.slice(at * 2, (at + 48_000) * 2);
    encoder.encode(new AudioData({ format: 'f32', sampleRate: 48_000, numberOfFrames: part.length / 2, numberOfChannels: 2, timestamp: (at / 48_000) * 1e6, data: part }));
  }
  await encoder.flush();
  return { head, packets };
}

/**
 * Runs inside Chromium too: how much the start differs from what follows the end. It is 1.4 for different music, 0 for
 * the same, and in between because the two were compressed separately.
 */
async function seam({ file, loop }: { file: string; loop: [number, number] }): Promise<number> {
  const audio = await new OfflineAudioContext(2, 1, 48_000).decodeAudioData(Uint8Array.from(atob(file), (c) => c.charCodeAt(0)).buffer);
  let [apart, loud] = [0, 0];
  for (const side of [0, 1]) {
    const wave = audio.getChannelData(side);
    const [from, to] = loop.map((t) => Math.round(t * 48_000)) as [number, number];
    for (let i = 0; i < 1920; i++) {
      apart += (wave[from + i]! - wave[to + i]!) ** 2;
      loud += wave[from + i]! ** 2;
    }
  }
  return Math.sqrt(apart / loud);
}

const compose = (name: string): Promise<Stereo> =>
  new Promise((done, fail) => new Worker(new URL(import.meta.url), { workerData: name }).once('message', done).once('error', fail));

async function main(): Promise<void> {
  await mkdir(out, { recursive: true });
  for (const file of await readdir(out)) if (/\.(wav|webm)$/.test(file)) await rm(out + file);

  const list: Record<string, Info> = {};
  for (const [name, effect] of Object.entries(EFFECTS)) {
    const file = wav(louder(name, [effect.make()], (wave) => burst(wave!), effect.loudness)[0]!);
    await writeFile(`${out}${name}.wav`, file);
    list[`${name}.wav`] = { bytes: file.length };
  }

  const browser = await chromium.launch();
  try {
    await Promise.all(
      Object.entries(MUSIC).map(async ([name, piece]) => {
        const music = await compose(name);
        louder(name, [music.left, music.right], lufs, piece.loudness);

        const page = await browser.newPage();
        await page.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: '' }));
        await page.goto('https://localhost/'); // the encoder only exists on a safe origin
        const { head, packets } = await page.evaluate(encode, padded(music));
        const file = packWebm(Buffer.from(head, 'base64'), packets.map((packet) => Buffer.from(packet, 'base64')));
        const start = PAD / 2 / RATE;
        const loop: [number, number] = [start, start + music.left.length / RATE];
        const apart = await page.evaluate(seam, { file: file.toString('base64'), loop });
        if (apart > 0.5) throw new Error(`${name} does not close: ${apart}`);
        await writeFile(`${out}${name}.webm`, file);
        list[`${name}.webm`] = { bytes: file.length, loop };
        console.log(`${name}: ${(music.left.length / RATE).toFixed(1)} s, ${piece.loudness} LUFS, seam ${apart.toFixed(2)}`);
      }),
    );
  } finally {
    await browser.close();
  }

  await writeFile(`${out}sounds.json`, `${JSON.stringify(Object.fromEntries(Object.entries(list).sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`);
  console.log(`${Object.keys(list).length} files, ${(Object.values(list).reduce((sum, { bytes }) => sum + bytes, 0) / 1024).toFixed(1)} kB`);
}

/** Composing takes seconds of arithmetic, so every piece has its own thread. */
if (!isMainThread) {
  const { left, right } = MUSIC[workerData as string]!.make();
  parentPort!.postMessage({ left, right });
} else await main();
