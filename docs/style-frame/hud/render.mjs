// Draws the sketches: node docs/style-frame/hud/render.mjs
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const here = fileURLToPath(new URL('.', import.meta.url));
const browser = await chromium.launch();
const SHOTS = [
  ['hud-portrait', 360, 800, 2, '?view=portrait'],
  ['hud-landscape', 800, 360, 2, '?view=landscape'],
  ['hud-desktop', 1440, 900, 1, '?view=desktop'],
  ['dialog-build-portrait', 360, 800, 2, '?view=portrait&dialog=build'],
  ['dialog-trade-desktop', 1440, 900, 1, '?view=desktop&dialog=trade'],
];
await Promise.all(SHOTS.map(async ([name, width, height, deviceScaleFactor, query]) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor });
  await page.goto(`${pathToFileURL(here)}index.html${query}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${here}${name}.png` });
}));
await browser.close();
