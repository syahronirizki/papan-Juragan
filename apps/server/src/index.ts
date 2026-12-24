import { DurableObject } from 'cloudflare:workers';
import { newTally } from '@juragan/engine';
import { CLOSE, EMOTE_GAP, isSameOrigin, MAX_MESSAGES_PER_SECOND, parseClientMessage } from '@juragan/protocol';
import type { ClientMessage } from '@juragan/protocol';
import { finish, handle, join, newRoom, nextDeadline, snapshot, tick, updatePresence, work } from './room.ts';
import type { Room, Work } from './room.ts';

const MAX_SOCKETS = 16;

/** Kept with the socket by the runtime, so it survives hibernation. Absent until the player said hello. */
interface Attachment {
  seat: string;
}

/**
 * One object per room code. The room lives in one SQLite row and is read again for every message, so
 * hibernation and eviction lose nothing.
 */
export class GameRoom extends DurableObject<Env> {
  /** Messages in the current second. Losing this on hibernation is harmless: a busy socket keeps the object awake. */
  private rates = new WeakMap<WebSocket, { since: number; count: number }>();
  /** When each seat last sent an emote. Forgotten when the object sleeps, and nobody floods a sleeping room. */
  private readonly emotes = new Map<string, number>();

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
    if (this.isTooFast(ws)) return ws.close(CLOSE.tooFast, 'too many messages');
    const message = parseClientMessage(raw);
    const seat = seatOf(ws);
    // Hello comes first, and only once.
    if (!message || (message.t === 'hello') === (seat !== undefined)) return ws.close(CLOSE.badMessage, 'bad message');
    if (message.t === 'hello') return this.hello(ws, message);

    const w = this.open();
    const from = w?.room.seats.find(({ id }) => id === seat);
    if (!w || !from) return ws.close(CLOSE.roomNotFound, 'room not found');
    if (message.t === 'emote' && this.isTooSoon(from.id)) return;
    handle(w, from, message);
    this.commit(w);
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
    ws.serializeAttachment({ seat: seat.id } satisfies Attachment);
    updatePresence(w, this.openSeats());
    w.out.unshift({
      to: seat.id,
      make: () => ({ t: 'welcome', seat: seat.id, token: isKnown ? token! : fresh, snapshot: snapshot(w) }),
    });
    this.commit(w);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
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
    return room;
  }

  private save(room: Room): void {
    const at = nextDeadline(room);
    if (at !== room.alarmAt) void this.ctx.storage.setAlarm(at);
    room.alarmAt = at;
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

  private isTooFast(ws: WebSocket): boolean {
    const now = Date.now();
    const rate = this.rates.get(ws);
    if (!rate || now - rate.since >= 1000) {
      this.rates.set(ws, { since: now, count: 1 });
      return false;
    }
    return ++rate.count > MAX_MESSAGES_PER_SECOND;
  }
}

const seatOf = (socket: WebSocket): string | undefined => (socket.deserializeAttachment() as Attachment | null)?.seat;

const hex = (bytes: Uint8Array): string => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function sha256(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

export default {
  fetch: () => new Response(null, { status: 404 }),
} satisfies ExportedHandler<Env>;
