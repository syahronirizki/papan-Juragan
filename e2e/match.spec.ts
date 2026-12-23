// Whole matches through the page itself: real server, real buttons, and the real scene compared with what the server says.
import { chooseMove, createMatch, legalActions, playOut, publicView, type GameEvent, type Move, type PublicState } from '@juragan/engine';
import { PIECES, type ServerMessage } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import { Color, type InstancedMesh, type Material, type Object3D } from 'three';
import { PLAYER_COLORS } from '../apps/web/src/colors';
import { tileAt } from '../apps/web/src/scene/layout';
import { seeded } from '../packages/engine/test/helpers';
import './debug';
import { expect, test } from './fixtures';

test.use({ viewport: { width: 1000, height: 560 } });

const COLORS = PLAYER_COLORS.map((color) => new Color(color).toArray());

/** Opens the game and waits for the board. `speed` is how fast the board plays what happened. */
async function open(page: Page, name: string, speed = 1): Promise<void> {
  await page.goto('/?debug&quality=rendah');
  await page.getByLabel('Nama panggilan').fill(name);
  await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
  if (speed > 1) await page.evaluate((fast) => void Object.defineProperty(window.__juragan.table.match!.motion, 'speed', { get: () => fast, set: () => {} }), speed);
}

async function create(page: Page, bots = 0): Promise<string> {
  await page.getByRole('button', { name: 'Buat ruangan' }).click();
  for (let i = 0; i < bots; i++) {
    await page.getByRole('button', { name: 'Tambah bot' }).click();
    await expect(page.getByRole('listitem')).toHaveCount(i + 2);
  }
  return page.getByTestId('room-code').innerText();
}

/** Two people in one match that has started. */
async function pair(ani: Page, budi: Page, speed = 1): Promise<void> {
  await Promise.all([open(ani, 'Ani', speed), open(budi, 'Budi', speed)]);
  const room = await create(ani);
  await budi.getByLabel('Kode ruangan').fill(room);
  await budi.getByRole('button', { name: 'Masuk' }).click();
  await budi.getByRole('button', { name: 'Siap' }).click();
  await expect(ani.getByText('Budi ✓')).toBeVisible();
  await ani.getByRole('button', { name: 'Mulai main' }).click();
}

/** What the page knows, once the board has shown everything up to this revision. */
async function settled(page: Page, revision = 0): Promise<{ state: PublicState; me: number }> {
  await page.waitForFunction(
    (least) => {
      const { room, shown } = window.__juragan;
      return shown.value && shown.value.revision >= least && shown.value.revision === room.value!.match!.revision;
    },
    revision,
    { timeout: 30_000, polling: 'raf' },
  );
  return page.evaluate(() => {
    const { room, shown } = window.__juragan;
    const mine = room.value!.seats.find(({ name }) => name === localStorage.getItem('name'))!;
    return { state: shown.value!, me: shown.value!.players.findIndex(({ id }) => id === mine.id) };
  });
}

