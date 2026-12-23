import { DurableObject } from 'cloudflare:workers';
import { CLOSE, parseClientMessage, randomBelow, type Roll, type ServerMessage } from '@juragan/protocol';

const IDLE_MS = 2 * 60 * 60 * 1000;

interface Room {
  lastRoll: Roll | null;
}

/** One object per room code. Holds nothing in memory, so hibernation and eviction lose nothing. */
export class GameRoom extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered by the runtime without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // Pages reaches this object from another Worker, so the interface is fetch rather than RPC:
  // RPC does not cross two separate `wrangler dev` processes.
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') return this.join();
    if (request.method === 'POST') return this.create();
    return new Response(null, { status: 404 });
  }

  private async create(): Promise<Response> {
    if (await this.load()) return new Response(null, { status: 409 });
    await this.save({ lastRoll: null });
    return new Response(null, { status: 201 });
  }

  private async join(): Promise<Response> {
    const room = await this.load();
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (room) {
      await this.postponeCleanup();
      server.send(encode({ t: 'welcome', lastRoll: room.lastRoll }));
    } else {
      server.close(CLOSE.roomNotFound, 'room not found');
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!parseClientMessage(raw)) return ws.close(CLOSE.badMessage, 'bad message');
    const room = await this.load();
    if (!room) return ws.close(CLOSE.roomNotFound, 'room not found');

    const roll: Roll = { n: (room.lastRoll?.n ?? 0) + 1, dice: [randomBelow(6) + 1, randomBelow(6) + 1] };
    await this.save({ lastRoll: roll }); // store first, then tell everyone
    const message = encode({ t: 'rolled', roll });
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState === WebSocket.OPEN) socket.send(message);
    }
  }

  /** The only alarm: two hours without a join or a roll ends the room. */
  override async alarm(): Promise<void> {
    for (const socket of this.ctx.getWebSockets()) socket.close(CLOSE.roomNotFound, 'room expired');
    await this.ctx.storage.deleteAll();
  }

  private load(): Promise<Room | undefined> {
    return this.ctx.storage.get<Room>('room');
  }

  private async save(room: Room): Promise<void> {
    await this.ctx.storage.put('room', room);
    await this.postponeCleanup();
  }

  private postponeCleanup(): Promise<void> {
    return this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
  }
}

function encode(message: ServerMessage): string {
  return JSON.stringify(message);
}

export default {
  fetch: () => new Response(null, { status: 404 }),
} satisfies ExportedHandler<Env>;
