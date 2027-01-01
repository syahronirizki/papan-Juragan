// After a throw the total of the dice jumps out of the dish in a puff of smoke.
import { publicView, type GameEvent, type PublicState } from '@juragan/engine';
import type { Page } from '@playwright/test';
import type { Sprite } from 'three';
import './debug';
import { enter, meIn, moment, record, say, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { hurry, settled, still } from './play';

const start = publicView(moment((state, me) => state.step.type === 'roll' && state.turn === me && state.round === 2));
const me = meIn(start);
let revision = start.revision;

/** Every number and word that is painted for the scene, in order. */
const listen = (page: Page) =>
  page.addInitScript(() => {
    const painted: string[] = Object.assign(window, { painted: [] as string[] }).painted;
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      painted.push(text);
      fillText.call(this, text, ...rest);
    };
  });
const painted = (page: Page) => page.evaluate(() => (window as unknown as { painted: string[] }).painted.splice(0));

const roll = (page: Page, dice: [number, number], seat = me) => {
  const match: PublicState = { ...start, turn: seat, revision: ++revision };
  return say(page, { t: 'events', events: [{ type: 'diceRolled', seat, dice }], match, clock: null, now: 0 });
};

/** Whether the number and the smoke can be seen now. */
const seen = (page: Page) =>
  page.evaluate(() => {
    const { group } = window.__juragan.table.world!;
    return { total: group.getObjectByName('total')!.visible, smoke: group.getObjectByName('smoke')!.visible };
  });

test('the total equals the dice in every roll of a match', async ({ page }) => {
  test.setTimeout(180_000);
  await listen(page);
  const { start, batches } = record(3);
  await enter(page, snapshotOf(start));
  await hurry(page, 40);
  await painted(page);
  const found = await page.evaluate(async (batches) => {
    const { say, painted } = window as unknown as { say(message: unknown): void; painted: string[] };
    const { shown } = window.__juragan;
    const found: string[][] = [];
    for (const { events, match } of batches) {
      say({ t: 'events', events, match, clock: null, now: 0 });
      while (shown.value!.revision !== match.revision) await new Promise((resolve) => setTimeout(resolve, 2));
      found.push(painted.splice(0).filter((text) => /^(\d+|Dobel!)$/.test(text))); // the signs above the tokens are painted as well
    }
    return found;
  }, batches);
  const rolls = (events: GameEvent[]) => events.flatMap((event) => (event.type === 'diceRolled' ? [String(event.dice[0] + event.dice[1]), ...(event.dice[0] === event.dice[1] ? ['Dobel!'] : [])] : []));
  expect(found).toEqual(batches.map(({ events }) => rolls(events)));
  expect(found.flat().length).toBeGreaterThan(40); // there was something to compare
  expect(found.flat()).toContain('Dobel!');
});

test('the word for doubles is in the language of the page', async ({ page }) => {
  await listen(page);
  await page.addInitScript(() => localStorage.setItem('settings', JSON.stringify({ language: 'en' })));
  await enter(page, snapshotOf(start));
  await painted(page);
  await roll(page, [4, 4]);
  await settled(page, revision);
  expect(await painted(page)).toEqual(['8', 'Doubles!']);
});

