// The room as this player knows it: the connection, what the server said, and how far the board is in showing it.
import { record, waitingFor } from '@juragan/engine';
import type { GameEvent, Move, PublicState, Seat } from '@juragan/engine';
import { CLOCK, CLOSE, createdRoomSchema, MAX_SEATS, nicknameSchema, parseServerMessage, PIECES, roomCodeSchema } from '@juragan/protocol';
import type { ClientMessageInput, Piece, SeatInfo, ServerMessage, Snapshot } from '@juragan/protocol';
import { batch, computed, effect, signal } from '@preact/signals';
import { Connection } from './connection';
import { t, type TextKey } from './i18n';
import { landing, type Entry, type Reader } from './news';
import { EventQueue } from './queue';
import { go, view as place } from './screen';
import type { MatchView } from './scene/match';
import type { Table } from './scene/open';
import type { Step } from './scene/plaza';
import { settings } from './settings';
import { hear } from './speaker';
import { recall, remember } from './storage';

type ActionMessage = Extract<ClientMessageInput, { t: 'action' }>;

/** `lost`: we were in the room and are trying to get back in. */
export const status = signal<'idle' | 'connecting' | 'open' | 'lost'>('idle');
export const roomCode = signal(recall('room') ?? '');
export const nickname = signal(recall('name') ?? '');
/** The room as the server last described it. Whoever is still reading the results keeps the one with the results. */
export const room = signal<Snapshot | null>(null);
/** The lobby as the server last described it, while the results are still being read: somebody else is done with them. */
const lobby = signal<Snapshot | null>(null);
/** Wants another match, and the server has not answered yet. */
export const again = signal(false);
/** Who wants another match. */
export const eager = computed(() => lobby.value?.seats.flatMap(({ name, bot, ready }) => (ready && !bot ? [name] : [])) ?? []);
export const mySeat = signal('');
export const problem = signal<TextKey | null>(null);
/** When the open decision or the pause ends, on this computer's own clock. */
export const deadline = signal<number | null>(null);
/** How long that takes from beginning to end, in milliseconds. */
export const allowed = signal(0);
/** The action the server has not answered yet. */
export const unanswered = signal<ActionMessage | null>(null);
/** It has been on its way for so long that somebody may wonder whether it was heard. Most answers take less than a second. */
export const late = signal(false);
effect(() => {
  late.value = false;
  if (!unanswered.value) return;
  const timer = setTimeout(() => (late.value = true), 1500);
  return () => clearTimeout(timer);
});

/** The match as the board shows it. It trails the server for as long as the board plays what happened. */
export const shown = signal<PublicState | null>(null);
/** The board is still busy showing something. */
export const playing = signal(false);
export const lastRoll = signal<[number, number] | null>(null);
/** The card drawn in this turn. */
export const lastCard = signal<string | null>(null);
/** What the board has shown lately, the newest at the end. */
export const log = signal<readonly Entry[]>([]);
const LOG_LENGTH = 100;
let logged = 0;
const note = (event: Entry['event']): void => void (log.value = [...log.value.slice(1 - LOG_LENGTH), { id: logged++, event }]);
/** Every payment of the match up to what the board shows. The server has the same list, for whoever comes back. */
export const payments = signal<readonly GameEvent[]>([]);
/** Night has fallen on the table. */
export const night = signal(false);
/** What somebody said last, for whoever cannot see the bubble. */
export const said = signal('');
/** The tile the player picked on the board: its deed is open. */
export const selected = signal<number | null>(null);
/** The tile that is marked on the board: the picked one, or the one that is for sale. */
export const focused = computed(() => {
  const step = shown.value?.step;
  return selected.value ?? (step?.type === 'buy' || step?.type === 'auction' ? step.tile : null);
});

// ---------------------------------------------------------------- From the server to the board

let table: Table | null = null;
let view: MatchView | null = null;
/** What the dice have shown in this turn, all in all. */
let thrown: number | undefined;

