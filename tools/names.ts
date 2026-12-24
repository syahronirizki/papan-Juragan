// Looks for names that belong to somebody else in everything that gets published: the page, its functions and the server.
// Run after `npm run build`: node tools/names.ts [more folders]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const NAMES = [
  // The game this one must not be mistaken for, its makers, its mascot, and what stands on its boards and cards.
  'monopoly', 'mynopoly', 'monopoli', 'hasbro', 'parker brothers', 'pennybags', 'boardwalk', 'park place', 'mayfair', 'marvin gardens',
  'community chest', 'dana umum', 'get out of jail', 'go to jail', 'kartu kesempatan', 'bebas penjara', 'pass go', 'collect \\$?200',
  // Similar games.
  "let's get rich", 'get rich', 'business tour', 'rento', 'catan',
  // Companies an Indonesian board could easily end up with.
  'gojek', 'go-jek', 'tokopedia', 'shopee', 'traveloka', 'bukalapak', 'indomie', 'indomaret', 'alfamart', 'alfamidi', 'pertamina', 'telkomsel', 'indosat',
  'garuda indonesia', 'lion air', 'citilink', 'airasia', 'blue ?bird', 'damri', 'transjakarta', 'starbucks', 'mcdonald', 'kfc', 'coca-?cola', 'bank mandiri', 'bank central asia',
];
const pattern = new RegExp(`(?<![a-z])(?:${NAMES.join('|')})(?![a-z])`, 'gi');

const built = mkdtempSync(join(tmpdir(), 'names-'));
const wrangler = join('..', '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const run = (folder: string, ...args: string[]) => execFileSync(process.execPath, [wrangler, ...args], { cwd: join('apps', folder), stdio: 'pipe' });
try {
  run('server', 'deploy', '--dry-run', '--outdir', join(built, 'server'));
  run('web', 'pages', 'functions', 'build', '--outdir', join(built, 'functions'));

  let [files, hits] = [0, 0];
  for (const folder of ['apps/web/dist', built, ...process.argv.slice(2)]) {
    for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || entry.name.endsWith('.map')) continue; // maps stay on this computer
      const path = join(entry.parentPath, entry.name);
      const bytes = readFileSync(path);
      const text = `${entry.name}\n${(entry.name.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString('latin1')}`;
      files++;
      for (const { 0: name, index } of text.matchAll(pattern)) {
        hits++;
        console.log(`${path}: "${name}" in …${text.slice(Math.max(0, index - 40), index + 60).replace(/[^\x20-\x7e]+/g, ' ')}…`);
      }
    }
  }
  console.log(`${files} files, ${NAMES.length} names, ${hits} found`);
  if (hits > 0 || files < 60) process.exitCode = 1; // far fewer files means that something was not built
} finally {
  rmSync(built, { recursive: true, force: true });
}
