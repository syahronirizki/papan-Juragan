// What is heard, and when. Music and effects are listened to where they leave the page.
import { publicView, type GameEvent, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import list from '../apps/web/src/sounds/sounds.json' with { type: 'json' };
import { soundOf } from '../apps/web/src/sound';
import { daytime, NIGHT } from '../apps/web/src/scene/daytime';
import { listen, loudest, played, SILENT } from './ears';
import { ending, enter, meIn, moment, record, say, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { hurry, ready, settled } from './play';

test.use({
  viewport: { width: 1000, height: 560 },
  // Tests may play sound without a tap unless they are told to be as strict as a real browser.
  launchOptions: { args: ['--autoplay-policy=user-gesture-required', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] },
});

const DAY = publicView(moment((state, me) => state.turn === me && state.step.type === 'end' && state.round === 3));
const DARK: PublicState = { ...DAY, round: DAY.cap!, revision: DAY.revision + 1 };
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const slide = (page: Page, name: string, value: number) => page.locator(`#${name}`).fill(String(value));
const music = async (page: Page) => (await played(page)).filter((name) => name.endsWith('.webm'));
const playing = snapshotOf(DAY);

/** Whoever comes back after a reload is in the match at once, without a tap. So it is still silent. */
const tap = (page: Page) => page.getByTestId('controls').getByRole('heading').click();

/** In a match in the afternoon, with its music. */
async function match(page: Page): Promise<void> {
  await listen(page);
  await enter(page, playing);
  await expect.poll(() => page.evaluate(() => window.__ears.played.at(-1)?.name), { timeout: 20_000 }).toBe('siang.webm');
  await expect.poll(() => loudest(page)).toBeGreaterThan(0.01);
}

test('AC-7.4 no sound before the first tap or key, and none is loaded before the board', async ({ page }) => {
  const warnings: string[] = [];
  page.on('console', (message) => /audio|autoplay|gesture/i.test(message.text()) && warnings.push(message.text()));
  const loads: { url: string; from: number; to: number }[] = [];
  page.on('request', (request) => loads.push({ url: request.url(), from: Date.now(), to: Infinity }));
  page.on('requestfinished', (request) => (loads.findLast(({ url }) => url === request.url())!.to = Date.now()));
  await listen(page);
  await page.goto('/?quality=rendah');
  await ready(page);
  await page.mouse.move(300, 300);
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__ears.contexts.length)).toBe(0);

  await page.mouse.click(700, 300);
  await expect.poll(() => page.evaluate(() => window.__ears.contexts.map(({ context, touched }) => [context.state, touched]))).toEqual([['running', true]]);
  await expect.poll(() => loudest(page)).toBeGreaterThan(0.01);
  expect(await played(page)).toEqual(['menu.webm']);
  await page.keyboard.press('Tab');
  await page.mouse.click(700, 300);
  expect(await page.evaluate(() => window.__ears.contexts.length)).toBe(1);

  await expect.poll(() => loads.filter(({ url, to }) => /\.(wav|webm)/.test(url) && to < Infinity).length).toBe(Object.keys(list).length);
  const sounds = loads.filter(({ url }) => /\.(wav|webm)/.test(url));
  const board = loads.filter(({ url }) => /\.(glb|wasm)|atlas/.test(url));
  expect(board.length).toBeGreaterThan(0);
  expect(Math.min(...sounds.map(({ from }) => from))).toBeGreaterThanOrEqual(Math.max(...board.map(({ to }) => to)));
  expect(warnings).toEqual([]);
});

test('AC-4.6 the first press is answered before the sound is set up, because that stops the page for a moment', async ({ page }) => {
  await page.addInitScript(() => {
    let pictures = 0;
    const count = () => void (pictures++, requestAnimationFrame(count));
    count();
    addEventListener('pointerdown', () => (pictures = 0), true);
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        Object.assign(window, { pictures });
      }
    };
  });
  await page.goto('/?quality=rendah');
  await ready(page);
  await page.mouse.click(700, 300);
  await expect.poll(() => page.evaluate(() => (window as { pictures?: number }).pictures)).toBeGreaterThanOrEqual(2);
});

test('AC-7.4 a key that is held down does not keep the sound from starting', async ({ page }) => {
  await listen(page);
  await page.goto('/?quality=rendah');
  await ready(page);
  // Pressing a key that is already down is what the keyboard does by itself while it is held.
  for (let i = 0; i < 30; i++) {
    await page.keyboard.down('w');
    await page.waitForTimeout(50);
  }
  expect(await page.evaluate(() => window.__ears.contexts.length)).toBe(1);
});

