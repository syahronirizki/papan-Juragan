// Runs the whole game locally: room server on 8787, then Pages on 8788.
// Usage: npm run dev            rebuilds the web app when a file changes
//        node tools/dev.mjs --once   builds once (used by the e2e tests)
import { execFileSync, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = join(root, 'apps', 'server');
const web = join(root, 'apps', 'web');
// Started through node itself: no shell and no .cmd files, so it behaves the same on Windows and macOS.
const wrangler = join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const registry = join(root, '.wrangler', 'registry');

const children = [];
let stopping = false;

function start(cwd, ...args) {
  const child = spawn(process.execPath, args, {
    cwd,
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, WRANGLER_REGISTRY_PATH: registry },
  });
  children.push(child);
  child.on('exit', (code) => stop(code ?? 1)); // one part gone means the game no longer works
}

function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') {
      // child.kill() would leave wrangler's own children running and the ports taken.
      try {
        execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {
        // already gone
      }
    } else {
      child.kill('SIGTERM');
    }
  }
  process.exit(code);
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop(0));

function isOpen(port) {
  return new Promise((resolve) => {
    const socket = connect(port, 'localhost');
    socket.once('connect', () => resolve(true)).once('error', () => resolve(false));
    socket.once('connect', () => socket.destroy());
  });
}

/** Port 8788 opens before Pages can reach the room server, so only a created room proves the game works. */
async function canCreateRoom() {
  try {
    const response = await fetch('http://localhost:8788/api/rooms', { method: 'POST', headers: { Origin: 'http://localhost:8788' }, signal: AbortSignal.timeout(5000) });
    return response.status === 201;
  } catch {
    return false;
  }
}

async function waitUntil(what, check) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (await check()) return;
    await sleep(250);
  }
  console.error(`${what} did not start within 60 seconds.`);
  stop(1);
}

for (const port of [8787, 8788]) {
  if (await isOpen(port)) {
    console.error(`Port ${port} is already in use. Stop the other program first.`);
    process.exit(1);
  }
}

// The two wranglers find each other through this folder. A run that was killed leaves its old address
// behind, and Pages then fails with "Network connection lost" for half a minute. So: our own folder,
// emptied here, where both ports are known to be free and nothing in it can still be in use.
rmSync(registry, { recursive: true, force: true });

execFileSync(process.execPath, [vite, 'build'], { cwd: web, stdio: 'inherit' });
start(server, wrangler, 'dev', '--port', '8787');
await waitUntil('The room server', () => isOpen(8787));
start(web, wrangler, 'pages', 'dev', '--port', '8788');
if (!process.argv.includes('--once')) start(web, vite, 'build', '--watch');
await waitUntil('The game', canCreateRoom);
console.log('\nReady: http://localhost:8788\n');