/** Reads the picture itself: where the tokens stand, and which flags and buildings are drawn where. */
async function board(page: Page) {
  const seen = await page.evaluate(() => {
    const { world, match } = window.__juragan.table;
    const tokens: (number[] | null)[] = [];
    const copies: Record<string, { x: number; z: number; size: number; tint: number[] }[]> = {};
    world!.group.traverse((object: Object3D) => {
      const seat = /^token-(\d)$/.exec(object.name)?.[1];
      if (seat) tokens[Number(seat)] = object.visible ? [object.position.x, object.position.z] : null;
      const mesh = object as InstancedMesh;
      if (!mesh.isInstancedMesh || !['flag', 'plate', 'warung', 'ruko', 'pasar', 'mal'].includes(mesh.name)) return;
      const tint = mesh.geometry.getAttribute('tint');
      copies[mesh.name] = Array.from({ length: mesh.visible ? mesh.count : 0 }, (_, i) => {
        const m = mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16);
        return { x: m[12]!, z: m[14]!, size: Math.hypot(m[4]!, m[5]!, m[6]!), tint: [tint.getX(i), tint.getY(i), tint.getZ(i)] };
      });
    });
    return { tokens, copies, corrections: match!.corrections };
  });
  const near = (a: number[], b: number[]) => a.every((value, i) => Math.abs(value - b[i]!) < 0.01);
  const owners: (number | null)[] = Array(36).fill(null);
  for (const { x, z, size, tint } of seen.copies.flag!) if (size > 0.99) owners[tileAt(x, z)!] = COLORS.findIndex((color) => near(color, tint));
  const levels: number[] = Array(36).fill(0);
  ['warung', 'ruko', 'pasar', 'mal'].forEach((name, i) => {
    for (const { x, z, size } of seen.copies[name]!) if (size > 0.99) levels[tileAt(x, z)!] = i + 1;
  });
  const grey = new Color('#8A8F9C').toArray();
  return {
    tokens: seen.tokens.map((at) => at && tileAt(at[0]!, at[1]!)),
    owners,
    levels,
    mortgaged: seen.copies.plate!.flatMap(({ tint }, tile) => (near(grey, tint) ? [tile] : [])),
    corrections: seen.corrections,
  };
}

/** The same description, made from the state. */
const expected = ({ players, tiles }: PublicState, corrections = 0) => ({
  tokens: players.map(({ position, out }) => (out === null ? position : null)),
  owners: tiles.map(({ owner }) => owner),
  levels: tiles.map(({ level }) => level),
  mortgaged: tiles.flatMap(({ mortgaged }, tile) => (mortgaged ? [tile] : [])),
  corrections,
});

/** Does a move the way a person would. */
async function press(page: Page, move: Move): Promise<void> {
  if ('tile' in move) await page.locator(`select[data-tiles=${move.type}]`).selectOption(String(move.tile));
  if (move.type === 'bid') await page.locator('#bid').fill(String(move.amount));
  if (move.type === 'offerTrade') {
    await page.locator('summary').click();
    await page.locator('#partner').selectOption(String(move.to));
    for (const side of ['give', 'get'] as const) {
      await page.locator(`#${side}-cash`).fill(String(move[side].cash));
      for (const tile of move[side].tiles) await page.locator(`[name=${side}-tiles][value="${tile}"]`).check();
      if (move[side].passes) await page.locator(`#${side}-passes`).fill(String(move[side].passes));
    }
  }
  await page.locator(`button[data-move=${move.type}]`).click();
}

test('AC-5.8 AC-3.1 two browsers play a full Cepat match, and the board always shows what the server says', async ({ newPlayer }) => {
  test.setTimeout(300_000);
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  await pair(ani, budi, 25);
  const pages: Page[] = [];
  let { state, me } = await settled(ani);
  pages[me] = ani;
  pages[1 - me] = budi;
  const done = new Set<string>();
  const seen = new Set<number>();
  let [moves, turns] = [0, 0];
  while (state.step.type !== 'over') {
    const seat = [0, 1].find((one) => legalActions(state, one).some(({ type }) => type !== 'cancelTrade'))!;
    let move = chooseMove(state, seat, seat === 0 ? 'bold' : 'careful', (limit) => Math.floor(Math.random() * limit));
    // Bots seldom trade, so make sure that it happens once in every match.
    const trading = legalActions(state, seat).find((option) => option.type === 'offerTrade');
    if (!done.has('offerTrade') && trading?.type === 'offerTrade' && trading.have.tiles.length > 0) {
      move = { type: 'offerTrade', to: 1 - seat, give: { cash: 0, tiles: [trading.have.tiles[0]!], passes: 0 }, get: { cash: 1, tiles: [], passes: 0 } };
    }
    if (state.step.type === 'trade' && !done.has('acceptTrade')) move = { type: 'acceptTrade' };
    await press(pages[seat]!, move);
    done.add(move.type);
    moves++;
    const before = state;
    const [first, second] = await Promise.all(pages.map((page) => settled(page, before.revision + 1)));
    state = first!.state;
    expect(second!.state).toEqual(state);
    seen.add(state.players[0]!.position);
    // Every page, after every turn and whatever it brought.
    if (state.turn !== before.turn || state.round !== before.round || state.step.type === 'over') {
      turns++;
      for (const page of pages) expect(await board(page), `turn ${turns}, revision ${state.revision}`).toEqual(expected(state));
    }
  }
  for (const page of pages) await expect(page.getByTestId('results')).toContainText('Juragannya');
  test.info().annotations.push({ type: 'played', description: `${turns} turns, ${moves} moves, ended by ${state.step.reason}, kinds: ${[...done].join(' ')}` });
  expect(seen.size).toBeGreaterThan(8); // tokens really went around
  expect([...done]).toEqual(expect.arrayContaining(['roll', 'buy', 'endTurn', 'offerTrade', 'acceptTrade']));
});

