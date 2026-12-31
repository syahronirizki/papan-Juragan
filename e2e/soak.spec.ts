// The leak tests of phase 09. They take half an hour, so they only run when asked for:
//   SOAK=30 npx playwright test e2e/soak.spec.ts        (minutes; writes docs/perf)
// SOAK_MODE=klasik plays another mode than Tuntas, for houses, hotels and a long list of payments.
// Against the live site add E2E_BASE_URL, because `npm run dev` starts anew with every edit.
import { chooseMove, waitingFor, type PublicState } from '@juragan/engine';
import type { CDPSession, Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import './debug';
import { expect, test } from './fixtures';
import { create, hurry, press, ready } from './play';

const MINUTES = Number(process.env.SOAK ?? 0);
const MATCHES = Number(process.env.SOAK_MATCHES ?? 10);
test.skip(!MINUTES, 'only with SOAK=<minutes>');
test.describe.configure({ mode: 'parallel', timeout: (MINUTES + 30) * 60_000 });
test.use({ viewport: { width: 1280, height: 720 } });

interface Sample {
  minute: number;
  match: number;
  round: number;
  heapMB: number;
  /** Raw buffers, which live beside the heap: geometry, sound, the physics engine. */
  buffersMB: number;
  geometries: number;
  textures: number;
  programs: number;
  nodes: number;
  listeners: number;
}

const median = (values: number[]): number => values.toSorted((a, b) => a - b)[values.length >> 1]!;
const save = async (name: string, samples: Sample[]) => {
  await mkdir('docs/perf', { recursive: true });
  await writeFile(`docs/perf/${name}.json`, `[\n${samples.map((sample) => `  ${JSON.stringify(sample)}`).join(',\n')}\n]\n`);
};

/** What is left after the browser has thrown away everything it can. */
async function weigh(page: Page, session: CDPSession): Promise<Omit<Sample, 'minute' | 'match' | 'round'>> {
  await session.send('HeapProfiler.collectGarbage');
  await session.send('HeapProfiler.collectGarbage'); // what only a finalizer held goes the second time
  const { usedSize, backingStorageSize } = await session.send('Runtime.getHeapUsage');
  const mega = (bytes: number) => Math.round((bytes / 1024 / 1024) * 100) / 100;
  const { nodes, jsEventListeners } = await session.send('Memory.getDOMCounters');
  const { geometries, textures, programs } = await page.evaluate(() => window.__juragan.metrics());
  return { heapMB: mega(usedSize), buffersMB: mega(backingStorageSize), geometries, textures, programs, nodes, listeners: jsEventListeners };
}

const look = (page: Page): Promise<{ state: PublicState | null; me: number; isShown: boolean }> =>
  page.evaluate(() => {
    const { room, shown } = window.__juragan;
    const mine = room.value?.seats.find(({ name }) => name === localStorage.getItem('name'));
    const state = shown.value;
    return { state, me: state?.players.findIndex(({ id }) => id === mine?.id) ?? -1, isShown: state !== null && state.revision === room.value?.match?.revision };
  });

/** Plays the own seat as a bot would, through the page, until the match is over or `enough` says so. */
async function play(page: Page, thinking: number, enough: (state: PublicState | null) => Promise<boolean>): Promise<void> {
  for (;;) {
    const { state, me, isShown } = await look(page);
    if (await enough(state)) return;
    if (state && isShown && state.step.type === 'over') return;
    if (state && isShown && waitingFor(state).includes(me)) {
      await page.waitForTimeout(thinking);
      // The clock may have decided in the meantime. Then the button is gone, and the next look finds out why.
      await press(page, chooseMove(state, me, 'bold', (limit) => Math.floor(Math.random() * limit))).catch(() => undefined);
    }
    await page.waitForTimeout(200);
  }
}

async function begin(page: Page, mode: string, bots: number): Promise<void> {
  page.setDefaultTimeout(15_000);
  await page.goto('/?debug&quality=tinggi');
  await page.getByLabel('Nama panggilan').fill('Ani');
  await ready(page);
  await create(page, bots);
  await page.locator(`label:has([name=mode][value=${mode}])`).click();
}
const start = async (page: Page) => {
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await page.waitForFunction(() => window.__juragan.shown.value && window.__juragan.shown.value.step.type !== 'over');
};
/**
 * Draws everything on the table once, also what is hidden. Otherwise the first mall that somebody builds in a late match
 * looks like something left behind. All in one go, so that the game does not notice.
 */
const drawAll = (page: Page) =>
  page.evaluate(() => {
    const { scene, renderer, camera } = window.__juragan.stage;
    const undo: (() => void)[] = [];
    scene.traverse((object) => {
      const { visible, frustumCulled } = object;
      undo.push(() => Object.assign(object, { visible, frustumCulled }));
      Object.assign(object, { visible: true, frustumCulled: false });
      if ('count' in object && object.count === 0) {
        object.count = 1;
        undo.push(() => (object.count = 0));
      }
    });
    renderer.render(scene, camera);
    for (const back of undo) back();
  });
const again = async (page: Page) => {
  await page.getByRole('button', { name: 'Main lagi' }).click();
  await page.getByTestId('lobby').waitFor();
};

test(`AC-2.10 AC-11.5 ${MINUTES} minutes with four players at normal speed leave nothing behind`, async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  await begin(page, process.env.SOAK_MODE ?? 'tuntas', 3);
  await start(page);
  await drawAll(page);
  const began = Date.now();
  const samples: Sample[] = [];
  let match = 1;
  const enough = async (state: PublicState | null) => {
    const minute = (Date.now() - began) / 60_000;
    if (minute >= samples.length + 1) {
      samples.push({ minute: samples.length + 1, match, round: state?.round ?? 0, ...(await weigh(page, session)) });
      console.log(JSON.stringify(samples.at(-1)));
      await save('soak', samples);
    }
    return minute >= MINUTES;
  };
  for (;;) {
    await play(page, 700, enough);
    if (samples.length >= MINUTES) break;
    await again(page);
    match++;
    await start(page);
  }
  const [first, last] = [samples.slice(0, 5), samples.slice(-5)];
  const growth = median(last.map(({ heapMB }) => heapMB)) / median(first.map(({ heapMB }) => heapMB)) - 1;
  console.log(`${match} matches, heap ${(growth * 100).toFixed(1)}%`);
  expect(growth).toBeLessThan(0.1);
  for (const what of ['geometries', 'textures', 'programs'] as const) {
    const [early, late] = [samples.slice(0, 10), last].map((part) => Math.max(...part.map((sample) => sample[what])));
    expect(late, what).toBeLessThanOrEqual(early!);
  }
});

test(`AC-2.10 ${MATCHES} matches in a row in one tab leave nothing behind`, async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  await begin(page, 'cepat', 1);
  const began = Date.now();
  const samples: Sample[] = [];
  for (let match = 1; match <= MATCHES; match++) {
    await hurry(page, 10);
    await start(page);
    if (match === 1) await drawAll(page);
    await play(page, 0, async () => false);
    await again(page);
    await page.waitForTimeout(1500); // the music changes, and the board clears itself
    samples.push({ minute: Math.round((Date.now() - began) / 6000) / 10, match, round: 0, ...(await weigh(page, session)) });
    console.log(JSON.stringify(samples.at(-1)));
    await save('matches', samples);
  }
  // The first match loads and builds what all the others use again.
  const [, second, ...others] = samples;
  const last = others.at(-1)!;
  expect(last.heapMB / second!.heapMB - 1).toBeLessThan(0.1);
  for (const what of ['geometries', 'textures', 'programs'] as const) expect(last[what], what).toBeLessThanOrEqual(second![what]);
});