test('the number stays long enough to be read, half as long on the fast board, and then number and smoke are gone', async ({ page }) => {
  await enter(page, snapshotOf(start));
  /** Seconds that the number was there. */
  const shownFor = () =>
    page.evaluate(async () => {
      const { group } = window.__juragan.table.world!;
      const [total, smoke] = [group.getObjectByName('total')!, group.getObjectByName('smoke')!];
      const until = async (there: boolean) => {
        while (total.visible !== there) await new Promise(requestAnimationFrame);
        return performance.now();
      };
      const from = await until(true);
      const smoked = smoke.visible;
      return { seconds: ((await until(false)) - from) / 1000, smoked, left: smoke.visible };
    });
  for (const [speed, least, most] of [[1, 0.7, 1], [2, 0.3, 0.55]] as const) {
    if (speed > 1) await hurry(page, speed);
    const watched = shownFor();
    await roll(page, [2, 3]);
    const { seconds, ...rest } = await watched;
    expect(rest).toEqual({ smoked: true, left: false });
    expect(seconds, `at speed ${speed}`).toBeGreaterThan(least);
    expect(seconds, `at speed ${speed}`).toBeLessThan(most);
    await settled(page, revision);
  }
  // Nothing piles up from one roll to the next.
  const memory = () => page.evaluate(() => (({ geometries, textures }) => ({ geometries, textures }))(window.__juragan.stage.metrics));
  const before = await memory();
  await hurry(page, 20);
  for (let i = 0; i < 6; i++) {
    await roll(page, [1 + i, 6 - i] as [number, number]);
    await settled(page, revision);
  }
  expect(await memory()).toEqual(before);
});

test('with less motion the number is simply there, without smoke', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await enter(page, snapshotOf(start));
  const sizes = page.evaluate(async () => {
    const { group } = window.__juragan.table.world!;
    const [total, smoke] = [group.getObjectByName('total') as Sprite, group.getObjectByName('smoke')!];
    while (!total.visible) await new Promise(requestAnimationFrame);
    const sizes = new Set<string>();
    for (; total.visible; await new Promise(requestAnimationFrame)) sizes.add(`${total.scale.y.toFixed(4)} ${total.center.y.toFixed(3)} ${smoke.visible}`);
    return [...sizes];
  });
  await roll(page, [5, 5]);
  expect(await sizes).toEqual([expect.stringMatching(/false$/)]);
});

test('the token of somebody else sets off while the total is still there; your own waits until it is gone', async ({ page }) => {
  await enter(page, snapshotOf(start));
  for (const seat of [(me + 1) % 4, me]) {
    const from = start.players[seat]!.position;
    const to = (from + 5) % start.tiles.length;
    await show(page, snapshotOf({ ...start, turn: seat, revision: ++revision }));
    await still(page);
    /** Seconds that the total could be seen, and after how many of them the token moved. */
    const watched = page.evaluate(async (seat) => {
      const { group } = window.__juragan.table.world!;
      const [total, token] = [group.getObjectByName('total')!, group.getObjectByName(`token-${seat}`)!];
      const [x, z] = [token.position.x, token.position.z];
      while (!total.visible) await new Promise(requestAnimationFrame);
      const start = performance.now();
      const since = () => (performance.now() - start) / 1000;
      let [moved, gone] = [0, 0];
      while (!moved || !gone) {
        await new Promise(requestAnimationFrame);
        if (!moved && Math.hypot(token.position.x - x, token.position.z - z) > 0.02) moved = since();
        if (!gone && !total.visible) gone = since();
      }
      return { moved, gone };
    }, seat);
    const players = start.players.map((player, i) => (i === seat ? { ...player, position: to } : player));
    const events: GameEvent[] = [{ type: 'diceRolled', seat, dice: [2, 3] }, { type: 'tokenMoved', seat, from, to, steps: 5, by: 'dice' }];
    await say(page, { t: 'events', events, match: { ...start, turn: seat, players, revision: ++revision }, clock: null, now: 0 });
    const { moved, gone } = await watched;
    expect(gone, 'the total stays as long as before').toBeGreaterThan(0.7);
    if (seat === me) expect(moved).toBeGreaterThan(gone);
    else {
      expect(moved).toBeLessThan(gone - 0.1);
      expect(moved, 'but not at once').toBeGreaterThan(0.3);
    }
    await settled(page, revision);
  }
});

test('a throw that is cut short leaves nothing behind', async ({ page }) => {
  await enter(page, snapshotOf(start));
  await hurry(page, 0.3);
  await roll(page, [6, 6]);
  await expect.poll(() => seen(page), { timeout: 20_000 }).toEqual({ total: true, smoke: true });
  await show(page, snapshotOf({ ...start, revision: ++revision }));
  await expect.poll(() => seen(page), { timeout: 2000 }).toEqual({ total: false, smoke: false });
});