/** A match of four bots, as the server would have sent it. */
function record(seed: number) {
  const start = createMatch({ mode: 'cepat', players: ['s0', 's1', 's2', 's3'] }, seeded(seed));
  const batches: { events: GameEvent[]; match: PublicState }[] = [];
  playOut(start, ['bold', 'careful', 'bold', 'careful'], seeded(seed + 1), (state, events) => batches.push({ events, match: publicView(state) }));
  return { start: publicView(start), batches, kinds: new Set(batches.flatMap(({ events }) => events.map(({ type }) => type))) };
}

const SEATS = ['s0', 's1', 's2', 's3'].map((id, i) => ({ id, name: `Pemain ${i + 1}`, piece: PIECES[i]!, bot: i > 0, ready: true, connected: true, standIn: false }));

/** From here on the test is the server: `say` sends the page a message. */
async function serve(page: Page): Promise<void> {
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
}

const say = (page: Page, message: ServerMessage) => page.evaluate((message) => (window as unknown as { say(message: ServerMessage): void }).say(message), message);

const snapshotOf = (match: PublicState) => ({ phase: 'playing' as const, mode: 'cepat' as const, host: 's0', seats: SEATS, match, highlights: null, pausesLeft: 3, clock: null, now: 0 });

/** Joins as s0, in the middle of a match. */
async function enter(page: Page, match: PublicState): Promise<void> {
  await serve(page);
  await open(page, 'Pemain 1', 10);
  await page.getByLabel('Kode ruangan').fill('ABCDE');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await say(page, { t: 'welcome', seat: 's0', token: '0'.repeat(32), snapshot: snapshotOf(match) });
}

