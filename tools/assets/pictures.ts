// Photographs every token for the interface, with a transparent background: once on black and once on white, and the
// difference tells how much of each pixel is token. Run beside `npm run dev`: node tools/assets/pictures.ts [address] [names]
import { createMatch, publicView } from '@juragan/engine';
import { PIECES } from '@juragan/protocol';
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import '../../e2e/debug.ts';

const [address = 'http://localhost:8788', ...only] = process.argv.slice(2);
const folder = new URL('../../apps/web/src/pictures/', import.meta.url);
/** Three times as large as it is ever shown. */
const SIZE = 160;
const SHOT = 960;

const browser = await chromium.launch({ args: process.platform === 'win32' ? ['--use-angle=d3d11'] : [] });
const page = await browser.newPage({ viewport: { width: SHOT, height: SHOT } });
await page.goto(`${address}/?debug&quality=rendah`);
await page.locator('canvas.ready').waitFor({ timeout: 60_000 });
// Without the interface the view moves to the middle, which takes a moment.
await page.evaluate(() => document.querySelectorAll<HTMLElement>('#app > *:not(canvas)').forEach(({ style }) => (style.display = 'none')));
await page.waitForTimeout(2000);
const darkroom = await browser.newPage();
await mkdir(folder, { recursive: true });

const match = publicView(createMatch({ mode: 'cepat', players: ['a', 'b'] }, () => 0));
for (const piece of PIECES.filter((one) => only.length === 0 || only.includes(one))) {
  const shots: string[] = [];
  for (const paper of ['#000000', '#ffffff']) {
    await page.evaluate(
      async ({ match, piece, other, paper }) => {
        const { stage, table } = window.__juragan;
        await table.bring([piece, other]);
        table.match!.settle(match, { pieces: [piece, other], me: -1, dice: null }, false);
        table.match!.update = () => true; // or it marks whose turn it is
        const group = table.world!.group;
        const token = group.getObjectByName('token-0')!;
        for (const child of group.children) child.visible = child === token || 'isLight' in child;
        const [base, model] = token.children;
        base!.visible = false;
        model!.rotation.y = 0.75 - token.rotation.y;
        token.position.set(0, 0, 0);
        stage.scene.fog = null;
        table.world!.setTime(0);
        (stage.scene.background as unknown as { set(color: string): void }).set(paper);
        stage.rig.go({ x: 0, y: 0.2, z: 0, distance: 1.6, polar: 1.1, azimuth: 0 }, 0);
        for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
      },
      { match, piece, other: PIECES.find((one) => one !== piece)!, paper },
    );
    shots.push(`data:image/png;base64,${(await page.screenshot()).toString('base64')}`);
  }
  const picture = await darkroom.evaluate(
    async ({ shots, SIZE, SHOT }) => {
      const read = async (src: string) => {
        const image = Object.assign(new Image(), { src });
        await image.decode();
        const context = new OffscreenCanvas(SHOT, SHOT).getContext('2d')!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, SHOT, SHOT);
      };
      const [black, white] = [await read(shots[0]!), await read(shots[1]!)];
      let [left, top, right, bottom] = [SHOT, SHOT, 0, 0];
      for (let i = 0; i < black.data.length; i += 4) {
        const seen = 255 - Math.max(0, white.data[i + 1]! - black.data[i + 1]!);
        for (let c = 0; c < 3; c++) black.data[i + c] = seen ? Math.min(255, (black.data[i + c]! * 255) / seen) : 0;
        black.data[i + 3] = seen;
        if (seen < 40) continue;
        const [x, y] = [(i / 4) % SHOT, Math.floor(i / 4 / SHOT)];
        [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)];
      }
      const full = new OffscreenCanvas(SHOT, SHOT);
      full.getContext('2d')!.putImageData(black, 0, 0);
      // The token fills the picture, whatever its shape.
      const side = Math.max(right - left, bottom - top) * 1.06;
      const small = new OffscreenCanvas(SIZE, SIZE);
      const context = small.getContext('2d')!;
      context.imageSmoothingQuality = 'high';
      context.drawImage(full, (left + right - side) / 2, (top + bottom - side) / 2, side, side, 0, 0, SIZE, SIZE);
      const blob = await small.convertToBlob({ type: 'image/webp', quality: 0.9 });
      return [...new Uint8Array(await blob.arrayBuffer())];
    },
    { shots, SIZE, SHOT },
  );
  await writeFile(new URL(`${piece}.webp`, folder), Buffer.from(picture));
  console.log(`${piece}: ${(picture.length / 1024).toFixed(1)} KB`);
}
await browser.close();