for (const [width, height] of [[360, 640], [640, 360], [360, 800], [800, 360], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]] as const)
  test(`the total can be read at ${width}×${height}, whoever rolls`, async ({ newPlayer }) => {
    test.setTimeout(60_000);
    const page = await newPlayer({ viewport: { width, height }, hasTouch: width < 1100, isMobile: width < 1100 });
    await enter(page, snapshotOf(start));
    for (const seat of [me, (me + 1) % 4]) {
      // As in a match: their turn starts, the camera goes there, and then they roll.
      const match: PublicState = { ...start, turn: seat, revision: ++revision };
      await say(page, { t: 'events', events: [{ type: 'turnStarted', seat, round: start.round }], match, clock: null, now: 0 });
      await settled(page, revision);
      await still(page);
      const watched = page.evaluate(async () => {
        const { stage, table } = window.__juragan;
        const total = table.world!.group.getObjectByName('total') as Sprite;
        const { clientWidth, clientHeight } = stage.renderer.domElement;
        const moments: { tall: number; off: string[]; spot: [number, number] }[] = [];
        // Slowly, so that a busy computer does not miss it.
        Object.defineProperty(table.match!.motion, 'speed', { configurable: true, get: () => (total.visible ? 0.4 : 1), set: () => {} });
        while (!total.visible) await new Promise(requestAnimationFrame);
        while (total.visible) {
          const point = total.position.clone().project(stage.camera);
          const tall = (total.scale.y * stage.camera.projectionMatrix.elements[5]! * clientHeight) / 2;
          const wide = (tall * total.scale.x) / total.scale.y;
          const [x, y] = [((point.x + 1) / 2) * clientWidth, ((1 - point.y) / 2) * clientHeight + (total.center.y - 0.5) * tall];
          // What is painted of it: two digits, and a word that is as wide.
          const corners = [-0.27, 0, 0.27].flatMap((across) => [-0.43, 0, 0.43].map((up) => [x + across * wide, y + up * tall]));
          moments.push({ tall, spot: [((point.x + 1) / 2) * clientWidth, ((1 - point.y) / 2) * clientHeight], off: corners.filter(([x, y]) => document.elementFromPoint(x!, y!)?.tagName !== 'CANVAS').map((at) => at.map(Math.round).join()) });
          await new Promise(requestAnimationFrame);
        }
        // From the jump until it shrinks away, also while the camera leaves with the token.
        const tall = Math.max(...moments.map(({ tall }) => tall));
        const whole = moments.filter((moment) => moment.tall > tall * 0.85);
        // It does not tremble either: in every picture it is on the same spot.
        const spread = [0, 1].map((axis) => Math.max(...moments.map(({ spot }) => spot[axis]!)) - Math.min(...moments.map(({ spot }) => spot[axis]!)));
        return { tall, moments: whole.length, spread: Math.max(...spread), off: [...new Set(whole.flatMap(({ off }) => off))] };
      });
      const from = start.players[seat]!.position;
      const to = (from + 12) % start.tiles.length;
      const players = start.players.map((player, i) => (i === seat ? { ...player, position: to } : player));
      const events: GameEvent[] = [{ type: 'diceRolled', seat, dice: [6, 6] }, { type: 'tokenMoved', seat, from, to, steps: 12, by: 'dice' }];
      await say(page, { t: 'events', events, match: { ...start, turn: seat, players, revision: ++revision }, clock: null, now: 0 });
      const found = await watched;
      expect(found.moments).toBeGreaterThan(3);
      expect(found.spread, `pixels it moves, seat ${seat}`).toBeLessThan(1);
      expect(found.tall, `seat ${seat}`).toBeGreaterThan(80);
      expect(found.off, `seat ${seat}`).toEqual([]);
      await settled(page, revision);
    }
  });