test('AC-5.8 every kind of event leaves the board as the server says, without a correction', async ({ page }) => {
  test.setTimeout(240_000);
  // Few matches that together have everything in them: bankruptcies, flights, trades, auctions, mortgages and so on.
  const pool = Array.from({ length: 150 }, (_, i) => record(i * 2 + 1));
  const missing = new Set(pool.flatMap(({ kinds }) => [...kinds]));
  const kinds = missing.size;
  const matches: typeof pool = [];
  while (missing.size > 0) {
    const gain = ({ kinds }: (typeof pool)[number]) => [...kinds].filter((kind) => missing.has(kind)).length;
    const best = pool.reduce((a, b) => (gain(b) > gain(a) ? b : a));
    for (const kind of best.kinds) missing.delete(kind);
    matches.push(best);
  }
  test.info().annotations.push({ type: 'played', description: `${kinds} kinds of events in ${matches.length} matches` });
  expect(kinds).toBeGreaterThanOrEqual(24);

  await serve(page);
  for (const { start, batches } of matches) {
    await open(page, 'Pemain 1', 40);
    await page.getByLabel('Kode ruangan').fill('ABCDE');
    await page.getByRole('button', { name: 'Masuk' }).click();
    const welcome: ServerMessage = {
      t: 'welcome',
      seat: 's0',
      token: '0'.repeat(32),
      snapshot: snapshotOf(start),
    };
    const wrong = await page.evaluate(
      async ({ welcome, batches }) => {
        const { say } = window as unknown as { say(message: ServerMessage): void };
        const { shown, table } = window.__juragan;
        const found: string[] = [];
        say(welcome);
        for (const { events, match } of batches) {
          const before = table.match!.corrections;
          say({ t: 'events', events, match, clock: null, now: 0 });
          while (shown.value!.revision !== match.revision) await new Promise((resolve) => setTimeout(resolve, 2));
          if (table.match!.corrections !== before) found.push(`${match.revision}: ${events.map((event) => JSON.stringify(event)).join(' ')}`);
        }
        return found;
      },
      { welcome, batches },
    );
    expect(wrong).toEqual([]);
    const { match } = batches.at(-1)!;
    expect(await board(page)).toEqual(expected(match));
    // And the count is worth something: a state that no event explains is noticed, and shown all the same.
    const moved = { ...match, revision: match.revision + 1, players: match.players.map((player) => ({ ...player, out: null, position: (player.position + 1) % 36 })) };
    await page.evaluate((match) => (window as unknown as { say(message: ServerMessage): void }).say({ t: 'events', events: [], match, clock: null, now: 0 }), moved);
    expect(await board(page)).toEqual(expected(moved, 4));
  }

  // AC-2.9 with tokens, flags, buildings and dice on the table.
  const counts = await page.evaluate(async () => {
    const { stage, table, open } = window.__juragan;
    const count = async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const { memory, programs } = stage.renderer.info;
      return { geometries: memory.geometries, textures: memory.textures, programs: programs!.length, assets: table.report().assets };
    };
    const all = [];
    for (let i = 0; i < 6; i++) {
      table.close();
      const closed = await count();
      await open();
      all.push({ closed, open: await count() });
    }
    return all;
  });
  expect(counts.at(-1)).toEqual(counts[0]);
  expect(counts[0]!.closed).toMatchObject({ assets: 0 });
  expect(counts[0]!.closed.geometries).toBeLessThanOrEqual(1);
});

test('AC-10.6 losing the network in the middle of a hop: the scene goes on, the move is sent again, the state is right', async ({ newPlayer }) => {
  test.setTimeout(120_000);
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  await pair(ani, budi);
  const start = await settled(ani);
  const [mine, other] = start.me === start.state.turn ? [ani, budi] : [budi, ani];

  await mine.locator('button[data-move=roll]').click();
  await mine.waitForFunction((seat) => window.__juragan.table.world!.group.getObjectByName(`token-${seat}`)!.position.y > 0.1, start.state.turn, { polling: 'raf', timeout: 15_000 });
  await mine.context().setOffline(true);
  await expect(mine.getByRole('status')).toContainText('Mencoba lagi');
  const frames = () => mine.evaluate(() => window.__juragan.stage.renderer.info.render.frame);
  const before = await frames();
  // The move goes on without a network, and so do the buttons after it.
  const next = mine.locator('[data-testid=controls] button.primary').or(mine.locator('button[data-move=skipFlight]')).first();
  await expect(next).toBeVisible({ timeout: 15_000 });
  expect(await frames()).toBeGreaterThan(before);
  const { state } = await settled(mine);
  await next.click();
  await mine.waitForTimeout(5000);
  expect((await settled(other)).state.revision).toBe(state.revision); // nothing arrived yet
  await mine.context().setOffline(false);

  await expect(mine.getByRole('status')).toBeHidden({ timeout: 20_000 }); // nothing to tell any more
  const theirs = await settled(other, state.revision + 1); // the click from before was not lost
  const ours = await settled(mine, state.revision + 1);
  expect(ours.state).toEqual(theirs.state);
  for (const page of [mine, other]) expect(await board(page)).toEqual(expected(ours.state));
});

