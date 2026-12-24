// Films two minutes of a match, picture and sound, for a person to watch, and counts what was heard.
// Run beside `npm run dev`: node tools/record.ts [seed] [opening, nightfall or end]
// It is one match of bots at the pace of the server, cut to its beginning, nightfall and the end.
import { waitingFor } from '@juragan/engine';
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { listen } from '../e2e/ears.ts';
import { ending, enter, meIn, record, say, show, snapshotOf } from '../e2e/fake.ts';
import { daytime, NIGHT } from '../apps/web/src/scene/daytime.ts';

const seed = Number(process.argv[2] ?? 5);
/** Only the parts with this in their name. */
const only = process.argv[3] ?? '';
const folder = 'tools/assets/dist';
/** In seconds. */
const PARTS = { opening: 50, nightfall: 45, end: 25 };

const { start, batches } = record(seed);
const night = batches.findIndex(({ match }) => daytime(match) >= NIGHT);
/** So that night falls in the middle of its part, and the last part ends with the results. */
const from = { opening: 0, nightfall: Math.max(night - 9, 0), end: batches.length - 9 };

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--auto-accept-this-tab-capture', '--window-size=1296,816', '--force-device-scale-factor=1', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])],
});
const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8788', viewport: null });
const page = await context.newPage();
page.on('pageerror', (error) => console.log(String(error)));
await listen(page);
await enter(page, snapshotOf(start), { query: 'debug&quality=sedang' });
await page.waitForFunction(() => window.__ears.played.length > 0 && performance.getEntriesByType('resource').filter(({ name }) => name.includes('.wav')).length > 20);
await page.locator('.debug').evaluate((panel) => (panel.style.visibility = 'hidden'));
await page.locator('.round').click(); // choosing what to film needs a tap

const chunks: Buffer[] = [];
await page.exposeFunction('keep', (base64: string) => void chunks.push(Buffer.from(base64, 'base64')));
await page.evaluate(async () => {
  const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30, width: 1280, height: 720 }, audio: false, preferCurrentTab: true } as DisplayMediaStreamOptions);
  const film = new MediaRecorder(new MediaStream([...screen.getVideoTracks(), ...window.__ears.stream().getAudioTracks()]), { mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 5_000_000 });
  let last = Promise.resolve();
  film.ondataavailable = ({ data }) => {
    last = last.then(async () => {
      const bytes = new Uint8Array(await data.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      await (window as unknown as { keep(base64: string): Promise<void> }).keep(btoa(text));
    });
  };
  film.start(1000);
  window.__ears.played.length = 0;
  Object.assign(window, { filmStart: performance.now(), stop: () => new Promise<void>((done) => ((film.onstop = () => void last.then(done)), film.stop())) });
});

const levels: number[] = [];
const events: { at: number; types: string }[] = [];
const began = Date.now();
const seconds = () => (Date.now() - began) / 1000;
const measuring = setInterval(() => void page.evaluate(() => window.__ears.level()).then((level) => levels.push(level)).catch(() => {}), 100);
const shown = (revision: number) => page.waitForFunction((least) => window.__juragan.shown.value!.revision >= least, revision, { timeout: 30_000 });
let until = 0;
for (const part of ['opening', 'nightfall', 'end'] as const) {
  if (!part.includes(only)) continue;
  until += PARTS[part];
  let i = from[part];
  if (i > 0) await show(page, snapshotOf(batches[i - 1]!.match));
  for (; i < batches.length && seconds() < until; i++) {
    const { events: news, match } = batches[i]!;
    const before = batches[i - 1]?.match ?? start;
    // As the server does it: a bot answers after 0.8 to 1.6 seconds, whether or not the page has shown the last move.
    // A person looks first, and then thinks.
    if (waitingFor(before).includes(meIn(before))) await shown(before.revision);
    await page.waitForTimeout(800 + ((i * 7) % 9) * 100);
    events.push({ at: seconds(), types: news.map(({ type }) => type).join(' ') });
    const over = match.step.type === 'over';
    await say(page, { t: 'events', events: news, match, clock: null, now: 0 });
    if (!over) continue;
    await shown(match.revision);
    await show(page, ending(seed));
  }
}
await page.waitForTimeout(Math.max(until - seconds(), 4) * 1000);
clearInterval(measuring);
const { played, filmStart } = await page.evaluate(async () => {
  const { stop, filmStart } = window as unknown as { stop(): Promise<void>; filmStart: number };
  await stop();
  return { played: window.__ears.played, filmStart };
});
await browser.close();

await mkdir(folder, { recursive: true });
await writeFile(`${folder}/match.webm`, Buffer.concat(chunks));
const log = played.map(({ name, at }) => ({ name, at: (at - filmStart) / 1000 }));
await writeFile(`${folder}/match.json`, JSON.stringify({ played: log, events, levels }));
const counts = new Map<string, number>();
for (const { name } of log) counts.set(name, (counts.get(name) ?? 0) + 1);
console.log(`${seconds().toFixed(0)} s, ${(Buffer.concat(chunks).length / 1e6).toFixed(1)} MB in ${folder}/match.webm`);
for (const [name, times] of [...counts].sort((a, b) => b[1] - a[1])) console.log(`${String(times).padStart(4)}  ${name}`);
