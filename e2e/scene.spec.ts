// The 3D table in a real browser. Software rendering is slow, so nothing here measures frames per second.
import type { Page } from '@playwright/test';
import { InstancedMesh as Instanced } from 'three';
import './debug';
import { expect, test } from './fixtures';

const shown = (page: Page) => page.locator('canvas.ready').waitFor({ timeout: 45_000 });
test.setTimeout(75_000);

test.use({ viewport: { width: 800, height: 450 } });

test('AC-1.2 AC-8.3 the gallery shows every asset without a missing file or a shader error', async ({ page, problems }) => {
  const files: number[] = [];
  page.on('response', (response) => /\.(glb|webp)$|atlas.*\.bin$/.test(response.url()) && files.push(response.status()));
  await page.goto('/?scene=gallery&quality=sedang');
  await shown(page);
  await expect(page.getByRole('alert')).toBeHidden(); // no plain shapes
  expect(files).toHaveLength(43); // the lettering comes in four pieces
  expect(files.every((status) => status === 200)).toBe(true);
  // A broken shader leaves a program that cannot run.
  expect(await page.evaluate(() => window.__juragan.stage.renderer.info.programs!.every((program) => !(program as { diagnostics?: unknown }).diagnostics))).toBe(true);
  expect(problems).toEqual([]);
});

test('the names on the near row can be seen from the table view', async ({ page }) => {
  await page.goto('/?scene=none&quality=rendah');
  await shown(page);
  const picture = `data:image/png;base64,${(await page.screenshot({ animations: 'disabled' })).toString('base64')}`;
  const ink = await page.evaluate(async (source) => {
    const image = Object.assign(new Image(), { src: source });
    await image.decode();
    const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { camera } = window.__juragan.stage;
    // The strip with the name on tiles 1 to 8, from left to right on the plate.
    return Array.from({ length: 8 }, (_, i) => {
      const at = (x: number, z: number) => {
        const p = camera.position.clone().set(3.5 - i + x, 0.07, 4.5 + z).project(camera);
        return [((p.x + 1) / 2) * image.width, ((1 - p.y) / 2) * image.height] as const;
      };
      const [[left, top], [right, bottom]] = [at(-0.3, 0.09), at(0.3, 0.24)];
      const { data } = context.getImageData(left, top, right - left, bottom - top);
      let dark = 0;
      for (let k = 0; k < data.length; k += 4) if (data[k]! < 110) dark++;
      return dark / (data.length / 4);
    });
  }, picture);
  for (const share of ink) expect(share).toBeGreaterThan(0.05); // nothing at all when the lettering is lost; a short name covers a tenth
});

test('AC-1.2 no row of black dots runs along the rim of a tile at night', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/?scene=stress&quality=tinggi');
  await shown(page);
  await page.evaluate(() => window.__juragan.stage.rig.go({ x: -5, y: 0.1, z: 5, distance: 2.6, polar: 0.8, azimuth: 0.5 }, 0));
  await page.waitForTimeout(500);
  const picture = `data:image/png;base64,${(await page.screenshot({ animations: 'disabled' })).toString('base64')}`;
  const darkest = await page.evaluate(async (source) => {
    const image = Object.assign(new Image(), { src: source });
    await image.decode();
    const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { camera } = window.__juragan.stage;
    // Where the rim of the green tile next to the corner meets its face, on the side towards the reader: the greenest of each pixel.
    return Array.from({ length: 120 }, (_, i) => {
      const p = camera.position.clone().set(-4.75 + i * 0.004, 0.07, 3.934).project(camera);
      const { data } = context.getImageData(Math.round(((p.x + 1) / 2) * image.width), Math.round(((1 - p.y) / 2) * image.height) - 3, 1, 7);
      return Math.min(...Array.from({ length: 7 }, (_, k) => data[k * 4 + 1]!));
    });
  }, picture);
  expect(Math.max(...darkest)).toBeGreaterThan(50); // it does look at the green tile
  expect(darkest.filter((green) => green < 35)).toEqual([]);
});

const BUDGETS = {
  tinggi: { calls: 150, triangles: 250_000, pixelRatio: 2, textureMB: 96 },
  sedang: { calls: 120, triangles: 160_000, pixelRatio: 1.5, textureMB: 64 },
  rendah: { calls: 80, triangles: 90_000, pixelRatio: 1, textureMB: 32 },
} as const;

