// A server that says what a test wants, for moments that would take a whole match to reach.
import { chooseMove, createMatch, highlightsOf, newTally, playOut, publicView, reduce, tileIndex, waitingFor, type GameEvent, type MatchState, type ModeId, type PublicState } from '@juragan/engine';
import { PIECES, type ClientMessageInput, type ServerMessage, type Snapshot } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import { seeded } from '../packages/engine/test/helpers.ts';

export const SEATS = ['s0', 's1', 's2', 's3'].map((id, i) => ({ id, name: ['Roni', 'Bu Sri', 'Ani', 'Budi'][i]!, piece: PIECES[i]!, bot: i > 0, sharp: false, ready: true, connected: true, standIn: false }));
export const ME = 's0';
export const meIn = ({ players }: PublicState): number => players.findIndex(({ id }) => id === ME);

/** A match of bots, as the server would have sent it. */
export function record(seed: number, mode: ModeId = 'cepat', seats = 4) {
  const start = createMatch({ mode, players: SEATS.slice(0, seats).map(({ id }) => id) }, seeded(seed));
  const batches: { events: GameEvent[]; match: PublicState }[] = [];
  playOut(start, (['bold', 'careful', 'bold', 'careful'] as const).slice(0, seats), seeded(seed + 1), (state, events) => batches.push({ events, match: publicView(state) }));
  return { start: publicView(start), batches, kinds: new Set(batches.flatMap(({ events }) => events.map(({ type }) => type))) };
}

/** Plays with bots until the match is in a state like this. */
export function moment(fits: (state: PublicState, me: number) => boolean, mode: ModeId = 'cepat', seats = 4): MatchState {
  for (let seed = 1; seed < 3000; seed++) {
    const random = seeded(seed);
    let state = createMatch({ mode, players: SEATS.slice(0, seats).map(({ id }) => id) }, random);
    while (state.step.type !== 'over') {
      if (fits(state, meIn(state))) return state;
      const seat = waitingFor(state)[0]!;
      const result = reduce(state, { ...chooseMove(publicView(state), seat, seat % 2 ? 'careful' : 'bold', random), seat }, random);
      if (!result.ok) throw new Error('a bot tried something illegal');
      state = result.state;
    }
    if (fits(state, meIn(state))) return state;
  }
  throw new Error('no such moment');
}

/** Klasik with exactly this on the table, and the player at the screen begins. */
export function table(change: (state: MatchState, me: number) => void, seats = 3): PublicState {
  const state = createMatch({ mode: 'klasik', players: SEATS.slice(0, seats).map(({ id }) => id) }, seeded(1));
  delete state.opening;
  state.turn = meIn(state);
  change(state, state.turn);
  return publicView(state);
}
export const own = (state: MatchState, owner: number, level: number, ...ids: string[]): void => ids.forEach((id) => Object.assign(state.tiles[tileIndex(id)]!, { owner, level }));

/** From here on the test is the server: `say` sends the page a message, and `heard` is what the page sent. */
export async function serve(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const heard: unknown[] = [];
    class Socket extends EventTarget {
      static OPEN = 1;
      readyState = 0;
      dead = false;
      constructor() {
        super();
        Object.assign(window, {
          heard,
          say: (message: unknown) => this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })),
          drop: () => this.dispatchEvent(new CloseEvent('close', { code: 1006 })),
          die: () => void (this.dead = true),
        });
        setTimeout(() => {
          this.readyState = 1;
          this.dispatchEvent(new Event('open'));
        });
      }
      send(text: string) {
        if (this.dead) return;
        if (text !== 'ping') heard.push(JSON.parse(text));
        else queueMicrotask(() => this.dispatchEvent(new MessageEvent('message', { data: 'pong' }))); // never before it was sent
      }
      close() {}
    }
    Object.assign(window, { WebSocket: Socket });
  });
}

type Fake = { say(message: ServerMessage): void; drop(): void; die(): void; heard: ClientMessageInput[] };
export const say = (page: Page, message: ServerMessage) => page.evaluate((message) => (window as unknown as Fake).say(message), message);
export const heard = (page: Page) => page.evaluate(() => (window as unknown as Fake).heard.splice(0));

/** Nothing gets through any more, and the page is not told. */
export const die = (page: Page) => page.evaluate(() => (window as unknown as Fake).die());

/** The line breaks, and the page comes back by itself to a match that went on until here. */
export async function comeBack(page: Page, snapshot: Snapshot): Promise<void> {
  await page.evaluate(() => (window as unknown as Fake).drop());
  await rejoined(page, snapshot);
}

/** The page has connected again by itself, and is told how the match stands. */
export async function rejoined(page: Page, snapshot: Snapshot): Promise<void> {
  await page.waitForFunction(() => (window as unknown as Fake).heard.some(({ t }) => t === 'hello'));
  await heard(page);
  await say(page, { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot });
}

export function snapshotOf(match: PublicState | null, more: Partial<Snapshot> = {}): Snapshot {
  return { phase: 'playing', mode: 'cepat', host: ME, seats: SEATS.slice(0, match?.players.length ?? 4), match, highlights: null, pausesLeft: 2, clock: null, now: 0, payments: [], ...more };
}
export const show = (page: Page, snapshot: Snapshot) => say(page, { t: 'snapshot', snapshot });

/** The end of a match, with its highlights. */
export function ending(seed: number, mode: ModeId = 'cepat', seats = 4): Snapshot {
  const { batches } = record(seed, mode, seats);
  const { match } = batches.at(-1)!;
  // Close enough for a picture: what counts is that it has the right form.
  const tally = { ...newTally(), rent: { from: 0, to: 1, tile: 35, amount: 640 } };
  tally.earned[29] = 1240;
  tally.visits[18] = 9;
  return snapshotOf(match, { phase: 'results', mode, highlights: highlightsOf(tally) });
}

/** Opens an invitation and joins as s0. The next thing the page hears is `snapshot`. */
export async function enter(page: Page, snapshot: Snapshot, { query = 'debug&quality=rendah', name = 'Roni' } = {}): Promise<void> {
  await serve(page);
  await page.goto(`/r/ABCDE?${query}`);
  await page.locator('#name').fill(name);
  await page.locator('canvas.ready').waitFor({ timeout: 45_000 });
  // Somebody who has been here before is let in without asking.
  if (!(await page.locator('[data-key=main][aria-disabled]').isVisible())) await page.locator('[data-key=main]').click();
  await say(page, { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot });
}