test('AC-7.1 the menu, the afternoon, the night and the results have their own music, and it changes without a gap', async ({ page }) => {
  await listen(page);
  await enter(page, playing);
  /** The next piece starts, and nothing falls silent while it does. */
  const next = async (piece: string) => {
    await expect.poll(() => page.evaluate(() => window.__ears.played.map(({ name }) => name).filter((name) => name.endsWith('.webm')).at(-1)), { timeout: 15_000 }).toBe(piece);
    for (let i = 0; i < 4; i++) expect(await loudest(page, 0.7)).toBeGreaterThan(0.004);
  };
  await next('siang.webm');
  await show(page, snapshotOf(DARK));
  await next('malam.webm');
  await show(page, ending(3));
  await next('hasil.webm');
  await button(page, 'Keluar').click();
  await next('menu.webm');
  // The menu was there before the invitation was answered, but only for a moment.
  expect((await music(page)).slice(-4)).toEqual(['siang.webm', 'malam.webm', 'hasil.webm', 'menu.webm']);
});

test('the lanterns come on in one moment, with their sound, and the music of the night follows', async ({ page }) => {
  const { batches } = record(5);
  const falls = batches.findIndex(({ match }) => daytime(match) >= NIGHT);
  expect(falls).toBeGreaterThan(0);
  await listen(page);
  await enter(page, snapshotOf(batches[falls - 1]!.match));
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('siang.webm');
  const lit = () =>
    page.evaluate(() => {
      const lamps: number[] = [];
      window.__juragan.table.world!.group.traverse((object) => 'isPointLight' in object && object.visible && lamps.push((object as unknown as { intensity: number }).intensity));
      return lamps.filter((intensity) => intensity > 0).length;
    });
  expect(await lit()).toBe(0);
  await say(page, { t: 'events', events: batches[falls]!.events, match: batches[falls]!.match, clock: null, now: 0 });
  await settled(page, batches[falls]!.match.revision);
  const names: string[] = [];
  // Unpacking a minute of music takes a moment.
  await expect.poll(async () => names.push(...(await played(page))) && names).toContain('malam.webm');
  expect(names.filter((name) => name === 'lamps.wav')).toHaveLength(1);
  // A match that goes on after a reload is dark at once, and says nothing about it.
  await enter(page, snapshotOf(batches[falls]!.match));
  await tap(page);
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('malam.webm');
  expect(await played(page)).not.toContain('lamps.wav');
});

test('in Tuntas night waits for the next turn, so that the lanterns are seen coming on', async ({ page }) => {
  const { batches } = record(1, 'tuntas');
  const dark = batches.findIndex(({ match }) => daytime(match) >= NIGHT);
  expect(batches[dark]!.events.some(({ type }) => type === 'turnStarted')).toBe(false); // a rent or a sale brings it
  await listen(page);
  await enter(page, snapshotOf(batches[dark - 1]!.match, { mode: 'tuntas' }));
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('siang.webm');
  const night = () => page.evaluate(() => window.__ears.played.filter(({ name }) => name === 'lamps.wav' || name === 'malam.webm').map(({ name }) => name));
  for (let i = dark; ; i++) {
    const { events, match } = batches[i]!;
    await say(page, { t: 'events', events, match, clock: null, now: 0 });
    await settled(page, match.revision);
    if (events.some(({ type }) => type === 'turnStarted')) break;
    expect(await night()).toEqual([]);
  }
  await expect.poll(night).toEqual(['lamps.wav', 'malam.webm']);
});

test('music that did not arrive is asked for again', async ({ page, problems }) => {
  let refused = 0;
  await page.route(/siang.*\.webm$/, (route) => (refused++ ? route.continue() : route.abort()));
  await listen(page);
  await enter(page, playing);
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('siang.webm');
  expect(refused).toBeGreaterThan(1);
  expect(problems.splice(0)).toHaveLength(1); // the file that was refused
});

test('the music of the night ends with its match, even if there was no board by then', async ({ page }) => {
  await listen(page);
  await enter(page, snapshotOf(DARK));
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('malam.webm');
  // The next match begins at the moment when the graphics card is back and the board has to be built again.
  await page.evaluate(async (snapshot) => {
    const { renderer } = window.__juragan.stage;
    const card = renderer.getContext().getExtension('WEBGL_lose_context')!;
    renderer.domElement.addEventListener('webglcontextrestored', () => (window as unknown as { say(message: unknown): void }).say({ t: 'snapshot', snapshot }), { once: true });
    card.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 300));
    card.restoreContext();
  }, playing);
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('siang.webm');
});

