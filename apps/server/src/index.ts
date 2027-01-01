import { DurableObject } from 'cloudflare:workers';
import { newTally } from '@juragan/engine';
import { CLOSE, EMOTE_GAP, isSameOrigin, MAX_MESSAGES_PER_SECOND, parseClientMessage, randomBelow } from '@juragan/protocol';
import type { ClientMessage, ServerMessage } from '@juragan/protocol';
import { enter, goTo, newsOf, newSquare, push, takeCoin } from './plaza.ts';
import type { Square, Visit } from './plaza.ts';
import { finish, handle, join, newRoom, nextDeadline, snapshot, tick, updatePresence, work } from './room.ts';
import type { Room, Work } from './room.ts';

const MAX_SOCKETS = 16;

/** Kept with the socket by the runtime, so it survives hibernation. Absent until the player said hello. */
interface Attachment {
  seat: string;
  /** Coins from the Plaza. */
  coins: number;
  /** Only while this player is on the Plaza. */
  visit?: Visit;
  /** The same for everyone. Every socket has it, so that it stays as long as anyone does. */
  square?: Square;
}
type Rates = WeakMap<WebSocket, { since: number; count: number }>;
type Seated = { socket: WebSocket; is: Attachment };

/**
 * One object per room code. The room lives in one SQLite row and is read again for every message, so
 * hibernation and eviction lose nothing.
 */