const queue = new EventQueue({
  passed(event: GameEvent) {
    if (event.type === 'diceRolled') thrown = (lastRoll.value = event.dice)[0] + event.dice[1];
    if (event.type === 'turnStarted') thrown = undefined;
    if (event.type === 'cardDrawn') lastCard.value = event.card;
    if (event.type === 'turnStarted') lastCard.value = null;
    note(event);
    payments.value = record(payments.value, [event], (shown.value ?? room.value!.match)!);
  },
  reached: (match, played) =>
    batch(() => {
      const waited = isMine(shown.value);
      shown.value = match;
      playing.value = !queue.idle;
      if (!match) {
        lastRoll.value = lastCard.value = selected.value = null;
        log.value = payments.value = [];
      }
      // The deed may lie over the button that is needed now.
      if (!waited && isMine(match)) selected.value = null;
      settle(played);
    }),
});

export const seatInfo = (state: PublicState, seat: Seat): SeatInfo => room.value!.seats.find(({ id }) => id === state.players[seat]!.id)!;
export const nameOf = (state: PublicState, seat: Seat): string => seatInfo(state, seat).name;
/** The player at this screen, or -1. */
export const myself = (state: PublicState): Seat => state.players.findIndex(({ id }) => id === mySeat.value);
/** For the sentences about what happens. */
export const readerOf = (state: PublicState): Reader => ({ me: myself(state), mode: state.mode, name: (seat) => nameOf(state, seat) });

/** Whether the match waits for the player at this screen. */
const isMine = (match: PublicState | null): boolean => match !== null && waitingFor(match).some((seat) => match.players[seat]!.id === mySeat.value);

/** The match waits for the player at this screen, and the board has shown why. */
export const called = computed(() => room.value?.phase === 'playing' && isMine(shown.value));

function settle(played: boolean): void {
  const players = shown.value?.players ?? [];
  const seats = room.value?.seats ?? [];
  view?.settle(
    shown.value,
    {
      pieces: players.map(({ id }) => seats.find((seat) => seat.id === id)!.piece),
      me: players.findIndex(({ id }) => id === mySeat.value),
      dice: lastRoll.value,
    },
    played,
  );
}

/** The characters in the room. */
export const chosen = (): Piece[] => (room.value?.seats ?? []).map(({ piece }) => piece);

/** A character has arrived that was still missing on the board or on the Plaza. */
export function recast(): void {
  if (queue.idle) settle(true); // or it happens after the event that is being played
  if (strolling.peek() && room.peek()) table?.plaza?.cast(room.peek()!.seats);
}

/** Connects the store to a freshly built scene, or lets go of it. Without a scene the match goes on, only unseen. */
export function attach(to: Table | null): void {
  leavePlaza();
  table = to;
  const next = (view = to?.match ?? null);
  queue.play =
    next &&
    (async (event, signal) => {
      if (event.type === 'cardDrawn') lastCard.value = event.card; // to read while the card is in the air
      const state = shown.value;
      await next.play(event, signal);
      if (event.type === 'tokenMoved' && state) next.sign(event.seat, event.to, landing(event, state, thrown, readerOf(state)));
    });
  queue.skip();
  if (!next) return;
  next.onPick = (tile) => (selected.value = shown.value && tile !== selected.value ? tile : null);
  next.hear = hear;
  next.doubles = () => t('doubles');
  hasten();
  followAll();
  next.onNight = (dark) => (night.value = dark);
  next.highlight(focused.value);
  batch(() => {
    night.value = false; // a new board begins by day, and only tells when that changes
    settle(false);
  });
}

/** Bots and quick players get ahead of the board; then it catches up instead of falling further behind. */
function hasten(): void {
  const chosen = settings.value.pace === 'fast' ? 2 : 1;
  if (view) view.motion.speed = Math.max(chosen, queue.behind > 6 ? 2 : queue.behind > 3 ? 1.4 : 1);
}
effect(hasten);

