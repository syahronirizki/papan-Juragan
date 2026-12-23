// The room as this player knows it: the connection, what the server said, and how far the board is in showing it.
import type { GameEvent, Move, PublicState } from '@juragan/engine';
import { CLOSE, createdRoomSchema, nicknameSchema, parseServerMessage, PIECES, roomCodeSchema } from '@juragan/protocol';
import type { ClientMessageInput, ServerMessage, Snapshot } from '@juragan/protocol';
import { batch, computed, effect, signal } from '@preact/signals';
import { Connection } from './connection';
import type { TextKey } from './i18n';
import { EventQueue } from './queue';
import type { MatchView } from './scene/match';

// A browser that blocks site data throws on any access. The game then works, but forgets the name and the seat.
function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // nothing to do
  }
}

type ActionMessage = Extract<ClientMessageInput, { t: 'action' }>;

/** `lost`: we were in the room and are trying to get back in. */
export const status = signal<'idle' | 'connecting' | 'open' | 'lost'>('idle');
export const roomCode = signal(recall('room') ?? '');
export const nickname = signal(recall('name') ?? '');
/** The room as the server last described it. */
export const room = signal<Snapshot | null>(null);
export const mySeat = signal('');
export const problem = signal<TextKey | null>(null);
/** When the open decision or the pause ends, on this computer's own clock. */
export const deadline = signal<number | null>(null);
/** The action the server has not answered yet. */
export const unanswered = signal<ActionMessage | null>(null);

/** The match as the board shows it. It trails the server for as long as the board plays what happened. */
export const shown = signal<PublicState | null>(null);
/** The board is still busy showing something. */
export const playing = signal(false);
export const lastRoll = signal<[number, number] | null>(null);
/** The card drawn in this turn. */
export const lastCard = signal<string | null>(null);
/** The tile the player picked on the board. */
export const selected = signal<number | null>(null);
/** The tile whose deed is open: the picked one, or the one that is for sale. */
export const focused = computed(() => {
  const step = shown.value?.step;
  return selected.value ?? (step?.type === 'buy' || step?.type === 'auction' ? step.tile : null);
});

// ---------------------------------------------------------------- From the server to the board

let view: MatchView | null = null;

const queue = new EventQueue({
  passed(event: GameEvent) {
    if (event.type === 'diceRolled') lastRoll.value = event.dice;
    if (event.type === 'cardDrawn') lastCard.value = event.card;
    if (event.type === 'turnStarted') lastCard.value = null;
  },
  reached: (match, played) =>
    batch(() => {
      shown.value = match;
      playing.value = !queue.idle;
      if (!match) lastRoll.value = lastCard.value = selected.value = null;
      settle(played);
    }),
});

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

/** Connects the store to a freshly built scene, or lets go of it. Without a scene the match goes on, only unseen. */
export function attach(next: MatchView | null): void {
  view = next;
  queue.play =
    next &&
    ((event, signal) => {
      if (event.type === 'cardDrawn') lastCard.value = event.card; // to read while the card is in the air
      return next.play(event, signal);
    });
  queue.skip();
  if (!next) return;
  next.onPick = (tile) => (selected.value = shown.value && tile !== selected.value ? tile : null);
  next.highlight(focused.value);
  settle(false);
}

effect(() => {
  const tile = focused.value;
  view?.highlight(tile);
});

// Nobody saw it, so nobody needs to see it later: go to where the match is now.
document.addEventListener('visibilitychange', () => queue.skip());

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

/** Back to the entrance, with the reason. */
function fail(key: TextKey): void {
  connection?.close();
  connection = null;
  batch(() => {
    status.value = 'idle';
    problem.value = key;
    room.value = unanswered.value = deadline.value = null;
    if (shown.value) queue.jump(null);
  });
}

export async function createRoom(): Promise<void> {
  if (!nicknameSchema.safeParse(nickname.value).success) return fail('badName');
  status.value = 'connecting';
  problem.value = null;
  try {
    const response = await fetch('/api/rooms', { method: 'POST' });
    if (!response.ok) return fail('createFailed');
    joinRoom(createdRoomSchema.parse(await response.json()).code);
  } catch {
    fail('createFailed'); // offline, or an answer outside the protocol
  }
}

export function joinRoom(input: string): void {
  const code = roomCodeSchema.safeParse(input.trim().toUpperCase());
  if (!code.success) return fail('badCode');
  if (!nicknameSchema.safeParse(nickname.value).success) return fail('badName');
  remember('name', nickname.value);
  remember('room', code.data);

  connection?.close();
  problem.value = null;
  status.value = 'connecting';
  roomCode.value = code.data;
  const tokenKey = `token:${code.data}`;
  connection = new Connection(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${code.data}/ws`, {
    opened: () => send({ t: 'hello', token: recall(tokenKey), name: nickname.value, piece: PIECES[0] }),
    message(text) {
      const message = parseServerMessage(text);
      if (!message) return fail('outdated'); // the server speaks a newer version
      if (message.t === 'welcome') remember(tokenKey, message.token);
      batch(() => receive(message));
    },
    lost: () => (status.value === 'connecting' ? fail('lost') : (status.value = 'lost')),
    refused: (reason) => fail(WHY[reason] ?? 'lost'),
  });
}

function receive(message: ServerMessage): void {
  const known = room.value;
  switch (message.t) {
    case 'welcome':
      mySeat.value = message.seat;
      status.value = 'open';
      take(message.snapshot);
      // Sent, but the connection went away before an answer. With the same ID the server does it once at most.
      if (unanswered.value) send(unanswered.value);
      return;
    case 'snapshot':
      return take(message.snapshot);
    case 'presence':
      if (known) room.value = { ...known, host: message.host, seats: message.seats };
      return;
    case 'clock':
      return tick(message);
    case 'events': {
      if (!known) return;
      const { events, match, clock, now } = message;
      room.value = { ...known, match, clock, now };
      tick(message);
      answered(match);
      problem.value = null;
      queue.push({ events, match });
      playing.value = !queue.idle;
      // Bots and quick players get ahead of the board; then it catches up instead of falling further behind.
      if (view) view.motion.speed = queue.behind > 6 ? 2 : queue.behind > 3 ? 1.4 : 1;
      return;
    }
    case 'error':
      if (message.id !== null && message.id === unanswered.value?.id) unanswered.value = null;
      if (message.code !== 'stale') problem.value = 'refused'; // after `stale` the newest state follows by itself
  }
}

/** A complete description. It only moves the board when it is about another moment than the last message. */
function take(snapshot: Snapshot): void {
  const before = room.value?.match?.revision;
  room.value = snapshot;
  tick(snapshot);
  answered(snapshot.match);
  if (snapshot.match?.revision === before && (shown.value || !snapshot.match)) return;
  queue.skip();
  lastRoll.value = lastCard.value = null; // nobody tells what was thrown or drawn in between
  queue.jump(snapshot.match);
}

const tick = ({ clock, now }: Pick<Snapshot, 'clock' | 'now'>): void => void (deadline.value = clock && Date.now() + clock.at - now);

/** Any newer state answers it: either it was done, or something else came first. */
function answered(match: PublicState | null): void {
  if (match?.revision !== unanswered.value?.revision) unanswered.value = null;
}

export function send(message: ClientMessageInput): void {
  connection?.send(JSON.stringify(message));
}

export function act(move: Move): void {
  const match = room.value?.match;
  if (!match || unanswered.value) return;
  problem.value = null;
  unanswered.value = { t: 'action', id: `${match.revision}-${actions++}`, revision: match.revision, move };
  send(unanswered.value);
}
