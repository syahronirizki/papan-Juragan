// Opens the built page over a poor line, and says how long it takes until the whole board is there.
// Everything comes over one connection with a limited rate, as on the live site, and now and then that connection breaks.
// Usage: npm run build, then: node tools/poorline.ts [kB a second] [seconds between breaks, 0 for none] [visits] [folder] [delay in ms]
// Needs openssl, which comes with Git, because browsers only speak HTTP/2 with a certificate. It is made here and thrown away.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createSecureServer, type ServerHttp2Session, type ServerHttp2Stream } from 'node:http2';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const [rate = 100, every = 5, visits = 3] = process.argv.slice(2, 5).map(Number);
const folder = process.argv[5] ?? fileURLToPath(new URL('../apps/web/dist', import.meta.url));
/** In seconds. Then a visit counts as failed. */
const PATIENCE = 90;
/** In milliseconds, from a question to the first byte of the answer. */
const delay = Number(process.argv[6] ?? 150);
const TICK = 50;

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.webm': 'video/webm', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.png': 'image/png', '.wasm': 'application/wasm' };
/** What Cloudflare compresses on its way. */
const TEXT = new Set(['.html', '.js', '.css', '.glb', '.wasm']);

const keys = mkdtempSync(join(tmpdir(), 'poorline-'));
let key: Buffer;
let cert: Buffer;
try {
  const [keyFile, certFile] = [join(keys, 'key.pem'), join(keys, 'cert.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', keyFile, '-out', certFile, '-days', '2', '-subj', '/CN=localhost'], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  [key, cert] = [readFileSync(keyFile), readFileSync(certFile)];
} finally {
  rmSync(keys, { recursive: true, force: true });
}

const packed = new Map<string, Buffer>();
const sessions = new Set<ServerHttp2Session>();
let streams: { stream: ServerHttp2Stream; body: Buffer; at: number }[] = [];
let [sent, breaks] = [0, 0];

const server = createSecureServer({ key, cert });
server.on('session', (session) => {
  sessions.add(session);
  session.on('close', () => sessions.delete(session)).on('error', () => undefined);
});
server.on('stream', (stream, headers) => {
  stream.on('error', () => undefined);
  const path = new URL(`https://localhost${headers[':path']}`).pathname; // takes out every "..", so nothing outside the folder can be asked for
  const file = join(folder, path === '/' ? 'index.html' : path);
  if (!existsSync(file) || !statSync(file).isFile()) {
    stream.respond({ ':status': 404 });
    stream.end();
    return;
  }
  const kind = extname(file);
  let body = packed.get(file);
  if (!body) {
    body = readFileSync(file);
    if (TEXT.has(kind)) body = brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } });
    packed.set(file, body);
  }
  const ready = body;
  setTimeout(() => {
    if (stream.destroyed) return;
    stream.respond({
      ':status': 200,
      'content-type': TYPES[kind] ?? 'application/octet-stream',
      'content-length': ready.length,
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(TEXT.has(kind) && { 'content-encoding': 'br' }),
    });
    streams.push({ stream, body: ready, at: 0 });
  }, delay);
});

// All that is under way shares the line: a little for each in turn.
setInterval(() => {
  streams = streams.filter(({ stream }) => !stream.destroyed);
  for (let left = (rate * 1024 * TICK) / 1000; left > 0 && streams.length > 0; ) {
    const share = Math.max(200, Math.floor(left / streams.length));
    for (const one of streams) {
      const part = one.body.subarray(one.at, one.at + Math.min(share, left));
      one.stream.write(part);
      one.at += part.length;
      left -= part.length;
      sent += part.length;
      if (one.at === one.body.length) one.stream.end();
      if (left <= 0) break;
    }
    streams.push(...streams.splice(0, 1)); // the next one is first next time
    streams = streams.filter(({ at, body }) => at < body.length);
  }
}, TICK);

function breakOff(): void {
  breaks++;
  for (const session of sessions) session.destroy();
  setTimeout(breakOff, every * 1000 * (0.7 + Math.random() * 0.6));
}

await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve));
const address = `https://localhost:${(server.address() as AddressInfo).port}/?quality=rendah`;
// Only this one certificate is trusted. With "ignore all errors" Chromium would keep nothing in its cache.
const print = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
const browser = await chromium.launch({ args: ['--use-angle=d3d11', `--ignore-certificate-errors-spki-list=${print}`] });
if (every > 0) setTimeout(breakOff, every * 1000 * Math.random());

let whole = 0;
for (let i = 0; i < visits; i++) {
  const context = await browser.newContext();
  const page = await context.newPage();
  [sent, breaks] = [0, 0];
  const start = Date.now();
  const seconds = () => ((Date.now() - start) / 1000).toFixed(1);
  let [menu, end] = ['-', `not there within ${PATIENCE} s`];
  try {
    await page.goto(address, { waitUntil: 'commit', timeout: 20_000 });
    while (Date.now() - start < PATIENCE * 1000) {
      const now = await page.evaluate(() => ({ menu: document.querySelector('button') !== null, ready: document.querySelector('canvas.ready') !== null, trouble: document.querySelector('.trouble') !== null }));
      if (now.menu && menu === '-') menu = seconds();
      if (now.ready || now.trouble) {
        end = `${now.trouble ? (now.ready ? 'with plain shapes' : 'FAILED') : 'whole'} after ${seconds()} s`;
        if (!now.trouble) whole++;
        break;
      }
      await page.waitForTimeout(100);
    }
  } catch (error) {
    end = String(error).split('\n')[0]!; // mostly the page itself did not come: the browser says so, and has a button to try again
  }
  console.log(`${rate} kB/s, a break every ${every} s: menu ${menu} s, board ${end}, ${(sent / 1e6).toFixed(2)} MB, ${breaks} breaks`);
  await context.close();
}
await browser.close();
process.exit(whole === visits ? 0 : 1);
