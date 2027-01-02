// The room: phases, seats and deadlines. No storage, sockets or clock in here, so index.ts can
// load a room, change it, store it and only then tell the players.
import { BASIC_ROUTE, chooseMove, count, createMatch, defaultMove, highlightsOf, newTally, publicView, record, reduce, waitingFor } from '@juragan/engine';
import type { BotStyle, GameEvent, MatchState, ModeId, Move, PublicState, Step, Tally } from '@juragan/engine';
import { CLOCK, CLOSE, MAX_SEATS, PIECES, randomBelow } from '@juragan/protocol';
import type { ClientMessage, ErrorCode, Phase, Piece, SeatInfo, ServerMessageInput, Snapshot } from '@juragan/protocol';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const AFTER_BID = 8 * SECOND;
const GRACE = 60 * SECOND;
const PAUSES = 2;
const IDLE = 120 * MINUTE;
const IDLE_UNUSED = 10 * MINUTE;
/** Moves worked out at once on the way to the results. All of them could take longer than the free plan allows for one alarm. */
const PIECE = 40;
const BOT_NAMES = ['Bu Sri', 'Pak Joko', 'Mas Bayu', 'Mbak Rini', 'Kang Asep', 'Uda Rizal'];

export interface Seat extends Omit<SeatInfo, 'sharp'> {
  style: BotStyle;
  /** SHA-256 of the session token. null for bots and for people who left. */
  tokenHash: string | null;
  /** ID of the last accepted action, to ignore a repeated message. */
  lastAction: string | null;
  /** Left during or after the match, so gone at the next one. */
  left: boolean;
}

export interface Timer {
  kind: 'clock' | 'bot' | 'away' | 'pause' | 'idle';
  at: number;
  /** Only for `away`. */
  seat?: string;
}

export interface Room {
  phase: Phase;
  mode: ModeId;
  host: string | null;
  seats: Seat[];
  /** Seat IDs are never reused, so an old socket cannot end up in someone else's seat. */
  nextSeat: number;
  match: MatchState | null;
  /** For the highlights. Players who came back have missed events, so only the room can count them. */
  tally: Tally;
  /** Everything that was paid in this match, for whoever comes back. */
  payments: GameEvent[];
  timers: Timer[];
  /** What the turn clock had left when the match was paused. */
  clockLeft: number;
  pausesLeft: number;
  /** Only bots are left, and the host wants to see the results. */
  finishing: boolean;
  /** The revision with which the last auction began. Missing in a room that was stored before 1.0.13 or has had none. */
  auction?: number;
  /** When the only alarm of this object fires. */
  alarmAt: number | null;
}

/** One piece of work on a room. */
export interface Work {
  room: Room;
  now: number;
  changed: boolean;
  /** Built when it is sent, so a snapshot always shows the end of the work. `to` is a seat, or null for everyone. */
  out: Array<{ to: string | null; make: () => ServerMessageInput }>;
  /** Seats whose socket has to close, with the reason. */
  closing: Array<{ seat: string; code: number }>;
}

export function newRoom(now: number): Room {
  return {
    phase: 'lobby',
    mode: 'normal',
    host: null,
    seats: [],
    nextSeat: 1,
    match: null,
    tally: newTally(),
    payments: [],
    timers: [{ kind: 'idle', at: now + IDLE_UNUSED }],
    clockLeft: 0,
    pausesLeft: PAUSES,
    finishing: false,
    alarmAt: null,
  };
}

export const work = (room: Room, now: number): Work => ({ room, now, changed: false, out: [], closing: [] });

// ---------------------------------------------------------------- Phases

const NEXT: Record<Phase, Phase[]> = {
  lobby: ['playing', 'closed'],
  playing: ['paused', 'results', 'closed'],
  paused: ['playing', 'closed'],
  results: ['lobby', 'closed'],
  closed: [],
};

/** The only place that changes the phase. Returns false for a step that does not exist. */
function go(w: Work, to: Phase): boolean {
  if (!NEXT[w.room.phase].includes(to)) return false;
  w.room.phase = to;
  w.changed = true;
  return true;
}

// ---------------------------------------------------------------- What players see