test('AC-10.7 a tab hidden for 60 s comes back to the present, without playing what it missed', async ({ page }) => {
  test.setTimeout(200_000);
  await open(page, 'Ani');
  await create(page, 3);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  /** Presses the first button there is, or waits for someone else to do something. */
  const step = async () => {
    const { state, me } = await settled(page);
    if (legalActions(state, me).length > 0) await page.locator('[data-testid=controls] button[data-move]').first().click();
    return settled(page, state.revision + 1);
  };
  // Until all three bots are about to play, so that a lot happens in the meantime.
  for (let now = await settled(page); now.state.turn !== (now.me + 1) % 4; ) now = await step();
  const start = (await settled(page)).state.revision;
  // As a browser does it: no more frames, and an event that says so.
  await page.evaluate(() => {
    const { requestAnimationFrame: frame } = window;
    const held: FrameRequestCallback[] = [];
    const set = (hidden: boolean) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
      window.requestAnimationFrame = hidden ? (callback) => held.push(callback) : frame;
      document.dispatchEvent(new Event('visibilitychange'));
      if (!hidden) for (const callback of held.splice(0)) frame(callback);
    };
    set(true);
    Object.assign(window, { show: () => set(false) });
  });
  await page.waitForTimeout(60_000);
  const { state, corrections } = await page.evaluate(() => {
    (window as unknown as { show(): void }).show();
    const { shown, table } = window.__juragan;
    return { state: shown.value!, corrections: table.match!.corrections };
  });
  expect(state.revision).toBeGreaterThan(start + 6); // the others went on
  expect(corrections).toBe(0);
  expect(await page.evaluate(() => window.__juragan.room.value!.match!.revision)).toBeGreaterThanOrEqual(state.revision);
  expect((await board(page)).tokens).toEqual(expected(state).tokens); // at once, not after a while
  // And from here it plays along again.
  await step();
  expect(await board(page)).toMatchObject({ corrections: 0 });
});

test("everything on the board has the game's own material, also what only appears during a match", async ({ page }) => {
  await open(page, 'Ani');
  const plain = await page.evaluate(() => {
    const names: string[] = [];
    window.__juragan.table.world!.group.traverse((object) => {
      const { material, userData } = object as InstancedMesh;
      if (userData.kind && !(material as Material).type.match(/Standard|Physical/)) names.push(object.name);
    });
    return names;
  });
  expect(plain).toEqual([]);
});

test('on a phone the button to press is on the screen, below the board', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'Ani');
  await create(page, 3);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  const roll = page.locator('button[data-move=roll]');
  await roll.waitFor({ timeout: 45_000 });
  const [button, canvas] = [(await roll.boundingBox())!, (await page.locator('canvas').boundingBox())!];
  expect(button.y).toBeGreaterThan(canvas.y + canvas.height);
  expect(button.y + button.height).toBeLessThan(667);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375); // nothing sticks out
});

test('a tile that is clicked is marked, and its deed opens', async ({ page }) => {
  await open(page, 'Ani');
  await create(page, 1);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await settled(page);
  await page.waitForTimeout(1200); // until the camera stands still
  const click = async (tile: number) => {
    const [x, y] = await page.evaluate((index) => {
      const { stage, table } = window.__juragan;
      const e = table.world!.onTile(index, 0, 0.07, 0).elements;
      const point = stage.camera.position.clone().set(e[12]!, e[13]!, e[14]!).project(stage.camera);
      const { clientWidth, clientHeight } = stage.renderer.domElement;
      return [((point.x + 1) / 2) * clientWidth, ((1 - point.y) / 2) * clientHeight] as const;
    }, tile);
    await page.mouse.click(x, y);
  };
  const deed = page.getByTestId('deed');
  await click(1);
  await expect(deed.getByRole('heading')).toHaveText('Kupang');
  await expect(deed).toContainText('Rp60 jt');
  await click(3);
  await expect(deed.getByRole('heading')).toHaveText('Labuan Bajo');
  await deed.getByRole('button', { name: 'Tutup' }).click();
  await expect(deed).toBeHidden();
});