test('AC-7.2 a match sounds like what happens in it', async ({ page }) => {
  test.setTimeout(120_000);
  const { batches, start } = record(8);
  await listen(page);
  await enter(page, snapshotOf(start));
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('siang.webm');
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => name.includes('.wav')).length)).toBeGreaterThan(20);
  await hurry(page, 4);
  const expected = new Set<string>();
  const missing: string[] = [];
  const seen = new Set<GameEvent['type']>();
  for (const { events, match } of batches) {
    const me = meIn(match);
    const wanted = new Set(events.flatMap((event) => soundOf(event, me) ?? []));
    const news = events.some(({ type }) => !seen.has(type));
    events.forEach(({ type }) => seen.add(type));
    if (!news) {
      await show(page, snapshotOf(match)); // straight to the next thing that has not been heard yet
      continue;
    }
    await settled(page, match.revision - 1);
    await played(page);
    await say(page, { t: 'events', events, match, clock: null, now: 0 });
    await settled(page, match.revision);
    const heard = new Set(await played(page));
    for (const name of wanted) {
      expected.add(name);
      if (!heard.has(`${name}.wav`)) missing.push(`${name} at revision ${match.revision}`);
    }
  }
  expect(missing).toEqual([]);
  expect(expected.size).toBeGreaterThan(12);
});

test('AC-7.3 all, music, effects and mute work at once, and are still set after a reload', async ({ page }) => {
  await match(page);
  const silent = async () => expect(await loudest(page)).toBeLessThan(SILENT);
  const sounds = async () => expect(await loudest(page)).toBeGreaterThan(0.01);
  /** The sliders glide for a tenth of a second. */
  const now = () => page.waitForTimeout(250);
  await page.keyboard.press('Escape');
  await button(page, 'Pengaturan').click();
  await sounds();

  await slide(page, 'master', 0);
  await now();
  await silent();
  await slide(page, 'master', 1);
  await now();
  await sounds();
  await slide(page, 'music', 0);
  await page.waitForTimeout(700); // the coin that lets somebody hear the slider
  await silent();
  await slide(page, 'effects', 0.5);
  expect(await loudest(page)).toBeGreaterThan(0.01); // the coin again, without music
  await page.waitForTimeout(400);
  await slide(page, 'effects', 0);
  await page.waitForTimeout(150);
  await silent();
  await slide(page, 'effects', 0.6);
  await slide(page, 'music', 0.7);
  await now();
  await sounds();

  const mute = page.getByRole('checkbox', { name: 'Matikan semua suara' });
  await mute.check();
  await now();
  await silent();
  await enter(page, playing);
  await tap(page);
  await expect.poll(() => music(page), { timeout: 20_000 }).toContain('siang.webm');
  await silent();
  await page.keyboard.press('Escape');
  await button(page, 'Pengaturan').click();
  await expect(mute).toBeChecked();
  for (const [name, value] of [['master', '1'], ['music', '0.7'], ['effects', '0.6']]) await expect(page.locator(`#${name}`)).toHaveValue(value!);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('u'); // the key does the same, without opening anything
  await now();
  await sounds();
  await page.keyboard.press('u');
  await now();
  await silent();
});

/** How long it takes until nothing is heard any more, in milliseconds. */
const untilSilent = (page: Page, how: 'hidden' | 'paused', paused: unknown) =>
  page.evaluate(
    async ([how, paused, limit]) => {
      const start = performance.now();
      if (how === 'hidden') {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      } else (window as unknown as { say(message: unknown): void }).say({ t: 'snapshot', snapshot: paused });
      let heard = start;
      while (performance.now() - start < 1500) {
        if (window.__ears.level() >= limit) heard = performance.now();
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      return heard - start;
    },
    [how, paused, SILENT] as const,
  );

for (const how of ['hidden', 'paused'] as const)
  test(`AC-7.5 it is silent within half a second when the ${how === 'hidden' ? 'tab is hidden' : 'match is paused'}, and goes on afterwards`, async ({ page }) => {
    await match(page);
    await played(page);
    const state = () => page.evaluate(() => window.__ears.contexts[0]!.context.state);
    const time = await untilSilent(page, how, snapshotOf(DAY, { phase: 'paused' }));
    test.info().annotations.push({ type: 'silent after', description: `${Math.round(time)} ms` });
    console.log(`${how}: silent after ${Math.round(time)} ms`);
    expect(time).toBeLessThan(500);
    await expect.poll(state).toBe('suspended'); // and it costs nothing
    if (how === 'paused') await show(page, playing);
    else
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        document.dispatchEvent(new Event('visibilitychange'));
      });
    await expect.poll(state).toBe('running');
    await expect.poll(() => loudest(page)).toBeGreaterThan(0.01);
    expect(await played(page)).toEqual([]); // the same piece goes on where it was
  });