function clockOf({ phase, match, timers }: Room): Snapshot['clock'] {
  const find = (kind: Timer['kind']) => timers.find((timer) => timer.kind === kind);
  if (phase === 'paused') {
    const pause = find('pause');
    return pause ? { kind: 'pause', at: pause.at } : null;
  }
  const clock = find('clock');
  return clock && match ? { kind: clockKind(match.step), at: clock.at } : null;
}

const clockKind = ({ type }: Step): Exclude<keyof typeof CLOCK, 'pause'> => (type === 'auction' || type === 'trade' || type === 'debt' ? type : 'turn');

const presence = ({ host, seats }: Room) => ({
  host,
  seats: seats.map(({ id, name, piece, bot, ready, connected, standIn, style }) => ({ id, name, piece, bot, sharp: style === 'sharp', ready, connected, standIn })),
});

/** Without `cap` on the board of 40 tiles, so that a page from before 1.0.10, which does not know it, asks to be loaded again. */
function shown(match: MatchState): Omit<PublicState, 'cap'> & Partial<Pick<PublicState, 'cap'>> {
  const { cap, ...view } = publicView(match);
  return view.tiles.length > BASIC_ROUTE.length ? view : { ...view, cap };
}

export function snapshot({ room, now }: Work): Extract<ServerMessageInput, { t: 'snapshot' }>['snapshot'] {
  const { phase, mode, match, tally, payments, pausesLeft } = room;
  const highlights = phase === 'results' ? highlightsOf(tally) : null;
  return { phase, mode, ...presence(room), match: match && shown(match), payments, highlights, pausesLeft, clock: clockOf(room), now };
}

const tell = (w: Work, to: string | null, make: () => ServerMessageInput): void => void w.out.push({ to, make });
const tellSnapshot = (w: Work, to: string | null = null): void => tell(w, to, () => ({ t: 'snapshot', snapshot: snapshot(w) }));
const tellPresence = (w: Work): void => tell(w, null, () => ({ t: 'presence', ...presence(w.room) }));

// ---------------------------------------------------------------- Timers

const drop = (room: Room, ...kinds: Timer['kind'][]): void => void (room.timers = room.timers.filter(({ kind }) => !kinds.includes(kind)));

function set(room: Room, timer: Timer): void {
  room.timers = room.timers.filter(({ kind, seat }) => kind !== timer.kind || seat !== timer.seat);
  room.timers.push(timer);
}

export const nextDeadline = ({ timers }: Room): number => Math.min(...timers.map(({ at }) => at));

const isPlayedByBot = ({ bot, standIn }: Seat): boolean => bot || standIn;
const seatOf = ({ seats, match }: Room, index: number): Seat => seats.find(({ id }) => id === match!.players[index]!.id)!;
/** One person among bots. They can pause as they like, because nobody waits for them. */
const isAlone = ({ seats }: Room): boolean => seats.filter((seat) => !isPlayedByBot(seat)).length === 1;

/** Makes the timers fit the state. Runs after every piece of work and changes nothing when they already do. */
function arrange({ room, now }: Work): void {
  const { phase, seats, match } = room;
  const has = (kind: Timer['kind'], seat?: string) => room.timers.some((timer) => timer.kind === kind && timer.seat === seat);
  // With nobody connected everything waits, so an empty room can sleep.
  const watched = seats.some(({ bot, connected }) => !bot && connected);

  if (phase === 'playing' && watched) {
    if (!has('clock')) set(room, { kind: 'clock', at: now + CLOCK[clockKind(match!.step)] });
    if (!has('bot') && waitingFor(match!).some((index) => isPlayedByBot(seatOf(room, index)))) {
      set(room, { kind: 'bot', at: room.finishing ? now : now + 800 + randomBelow(801) });
    }
  } else {
    drop(room, 'clock', 'bot');
  }

  const expected = (seat: Seat) => watched && (phase === 'lobby' || phase === 'playing') && !isPlayedByBot(seat) && !seat.connected;
  room.timers = room.timers.filter(({ kind, seat }) => kind !== 'away' || seats.some((other) => other.id === seat && expected(other)));
  for (const seat of seats) if (expected(seat) && !has('away', seat.id)) set(room, { kind: 'away', at: now + GRACE, seat: seat.id });

  if (phase !== 'paused') drop(room, 'pause');
  else if (!isAlone(room) && !has('pause')) set(room, { kind: 'pause', at: now + CLOCK.pause });

  set(room, { kind: 'idle', at: now + (seats.length === 0 ? IDLE_UNUSED : IDLE) });
}

