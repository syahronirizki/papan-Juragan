// Makes the picture that chats show beside a link, and the icons, out of the game itself.
// Run beside `npm run dev`, then look at what came out: node tools/sharing.ts
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { publicView } from '@juragan/engine';
import { enter, moment, snapshotOf } from '../e2e/fake.ts';

const OUT = 'apps/web/public';
const browser = await chromium.launch({ args: process.platform === 'win32' ? ['--use-angle=d3d11'] : [] });

// ---------------------------------------------------------------- The picture for chats

const context = await browser.newContext({ baseURL: 'http://localhost:8788', viewport: { width: 1200, height: 630 }, bypassCSP: true });
const page = await context.newPage();
// Everybody still plays, and there is something to see on the row in front. Then the light of the first round.
const front = (tile: number) => tile >= 0 && tile <= 9;
const built = moment(({ tiles, players }) => tiles.filter(({ level }, tile) => front(tile) && level > 0).length >= 3 && players.every(({ out }) => out === null) && players.filter(({ position }) => front(position)).length >= 2);
await enter(page, snapshotOf({ ...publicView(built), round: 1 }), { query: 'debug&quality=tinggi' });
await page.addStyleTag({
  content: `
    #app > :not(canvas, :has(canvas)), main, [role=dialog], .debug { visibility: hidden !important }
    .sign { position: fixed; z-index: 99; left: 44px; top: 44px; padding: 20px 34px 24px; border: 6px solid var(--cobalt); border-radius: 28px; background: var(--enamel); color: var(--night); box-shadow: 0 10px 30px rgb(27 35 80 / 0.35) }
    .sign b { display: block; font: 400 96px/1 var(--display); color: var(--cobalt) }
    .sign span { display: block; margin-top: 10px; font: 600 25px/1.3 'Plus Jakarta Sans Variable', sans-serif }`,
});
await page.evaluate(() => {
  const sign = Object.assign(document.createElement('div'), { className: 'sign' });
  sign.append(Object.assign(document.createElement('b'), { textContent: 'Juragan' }), Object.assign(document.createElement('span'), { textContent: 'Beli kota, bangun warung, jadi juragan.' }));
  document.body.append(sign);
  const { stage } = (window as unknown as { __juragan: { stage: { rig: { go(view: object, seconds: number): void }; setPanels(boxes: []): void } } }).__juragan;
  stage.setPanels([]);
  stage.rig.go({ x: -1.9, y: 0, z: 1.7, distance: 8, polar: 1.02, azimuth: 0.12 }, 0);
});
await page.waitForTimeout(1500);
await page.screenshot({ path: `${OUT}/preview.jpg`, type: 'jpeg', quality: 86 });

// ---------------------------------------------------------------- The icons: a plate of the board with a becak on it

const becak = `data:image/webp;base64,${(await readFile('apps/web/src/pictures/becak.webp')).toString('base64')}`;
const plate = await browser.newPage();
/** `full` for systems that cut the icon to a shape of their own: colour up to the edge, and the picture well inside. */
async function icon(name: string, size: number, full = false): Promise<void> {
  await plate.setViewportSize({ width: size, height: size });
  await plate.setContent(`<body style="margin:0;width:${size}px;height:${size}px;display:grid;place-items:center;background:${full ? '#1d4e9e' : 'none'}">
    <div style="box-sizing:border-box;width:${full ? 74 : 100}%;height:${full ? 74 : 100}%;border:${size * (full ? 0 : 0.075)}px solid #1d4e9e;border-radius:${full ? 18 : 22}%;background:#f3f7f5;display:grid;place-items:center">
      <img src="${becak}" style="width:${full ? 84 : 96}%"></div>`);
  await plate.locator('img').evaluate((image: HTMLImageElement) => image.decode());
  await plate.screenshot({ path: `${OUT}/${name}.png`, omitBackground: !full });
}
await icon('icon-48', 48);
await icon('icon-192', 192);
await icon('icon-512', 512);
await icon('icon-maskable-512', 512, true);
await icon('apple-touch-icon', 180, true);
await browser.close();
