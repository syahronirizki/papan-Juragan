// Photographs every screen, panel and dialog at the sizes of AC-1.8 and lying down, for a person to look at.
// Run beside `npm run dev`: node tools/screenshots.ts <folder> [part of a size] [part of a name] [language]
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { SHOTS, visit } from '../e2e/shots.ts';

const [folder = 'docs/screenshots/phase-06', size = '', only = '', language = 'id'] = process.argv.slice(2);
const address = process.env.E2E_BASE_URL ?? 'http://localhost:8788';

const SIZES = [
  [360, 640, true],
  [360, 800, true],
  [800, 360, true],
  [640, 360, true],
  [768, 1024, true],
  [1024, 768, true],
  [1366, 768, false],
  [1920, 1080, false],
  [2560, 1440, false],
] as const;

const browser = await chromium.launch({ args: process.platform === 'win32' ? ['--use-angle=d3d11'] : [] });
const jobs = SIZES.filter(([width, height]) => `${width}x${height}`.includes(size)).flatMap((shape) => Object.keys(SHOTS).flatMap((name) => (name.includes(only) ? [{ shape, name }] : [])));
await mkdir(folder, { recursive: true });
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let job; (job = jobs.shift()); ) {
      const { shape, name } = job;
      const [width, height, touch] = shape;
      const context = await browser.newContext({ baseURL: address, viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: width < 500 ? 2 : 1 });
      const page = await context.newPage();
      page.on('pageerror', (error) => console.log(name, width, String(error)));
      await visit(page, name, { language, photo: true });
      await page.screenshot({ path: `${folder}/${name}-${width}x${height}${language === 'id' ? '' : `-${language}`}.png` });
      await context.close();
    }
  }),
);
await browser.close();