/** Call once at the end of every piece of work. */
export function finish(w: Work): void {
  if (!w.changed || w.room.phase === 'closed') return;
  const before = clockOf(w.room)?.at;
  arrange(w);
  const clock = clockOf(w.room);
  const known = w.out.some(({ to, make }) => to === null && make().t === 'snapshot');
  if (clock?.at !== before && !known && !w.room.finishing) tell(w, null, () => ({ t: 'clock', clock, now: w.now }));
}

/** Handles every deadline that has passed. */
export function tick(w: Work): void {
  while (w.room.phase !== 'closed') {
    const timer = w.room.timers.filter(({ at }) => at <= w.now).sort((a, b) => a.at - b.at)[0];
    if (!timer) return;
    w.room.timers = w.room.timers.filter((other) => other !== timer);
    w.changed = true;
    fire(w, timer);
    if (w.room.timers.every(({ at }) => at > w.now)) return; // finish() adds what is missing
  }
}

function fire(w: Work, { kind, seat: id }: Timer): void {
  const { room } = w;
  switch (kind) {
    case 'idle':
      return void go(w, 'closed');
    case 'pause':
      return resume(w);
    case 'away': {
      const seat = room.seats.find((other) => other.id === id);
      if (!seat) return;
      if (room.phase === 'lobby') return remove(w, seat);
      seat.standIn = true;
      chooseHost(room);
      return tellPresence(w);
    }
    case 'clock': {
      const step = room.match!.step.type;
      for (const index of waitingFor(room.match!)) {
        if (room.match!.step.type !== step) return; // the auction ended, the rest is a new decision
        act(w, index, defaultMove(room.match!, index)!);
      }
      return;
    }
    case 'bot':
      for (let i = 0; i < (room.finishing ? PIECE : 1) && room.phase === 'playing'; i++) playBot(w);
  }
}

function playBot(w: Work): void {
  const { room } = w;
  const bots = waitingFor(room.match!).filter((index) => isPlayedByBot(seatOf(room, index)));
  const index = bots[randomBelow(Math.max(bots.length, 1))];
  if (index === undefined) return;
  const move = chooseMove(publicView(room.match!), index, seatOf(room, index).style, randomBelow);
  if (!act(w, index, move)) act(w, index, defaultMove(room.match!, index)!);
}

// ---------------------------------------------------------------- The match

/** These do not start a new decision, so they do not add time. */
const KEEPS_CLOCK = new Set<Move['type']>(['build', 'sell', 'mortgage', 'redeem', 'repay', 'payJam', 'usePass', 'pass']);

/** Lets the engine judge a move. Returns false, and changes nothing, when it is not allowed. */
function act(w: Work, seat: number, move: Move): boolean {
  const { room, now } = w;
  const before = room.match!;
  const result = reduce(before, { ...move, seat }, randomBelow);
  if (!result.ok) return false;
  const match = result.state;
  room.match = match;
  room.tally = count(room.tally, result.events, before);
  room.payments = record(room.payments, result.events, before);
  if (result.events.some(({ type }) => type === 'auctionStarted')) room.auction = match.revision;
  w.changed = true;

  drop(room, 'bot');
  const sameDecision = before.step.type === match.step.type && before.debts.length === match.debts.length;
  if (match.step.type === 'over') {
    drop(room, 'clock');
    go(w, 'results');
  } else if (move.type === 'bid' && match.step.type === 'auction') {
    set(room, { kind: 'clock', at: now + AFTER_BID });
  } else if (!KEEPS_CLOCK.has(move.type) || !sameDecision) {
    set(room, { kind: 'clock', at: now + CLOCK[clockKind(match.step)] });
  }

  const clock = clockOf(room);
  if (!room.finishing) tell(w, null, () => ({ t: 'events', events: result.events, match: shown(match), clock, now }));
  if (match.step.type === 'over') tellSnapshot(w);
  return true;
}