export class GameRoom extends DurableObject<Env> {
  /** Messages in the current second. Losing this on hibernation is harmless: a busy socket keeps the object awake. */
  private readonly rates: Rates = new WeakMap();
  /** The same over a longer time, for the steps on the Plaza: a slow line holds some back and brings them all at once. */
  private readonly longRates: Rates = new WeakMap();
  /** When each seat last sent an emote. Forgotten when the object sleeps, and nobody floods a sleeping room. */
  private readonly emotes = new Map<string, number>();
  /** Whether the Plaza is open, to know that without reading the room. null right after waking up. */
  private inLobby: boolean | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered by the runtime without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // Pages reaches this object from another Worker, so the interface is fetch rather than RPC:
  // RPC does not cross two separate `wrangler dev` processes.
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      return isSameOrigin(request) ? this.accept() : new Response(null, { status: 403 });
    }
    if (request.method === 'POST') return this.create();
    return new Response(null, { status: 404 });
  }

  private create(): Response {
    if (this.load()) return new Response(null, { status: 409 });
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, data TEXT NOT NULL)');
    this.save(newRoom(Date.now()));
    return new Response(null, { status: 201 });
  }

  private accept(): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    const sockets = this.ctx.getWebSockets();
    this.ctx.acceptWebSocket(server);
    if (!this.load()) server.close(CLOSE.roomNotFound, 'room not found');
    else if (sockets.length >= MAX_SOCKETS) {
      for (const socket of sockets) if (!seatOf(socket)) socket.close(CLOSE.tooFast, 'too many connections');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (ws.readyState !== WebSocket.OPEN) return; // already refused, the rest of its messages do not count
    const message = parseClientMessage(raw);
    if (isTooFast(this.longRates, ws, 3) || (message?.t !== 'plazaMove' && isTooFast(this.rates, ws, 1))) return ws.close(CLOSE.tooFast, 'too many messages');
    const seat = seatOf(ws);
    // Hello comes first, and only once.
    if (!message || (message.t === 'hello') === (seat !== undefined)) return ws.close(CLOSE.badMessage, 'bad message');
    if (message.t === 'hello') return this.hello(ws, message);

    if (message.t === 'plazaMove') return this.stroll(ws, message);

    const w = this.open();
    const from = w?.room.seats.find(({ id }) => id === seat);
    if (!w || !from) return ws.close(CLOSE.roomNotFound, 'room not found');
    if ((message.t === 'emote' || message.t === 'chat') && this.isTooSoon(from.id)) return;
    handle(w, from, message);
    this.commit(w);
    if (message.t === 'start' && !this.inLobby) for (const { socket, is } of this.seated()) keep(socket, { seat: is.seat, coins: is.coins });
  }

  /**
   * A step on the Plaza. It touches nothing but what is kept with the sockets: the room is not changed, stored or,
   * apart from the first step, even read.
   */
  private stroll(ws: WebSocket, { at, crates }: Extract<ClientMessage, { t: 'plazaMove' }>): void {
    if (this.inLobby === null) this.load();
    if (!this.inLobby) return; // sent before the player heard that the match has started
    const everyone = this.seated();
    const me = everyone.find(({ socket }) => socket === ws)!.is;
    const others = everyone.filter(({ socket, is }) => socket !== ws && is.visit);
    if (!at) return this.goHome(ws);

    const [now, first] = [Date.now(), !me.visit];
    const visit = (me.visit ??= enter(this.load()!.seats.findIndex(({ id }) => id === me.seat), now));
    const square = (me.square ??= everyone.find(({ is }) => is.square)?.is.square ?? newSquare());
    const there = goTo(visit, at, now);
    const { pushed, refused } = push(square, crates, there ? visit.at : null, me.seat, now);
    const found = there && takeCoin(square, visit.at, randomBelow);
    if (found) me.coins++;
    if (pushed.length > 0 || found) for (const { socket, is } of everyone) keep(socket, { ...is, square });
    keep(ws, me);

    const purses = found ? [{ seat: me.seat, coins: me.coins }] : [];
    const mine = { seat: me.seat, at: visit.at };
    if (first) {
      const tokens = others.map(({ is }) => ({ seat: is.seat, at: is.visit!.at }));
      tellPlaza([ws], { tokens: there ? tokens : [...tokens, mine], crates: [...square.crates.map(newsOf), ...refused], coins: square.coins, purses: pursesOf(everyone) });
    } else if (!there || refused.length > 0 || found) {
      tellPlaza([ws], { tokens: there ? [] : [mine], crates: refused, coins: found ? square.coins : null, purses });
    }
    if (there || first) tellPlaza(others.map(({ socket }) => socket), { tokens: [mine], crates: pushed, coins: found ? square.coins : null, purses });
    // The count is shown in the lobby as well.
    if (found) tellPlaza(everyone.flatMap(({ socket, is }) => (is.visit || socket === ws ? [] : [socket])), { tokens: [], crates: [], coins: null, purses });
  }

  /** Off the Plaza, on foot or because the connection is gone. */
  private goHome(ws: WebSocket): void {
    const is = ws.deserializeAttachment() as Attachment | null;
    if (!is?.visit) return;
    if (ws.readyState === WebSocket.OPEN) keep(ws, { ...is, visit: undefined });
    const others = this.seated().filter((other) => other.socket !== ws && other.is.visit);
    if (others.some((other) => other.is.seat === is.seat)) return; // already back, on another connection
    tellPlaza(others.map(({ socket }) => socket), { tokens: [{ seat: is.seat, at: null }], crates: [], coins: null, purses: [] });
  }

  private seated(): Seated[] {
    return this.ctx.getWebSockets().flatMap((socket) => {
      const is = socket.readyState === WebSocket.OPEN && (socket.deserializeAttachment() as Attachment | null);
      return is ? [{ socket, is }] : [];
    });
  }

  private async hello(ws: WebSocket, { token, name, piece }: Extract<ClientMessage, { t: 'hello' }>): Promise<void> {
    const fresh = hex(crypto.getRandomValues(new Uint8Array(16)));
    // Hashed before the room is read: this waits, and nothing may change between reading and storing.
    const [knownHash, freshHash] = [token && (await sha256(token)), await sha256(fresh)];
    // Hashing let other messages in, so look again: a second hello must not take a second seat.
    if (ws.readyState !== WebSocket.OPEN) return;
    if (seatOf(ws) !== undefined) return ws.close(CLOSE.badMessage, 'bad message');
    const w = this.open();
    if (!w) return ws.close(CLOSE.roomNotFound, 'room not found');
    const isKnown = w.room.seats.some(({ tokenHash }) => tokenHash === knownHash && knownHash !== null);
    const seat = join(w, { name, piece }, isKnown ? knownHash! : freshHash);
    if (typeof seat === 'number') return ws.close(seat, 'no seat');

    for (const other of this.ctx.getWebSockets()) {
      if (other !== ws && seatOf(other) === seat.id) other.close(CLOSE.replaced, 'connected somewhere else');
    }
    const others = this.seated().map(({ is }) => is);
    keep(ws, { seat: seat.id, coins: 0, square: others.find(({ square }) => square)?.square });
    updatePresence(w, this.openSeats());
    w.out.unshift({
      to: seat.id,
      make: () => ({ t: 'welcome', seat: seat.id, token: isKnown ? token! : fresh, snapshot: snapshot(w) }),
    });
    this.commit(w);
    const purses = pursesOf(this.seated());
    if (purses.length > 0) tellPlaza([ws], { tokens: [], crates: [], coins: null, purses });
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    this.goHome(ws);
    ws.close();
    const w = this.open(ws);
    if (w) this.commit(w);
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    return this.webSocketClose(ws);
  }

  /**
   * The only alarm, always set to the earliest deadline. It may come a few milliseconds early. It may also come for a
   * deadline that was moved while it was on its way: then nothing has passed, and it is only set again.
   */
  override async alarm(): Promise<void> {
    const room = this.load();
    if (!room) return void (await this.ctx.storage.deleteAll());
    room.alarmAt = null; // used up
    const [now, deadline] = [Date.now(), nextDeadline(room)];
    const w = work(room, deadline - now < 1000 ? Math.max(now, deadline) : now);
    updatePresence(w, this.openSeats());
    tick(w);
    w.changed = true; // the alarm has to be set again
    this.commit(w);
  }

  // ---------------------------------------------------------------- Load, store, tell

  /** Reads the room and notices sockets that went away, for example during a code update. */
  private open(closing?: WebSocket): Work | null {
    const room = this.load();
    if (!room) return null;
    const w = work(room, Date.now());
    updatePresence(w, this.openSeats(closing));
    return w;
  }

  /** Stores first, then tells everyone. */
  private commit(w: Work): void {
    finish(w);
    if (w.room.phase === 'closed') return this.closeRoom(w);
    if (w.changed) this.save(w.room);
    const sockets = this.ctx.getWebSockets().filter((socket) => socket.readyState === WebSocket.OPEN && seatOf(socket));
    for (const { to, make } of w.out) {
      const text = JSON.stringify(make());
      for (const socket of sockets) if (to === null || seatOf(socket) === to) socket.send(text);
    }
    for (const { seat, code } of w.closing) {
      for (const socket of sockets) if (seatOf(socket) === seat) socket.close(code, 'left the room');
    }
  }

  private closeRoom(w: Work): void {
    for (const socket of this.ctx.getWebSockets()) {
      const code = w.closing.find(({ seat }) => seat === seatOf(socket))?.code ?? CLOSE.roomNotFound;
      socket.close(code, 'room closed');
    }
    void this.ctx.storage.deleteAlarm();
    void this.ctx.storage.deleteAll();
  }

  private load(): Room | null {
    const { sql } = this.ctx.storage;
    // An unknown code must not create a table, or guessing codes would fill the storage.
    if (sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'room'").toArray().length === 0) return null;
    const row = sql.exec<{ data: string }>('SELECT data FROM room').toArray()[0];
    if (!row) return null;
    const room = JSON.parse(row.data) as Room;
    room.tally ??= newTally(); // stored before there were highlights
    room.payments ??= []; // stored before 1.0.9
    this.inLobby = room.phase === 'lobby';
    return room;
  }

  private save(room: Room): void {
    const at = nextDeadline(room);
    if (at !== room.alarmAt) void this.ctx.storage.setAlarm(at);
    room.alarmAt = at;
    this.inLobby = room.phase === 'lobby';
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO room (id, data) VALUES (1, ?)', JSON.stringify(room));
  }

  // ---------------------------------------------------------------- Sockets

  private openSeats(except?: WebSocket): Set<string> {
    const open = this.ctx.getWebSockets().filter((socket) => socket !== except && socket.readyState === WebSocket.OPEN);
    return new Set(open.map(seatOf).filter((seat) => seat !== undefined));
  }

  private isTooSoon(seat: string): boolean {
    const now = Date.now();
    if (now - (this.emotes.get(seat) ?? 0) < EMOTE_GAP) return true;
    this.emotes.set(seat, now);
    return false;
  }
}

function isTooFast(rates: Rates, ws: WebSocket, seconds: number): boolean {
  const now = Date.now();
  const rate = rates.get(ws);
  if (!rate || now - rate.since >= seconds * 1000) {
    rates.set(ws, { since: now, count: 1 });
    return false;
  }
  return ++rate.count > MAX_MESSAGES_PER_SECOND * seconds;
}

const seatOf = (socket: WebSocket): string | undefined => (socket.deserializeAttachment() as Attachment | null)?.seat;

const keep = (socket: WebSocket, attachment: Attachment): void => socket.serializeAttachment(attachment);

const pursesOf = (everyone: Seated[]) => everyone.flatMap(({ is: { seat, coins } }) => (coins > 0 ? [{ seat, coins }] : []));

function tellPlaza(sockets: WebSocket[], state: Omit<Extract<ServerMessage, { t: 'plazaState' }>, 't'>): void {
  const text = JSON.stringify({ t: 'plazaState', ...state });
  for (const socket of sockets) socket.send(text);
}

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function sha256(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

export default {
  fetch: () => new Response(null, { status: 404 }),
} satisfies ExportedHandler<Env>;
