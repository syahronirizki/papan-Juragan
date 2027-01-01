// Choosing one of the sixteen characters in the lobby.
import { PIECES } from '@juragan/protocol';
import './debug';
import { enter, heard, SEATS, snapshotOf } from './fake';
import { expect, test } from './fixtures';

const lobby = snapshotOf(null, { phase: 'lobby', mode: 'klasik', seats: SEATS.slice(0, 2) });

for (const [width, height] of [[320, 568], [360, 640], [640, 360], [390, 844], [844, 390], [768, 1024], [1024, 768], [1366, 768]] as const)
  test(`every character can be seen and chosen at ${width}×${height}`, async ({ newPlayer }) => {
    const touch = width < 1100;
    const page = await newPlayer({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    await enter(page, lobby);
    const labels = page.locator('.pieces label');
    await expect(labels).toHaveCount(16);
    // Whole rows, and big enough for a thumb.
    const boxes = await labels.evaluateAll((all) => all.map((label) => label.getBoundingClientRect()).map(({ x, y, width, height }) => ({ x, y, width, height })));
    const rows = [...new Set(boxes.map(({ y }) => Math.round(y)))].map((top) => boxes.filter(({ y }) => Math.round(y) === top).length);
    expect(new Set(rows).size, `${rows.join(' and ')} in a row`).toBe(1);
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    for (const [i, piece] of PIECES.entries()) {
      const label = labels.nth(i);
      await expect.poll(() => label.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
      if (i < 2) continue; // taken by the two who are here
      if (touch) await label.tap();
      else await label.click();
      expect((await heard(page)).at(-1)).toMatchObject({ t: 'setProfile', piece });
    }
  });

for (const shares of [false, true])
  test(`with four in the room, all sixteen are in sight without scrolling, except on small phones, ${shares ? 'also with' : 'without'} a button to share`, async ({ newPlayer }) => {
    for (const [width, height] of [[390, 844], [768, 1024], [1024, 768], [1366, 768]] as const) {
      const page = await newPlayer({ viewport: { width, height } });
      // Phones and some desktop browsers can share, and then there is one button more.
      await page.addInitScript((shares) => {
        if (shares) Object.assign(Navigator.prototype, { share: async () => undefined });
        else delete (Navigator.prototype as { share?: unknown }).share;
      }, shares);
      await enter(page, snapshotOf(null, { phase: 'lobby', mode: 'klasik', seats: SEATS }));
      const hidden = await page.locator('.pieces label').evaluateAll((all) =>
        all.flatMap((label, i) => {
          const { x, y, width, height } = label.getBoundingClientRect();
          return [[0.1, 0.1], [0.9, 0.9]].every(([a, b]) => label.contains(document.elementFromPoint(x + width * a!, y + height * b!))) ? [] : [i];
        }),
      );
      expect.soft(hidden, `${width}×${height}`).toEqual([]);
    }
  });
