import { CLOSE, createdRoomSchema, nicknameSchema, parseServerMessage, PIECES, roomCodeSchema } from '@juragan/protocol';
import type { ClientMessageInput, Snapshot } from '@juragan/protocol';
import { signal } from '@preact/signals';
import type { TextKey } from './i18n';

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

export const status = signal<'idle' | 'connecting' | 'open'>('idle');
export const roomCode = signal('');
export const nickname = signal(recall('name') ?? '');
/** The room as the server last described it. */
export const room = signal<Snapshot | null>(null);
export const mySeat = signal('');
export const lastRoll = signal<[number, number] | null>(null);
export const problem = signal<TextKey | null>(null);

let socket: WebSocket | null = null;
let actions = 0;

const WHY: Record<number, TextKey> = {
  [CLOSE.roomNotFound]: 'notFound',
  [CLOSE.roomFull]: 'roomFull',
  [CLOSE.matchStarted]: 'matchStarted',
  [CLOSE.replaced]: 'replaced',
  [CLOSE.removed]: 'removed',
};

function fail(key: TextKey): void {
  status.value = 'idle';
  problem.value = key;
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

  problem.value = null;
  status.value = 'connecting';
  roomCode.value = code.data;
  room.value = null;
  lastRoll.value = null;
  const tokenKey = `token:${code.data}`;

  socket?.close();
  const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${code.data}/ws`);
  socket = ws;

  ws.addEventListener('open', () => {
    if (ws === socket) send({ t: 'hello', token: recall(tokenKey), name: nickname.value, piece: PIECES[0] });
  });
  ws.addEventListener('message', ({ data }) => {
    if (ws !== socket) return;
    const message = parseServerMessage(String(data));
    if (!message) return ws.close(); // probably a newer server; the close handler tells the player
    const known = room.value;
    switch (message.t) {
      case 'welcome':
        remember(tokenKey, message.token);
        mySeat.value = message.seat;
        room.value = message.snapshot;
        status.value = 'open';
        break;
      case 'snapshot':
        room.value = message.snapshot;
        break;
      case 'presence':
        if (known) room.value = { ...known, host: message.host, seats: message.seats };
        break;
      case 'clock':
        if (known) room.value = { ...known, clock: message.clock, now: message.now };
        break;
      case 'events': {
        if (known) room.value = { ...known, match: message.match, clock: message.clock, now: message.now };
        const rolled = message.events.findLast((event) => event.type === 'diceRolled');
        if (rolled?.type === 'diceRolled') lastRoll.value = rolled.dice;
      }
    }
  });
  // Reconnecting by itself comes in phase 05. A failed connection also ends here.
  ws.addEventListener('close', ({ code: reason }) => {
    if (ws === socket) fail(WHY[reason] ?? 'lost');
  });
}

export function send(message: ClientMessageInput): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

export function act(move: Extract<ClientMessageInput, { t: 'action' }>['move']): void {
  const match = room.value?.match;
  if (match) send({ t: 'action', id: `${match.revision}-${actions++}`, revision: match.revision, move });
}
