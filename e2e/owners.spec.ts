// Whose land it is, on the board itself: the colour of the owner on half of the tile, and a sign for whoever cannot tell the colours apart.
import { publicView, routeOf, TILES } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { PLAYER_COLORS } from '../apps/web/src/colors.ts';
import './debug';
import { enter, moment, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { still } from './play';

const start = publicView(moment(({ step }) => step.type === 'roll', 'klasik'));
const owned = (owners: Record<number, number>, level = 0) => ({ ...start, tiles: start.tiles.map((tile, index) => ({ ...tile, owner: owners[index] ?? null, level: index in owners && TILES[index]!.type === 'city' ? level : 0 })) });

/** The colours of a grid of points on these tiles, as they are on the screen. x goes to the right of a tile and y towards its reader, from -0.5 to 0.5; up is the height above the table. */
async function colors(page: Page, tiles: number[], points: { x: number; y: number; up?: number }[]): Promise<number[][][]> {
  const picture = `data:image/png;base64,${(await page.screenshot({ animations: 'disabled' })).toString('base64')}`;
  return page.evaluate(
    async ({ picture, tiles, points }) => {
      const image = Object.assign(new Image(), { src: picture });
      await image.decode();
      const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
      context.drawImage(image, 0, 0);
      const { stage, table } = window.__juragan;
      return tiles.map((tile) =>
        points.map(({ x, y, up = 0.07 }) => {
          const at = stage.camera.position.clone().setFromMatrixPosition(table.world!.onTile(tile, x, up, y)).project(stage.camera);
          return [...context.getImageData(Math.round(((at.x + 1) / 2) * image.width), Math.round(((1 - at.y) / 2) * image.height), 1, 1).data].slice(0, 3);
        }),
      );
    },
    { picture, tiles, points },
  );
}

const hue = ([r = 0, g = 0, b = 0]: number[]) => (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The seat whose colour this is closest to, or -1 for something pale. */
const seatOf = (color: number[]) => {
  if (Math.max(...color) - Math.min(...color) < 40) return -1;
  const away = PLAYER_COLORS.map((one) => Math.abs(((hue(parse(one)) - hue(color) + 540) % 360) - 180));
  return away.indexOf(Math.min(...away));
};

test('four owners can be told apart by the colour of half the tile, and without colours by the sign on it', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await enter(page, snapshotOf(owned({ 1: 0, 3: 1, 5: 2, 7: 3 }), { mode: 'klasik' }), { query: 'debug&quality=tinggi' });
  await page.evaluate(() => window.__juragan.stage.rig.go({ x: 0.5, y: 0.1, z: 4.6, distance: 6.5, polar: 0.5, azimuth: 0 }, 0));
  await still(page);
  // The field, a little inside its edges, and the corner with the sign.
  const grid = (size: number, x: number, y: number, wide: number, high: number) => Array.from({ length: size * size }, (_, i) => ({ x: x + ((i % size) / (size - 1) - 0.5) * wide, y: y + (Math.floor(i / size) / (size - 1) - 0.5) * high }));
  const field = await colors(page, [1, 3, 5, 7], grid(24, 0, -0.16, 0.66, 0.34));
  field.forEach((points, seat) => expect(points.filter((color) => seatOf(color) === seat).length / points.length, `the colour of seat ${seat}`).toBeGreaterThan(0.6));
  // The same picture in grey: where it is not as bright as most of the field, there is the sign.
  const grey = ([r = 0, g = 0, b = 0]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const signs = (await colors(page, [1, 3, 5, 7], grid(30, -0.265, -0.265, 0.18, 0.18))).map((points, seat) => {
    const usual = field[seat]!.map(grey).sort((a, b) => a - b)[Math.floor(field[seat]!.length / 2)]!;
    return points.map((color) => Math.abs(grey(color) - usual) > 45);
  });
  for (const sign of signs) expect(sign.filter(Boolean).length / sign.length).toBeGreaterThan(0.25);
  signs.forEach((sign, seat) =>
    signs.slice(0, seat).forEach((other, before) => {
      const apart = sign.filter((there, i) => there !== other[i]).length / Math.min(sign.filter(Boolean).length, other.filter(Boolean).length);
      expect(apart, `the signs of seats ${before} and ${seat}`).toBeGreaterThan(0.15);
    }),
  );
  // Nothing of it on land that nobody owns.
  const [free] = await colors(page, [8], grid(12, 0, -0.16, 0.66, 0.34));
  expect(TILES[8]!.type).toBe('city');
  expect(free!.filter((color) => seatOf(color) >= 0).length).toBeLessThan(free!.length * 0.05);
});

// The lowest quality is what weak phones and iPhones draw, and it shows the least.
for (const [name, width, height, quality] of [['phone', 390, 844, 'rendah'], ['phone lying down', 844, 390, 'rendah'], ['tablet', 820, 1180, 'rendah'], ['computer', 1366, 768, 'tinggi']] as const)
test(`with the whole board in view on a ${name}, every owner can be seen, whatever is built there`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  const land = routeOf(start).filter((index) => 'price' in TILES[index]!);
  const owners = Object.fromEntries(land.map((tile, i) => [tile, i % 4]));
  // The face of a tile, inside its rim.
  const face = Array.from({ length: 625 }, (_, i) => ({ x: ((i % 25) / 24 - 0.5) * 0.66, y: (Math.floor(i / 25) / 24 - 0.5) * 0.66 }));
  // And as close to each other above it, for the flag on a roof.
  const air = Array.from({ length: 775 }, (_, i) => ({ x: ((i % 25) / 24 - 0.5) * 0.66, y: -0.14, up: 0.54 + Math.floor(i / 25) * 0.0275 }));
  await enter(page, snapshotOf(owned(owners), { mode: 'klasik' }), { query: `debug&quality=${quality}` });
  for (const level of [0, 1, 2, 3, 4]) {
    await show(page, snapshotOf({ ...owned(owners, level), revision: start.revision + level }, { mode: 'klasik' }));
    await page.evaluate(() => window.__juragan.stage.showTable(0));
    await still(page);
    const seen = await colors(page, land, [...face, ...air]);
    const lost = land.flatMap((tile, i) => {
      const share = seen[i]!.filter((color) => seatOf(color) === owners[tile]).length / face.length;
      return share < 0.1 ? [`${TILES[tile]!.name} ${share}`] : [];
    });
    expect(lost, `level ${level}`).toEqual([]);
  }
});

test('the card of a player has the sign of their land', async ({ page }) => {
  await enter(page, snapshotOf(owned({ 1: 0 }), { mode: 'klasik' }));
  const signs = await page.locator('.players .sign path').evaluateAll((all) => all.map((path) => path.getAttribute('d')));
  expect(signs).toHaveLength(4);
  expect(new Set(signs).size).toBe(4);
});
