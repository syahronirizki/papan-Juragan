import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** What a line does with one request. `piece`: something arrives, and then it breaks off. `short`: the same, but it looks as if that were all. */
type Answer = 'whole' | 'piece' | 'short' | 'refused' | 'hangs' | 'page';

const seconds = () => Math.round(performance.now() / 1000);

describe('a patient download', () => {
  let bring: typeof import('../src/patient.ts').bring;
  let asked: { url: string; at: number; cache: RequestCache | undefined }[];
  let under: number;
  let most: number;
  let line: (url: string, time: number) => Answer;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    vi.resetModules(); // it remembers how the line has been
    ({ bring } = await import('../src/patient.ts'));
    asked = [];
    under = most = 0;
    line = () => 'whole';
    vi.stubGlobal('fetch', async (url: string, { signal, cache }: RequestInit) => {
      const time = asked.filter((one) => one.url === url).length + 1;
      asked.push({ url, at: performance.now(), cache });
      const answer = line(url, time);
      most = Math.max(most, ++under);
      if (answer === 'refused') {
        under--;
        throw new TypeError('Failed to fetch');
      }
      if (answer === 'page') {
        under--;
        return new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
      }
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          signal!.addEventListener('abort', () => (under--, controller.error(signal!.reason)));
          if (answer !== 'hangs') controller.enqueue(new Uint8Array([1, 2, 3]));
          if (answer === 'hangs') return;
          setTimeout(() => {
            under--;
            if (answer === 'piece') return controller.error(new TypeError('network error'));
            if (answer === 'whole') controller.enqueue(new Uint8Array([4]));
            controller.close();
          }, 100);
        },
      });
      return new Response(body);
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const tries = (url: string) => asked.filter((one) => one.url === url).length;
  /** Lets time pass until it is over, and says how it went and how many seconds it took. */
  async function outcome(files: Promise<ArrayBuffer>[], patience = 400): Promise<{ whole: number; failed: number; took: number }> {
    const from = seconds();
    let over = false;
    const all = Promise.allSettled(files).then((results) => ((over = true), results));
    while (!over && seconds() - from < patience) await vi.advanceTimersByTimeAsync(100);
    if (!over) return { whole: -1, failed: -1, took: Infinity };
    const results = await all;
    const whole = results.filter(({ status }) => status === 'fulfilled').length;
    return { whole, failed: results.length - whole, took: seconds() - from };
  }

  it('brings the whole file, and tells how much is here', async () => {
    const seen: number[] = [];
    const file = bring('mal.glb', 4, (bytes) => seen.push(bytes));
    expect(await outcome([file])).toMatchObject({ whole: 1 });
    expect(new Uint8Array(await file)).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(seen).toEqual([3, 4]);
  });

  it('asks again as often as it takes while anything arrives', async () => {
    line = (_, time) => (time <= 8 ? 'piece' : 'whole');
    const names = Array.from({ length: 10 }, (_, i) => `${i}.glb`);
    expect(await outcome(names.map((name) => bring(name, 4)))).toMatchObject({ whole: 10, failed: 0 });
    for (const name of names) expect(tries(name)).toBe(9);
  });

  it('gives up after three tries with growing pauses in which nothing arrives (AC-8.5)', async () => {
    line = () => 'refused';
    expect(await outcome([bring('mal.glb', 4)])).toMatchObject({ failed: 1 });
    expect(tries('mal.glb')).toBe(3);
    const [first, second, third] = asked.map(({ at }) => at);
    expect(second! - first!).toBeGreaterThanOrEqual(300);
    expect(third! - second!).toBeGreaterThan(second! - first!);
  });

  it('does not count a try while other files arrive', async () => {
    line = (url, time) => (url === 'mal.glb' && time <= 5 ? 'refused' : 'whole');
    const mal = bring('mal.glb', 4);
    const others = Array.from({ length: 200 }, (_, i) => bring(`${i}.glb`, 4));
    expect(await outcome([mal, ...others])).toMatchObject({ failed: 0 });
    expect(tries('mal.glb')).toBe(6);
  });

  it('takes a page for a missing file, because Pages answers unknown paths with one', async () => {
    line = () => 'page';
    expect(await outcome([bring('gone.js', 4)])).toMatchObject({ failed: 1 });
  });

  it('notices a file that is too short although nothing went wrong, and does not take it from the cache again', async () => {
    line = (_, time) => (time <= 2 ? 'short' : 'whole');
    expect(await outcome([bring('mal.glb', 4)])).toMatchObject({ whole: 1 });
    expect(asked.map(({ cache }) => cache)).toEqual(['default', 'reload', 'reload']);
  });

  it('has eight files under way at most, only four once something broke off, and takes them in order', async () => {
    const names = Array.from({ length: 30 }, (_, i) => `${i}.glb`);
    expect(await outcome(names.map((name) => bring(name, 4)))).toMatchObject({ whole: 30 });
    expect(most).toBe(8);
    expect(asked.map(({ url }) => url)).toEqual(names);
    line = (_, time) => (time === 1 ? 'piece' : 'whole');
    expect(await outcome([bring('mal.glb', 4)])).toMatchObject({ whole: 1 });
    line = () => 'whole';
    most = 0;
    expect(await outcome(names.map((name) => bring(name, 4)))).toMatchObject({ whole: 30 });
    expect(most).toBe(4);
  });

  it('gives up on a connection that hangs, so that it can be tried again (AC-8.5)', async () => {
    line = (_, time) => (time === 1 ? 'hangs' : 'whole');
    expect(await outcome([bring('mal.glb', 4)])).toMatchObject({ whole: 1 });
    expect(tries('mal.glb')).toBe(2);
  });

  it('waits patiently for one file as long as any other is still arriving', async () => {
    line = (url) => (url === 'mal.glb' ? 'hangs' : 'whole');
    void bring('mal.glb', 4).catch(() => {});
    for (let i = 0; i < 12; i++) {
      await vi.advanceTimersByTimeAsync(5_000);
      void bring(`${i}.glb`, 4);
    }
    expect(tries('mal.glb')).toBe(1);
  });

  it('says within a minute and a half that a line is dead, however many files are waiting', async () => {
    const all = () => Array.from({ length: 30 }, (_, i) => bring(`${i}.glb`, 4));
    line = () => 'refused';
    const refused = await outcome(all());
    expect(refused).toMatchObject({ failed: 30 });
    expect(refused.took).toBeLessThan(10);
    line = () => 'hangs';
    const hanging = await outcome(all());
    expect(hanging).toMatchObject({ failed: 30 });
    expect(hanging.took).toBeLessThan(90);
    line = () => 'whole'; // and then it is back
    expect(await outcome(all())).toMatchObject({ whole: 30 });
  });

  it('does not go on for ever with a file that never comes to its end', async () => {
    line = () => 'piece';
    expect(await outcome([bring('mal.glb', 4)])).toMatchObject({ failed: 1 });
    expect(tries('mal.glb')).toBeGreaterThanOrEqual(10);
  });
});
