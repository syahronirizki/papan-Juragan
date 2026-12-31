import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { newRoomCode, PIECES, parseServerMessage } from '@juragan/protocol';
import type { ClientMessageInput, ServerMessage, Snapshot } from '@juragan/protocol';
import type { Move } from '@juragan/engine';
import type { Room } from '../src/room.ts';

export type Stub = ReturnType<typeof env.ROOMS.getByName>;
type Of<T extends ServerMessage['t']> = Extract<ServerMessage, { t: T }>;

export async function newRoom(): Promise<Stub> {
  const room = env.ROOMS.getByName(newRoomCode());
  const { status } = await room.fetch('https://room/', { method: 'POST' });
  if (status !== 201) throw new Error(`room not created: ${status}`);
  return room;
}

/** A player on a real socket. `view` follows every message, the way the web client does. */
export class Player {
  readonly log: ServerMessage[] = [];
  readonly raw: string[] = [];
  readonly closed: Promise<number>;
  view!: Snapshot;
  seat = '';
  token = '';
  private actions = 0;
  private wake = new Set<() => void>();

  readonly socket: WebSocket;
  private sent: number[] = [];

  constructor(socket: WebSocket) {
    this.socket = socket;
    this.closed = new Promise((resolve) => socket.addEventListener('close', ({ code }) => resolve(code)));
    socket.addEventListener('message', ({ data }) => this.receive(String(data)));
    socket.accept();
  }

  private receive(raw: string): void {
    this.raw.push(raw);
    if (raw !== 'pong') {
      const message = parseServerMessage(raw);
      if (!message) throw new Error(`outside the protocol: ${raw}`);
      this.log.push(message);
      if (message.t === 'welcome') Object.assign(this, { seat: message.seat, token: message.token, view: message.snapshot });
      if (message.t === 'snapshot') this.view = message.snapshot;
      if (message.t === 'presence') Object.assign(this.view, { host: message.host, seats: message.seats });
      if (message.t === 'clock') Object.assign(this.view, { clock: message.clock, now: message.now });
      if (message.t === 'events') Object.assign(this.view, { match: message.match, clock: message.clock, now: message.now });
    }
    for (const wake of this.wake) wake();
  }

  /** Waits when needed, to stay below the 20 messages per second the server allows. */
  async pace(): Promise<void> {
    while (this.sent.filter((at) => at > Date.now() - 1100).length >= 18) await new Promise((resolve) => setTimeout(resolve, 20));
  }

  send(message: ClientMessageInput): void {
    this.sent.push(Date.now());
    this.socket.send(JSON.stringify(message));
  }

  /** Waits until something is true, checking after every message. */
  until(what: string, check: () => unknown): Promise<void> {
    return new Promise((resolve, reject) => {
      const look = () => {
        if (!check()) return;
        this.wake.delete(look);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(() => {
        this.wake.delete(look);
        reject(new Error(`waited too long: ${what}. Last: ${this.raw.at(-1)}`));
      }, 5000);
      this.wake.add(look);
      look();
    });
  }

  /** The next message of this type that has not arrived yet. */
  async next<T extends ServerMessage['t']>(t: T): Promise<Of<T>> {
    const from = this.log.length;
    const found = () => this.log.slice(from).find((message): message is Of<T> => message.t === t);
    await this.until(`message ${t}`, found);
    return found()!;
  }

  /** This player's index in the match. */
  get index(): number {
    return this.view.match!.players.findIndex(({ id }) => id === this.seat);
  }

  async act(move: Move, revision = this.view.match!.revision): Promise<void> {
    await this.pace();
    this.send({ t: 'action', id: `${revision}-${this.actions++}`, revision, move });
    await this.until(`${move.type} accepted`, () => this.view.match!.revision > revision);
  }
}

export async function connect(room: Stub): Promise<Player> {
  const response = await room.fetch('https://room/', { headers: { Upgrade: 'websocket', Origin: 'https://room' } });
  if (!response.webSocket) throw new Error(`expected a socket, got ${response.status}`);
  return new Player(response.webSocket);
}

export async function join(room: Stub, name: string, token: string | null = null): Promise<Player> {
  const player = await connect(room);
  player.send({ t: 'hello', token, name, piece: PIECES[0] });
  await player.until('welcome', () => player.seat);
  return player;
}

/** Two people in a running match. `turn` is the one who moves first. */
export async function startMatch(bots = 0) {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  for (let i = 0; i < bots; i++) ani.send({ t: 'addBot' });
  budi.send({ t: 'setReady', ready: true });
  await ani.until('everyone ready', () => ani.view.seats.length === 2 + bots && ani.view.seats.every((seat) => seat.ready || seat.id === ani.seat));
  ani.send({ t: 'start' });
  for (const player of [ani, budi]) await player.until('start', () => player.view.phase === 'playing');
  const [turn, other] = ani.view.match!.turn === ani.index ? [ani, budi] : [budi, ani];
  return { room, ani, budi, turn, other };
}

export const read = (room: Stub): Promise<Room> =>
  runInDurableObject(room, (_, { storage }) => JSON.parse(storage.sql.exec<{ data: string }>('SELECT data FROM room').one().data) as Room);

/** Puts the room in a situation that would take many turns to reach. */
export const edit = (room: Stub, change: (state: Room) => void): Promise<void> =>
  runInDurableObject(room, (_, { storage }) => {
    const state = JSON.parse(storage.sql.exec<{ data: string }>('SELECT data FROM room').one().data) as Room;
    change(state);
    storage.sql.exec('UPDATE room SET data = ?', JSON.stringify(state));
  });

/** Lets the earliest deadline pass now, by moving everything the room waits for closer. */
export async function expire(room: Stub): Promise<void> {
  await edit(room, ({ timers }) => {
    const wait = Math.max(0, Math.min(...timers.map(({ at }) => at)) - Date.now());
    for (const timer of timers) timer.at -= wait;
  });
  if (!(await runDurableObjectAlarm(room))) throw new Error('no alarm was set');
}