function followAll(): void {
  const all = settings.value.follow;
  if (view) view.followsAll = all;
}
effect(followAll);

effect(() => {
  const tile = focused.value;
  view?.highlight(tile);
});

// Nobody saw it, so nobody needs to see it later: go to where the match is now.
document.addEventListener('visibilitychange', () => queue.skip());

// ---------------------------------------------------------------- The Plaza

/** The Plaza is there, and not only on its way. */
export const strolling = signal(false);
/** The coins everybody has found on the Plaza, by the id of their seat. They are worth nothing in a match. */
export const purses = signal<Readonly<Record<string, number>>>({});
/** Whoever stands still for so long goes back to the lobby, in milliseconds. */
const IDLE = 5 * 60_000;
let idle: ReturnType<typeof setTimeout> | undefined;

/** Only to a server that knows us: a step that overtakes the welcome would end the connection. */
const step = (what: Step): void => void (status.value === 'open' && send({ t: 'plazaMove', ...what }));

/** From the lobby to the Plaza. */
export async function enterPlaza(): Promise<void> {
  if (!table || !go('plaza')) return;
  problem.value = null;
  try {
    const plaza = await table.enter(() => ({
      guests: room.value!.seats,
      me: mySeat.value,
      tell(what) {
        step(what);
        // Only what moves is told, so this is when our token moved last.
        clearTimeout(idle);
        idle = setTimeout(() => {
          leavePlaza();
          problem.value = 'plazaIdle';
        }, IDLE);
      },
      hear,
    }));
    if (plaza) strolling.value = true;
  } catch (error) {
    console.warn('The Plaza did not open.', error);
    leavePlaza();
    problem.value = 'plazaFailed';
  }
}

/** Back to the lobby, at once: whatever comes next finds the board as it was. */
export function leavePlaza(): void {
  if (place.value.screen !== 'plaza') return;
  clearTimeout(idle);
  table?.leave();
  if (strolling.value) step({ at: null, crates: [] });
  strolling.value = false;
  go('lobby');
}

export const walk = (side: number, ahead: number): void => table?.plaza?.walk(side, ahead);
export const jump = (): void => table?.plaza?.jump();

effect(() => {
  const seats = room.value?.seats;
  if (strolling.value && seats) table?.plaza?.cast(seats);
});

// ---------------------------------------------------------------- Connection

let connection: Connection | null = null;
let actions = 0;

const WHY: Record<number, TextKey> = {
  [CLOSE.roomNotFound]: 'notFound',
  [CLOSE.roomFull]: 'roomFull',
  [CLOSE.matchStarted]: 'matchStarted',
  [CLOSE.replaced]: 'replaced',
  [CLOSE.removed]: 'removed',
  [CLOSE.badMessage]: 'outdated',
};

const tokenKey = (code: string): string => `token:${code}`;

/** The address is an invitation to this room, and brings the player back after a reload. */
const showAddress = (code: string | null): void => history.replaceState(history.state, '', (code ? `/r/${code}` : '/') + location.search);

/** Goes up when the player gives up, so that a room that is still being made does not open after all. */
let attempt = 0;

/** Back to the entrance, with the reason if there is one. */
function fail(key: TextKey | null): void {
  attempt++;
  leavePlaza();
  connection?.close();
  connection = null;
  practising = false;
  batch(() => {
    status.value = 'idle';
    problem.value = key;
    room.value = lobby.value = unanswered.value = deadline.value = null;
    again.value = false;
    if (shown.value) queue.jump(null);
    if (place.value.screen !== 'join') go('menu');
  });
}

export async function createRoom(name = nickname.value): Promise<void> {
  if (!nicknameSchema.safeParse(name).success) return fail('badName');
  status.value = 'connecting';
  problem.value = null;
  const mine = ++attempt;
  try {
    const response = await fetch('/api/rooms', { method: 'POST' });
    const code = response.ok ? createdRoomSchema.parse(await response.json()).code : null;
    if (mine !== attempt) return;
    if (code === null) return fail('createFailed');
    joinRoom(code, name);
  } catch {
    if (mine === attempt) fail('createFailed'); // offline, or an answer outside the protocol
  }
}