test.describe('on a screen with three device pixels to a point', () => {
  test.use({ deviceScaleFactor: 3, viewport: { width: 480, height: 270 } });
  for (const [scene, what] of [['stress', 'the stress scene'], ['houses', 'the most that can stand on the board in Klasik'], ['landmarks', 'the most that can stand on the board in Normal']])
    for (const [level, budget] of Object.entries(BUDGETS))
      test(`AC-2.4 AC-9.5 ${what} fits the budget of level ${level}`, async ({ page }) => {
        await page.goto(`/?scene=${scene}&quality=${level}`);
        await shown(page);
        const most = await page.evaluate(async () => {
          const { stage, metrics } = window.__juragan;
          const top = { calls: 0, triangles: 0, pixelRatio: 0, textureMB: 0 };
          for (let i = 0; i < 6; i++) {
            stage.touch();
            await new Promise(requestAnimationFrame);
            const now = metrics();
            for (const name of Object.keys(top) as (keyof typeof top)[]) top[name] = Math.max(top[name], now[name]);
          }
          return top;
        });
        test.info().annotations.push({ type: level, description: JSON.stringify(most) });
        console.log(scene, level, JSON.stringify(most));
        expect(most.calls).toBeGreaterThan(10);
        expect(most.calls).toBeLessThanOrEqual(budget.calls);
        expect(most.triangles).toBeLessThanOrEqual(budget.triangles);
        expect(most.pixelRatio).toBe(budget.pixelRatio);
        expect(most.textureMB).toBeLessThanOrEqual(budget.textureMB);
      });
});

for (const level of ['tinggi', 'sedang'])
  test(`AC-1.9 the effects of level ${level} do not copy the whole screen for nothing`, async ({ page }) => {
    await page.goto(`/?scene=stress&quality=${level}`);
    await shown(page);
    const copies = await page.evaluate(async () => {
      const gl = window.__juragan.stage.renderer.getContext() as WebGL2RenderingContext;
      const { blitFramebuffer } = gl;
      let count = 0;
      gl.blitFramebuffer = (...area) => {
        count++;
        blitFramebuffer.apply(gl, area);
      };
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
      return count;
    });
    expect(copies).toBe(0);
  });

test('AC-1.9 only the scene and the smoothing of its edges are drawn at full size, and the glow is not', async ({ page }) => {
  await page.goto('/?scene=stress&quality=tinggi');
  await shown(page);
  const full = await page.evaluate(async () => {
    const { renderer } = window.__juragan.stage;
    const { width, height } = renderer.domElement;
    const names = new Set<string>();
    const { setRenderTarget } = renderer;
    renderer.setRenderTarget = (target, ...rest) => {
      if (target?.width === width && target.height === height) names.add([target.texture].flat()[0]!.name);
      setRenderTarget.call(renderer, target, ...rest);
    };
    for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    return [...names].sort();
  });
  expect(full).toEqual(['EffectComposer.Buffer', 'SMAA.Edges', 'SMAA.Weights']);
});

test('AC-2.6 whatever is instanced has a bounding sphere around all its copies', async ({ page }) => {
  await page.goto('/?scene=stress&quality=rendah');
  await shown(page);
  const outside = await page.evaluate(() => {
    const wrong: number[] = [];
    window.__juragan.table.world!.group.traverse((object) => {
      const mesh = object as Instanced;
      if (!mesh.isInstancedMesh || !mesh.frustumCulled || !mesh.visible) return;
      const { center, radius } = mesh.boundingSphere!;
      for (let i = 0; i < mesh.count; i++) {
        const [x, y, z] = mesh.instanceMatrix.array.slice(i * 16 + 12, i * 16 + 15);
        if (Math.hypot(x! - center.x, y! - center.y, z! - center.z) > radius) wrong.push(mesh.id);
      }
    });
    return wrong;
  });
  expect(outside).toEqual([]);
});

test.describe('in a small window', () => {
  test.use({ viewport: { width: 320, height: 200 } });
  test('AC-2.9 AC-8.8 opening and closing 20 times leaves nothing behind', async ({ page, problems }) => {
    await page.goto('/?scene=stress&quality=rendah');
    await shown(page);
    const counts = await page.evaluate(async () => {
      const { stage, table, open } = window.__juragan;
      const count = async () => {
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const { memory, programs } = stage.renderer.info;
        return { geometries: memory.geometries, textures: memory.textures, programs: programs!.length, assets: table.report().assets };
      };
      const cycle = async () => {
        table.close();
        const closed = await count();
        await open();
        return { closed, open: await count() };
      };
      const first = await cycle();
      let last = first;
      for (let i = 1; i < 20; i++) last = await cycle();
      return { first, last };
    });
    console.log('20 times', JSON.stringify(counts));
    expect(counts.last).toEqual(counts.first);
    expect(counts.first.closed.assets).toBe(0);
    expect(counts.first.closed.geometries).toBeLessThanOrEqual(1);
    expect(problems).toEqual([]);
  });
});