test('without the physics engine the dice still show the number of the server', async ({ page, problems }) => {
  await page.route(/dice\.worker/, (route) => route.abort());
  await open(page, 'Ani');
  await create(page, 1);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await page.locator('button[data-move=roll]').click({ timeout: 40_000 });
  await settled(page, (await page.evaluate(() => window.__juragan.shown.value!.revision)) + 1);
  const shown = await page.evaluate(() =>
    [0, 1].map((i) => {
      const die = window.__juragan.table.world!.group.getObjectByName(`die-${i}`)!;
      // Which side is up: opposite sides add up to seven. Same order as FACES in dice.ts.
      const e = die.matrixWorld.elements;
      return [e[1]!, e[5]!, e[9]!];
    }),
  );
  const { FACES } = await import('../apps/web/src/scene/dice');
  const top = shown.map((up) => 1 + FACES.findIndex((face) => Math.hypot(face.x - up[0]!, face.y - up[1]!, face.z - up[2]!) < 0.02));
  expect(top.join(' + ')).toBe(await page.getByTestId('dice').innerText());
  problems.length = 0; // the file that was kept away on purpose
});

test('a match survives a lost graphics card', async ({ page }) => {
  await open(page, 'Ani');
  await create(page, 1);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await settled(page);
  await page.evaluate(async () => {
    const { renderer } = window.__juragan.stage;
    renderer.forceContextLoss();
    await new Promise((resolve) => setTimeout(resolve, 300));
    renderer.forceContextRestore();
  });
  await page.waitForFunction(() => window.__juragan.table.match?.motion && document.querySelector('canvas.ready'), null, { timeout: 45_000 });
  const { state } = await settled(page);
  const now = await board(page);
  expect({ ...now, tokens: now.tokens.length }).toEqual({ ...expected(state), tokens: 2 });
});

test('a typed bid stays when somebody else bids', async ({ page }) => {
  // A moment in which s0 may bid, somebody else does, and s0 may bid again.
  const offer = (match: PublicState) => legalActions(match, match.players.findIndex(({ id }) => id === 's0')).find((option) => option.type === 'bid');
  const mayBid = (match: PublicState) => { const { min, max } = offer(match) ?? { min: 1, max: 0 }; return min <= max && max >= 333; };
  const { batches, i } = Array.from({ length: 50 }, (_, seed) => record(seed * 2 + 1).batches)
    .map((batches) => ({ batches, i: batches.findIndex(({ events }, i) => i > 0 && events[0]?.type === 'bidPlaced' && mayBid(batches[i - 1]!.match) && mayBid(batches[i]!.match)) }))
    .find(({ i }) => i > 0)!;
  const { events, match } = batches[i]!;
  await enter(page, batches[i - 1]!.match);
  const bid = page.locator('#bid');
  await bid.fill('333');
  await say(page, { t: 'events', events, match, clock: null, now: 0 });
  await settled(page, match.revision);
  await expect(bid).toHaveAttribute('min', String(offer(match)!.min));
  await expect(bid).toHaveValue('333');
  await expect(bid).toBeFocused();
});

test('coming back to a later moment does not show an old card or old dice', async ({ page }) => {
  const { batches } = record(1);
  const i = batches.findIndex(({ events }) => events[0]?.type === 'diceRolled' && events.some(({ type }) => type === 'cardDrawn') && !events.some(({ type }) => type === 'turnStarted'));
  await enter(page, batches[i - 1]!.match);
  const { events, match } = batches[i]!;
  await say(page, { t: 'events', events, match, clock: null, now: 0 });
  await settled(page, match.revision);
  await expect(page.getByTestId('card')).toBeVisible();
  await expect(page.getByTestId('dice')).toHaveText(/\d \+ \d/);
  const later = batches.slice(i).find(({ match }) => match.round > batches[i]!.match.round)!.match;
  await say(page, { t: 'snapshot', snapshot: snapshotOf(later) });
  await settled(page, later.revision);
  await expect(page.getByTestId('card')).toBeHidden();
  await expect(page.getByTestId('dice')).toHaveText('');
  expect(await page.evaluate(() => window.__juragan.table.world!.group.getObjectByName('die-0')!.visible)).toBe(false);
});
