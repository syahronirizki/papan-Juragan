// A WebSocket that comes back by itself. It knows nothing about the game, only when to stop trying.
import { CLOSE } from '@juragan/protocol';

export interface Handlers {
  opened(): void;
  message(text: string): void;
  /** Gone for now. It is already trying again. */
  lost(): void;
  /** Over: the server gave a reason that trying again does not change. */
  refused(code: number): void;
}

const FINAL = new Set<number>([CLOSE.badMessage, CLOSE.removed, CLOSE.roomNotFound, CLOSE.replaced, CLOSE.matchStarted, CLOSE.roomFull]);
const FIRST_WAIT = 500;
const LONGEST_WAIT = 15_000;
/** After this much silence, ask whether anyone is there. The server answers a ping without waking the room. */
const QUIET = 10_000;
/** For a socket to open. */
const OPENING = 10_000;
/** For an answer. On a poor line the slowest of 953 took 5.4 seconds. */
const PATIENCE = 6000;
/** For the first one after a ping, because that one may hold a whole match: up to 30 kB. */
const FIRST_PATIENCE = 20_000;

export class Connection {
  readonly #url: string;
  readonly #handlers: Handlers;
  readonly #listeners = new AbortController();
  #socket: WebSocket | null = null;
  #tries = 0;
  /** This socket has brought something already. */
  #heard = false;
  /** Only ever waits for one thing: the next try, the next ping, or an answer. */
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(url: string, handlers: Handlers) {
    this.#url = url;
    this.#handlers = handlers;
    const options = { signal: this.#listeners.signal };
    addEventListener('online', () => this.#check(), options);
    addEventListener('offline', () => this.#lose(), options);
    document.addEventListener('visibilitychange', () => document.hidden || this.#check(), options);
    this.#connect();
  }

  /** False when there is no connection right now. */
  send(text: string): boolean {
    if (this.#socket?.readyState !== WebSocket.OPEN) return false;
    this.#socket.send(text);
    return true;
  }

  /** Is anyone there? Without an answer the connection counts as gone, and a new one is made. */
  ask(): void {
    if (this.#socket?.readyState === WebSocket.OPEN) this.#ping(); // otherwise whatever it is waiting for now goes on
  }

  close(): void {
    this.#listeners.abort();
    clearTimeout(this.#timer);
    const socket = this.#socket;
    this.#socket = null; // so that its close event is ignored
    socket?.close();
  }

  #connect(): void {
    const socket = (this.#socket = new WebSocket(this.#url));
    this.#heard = false;
    this.#after(OPENING, () => this.#lose());
    socket.addEventListener('open', () => {
      if (socket !== this.#socket) return;
      this.#listen();
      this.#handlers.opened();
    });
    socket.addEventListener('message', ({ data }) => {
      if (socket !== this.#socket) return;
      this.#tries = 0;
      this.#heard = true;
      this.#listen();
      if (data !== 'pong') this.#handlers.message(String(data));
    });
    socket.addEventListener('close', ({ code }) => {
      if (socket !== this.#socket) return;
      if (!FINAL.has(code)) return this.#lose();
      this.close();
      this.#handlers.refused(code);
    });
  }

  #listen(): void {
    this.#after(QUIET, () => this.#ping());
  }

  #ping(): void {
    this.send('ping');
    this.#after(this.#heard ? PATIENCE : FIRST_PATIENCE, () => this.#lose());
  }

  /** Something changed around us: make sure the connection is there, now. */
  #check(): void {
    if (!this.#socket) this.#connect();
    else this.ask();
  }

  #lose(): void {
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
    // A random part, so that everyone in a room does not come back in the same instant.
    const wait = Math.min(FIRST_WAIT * 2 ** this.#tries++, LONGEST_WAIT) * (0.5 + Math.random() / 2);
    // `onLine` is sometimes wrong, so keep trying without a network too, only not often.
    this.#after(navigator.onLine ? wait : LONGEST_WAIT, () => this.#connect());
    if (socket) this.#handlers.lost();
  }

  #after(milliseconds: number, then: () => void): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(then, milliseconds);
  }
}
