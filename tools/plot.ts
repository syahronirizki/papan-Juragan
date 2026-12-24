// Draws docs/perf/leaks.svg from what e2e/soak.spec.ts measured.   Usage: node tools/plot.ts
import { readFileSync, writeFileSync } from 'node:fs';

type Sample = Record<'minute' | 'match' | 'heapMB' | 'geometries' | 'textures', number>;
const read = (name: string) => JSON.parse(readFileSync(`docs/perf/${name}.json`, 'utf8')) as Sample[];
const [soak, matches] = [read('soak'), read('matches')];

const [WIDTH, LEFT, RIGHT, HEIGHT] = [760, 56, 110, 150];
const COLOR = { ink: '#191919', quiet: '#666666', grid: '#e6e6e6', blue: '#257de0', orange: '#f47230' };
const text = (x: number, y: number, words: string, more = '') => `<text x="${x}" y="${y}" fill="${COLOR.quiet}" font-size="12" ${more}>${words}</text>`;

/** One panel: lines over one axis that begins at zero, each named at its end. */
function panel(top: number, title: string, below: string, xs: number[], limit: number, step: number, lines: Array<{ name: string; color: string; values: number[]; unit?: string }>, mark?: { at: number; name: string }): string {
  const x = (value: number) => LEFT + ((value - xs[0]!) / (xs.at(-1)! - xs[0]!)) * (WIDTH - LEFT - RIGHT);
  const y = (value: number) => top + HEIGHT - (value / limit) * HEIGHT;
  const out = [`<text x="${LEFT}" y="${top - 16}" fill="${COLOR.ink}" font-size="14" font-weight="600">${title}</text>`];
  for (let value = 0; value <= limit; value += step) {
    out.push(`<path d="M${LEFT} ${y(value)}H${WIDTH - RIGHT}" stroke="${COLOR.grid}"/>`, text(LEFT - 8, y(value) + 4, String(value), 'text-anchor="end"'));
  }
  for (const value of xs.filter((one) => one === xs[0] || one % 5 === 0)) out.push(text(x(value), top + HEIGHT + 18, String(value), 'text-anchor="middle"'));
  out.push(text((LEFT + WIDTH - RIGHT) / 2, top + HEIGHT + 36, below, 'text-anchor="middle"'));
  if (mark) {
    out.push(`<path d="M${LEFT} ${y(mark.at)}H${WIDTH - RIGHT}" stroke="${COLOR.quiet}" stroke-width="1.5" stroke-dasharray="6 4"/>`, text(WIDTH - RIGHT + 10, y(mark.at) - 2, mark.name));
  }
  for (const { name, color, values, unit = '' } of lines) {
    const last = values.at(-1)!;
    out.push(`<path d="M${values.map((value, i) => `${x(xs[i]!).toFixed(1)} ${y(value).toFixed(1)}`).join('L')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
    out.push(`<circle cx="${x(xs.at(-1)!)}" cy="${y(last)}" r="4" fill="${color}" stroke="#fff" stroke-width="2"/>`, text(WIDTH - RIGHT + 10, y(last) + (mark ? 14 : 4), `${name}${name && ' '}${last}${unit}`));
  }
  return out.join('\n');
}

const median = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1]!;
const start = median(soak.slice(0, 5).map(({ heapMB }) => heapMB));
const heap = (samples: Sample[]) => [{ name: '', color: COLOR.blue, values: samples.map(({ heapMB }) => heapMB), unit: ' MB' }];
const limit = { at: start * 1.1, name: `limit ${(start * 1.1).toFixed(1)} MB` };
const counts = (samples: Sample[]) => [
  { name: 'geometries', color: COLOR.blue, values: samples.map(({ geometries }) => geometries) },
  { name: 'textures', color: COLOR.orange, values: samples.map(({ textures }) => textures) },
];
const minutes = soak.map(({ minute }) => minute);
const played = matches.map(({ match }) => match);
const PANELS = [
  panel(50, 'Memory of the page after clean-up, one long session (MB)', 'minutes with four players at normal speed', minutes, 12, 4, heap(soak), limit),
  panel(280, 'What the graphics card holds in the same session (count)', 'minutes', minutes, 60, 20, counts(soak)),
  panel(510, 'Memory of the page after clean-up, match after match in one tab (MB)', 'matches played', played, 12, 4, heap(matches)),
];
writeFileSync('docs/perf/leaks.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} 710" font-family="system-ui, sans-serif">\n<rect width="${WIDTH}" height="710" fill="#fff"/>\n${PANELS.join('\n')}\n</svg>\n`);
