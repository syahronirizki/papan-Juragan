// Downloads that put up with a poor line. The first script of the page carries this, so it has to stay small.

/**
 * How many files at a time. One connection carries everything, and when it breaks, all that is under way is lost, so from
 * then on it is only four. Before that it is more, because on a good but distant line most of the time goes into waiting for answers.
 */
let most = 8;
const TRIES = 3;
/** For a file that breaks off again and again, although something arrives every time. */
const PATIENCE = 20;
const SILENCE = 15_000;

let busy = 0;
const waiting: (() => void)[] = [];
/** When something last arrived for any file: on a slow line one file may well wait for the others. */
let heard = 0;
/** How often something arrived. */
let pieces = 0;
/** What `pieces` was when a file was given up. While nothing has come since, the others need not find out one by one. */
let dead = -1;

const pause = (milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

async function once(url: string, size: number, received: (bytes: number) => void, cache: RequestCache): Promise<ArrayBuffer> {
  const stop = new AbortController();
  const silence = dead === pieces ? SILENCE / 3 : SILENCE;
  const start = performance.now();
  const watch = setInterval(() => performance.now() - Math.max(heard, start) > silence && stop.abort(new Error(`${url}: the connection hangs`)), 1000);
  try {
    const response = await fetch(url, { signal: stop.signal, cache });
    if (!response.ok || !response.body) throw new Error(`${url}: ${response.status}`);
    const chunks: BlobPart[] = [];
    let bytes = 0;
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      heard = performance.now();
      pieces++;
      chunks.push(part.value);
      received((bytes += part.value.length));
    }
    // Some browsers take what broke off for the whole file. And Pages answers unknown paths with a page.
    if (bytes !== size) throw new Error(`${url}: ${bytes} bytes instead of ${size}`);
    return await new Blob(chunks).arrayBuffer();
  } finally {
    clearInterval(watch);
  }
}

/** Brings a file of this size, and asks again when it breaks off. A try only counts when nothing has arrived since the last one, for any file. */
export async function bring(url: string, size: number, received: (bytes: number) => void = () => undefined): Promise<ArrayBuffer> {
  if (busy >= most) await new Promise<void>((go) => waiting.push(go));
  else busy++;
  try {
    for (let [all, quiet, before] = [1, 0, pieces]; ; all++) {
      try {
        return await once(url, size, received, all === 1 ? 'default' : 'reload'); // what broke off may lie in the cache
      } catch (error) {
        most = 4;
        quiet = pieces > before ? 0 : quiet + 1;
        before = pieces;
        if (quiet === TRIES || all === PATIENCE || dead === pieces) {
          dead = pieces;
          throw error;
        }
      }
      await pause(quiet ? 1000 * 3 ** (quiet - 1) : 300);
    }
  } finally {
    busy--;
    for (; busy < most && waiting.length > 0; busy++) waiting.shift()!();
  }
}

/**
 * Brings every file that this part of the page needs, so that the browser finds them in its cache. A browser asks only
 * once for a script, and never again when that one time went wrong. That one time is still left when this gives up.
 * The lists, with the size of each file, are written by vite.config.ts.
 */
export async function bringPart(part: 'main' | 'fonts' | 'scene' | 'plaza'): Promise<void> {
  const lists = JSON.parse(document.getElementById('parts')?.textContent ?? '{}') as Record<string, Record<string, number>>;
  await Promise.allSettled(Object.entries(lists[part] ?? {}).map(([file, size]) => bring(`/${file}`, size)));
}