test('AC-8.5 a file that will not load is tried again, replaced by a plain shape, and can be asked for once more', async ({ page, problems, browserName }) => {
  let tries = 0;
  await page.route(/\/assets\/mal-.*\.glb$/, (route) => (tries++, route.abort()));
  await page.goto('/?quality=rendah');
  await shown(page);
  expect(tries).toBeGreaterThanOrEqual(3); // three that count, and some more while other files arrived: see patient.test.ts
  const asked = tries;
  await expect(page.getByRole('alert')).toContainText('bentuk sementara');
  await expect(page.getByLabel('Nama panggilan')).toBeEditable(); // the game goes on
  await page.unroute(/\/assets\/mal-.*\.glb$/);
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('alert')).toBeHidden({ timeout: 30_000 });
  await shown(page);
  expect(problems.splice(0)).toHaveLength(browserName === 'chromium' ? asked : 0); // Chromium reports the blocked requests, and nothing else
});

test('AC-6.6 AC-8.1 the menu works while the board loads, and the progress is honest', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/assets\/wood-/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto('/?quality=rendah');
  await expect(page.getByLabel('Nama panggilan')).toBeEditable();
  await page.getByLabel('Nama panggilan').fill('Sari');
  await expect(page.getByRole('button', { name: 'Buat ruangan' })).toBeEnabled();
  const bar = page.getByRole('progressbar');
  await expect(bar).toHaveAccessibleName(/^(Menata papan|Menyeduh kopi) \d+%$/);
  await expect.poll(async () => Number(await bar.getAttribute('value')), { timeout: 30_000 }).toBeGreaterThan(50);
  expect(Number(await bar.getAttribute('value'))).toBeLessThan(100);
  release();
  await shown(page);
  await expect(bar).toBeHidden();
});

test('AC-9.2 AC-9.3 without WebGL 2 the page explains what to do and downloads no scene', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => asked.push(request.url()));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind === 'webgl2' ? null : (original as (...all: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Papan 3D tidak bisa tampil');
  await expect(page.getByRole('alert')).toContainText('akselerasi perangkat keras');
  await expect(page.getByLabel('Nama panggilan')).toBeEditable();
  expect(asked.filter((url) => /\.(glb|gz|webp)$|\/stage-/.test(url))).toEqual([]);
});

test('AC-9.4 a new window size reaches the renderer and the camera', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 450 });
  await page.goto('/?scene=none&quality=rendah');
  await shown(page);
  const size = () => page.evaluate(() => ({ width: window.__juragan.metrics().width, height: window.__juragan.metrics().height, aspect: window.__juragan.stage.camera.aspect }));
  expect(await size()).toEqual({ width: 800, height: 450, aspect: 800 / 450 });
  await page.setViewportSize({ width: 390, height: 780 });
  await expect.poll(size).toEqual({ width: 390, height: 780, aspect: 0.5 });
  // The whole board still fits: its corners are inside the picture.
  const inside = await page.evaluate(() => {
    const { camera } = window.__juragan.stage;
    return [-5, 5].flatMap((x) => [-5, 5].map((z) => camera.position.clone().set(x, 0, z).project(camera))).every(({ x, y }) => Math.abs(x) <= 1 && Math.abs(y) <= 1);
  });
  expect(inside).toBe(true);
});

test.describe('the camera stays where it was put', () => {
  const view = (page: Page) => page.evaluate(() => window.__juragan.stage.camera.position.toArray().map((n) => Math.round(n * 100)));

  test('when the window gets another size', async ({ page }) => {
    await page.goto('/?scene=none&quality=rendah');
    await shown(page);
    await page.evaluate(() => window.__juragan.stage.rig.go({ x: 3, y: 0, z: 4, distance: 3, polar: 0.7, azimuth: 0.2 }, 0));
    const before = await view(page);
    await page.setViewportSize({ width: 500, height: 600 });
    await expect.poll(() => page.evaluate(() => window.__juragan.metrics().width)).toBe(500);
    expect(await view(page)).toEqual(before);
  });

  test('when a button was let go where the page could not see it, or was not the main one', async ({ page }) => {
    await page.goto('/?scene=none&quality=rendah');
    await shown(page);
    const start = await view(page);
    await page.mouse.move(300, 200);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(400, 260);
    await page.mouse.up({ button: 'right' });
    expect(await view(page)).toEqual(start);
    await page.mouse.down();
    await page.mouse.move(420, 260);
    const turned = await view(page);
    expect(turned).not.toEqual(start);
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas')!;
      for (const clientX of [500, 600]) canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX, clientY: 260, buttons: 0 }));
    });
    expect(await view(page)).toEqual(turned);
  });
});

