// Whole matches through the page itself: real server, real buttons, and the real scene compared with what the server says.
import { chooseMove, legalActions, waitingFor, type PublicState } from '@juragan/engine';
import type { ServerMessage } from '@juragan/protocol';
import type { BrowserContextOptions, Page } from '@playwright/test';
import type { InstancedMesh, Material } from 'three';
import './debug';
import { ME, meIn, moment, record, say, serve, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { board, create, expected, offered, onScreen, open, pair, press, settled, still, type Hands } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

/** Joins as s0, in the middle of a match. */
async function enter(page: Page, match: PublicState): Promise<void> {
  await serve(page);
  await open(page, 'Roni', { speed: 10, path: '/r/ABCDE' });
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await say(page, { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot: snapshotOf(match) });
}

const DEVICES: Record<Hands, BrowserContextOptions> = {
  mouse: { viewport: { width: 1000, height: 560 } },
  keyboard: { viewport: { width: 1000, height: 560 } },
  touch: { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true },
};

for (const [mode, hands] of [['cepat', 'mouse'], ['cepat', 'keyboard'], ['cepat', 'touch'], ['normal', 'mouse']] as const)
test(`AC-5.8 AC-3.1 AC-11.1 AC-11.9 two browsers go from the menu to the results of a ${mode === 'cepat' ? 'Cepat' : 'Normal'} match by ${hands}, and the board always shows what the server says`, async ({ newPlayer }) => {
  test.setTimeout(300_000);
  const [ani, budi] = [await newPlayer(DEVICES[hands]), await newPlayer(DEVICES[hands])];
  await pair(ani, budi, { speed: 25, hands, mode });
  const pages: Page[] = [];
  let { state, me } = await settled(ani);
  expect(state.mode).toBe(mode);
  pages[me] = ani;
  pages[1 - me] = budi;
  const done = new Set<string>();
  const seen = new Set<number>();
  let [moves, turns] = [0, 0];
  while (state.step.type !== 'over') {
    const seat = [0, 1].find((one) => legalActions(state, one).some(({ type }) => type !== 'cancelTrade'))!;
    let move = chooseMove(state, seat, seat === 0 ? 'bold' : 'careful', (limit) => Math.floor(Math.random() * limit));
    // Bots seldom trade, so make sure that it happens once in every match.
    const trading = offered(state, seat, 'offerTrade');
    if (!done.has('offerTrade') && trading?.type === 'offerTrade' && trading.have.tiles.length > 0) {
      move = { type: 'offerTrade', to: 1 - seat, give: { cash: 0, tiles: [trading.have.tiles[0]!], passes: 0 }, get: { cash: 1, tiles: [], passes: 0 } };
    }
    if (state.step.type === 'trade' && !done.has('acceptTrade')) move = { type: 'acceptTrade' };
    await press(pages[seat]!, move, hands);
    done.add(move.type);
    moves++;
    const before = state;
    let [first, second] = await Promise.all(pages.map((page) => settled(page, before.revision + 1)));
    // On a slow line the time of an auction can run out after one page was read and before the other.
    while (first!.state.revision !== second!.state.revision) {
      const latest = Math.max(first!.state.revision, second!.state.revision);
      [first, second] = await Promise.all(pages.map((page) => settled(page, latest)));
    }
    state = first!.state;
    expect(second!.state).toEqual(state);
    for (const { position } of state.players) seen.add(position);
    // Every page, after every turn and whatever it brought.
    if (state.turn !== before.turn || state.round !== before.round || state.step.type === 'over') {
      turns++;
      for (const page of pages) expect(await board(page), `turn ${turns}, revision ${state.revision}`).toEqual(expected(state));
    }
  }
  for (const page of pages) await expect(page.getByTestId('results').getByRole('heading', { level: 1 })).toHaveText(/^(Juragannya (Ani|Budi)!|Kamu juragannya!)$/);
  test.info().annotations.push({ type: 'played', description: `${turns} turns, ${moves} moves, ended by ${state.step.reason}, kinds: ${[...done].join(' ')}` });
  expect(seen.size).toBeGreaterThan(8); // tokens really went around
  expect([...done]).toEqual(expect.arrayContaining(['roll', 'buy', 'endTurn', 'offerTrade', 'acceptTrade']));
});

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
    await open(page, 'Roni', { speed: 40, path: '/r/ABCDE' });
    // From the second match on this player has been here before, and is let in without asking.
    if (!(await page.locator('[data-key=main][aria-disabled]').isVisible())) await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    const welcome: ServerMessage = { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot: snapshotOf(start) };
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
  // The move goes on to its end without a network, and then the buttons work again.
  const { state } = await settled(mine, start.state.revision + 1);
  expect(await frames()).toBeGreaterThan(before);
  await mine.locator('[data-testid=controls] .main').or(mine.locator('button[data-move=skipFlight]')).first().click();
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
    if (waitingFor(state).includes(me)) await press(page, chooseMove(state, me, 'careful', (limit) => limit - 1));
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

test('on a phone the button to press is on the screen, and nothing sticks out', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'Ani');
  await create(page, 3);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  const roll = page.locator('button[data-move=roll]');
  await roll.waitFor({ timeout: 45_000 });
  const button = (await roll.boundingBox())!;
  expect(button.y).toBeGreaterThan(667 / 2); // where a thumb is
  expect(button.y + button.height).toBeLessThan(667);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('a tile that is clicked is marked, and its deed opens', async ({ page }) => {
  // In one's own turn, at the start: when somebody else begins, a panel lies over that tile for a moment.
  await enter(page, moment(({ players, step }, me) => step.type === 'roll' && players[me]!.position === 0));
  await settled(page);
  const click = async (tile: number) => {
    await still(page); // the camera makes room for every panel that opens
    const { x, y } = await onScreen(page, tile);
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

test('a match survives a lost graphics card', async ({ page, problems }) => {
  await open(page, 'Ani');
  await create(page, 1);
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await settled(page);
  const before = await page.evaluateHandle(() => window.__juragan.table.world);
  await page.evaluate(async () => {
    const { renderer } = window.__juragan.stage;
    renderer.forceContextLoss();
    await new Promise((resolve) => setTimeout(resolve, 300));
    renderer.forceContextRestore();
  });
  await page.waitForFunction((before) => {
    const { world, match } = window.__juragan.table;
    return world && world !== before && match?.motion && document.querySelector('canvas.ready');
  }, before, { timeout: 45_000 });
  const { state } = await settled(page);
  const now = await board(page);
  expect({ ...now, tokens: now.tokens.length }).toEqual({ ...expected(state), tokens: 2 });
  // WebKit writes this for everything that is thrown away after the card was lost.
  problems.splice(0, problems.length, ...problems.filter((problem) => !problem.includes('object does not belong to this context')));
});

test('a typed bid stays when somebody else bids', async ({ page }) => {
  // A moment in which s0 may bid, somebody else does, and s0 may bid again.
  const offer = (match: PublicState) => legalActions(match, meIn(match)).find((option) => option.type === 'bid');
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

test('a rematch while the board still plays the end: somebody who left takes nothing along', async ({ page }) => {
  const { batches } = record(1);
  const { events, match } = batches.at(-1)!;
  await enter(page, batches.at(-2)!.match);
  await settled(page, batches.at(-2)!.match.revision);
  await say(page, { t: 'events', events, match, clock: null, now: 0 });
  const lobby = snapshotOf(null, { phase: 'lobby' });
  await say(page, { t: 'snapshot', snapshot: { ...lobby, seats: lobby.seats.slice(0, 3) } });
  await expect(page.getByTestId('lobby')).toBeVisible();
  expect(await page.evaluate(() => window.__juragan.shown.value)).toBeNull();
  expect((await board(page)).tokens).toEqual([]);
});