function resume(w: Work): void {
  if (!go(w, 'playing')) return;
  set(w.room, { kind: 'clock', at: w.now + w.room.clockLeft });
  tellSnapshot(w);
}

// ---------------------------------------------------------------- Seats

function chooseHost(room: Room): void {
  const people = room.seats.filter((seat) => !isPlayedByBot(seat));
  if (people.some(({ id }) => id === room.host)) return;
  room.host = (people.find(({ connected }) => connected) ?? people[0] ?? room.seats.find(({ bot }) => !bot))?.id ?? null;
}

function freePiece({ seats }: Room, wanted?: Piece): Piece {
  const free = PIECES.filter((piece) => seats.every((seat) => seat.piece !== piece));
  return free.find((piece) => piece === wanted) ?? free[0]!;
}

/** `sharp` only on request. Everybody else has one of the other two styles, people as well, for when a bot stands in. */
function addSeat(room: Room, seat: Pick<Seat, 'name' | 'piece' | 'bot' | 'tokenHash'>, sharp = false): Seat {
  const added: Seat = {
    ...seat,
    id: `s${room.nextSeat++}`,
    ready: seat.bot,
    connected: false,
    standIn: false,
    style: sharp ? 'sharp' : randomBelow(2) === 0 ? 'careful' : 'bold',
    lastAction: null,
    left: false,
  };
  room.seats.push(added);
  return added;
}

/** Frees the seat in the lobby. During a match a bot keeps it, for good. */
function remove(w: Work, seat: Seat): void {
  const { room } = w;
  w.changed = true;
  w.closing.push({ seat: seat.id, code: CLOSE.removed });
  if (room.phase === 'lobby') room.seats = room.seats.filter((other) => other !== seat);
  else Object.assign(seat, { bot: true, standIn: false, connected: false, tokenHash: null, left: true });
  if (room.seats.every(({ bot }) => bot)) return void go(w, 'closed');
  chooseHost(room);
  tellPresence(w);
}

/** Gives a known token its seat back, or a new person a free seat. Returns a close code when there is none. */
export function join(w: Work, { name, piece }: { name: string; piece: Piece }, tokenHash: string): Seat | number {
  const { room } = w;
  const known = room.seats.find((seat) => seat.tokenHash === tokenHash);
  if (known) return known;
  if (room.phase !== 'lobby') return CLOSE.matchStarted;
  if (room.seats.length >= MAX_SEATS) return CLOSE.roomFull;
  const seat = addSeat(room, { name, piece: freePiece(room, piece), bot: false, tokenHash });
  chooseHost(room);
  w.changed = true;
  return seat;
}

/** Compares the seats with the sockets that are really open, so a socket lost without a word is noticed too. */
export function updatePresence(w: Work, open: Set<string>): void {
  let changed = false;
  for (const seat of w.room.seats) {
    if (seat.bot || seat.connected === open.has(seat.id)) continue;
    seat.connected = !seat.connected;
    changed = true;
    if (seat.connected && seat.standIn) {
      seat.standIn = false;
      drop(w.room, 'bot', 'clock'); // the person gets the full time for the decision that is open now
    }
  }
  if (!changed) return;
  w.changed = true;
  tellPresence(w);
}

// ---------------------------------------------------------------- Messages

/**
 * In an auction several people press at the same time, so somebody else may have been quicker. What was meant for the
 * auction that is running still counts, and the rules decide whether it is still possible.
 */
const isForThisAuction = ({ match, auction }: Room, revision: number, { type }: Move): boolean =>
  match!.step.type === 'auction' && (type === 'bid' || type === 'pass') && auction !== undefined && auction <= revision && revision < match!.revision;

