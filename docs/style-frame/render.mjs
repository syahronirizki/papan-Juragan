// Draws the style frame: node docs/style-frame/render.mjs
import { chromium } from '@playwright/test';
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const here = join(root, 'docs', 'style-frame');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

const bundle = await build({ entryPoints: [join(here, 'frame.js')], bundle: true, format: 'esm', write: false });
const server = createServer(async ({ url }, response) => {
  const path = normalize(new URL(url, 'http://localhost').pathname);
  try {
    const body = path.endsWith('frame.bundle.js') ? bundle.outputFiles[0].contents : await readFile(join(root, path));
    response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (error) => console.error(error));
page.on('console', (message) => message.type() === 'error' && console.error(message.text()));
await page.goto(`http://127.0.0.1:${server.address().port}/docs/style-frame/index.html`);
await page.waitForSelector('[data-ready]', { timeout: 100_000 });
await page.screenshot({ path: join(here, 'style-frame.png'), fullPage: true });
await browser.close();
server.close();
