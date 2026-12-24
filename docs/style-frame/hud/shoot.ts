// Photographs the real board in the middle of a match, as the backdrop for the interface sketches.
// It fills in the join form of phase 05, so it needs the page as of commit aa3a937. Newer photographs come from tools/screenshots.ts.
// Run beside `npm run dev`: node docs/style-frame/hud/shoot.ts [address]
import { chromium } from '@playwright/test';
import { chooseMove, createMatch, publicView, reduce, waitingFor, type MatchState } from '@juragan/engine';
import { seeded } from '../../../packages/engine/test/helpers.ts';

const address = process.argv[2] ?? 'http://localhost:8788';
const out = new URL('.', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const PIECES = ['becak', 'pinisi', 'ayam', 'kancil'];

/** Plays with bots until s0 stands on a city that is for sale, with something built around. */
function moment(): MatchState {
  for (let seed = 1; ; seed++) {
    const random = seeded(seed);
    let state = createMatch({ mode: 'cepat', players: ['s0', 's1', 's2', 's3'] }, random);
    while (state.step.type !== 'over') {
      const me = state.players.findIndex(({ id }) => id === 's0');
      const built = state.tiles.filter(({ level }) => level > 0).length;
      if (state.step.type === 'buy' && state.turn === me && state.round >= 5 && built >= 3 && state.step.tile > 0 && state.step.tile < 9 && state.players[me]!.cash > 300) return state;
      const seat = waitingFor(state)[0]!;
      const result = reduce(state, { ...chooseMove(publicView(state), seat, 'bold', random), seat }, random);
      if (!result.ok) throw new Error('illegal');
      state = result.state;
    }
  }
}
const match = publicView(moment());
const me = match.players.findIndex(({ id }) => id === 's0');
console.log(JSON.stringify({ step: match.step, round: match.round, cap: match.cap, me, players: match.players.map(({ id, cash, position }) => [id, cash, position]), owners: match.tiles.flatMap(({ owner, level }, tile) => (owner === null ? [] : [`${tile}:${match.players[owner]!.id}:${level}`])).join(' '), mine: match.tiles.flatMap(({ owner, level }, tile) => (owner === me ? [[tile, level]] : [])) }));

const browser = await chromium.launch({ args: ['--use-angle=d3d11'] });
async function board(width: number, height: number, pixels: number) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: pixels });
  await page.addInitScript(() => {
    class Socket extends EventTarget {
      static OPEN = 1;
      readyState = 0;
      constructor() {
        super();
        Object.assign(window, { say: (message: unknown) => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })) });
        setTimeout(() => {
          this.readyState = 1;
          this.dispatchEvent(new Event('open'));
        });
      }
      send() {}
      close() {}
    }
    Object.assign(window, { WebSocket: Socket });
  });
  await page.goto(`${address}/?debug&quality=tinggi`);
  await page.locator('canvas.ready').waitFor({ timeout: 60_000 });
  await page.getByLabel('Nama panggilan').fill('Roni');
  await page.getByLabel('Kode ruangan').fill('ABCDE');
  await page.getByRole('button', { name: 'Masuk' }).click();
  const seats = PIECES.map((piece, i) => ({ id: `s${i}`, name: 'Roni', piece, bot: i > 0, ready: true, connected: true, standIn: false }));
  await page.evaluate((message) => (window as any).say(message), {
    t: 'welcome', seat: 's0', token: '0'.repeat(32),
    snapshot: { phase: 'playing', mode: 'cepat', host: 's0', seats, match, highlights: null, pausesLeft: 2, clock: null, now: 0 },
  });
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    for (const element of document.querySelectorAll<HTMLElement>('main, .debug')) element.style.display = 'none';
    const canvas = document.querySelector('canvas')!;
    Object.assign(canvas.style, { width: '100%', height: '100%' });
  });
  return page;
}
const settle = (page: Awaited<ReturnType<typeof board>>) => page.waitForTimeout(700);

// `aside` moves the point the camera looks at, so that the token ends up where no panel is.
const VIEWS = [
  { name: 'portrait', width: 360, height: 800, pixels: 2, distance: 7.6, polar: 0.7, right: -0.45, down: 0 },
  { name: 'landscape', width: 800, height: 360, pixels: 2, distance: 6, polar: 0.72, right: 0.55, down: -0.35 },
  { name: 'desktop', width: 1440, height: 900, pixels: 1, distance: 9, polar: 0.74, right: 1.3, down: -1.5 },
];
await Promise.all(VIEWS.map(async ({ name, width, height, pixels, distance, polar, right, down }) => {
  const page = await board(width, height, pixels);
  await page.evaluate(({ me, distance, polar, right, down }) => {
    const { stage, table } = (window as any).__juragan;
    const { x, z } = table.world.group.getObjectByName(`token-${me}`).position;
    stage.rig.go({ x: x * 0.8 + right, y: 0.1, z: z * 0.8 + down, distance, polar, azimuth: 0 }, 0);
  }, { me, distance, polar, right, down });
  await settle(page);
  await page.screenshot({ path: `${out}board-${name}.png` });
  if (name === 'landscape') {
    // Every token alone, on enamel.
    for (const [seat, piece] of match.players.map(({ id }, seat) => [seat, PIECES[Number(id[1])]!] as const)) {
      await page.evaluate((seat) => {
        const { stage, table } = (window as any).__juragan;
        const token = table.world.group.getObjectByName(`token-${seat}`);
        table.world.group.children.forEach((child: any) => { if (child.isMesh || /^(token|die)-/.test(child.name) || child.isGroup) child.visible = child === token; });
        stage.scene.fog = null;
        token.children[0].visible = false;
        token.children[1].rotation.y = 0.75 - token.rotation.y;
        table.world.setTime(0);
        stage.scene.background.set('#ffffff');
        for (const child of table.world.group.children) if (child.geometry?.type === 'RingGeometry') child.material.visible = false;
        token.position.set(0, 0, 0);
        stage.rig.go({ x: 0, y: 0.2, z: 0, distance: 1.75, polar: 1.1, azimuth: 0 }, 0);
      }, seat);
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${out}token-${piece}.png`, clip: { x: 300, y: 70, width: 200, height: 200 } });
    }
  }
  await page.close();
}));
await browser.close();