export function handle(w: Work, seat: Seat, message: Exclude<ClientMessage, { t: 'plazaMove' }>): void {
  const { room } = w;
  const isHost = room.host === seat.id;
  const inLobby = room.phase === 'lobby';
  const refuse = (code: ErrorCode = 'notAllowed', id: string | null = null) => tell(w, seat.id, () => ({ t: 'error', code, id }));
  const changeLobby = (allowed: boolean, change: () => void) => {
    if (!allowed || !inLobby) return refuse();
    change();
    w.changed = true;
    tellSnapshot(w);
  };

  switch (message.t) {
    case 'action': {
      const { id, revision, move } = message;
      if (seat.lastAction === id) return; // sent again, already done
      if (room.phase !== 'playing') return refuse('notAllowed', id);
      const isLate = revision !== room.match!.revision;
      const counts = !isLate || isForThisAuction(room, revision, move);
      if (counts && act(w, room.match!.players.findIndex((player) => player.id === seat.id), move)) {
        seat.lastAction = id;
        return;
      }
      if (!isLate) return refuse('illegalMove', id);
      refuse('stale', id);
      return tellSnapshot(w, seat.id);
    }
    case 'emote':
      return tell(w, null, () => ({ t: 'emote', seat: seat.id, emote: message.emote }));
    case 'chat':
      return tell(w, null, () => ({ t: 'chat', seat: seat.id, text: message.text })); // passed on, and kept nowhere

    case 'setProfile':
      if (inLobby && room.seats.some((other) => other !== seat && other.piece === message.piece)) return refuse('pieceTaken');
      return changeLobby(true, () => Object.assign(seat, { name: message.name, piece: message.piece }));
    case 'setReady':
      return changeLobby(true, () => (seat.ready = message.ready));
    case 'configure':
      return changeLobby(isHost, () => (room.mode = message.mode));
    case 'addBot': {
      if (isHost && inLobby && room.seats.length >= MAX_SEATS) return refuse('roomFull');
      const name = BOT_NAMES.find((candidate) => room.seats.every((other) => other.name !== candidate))!;
      return changeLobby(isHost, () => addSeat(room, { name, piece: freePiece(room), bot: true, tokenHash: null }, message.sharp));
    }
    case 'removeSeat': {
      const target = room.seats.find(({ id }) => id === message.seat);
      if (!target || (target !== seat && !(isHost && inLobby))) return refuse();
      return remove(w, target);
    }

    case 'start': {
      const ready = room.seats.length >= 2 && room.seats.every((other) => other.ready || other === seat);
      if (!isHost || !inLobby || !ready || !go(w, 'playing')) return refuse(); // paused may go to playing too, but only by resuming
      room.match = createMatch({ mode: room.mode, players: room.seats.map(({ id }) => id) }, randomBelow);
      room.tally = newTally();
      room.payments = [];
      room.pausesLeft = PAUSES;
      room.finishing = false;
      return tellSnapshot(w);
    }
    case 'pause': {
      const alone = isAlone(room);
      if (!alone && !(isHost && room.pausesLeft > 0)) return refuse();
      const left = (room.timers.find(({ kind }) => kind === 'clock')?.at ?? w.now) - w.now;
      if (!go(w, 'paused')) return refuse();
      if (!alone) room.pausesLeft--;
      room.clockLeft = left;
      return tellSnapshot(w);
    }
    case 'resume':
      if (room.phase !== 'paused' || !(isHost || isAlone(room))) return refuse();
      return resume(w);
    case 'rematch':
      // Somebody else asked first. Whoever wants another match is ready for it.
      if (inLobby) return changeLobby(true, () => (seat.ready = true));
      if (!go(w, 'lobby')) return refuse();
      room.match = null;
      room.payments = [];
      room.seats = room.seats.filter(({ left }) => !left);
      for (const other of room.seats) Object.assign(other, { ready: other.bot || other === seat, standIn: false, lastAction: null });
      chooseHost(room);
      return tellSnapshot(w);

    case 'finish': {
      // Somebody who has only lost the connection may come back, so they still count as a person.
      const onlyBots = room.phase === 'playing' && room.match!.players.every(({ out }, index) => out !== null || seatOf(room, index).bot);
      if (!isHost || !onlyBots) return refuse();
      room.finishing = true;
      drop(room, 'bot');
      w.changed = true;
      return;
    }

    case 'hello':
      return refuse();
  }
}
