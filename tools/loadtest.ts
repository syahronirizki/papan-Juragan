// Opens rooms of four players over real sockets, plays, and reports how fast the server answers.
// Usage: npm run loadtest [rooms] [seconds] [address]     needs a running game: npm run dev
import { chooseMove, waitingFor } from '@juragan/engine';
import type { PublicState } from '@juragan/engine';
import { createdRoomSchema, parseServerMessage, PIECES, randomBelow } from '@juragan/protocol';
import type { ClientMessageInput, ServerMessage } from '@juragan/protocol';
import { setTimeout as sleep } from 'node:timers/promises';

const rooms = Number(process.argv[2] ?? 25);
const seconds = Number(process.argv[3] ?? 40);
const address = process.argv[4] ?? 'http://localhost:8788';
const THINK_MS = 250; // keeps every socket under 20 messages per second
const LIMIT_MS = 150;

const latencies: number[] = [];
const problems = new Map<string, number>();
const report = (problem: string) => problems.set(problem, (problems.get(problem) ?? 0) + 1);
let stopping = false;
let finished = 0;

class Client {
  match: PublicState | null = null;
  seat = '';
  private pending: { id: string; sentAt: number } | null = null;
  private actions = 0;
  private readonly socket: WebSocket;

  constructor(code: string, name: string, onMessage: (message: ServerMessage) => void) {
    // Node's WebSocket accepts headers, which a browser fills in by itself.
    const options = { headers: { Origin: new URL(address).origin } } as unknown as string[];
    this.socket = new WebSocket(`${address.replace(/^http/, 'ws')}/api/rooms/${code}/ws`, options);
    this.socket.addEventListener('open', () => this.send({ t: 'hello', token: null, name, piece: PIECES[0] }));
    this.socket.addEventListener('error', () => report('socket error'));
    this.socket.addEventListener('close', ({ code: reason }) => stopping || report(`socket closed: ${reason}`));
    this.socket.addEventListener('message', ({ data }) => {
      const message = parseServerMessage(String(data));
      if (!message) return report('message outside the protocol');
      if (message.t === 'welcome') this.seat = message.seat;
      if (message.t === 'welcome' || message.t === 'snapshot') this.match = message.snapshot.match;
      if (message.t === 'events') this.match = message.match;
      // During an auction several people act on the same revision, so one of them is late. That is an answer, not a fault.
      if (message.t === 'error' && message.code !== 'stale') report(`refused: ${message.code}`);
      if (message.t === 'events' || message.t === 'error') this.answered(message);
      onMessage(message);
      if (message.t === 'events' || message.t === 'snapshot') void this.play();
    });
  }

  private answered(message: ServerMessage): void {
    if (!this.pending || (message.t === 'error' && message.id !== this.pending.id)) return;
    latencies.push(performance.now() - this.pending.sentAt);
    this.pending = null;
  }

  send(message: ClientMessageInput): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  private async play(): Promise<void> {
    const revision = this.match?.revision;
    await sleep(THINK_MS + randomBelow(100));
    const { match } = this;
    if (!match || match.revision !== revision || this.pending || stopping) return;
    const index = match.players.findIndex(({ id }) => id === this.seat);
    if (!waitingFor(match).includes(index)) return;
    this.pending = { id: `a${this.actions++}`, sentAt: performance.now() };
    this.send({ t: 'action', id: this.pending.id, revision: match.revision, move: chooseMove(match, index, 'bold', randomBelow) });
  }

  close(): void {
    this.socket.close();
  }
}

async function openRoom(): Promise<Client[]> {
  const response = await fetch(`${address}/api/rooms`, { method: 'POST', headers: { Origin: new URL(address).origin } });
  if (response.status !== 201) throw new Error(`room not created: ${response.status}`);
  const { code } = createdRoomSchema.parse(await response.json());
  const clients: Client[] = [];
  let started = false;
  for (const name of ['Ani', 'Budi', 'Citra', 'Dewi']) {
    const client: Client = new Client(code, name, (message) => {
      if (message.t === 'welcome') client.send({ t: 'setReady', ready: true });
      if (message.t !== 'snapshot') return;
      const { phase, seats, host } = message.snapshot;
      if (host !== client.seat) return; // whoever arrived first
      if (phase === 'results') {
        finished++;
        client.send({ t: 'rematch' });
        started = false;
      }
      if (phase === 'lobby' && !started && seats.length === 4 && seats.every(({ id, ready }) => ready || id === host)) {
        started = true;
        client.send({ t: 'start' });
      }
    });
    clients.push(client);
  }
  return clients;
}

const clients = (await Promise.all(Array.from({ length: rooms }, openRoom))).flat();
await sleep(seconds * 1000);
stopping = true;
const playing = clients.filter(({ match }) => match && match.revision > 0).length;
for (const client of clients) client.close();

latencies.sort((a, b) => a - b);
const at = (part: number) => (latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * part))] ?? NaN).toFixed(0);
console.log(`${rooms} rooms, ${clients.length} sockets, ${playing} in a running match, ${finished} matches finished, ${seconds} s`);
console.log(`${latencies.length} actions answered. Half within ${at(0.5)} ms, 95% within ${at(0.95)} ms, 99% within ${at(0.99)} ms, slowest ${at(1)} ms`);
console.log(problems.size === 0 ? 'No errors' : `Errors: ${[...problems].map(([problem, count]) => `${count} × ${problem}`).join(', ')}`);
const passed = problems.size === 0 && playing === clients.length && Number(at(0.95)) <= LIMIT_MS;
console.log(passed ? 'PASSED' : 'FAILED');
process.exit(passed ? 0 : 1);
