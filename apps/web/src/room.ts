import { CLOSE, createdRoomSchema, parseServerMessage, roomCodeSchema, type ClientMessage, type Roll } from '@juragan/protocol';
import { signal } from '@preact/signals';
import type { TextKey } from './i18n';

export const status = signal<'idle' | 'connecting' | 'open'>('idle');
export const roomCode = signal('');
export const lastRoll = signal<Roll | null>(null);
export const problem = signal<TextKey | null>(null);

let socket: WebSocket | null = null;

function fail(key: TextKey): void {
  status.value = 'idle';
  problem.value = key;
}

export async function createRoom(): Promise<void> {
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

  problem.value = null;
  status.value = 'connecting';
  roomCode.value = code.data;
  lastRoll.value = null;

  socket?.close();
  const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${code.data}/ws`);
  socket = ws;

  ws.addEventListener('message', ({ data }) => {
    if (ws !== socket) return;
    const message = parseServerMessage(String(data));
    if (!message) return ws.close(); // probably a newer server; the close handler tells the player
    if (message.t === 'welcome') {
      status.value = 'open';
      lastRoll.value = message.lastRoll;
    } else {
      lastRoll.value = message.roll;
    }
  });
  // Reconnecting by itself comes in phase 05. A failed connection also ends here.
  ws.addEventListener('close', ({ code: reason }) => {
    if (ws === socket) fail(reason === CLOSE.roomNotFound ? 'notFound' : 'lost');
  });
}

export function roll(): void {
  const message: ClientMessage = { t: 'roll' };
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}