test('AC-9.5 a window moved to a sharper screen is drawn sharper', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium lets a test change the screen');
  await page.goto('/?scene=none&quality=tinggi');
  await shown(page);
  const ratio = () => page.evaluate(() => window.__juragan.metrics().pixelRatio);
  expect(await ratio()).toBe(1);
  const screen = await page.context().newCDPSession(page);
  for (const deviceScaleFactor of [2, 1.5]) {
    await screen.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 450, deviceScaleFactor, mobile: false });
    await expect.poll(ratio).toBe(deviceScaleFactor);
  }
});

/** The mean colour of a part of the picture. */
const colorOf = async (page: Page, clip: { x: number; y: number; width: number; height: number }) => {
  const source = `data:image/png;base64,${(await page.screenshot({ clip, animations: 'disabled' })).toString('base64')}`;
  return page.evaluate(async (src) => {
    const image = Object.assign(new Image(), { src });
    await image.decode();
    const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, source);
};

test('looking towards the sun, the sea stays blue on the lightest level', async ({ page }) => {
  await page.goto('/?scene=none&quality=rendah');
  await shown(page);
  await page.evaluate(() => window.__juragan.stage.rig.go({ x: 1.5, y: 0, z: -1, distance: 11, polar: 0.86, azimuth: 2.19 }, 0));
  await page.waitForTimeout(300);
  const [red, , blue] = await colorOf(page, { x: 385, y: 290, width: 30, height: 30 });
  expect(blue!).toBeGreaterThan(red! + 20);
});

test('after the graphics card lost everything, the board comes back as it was', async ({ page }) => {
  await page.goto('/?scene=none&quality=sedang');
  await shown(page);
  const whole = { x: 0, y: 0, width: 800, height: 450 };
  const before = await colorOf(page, whole);
  await page.evaluate(async () => {
    const { stage, table } = window.__juragan;
    Object.assign(window, { old: table.world });
    const card = stage.renderer.getContext().getExtension('WEBGL_lose_context')!;
    card.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 300));
    card.restoreContext();
  });
  await page.waitForFunction(() => window.__juragan.table.world && window.__juragan.table.world !== (window as unknown as { old: unknown }).old, null, { timeout: 15_000 });
  await shown(page);
  await page.waitForTimeout(600);
  const after = await colorOf(page, whole);
  for (const i of [0, 1, 2]) expect(Math.abs(after[i]! - before[i]!)).toBeLessThan(6);
});

test('a scene that cannot load at all says so, and leaves the game usable', async ({ page, problems }) => {
  await page.route(/\/assets\/stage-.*\.js$/, (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Papan 3D belum bisa dimuat');
  await expect(page.locator('canvas.ready')).toHaveCount(0);
  await expect(page.getByLabel('Nama panggilan')).toBeEditable();
  expect(problems.splice(0).length).toBeGreaterThan(0); // the blocked file
});

test('trying again may fail as well, and then says so', async ({ page, problems }) => {
  await page.route(/\/assets\/mal-.*\.glb$/, (route) => route.abort());
  await page.goto('/?debug&quality=rendah');
  await shown(page);
  await page.evaluate(() => (window.__juragan.table.open = () => Promise.reject(new Error('provoked'))));
  await page.getByRole('button', { name: 'Coba lagi' }).click();
  await expect(page.getByRole('alert')).toContainText('Papan 3D belum bisa dimuat');
  await expect(page.getByRole('progressbar')).toBeHidden();
  problems.length = 0; // provoked on purpose
});

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 360, height: 560 } });
  test('a message about the board does not lie on top of the buttons', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto('/');
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByLabel('Nama panggilan').fill('Sari');
    await page.getByRole('button', { name: 'Buat ruangan' }).click();
    await expect(page.getByTestId('room-code')).toBeVisible();
    for (const button of await page.getByRole('button').all()) if (await button.isEnabled()) await button.click({ trial: true, timeout: 3_000 });
  });
});
