import { CLOSE } from '@juragan/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connection } from '../src/connection.ts';

class FakeSocket extends EventTarget {
  static all: FakeSocket[] = [];
  static readonly OPEN = 1;
  readyState = 0;
  sent: string[] = [];
  closed = false;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = url;
    FakeSocket.all.push(this);
  }
  send(text: string): void {
    this.sent.push(text);
  }
  close(): void {
    this.closed = true;
    this.readyState = 3;
  }
  open(): void {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }
  say(data: string): void {
    this.dispatchEvent(Object.assign(new Event('message'), { data }));
  }
  end(code: number): void {
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event('close'), { code }));
  }
}

describe('connection', () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  const browser = new EventTarget();
  let online = true;
  let log: string[];
  let connection: Connection;
  const last = () => FakeSocket.all.at(-1)!;
  const count = () => FakeSocket.all.length;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.stubGlobal('document', page);
    vi.stubGlobal('navigator', { get onLine() { return online; } });
    vi.stubGlobal('addEventListener', browser.addEventListener.bind(browser));
    FakeSocket.all = [];
    online = true;
    log = [];
    connection = new Connection('ws://here/room', {
      opened: () => log.push('opened'),
      message: (text) => log.push(text),
      lost: () => log.push('lost'),
      refused: (code) => log.push(`refused ${code}`),
    });
  });
  afterEach(() => {
    connection.close();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('comes back after losing the connection, waiting longer each time, never in step with others', () => {
    last().open();
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      const before = count();
      last().end(1006);
      let waited = 0;
      while (count() === before) {
        vi.advanceTimersByTime(50);
        waited += 50;
      }
      waits.push(waited);
    }
    expect(waits[0]).toBeLessThanOrEqual(500);
    expect(waits[7]).toBeGreaterThan(5000);
    expect(Math.max(...waits)).toBeLessThanOrEqual(15_050);
    expect(log).toEqual(['opened', 'lost', 'lost', 'lost', 'lost', 'lost', 'lost', 'lost', 'lost']);
  });

  it('starts with short waits again once it worked', () => {
    for (let i = 0; i < 6; i++) {
      last().end(1006);
      vi.advanceTimersByTime(15_000);
    }
    last().open();
    last().say('{}');
    const before = count();
    last().end(1006);
    vi.advanceTimersByTime(500);
    expect(count()).toBe(before + 1);
  });

  it('does not come back when the server said why it is over', () => {
    last().open();
    last().end(CLOSE.replaced);
    vi.advanceTimersByTime(60_000);
    expect(log).toEqual(['opened', `refused ${CLOSE.replaced}`]);
    expect(count()).toBe(1);
  });

  it('lets go at once when the device goes offline, and returns the moment it is back', () => {
    last().open();
    online = false;
    browser.dispatchEvent(new Event('offline'));
    expect(last().closed).toBe(true);
    expect(log).toEqual(['opened', 'lost']);
    vi.advanceTimersByTime(5000);
    expect(count()).toBe(1); // trying would only fail
    online = true;
    browser.dispatchEvent(new Event('online'));
    expect(count()).toBe(2);
  });

  it('notices a connection that died without a word within 16 seconds', () => {
    last().open();
    last().say('welcome');
    vi.advanceTimersByTime(10_000);
    expect(last().sent).toEqual(['ping']);
    last().say('pong');
    vi.advanceTimersByTime(9000);
    expect(count()).toBe(1);
    expect(log).toEqual(['opened', 'welcome']); // the answer is nobody else's business
    vi.advanceTimersByTime(6900);
    expect(log).toEqual(['opened', 'welcome']);
    vi.advanceTimersByTime(200);
    expect(log).toEqual(['opened', 'welcome', 'lost']);
  });

  it('notices it within 6 seconds when it is asked, which a move does', () => {
    last().open();
    last().say('welcome');
    vi.advanceTimersByTime(3000);
    connection.ask();
    expect(last().sent).toEqual(['ping']);
    vi.advanceTimersByTime(5900); // the slowest answer on a poor line took 5.4 seconds
    expect(log).toEqual(['opened', 'welcome']);
    vi.advanceTimersByTime(200);
    expect(log).toEqual(['opened', 'welcome', 'lost']);
    vi.advanceTimersByTime(600);
    expect(count()).toBe(2);
  });

  it('gives the first message more time, because that one may hold a whole match', () => {
    last().open();
    connection.ask();
    vi.advanceTimersByTime(19_000);
    expect(log).toEqual(['opened']);
    last().say('welcome');
    connection.ask();
    vi.advanceTimersByTime(6100);
    expect(log).toEqual(['opened', 'welcome', 'lost']);
    // And again after every new connection.
    vi.advanceTimersByTime(600);
    last().open();
    vi.advanceTimersByTime(29_000);
    expect(log).toEqual(['opened', 'welcome', 'lost', 'opened']);
    vi.advanceTimersByTime(1100);
    expect(log.at(-1)).toBe('lost');
  });

  it('does not wait forever for a socket that stays halfway closed', () => {
    last().open();
    last().say('welcome');
    last().readyState = 2;
    vi.advanceTimersByTime(16_100);
    expect(log).toEqual(['opened', 'welcome', 'lost']);
  });

  it('does not put off the next try when it is asked without a connection', () => {
    last().open();
    last().say('welcome');
    last().end(1006);
    connection.ask();
    vi.advanceTimersByTime(600);
    expect(count()).toBe(2);
    connection.ask(); // not open yet
    vi.advanceTimersByTime(10_100);
    expect(count()).toBeGreaterThan(1);
    expect(log.filter((entry) => entry === 'lost')).toHaveLength(2);
  });

  it('checks the connection when the page is looked at again (AC-10.7)', () => {
    last().open();
    vi.advanceTimersByTime(3000);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(last().sent).toEqual(['ping']);
    last().end(1006);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(count()).toBe(2); // no waiting while someone looks
  });

  it('gives up on a socket that never opens', () => {
    vi.advanceTimersByTime(11_000);
    expect(log).toEqual(['lost']);
    expect(count()).toBeGreaterThan(1);
  });
});