let practising = false;
/** A short match against bots, without the lobby. A name is not needed for that. */
export function practise(): void {
  practising = true;
  void createRoom(nickname.value.trim() ? nickname.value : t('You'));
}

export function joinRoom(input: string, name = nickname.value): void {
  const code = roomCodeSchema.safeParse(input.trim().toUpperCase());
  if (!code.success) return fail('badCode');
  if (!nicknameSchema.safeParse(name).success) return fail('badName');
  remember('name', nickname.value);
  remember('room', code.data);

  connection?.close();
  problem.value = null;
  purses.value = {};
  status.value = 'connecting';
  roomCode.value = code.data;
  const key = tokenKey(code.data);
  const favourite = PIECES.find((piece) => piece === recall('piece')) ?? PIECES[0];
  connection = new Connection(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${code.data}/ws`, {
    opened: () => send({ t: 'hello', token: recall(key), name, piece: favourite }),
    message(text) {
      const message = parseServerMessage(text);
      if (!message) return fail('outdated'); // the server speaks a newer version
      if (message.t === 'welcome') remember(key, message.token);
      batch(() => receive(message));
    },
    lost: () => (status.value === 'connecting' ? fail('lost') : (status.value = 'lost')),
    refused(reason) {
      if (reason === CLOSE.removed || reason === CLOSE.roomNotFound) forget(code.data);
      fail(WHY[reason] ?? 'lost');
    },
  });
}

function forget(code: string): void {
  remember(tokenKey(code), null);
  showAddress(null);
}

/** Opened through an invitation. Somebody who has a seat there gets it back at once. */
export function followLink(): void {
  const code = roomCodeSchema.safeParse(/^\/r\/(\w+)\/?$/.exec(location.pathname)?.[1]?.toUpperCase());
  if (!code.success) return;
  if (recall(tokenKey(code.data))) return rejoin(code.data);
  roomCode.value = code.data;
  go('join');
}

/** A match of an hour, and the two hours that a room then waits for somebody. */
const KEPT = 3 * 60 * 60 * 1000;
/** The room where this browser still has a seat, as far as it can tell without asking. */
export function seatedIn(): string | null {
  const code = recall('room');
  return code && recall(tokenKey(code)) && Date.now() - Number(recall('seated')) < KEPT ? code : null;
}

/** Takes the seat again that this browser has there. */
export function rejoin(code: string): void {
  roomCode.value = code;
  go('join');
  joinRoom(code, nickname.value.trim() ? nickname.value : t('You'));
}

/** Gives the seat up for good. */
export function leave(): void {
  send({ t: 'removeSeat', seat: mySeat.value });
  forget(roomCode.value);
  fail(null);
}

/** Does not wait for the room any longer. */
export function giveUp(): void {
  fail(null);
  go('menu');
}

export function choosePiece(piece: Piece): void {
  const me = room.value?.seats.find(({ id }) => id === mySeat.value);
  if (!me) return;
  remember('piece', piece);
  send({ t: 'setProfile', name: me.name, piece });
}

function receive(message: ServerMessage): void {
  const known = room.value;
  // Before anything of the match is put on the board.
  if (message.t === 'events' || ('snapshot' in message && message.snapshot.phase !== 'lobby')) leavePlaza();
  switch (message.t) {
    case 'welcome':
      mySeat.value = message.seat;
      status.value = 'open';
      remember('seated', String(Date.now()));
      showAddress(roomCode.value);
      // Perhaps not heard either. Once is enough, and twice does no harm.
      if (again.value && ['results', 'lobby'].includes(message.snapshot.phase)) send({ t: 'rematch' });
      take(message.snapshot);
      // The server has forgotten where we were on the Plaza.
      if (strolling.value) table?.plaza?.start(message.snapshot.seats);
      if (practising) {
        practising = false;
        send({ t: 'configure', mode: 'cepat' });
        for (let bot = 1; bot < MAX_SEATS; bot++) send({ t: 'addBot' });
        send({ t: 'start' });
      }
      // Sent, but the connection went away before an answer. With the same ID the server does it once at most.
      if (unanswered.value) send(unanswered.value);
      return;
    case 'snapshot':
      return take(message.snapshot);
    case 'presence':
      if (lobby.value) lobby.value = { ...lobby.value, host: message.host, seats: message.seats };
      else if (known) room.value = { ...known, host: message.host, seats: message.seats };
      // A purse lasts as long as the connection.
      purses.value = Object.fromEntries(Object.entries(purses.value).filter(([id]) => message.seats.some((seat) => seat.id === id && seat.connected)));
      return;
    case 'plazaState': {
      const before = purses.value[mySeat.value] ?? 0;
      purses.value = { ...purses.value, ...Object.fromEntries(message.purses.map(({ seat, coins }) => [seat, coins])) };
      if (strolling.value && purses.value[mySeat.value]! > before) hear('coin');
      return table?.plaza?.news(message);
    }
    case 'clock':
      return tick(message);
    case 'events': {
      if (!known) return;
      const { events, match, clock, now } = message;
      room.value = { ...known, match, clock, now };
      tick(message);
      if (!goesOn(message)) {
        answered(match);
        problem.value = null;
      }
      queue.push({ events, match });
      playing.value = !queue.idle;
      return hasten();
    }
    case 'emote':
      return say(message.seat, t(message.emote));
    case 'chat':
      if (settings.value.chat || message.seat === mySeat.value) say(message.seat, message.text, true);
      return;
    case 'error':
      // After `stale` the newest state follows by itself. Only whoever wanted to bid has to hear why it did not count.
      if (message.code !== 'stale') problem.value = message.code === 'pieceTaken' ? 'pieceTaken' : 'refused';
      else if (unanswered.value?.move.type === 'bid') problem.value = 'outbid';
      if (message.id !== null && message.id === unanswered.value?.id) unanswered.value = null;
  }
}

function say(id: string, text: string, own = false): void {
  const name = room.value?.seats.find((seat) => seat.id === id)?.name;
  const seat = shown.value?.players.findIndex((player) => player.id === id) ?? -1;
  if (name === undefined || seat < 0) return;
  said.value = t('said', { name, text });
  note({ type: 'said', seat, text });
  view?.say(seat, text, own);
}

/** A complete description. It only moves the board when it is about another moment than the last message. */
function take(snapshot: Snapshot): void {
  const isLobby = snapshot.phase === 'lobby';
  lobby.value = isLobby && room.value?.phase === 'results' && !again.value ? snapshot : null;
  if (lobby.value) return;
  if (snapshot.phase !== 'results') again.value = false;
  const isNews = snapshot.match?.revision !== room.value?.match?.revision || (snapshot.match !== null && !shown.value);
  if (isNews) queue.skip(); // while the seats of the old match are still there: whoever left is not in the new room
  caughtUp(room.value?.match ?? null, snapshot.match);
  room.value = snapshot;
  tick(snapshot);
  if (!isNews) return;
  lastRoll.value = lastCard.value = null; // nobody tells what was thrown or drawn in between
  log.value = [];
  payments.value = snapshot.payments;
  queue.jump(snapshot.match);
}

function tick({ clock, now }: Pick<Snapshot, 'clock' | 'now'>): void {
  deadline.value = clock && Date.now() + clock.at - now;
  if (clock) allowed.value = CLOCK[clock.kind];
}

/** In an auction others bid while our own press is still on its way. It counts all the same, so its answer is still to come. */
const goesOn = ({ match, events }: Extract<ServerMessage, { t: 'events' }>): boolean =>
  match.step.type === 'auction' && isMine(match) && events.every(({ type }) => type !== 'auctionStarted');

/** Any newer state answers it: either it was done, or something else came first. */
function answered(match: PublicState | null): void {
  if (match?.revision !== unanswered.value?.revision) unanswered.value = null;
}

/**
 * The same, when nobody told what happened in between. What was meant for an auction still counts while that auction
 * waits for us. Only a bid above the current one is open: the server says nothing about what it has done already.
 */
function caughtUp(before: PublicState | null, match: PublicState | null): void {
  const move = unanswered.value?.move;
  if (before?.step.type === 'auction' && match?.step.type === 'auction' && before.step.tile === match.step.tile && isMine(match)) {
    if (move?.type === 'pass' || (move?.type === 'bid' && move.amount > match.step.bid)) return;
    if (move?.type === 'bid') problem.value = 'outbid';
  }
  answered(match);
}

export function send(message: ClientMessageInput): void {
  connection?.send(JSON.stringify(message));
}

/** Done with the results, and ready for another match. */
export function rematch(): void {
  const next = lobby.value;
  again.value = true;
  send({ t: 'rematch' });
  if (next) batch(() => take(next));
}

export function act(move: Move): void {
  const match = room.value?.match;
  if (!match || unanswered.value) return;
  problem.value = null;
  unanswered.value = { t: 'action', id: `${match.revision}-${actions++}`, revision: match.revision, move };
  send(unanswered.value);
  connection?.ask(); // a line that died without a word is noticed now, and not when the time has run out
}

// ---------------------------------------------------------------- What follows from the room

/** The results wait until the board has shown the end. */
effect(() => {
  const phase = room.value?.phase;
  if (!phase || phase === 'closed') return;
  const over = shown.value?.step.type === 'over' && !playing.value;
  if (phase === 'lobby' && place.peek().screen === 'plaza') return;
  const to = phase === 'lobby' ? 'lobby' : phase === 'results' && over ? 'results' : 'match';
  if (place.peek().screen !== to) go(to);
});

/** How many seconds before the end of a decision the clock starts to tick. */
const TICKS = 5;
const pressed = computed(() => room.value?.phase === 'playing' && isMine(room.value.match) ? deadline.value : null);
effect(() => {
  const at = pressed.value;
  if (at === null) return;
  const timers = Array.from({ length: TICKS }, (_, i) => at - (i + 1) * 1000 - Date.now()).flatMap((wait) => (wait > 0 ? [setTimeout(() => hear('tick'), wait)] : []));
  return () => timers.forEach(clearTimeout);
});

/** One person among bots: nobody else waits when they stop. */
export const alone = computed(() => room.value?.seats.filter(({ bot, standIn }) => !bot && !standIn).length === 1);

/**
 * What is on its way to the server: a pause, its end, or both, because the menu was closed again before the answer.
 * They arrive in this order, and so does whatever is pressed after them.
 */
const asked = signal<'pause' | 'resume' | 'both' | null>(null);

// Alone, the match stands still while the menu is open.
effect(() => {
  const phase = room.value?.phase;
  const open = place.value.sheets[0] === 'pause';
  const ask = (t: 'pause' | 'resume') => send({ t });
  let way = asked.peek();
  if (status.value !== 'open' || !alone.value) way = null;
  else if (phase === 'paused') {
    way = way === 'both' || way === 'resume' ? 'resume' : null;
    if (!way && !open) ask((way = 'resume'));
  } else if (phase === 'playing') {
    if (way === 'resume') way = null;
    if (!way && open) ask((way = 'pause'));
    else if (way === 'pause' && !open) {
      ask('resume');
      way = 'both';
    }
  } else way = null;
  asked.value = way;
});
/** The match goes on, or will have gone on by the time the next press reaches the server. */
export const running = computed(() => room.value?.phase === 'playing' || (room.value?.phase === 'paused' && asked.value === 'resume'));
