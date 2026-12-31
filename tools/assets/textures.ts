// Draws the textures in Chromium, because that is where the game's fonts and a canvas are.
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import board from '../../spec/board.json' with { type: 'json' };
import { ATLAS, ICONS, lettered, PATTERNS, REGIONS } from '../../apps/web/src/scene/layout.ts';

const font = async (path: string) => (await readFile(new URL(`../../node_modules/${path}`, import.meta.url))).toString('base64');

export async function drawTextures(): Promise<{ atlas: Uint8Array; wood: Uint8Array }> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => console.error(error));
    const result = await page.evaluate(paint, {
      tiles: lettered(board.tiles).map(({ name, price }) => ({ name, price })),
      patterns: REGIONS.map((region) => PATTERNS[region]),
      icons: [...ICONS],
      layout: ATLAS,
      bagel: await font('@fontsource/bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2'),
      jakarta: await font('@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2'),
    });
    return { atlas: Buffer.from(result.atlas, 'base64'), wood: Buffer.from(result.wood, 'base64') };
  } finally {
    await browser.close();
  }
}

interface Input {
  tiles: { name: string; price?: number }[];
  patterns: string[];
  icons: string[];
  layout: typeof ATLAS;
  bagel: string;
  jakarta: string;
}

/** Runs inside the page, so it cannot use anything from this file. */
async function paint({ tiles, patterns, icons, layout, bagel, jakarta }: Input): Promise<{ atlas: string; wood: string }> {
  const load = async (family: string, data: string, weight: string) => {
    const face = new FontFace(family, `url(data:font/woff2;base64,${data})`, { weight });
    document.fonts.add(await face.load());
  };
  await Promise.all([load('Bagel', bagel, '400'), load('Jakarta', jakarta, '200 800')]);

  const { size, columns, rows, band, spread, iconColumns } = layout;
  const FINE = 3; // drawn three times larger, so the distances are exact to a third of a texel
  const canvas = () => {
    const c = Object.assign(document.createElement('canvas'), { width: size * FINE, height: size * FINE });
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.scale(FINE, FINE);
    ctx.fillStyle = ctx.strokeStyle = '#000';
    ctx.textAlign = 'center';
    ctx.lineJoin = ctx.lineCap = 'round';
    return ctx;
  };

  // ---- Names in red, prices in green, patterns and icons in blue.
  const [names, prices, marks] = [canvas(), canvas(), canvas()];
  const [cw, ch] = [size / columns, size / rows];
  tiles.forEach(({ name, price }, i) => {
    const [x, y] = [((i % columns) + 0.5) * cw, Math.floor(i / columns) * ch];
    const words = name.split(' ');
    const half = Math.ceil(words.length / 2);
    const lines = name.length > 12 && words.length > 1 ? [words.slice(0, half).join(' '), words.slice(half).join(' ')] : [name];
    let px = lines.length > 1 ? 42 : 68;
    do names.font = `${--px}px Bagel`;
    while (Math.max(...lines.map((line) => names.measureText(line).width)) > cw - 16);
    lines.forEach((line, l) => names.fillText(line, x, y + ch / 2 + px * 0.34 + (l - (lines.length - 1) / 2) * px * 0.95));
    if (!price) return;
    prices.font = '700 58px Jakarta';
    prices.fillText(`Rp${price} jt`, x, y + ch / 2 + 20);
  });

  patterns.forEach((kind, row) => {
    const pad = 7;
    const h = band - 2 * pad;
    const u = band; // 16 repeats across the texture
    marks.save();
    marks.translate(0, row * band + pad);
    marks.lineWidth = h * 0.17;
    marks.lineCap = 'butt';
    for (let i = 0; i < size / u; i++) {
      const cx = (i + 0.5) * u;
      const cy = h / 2;
      marks.beginPath();
      if (kind === 'dots') (marks.arc(cx, cy, h * 0.24, 0, 7), marks.fill());
      if (kind === 'waves') {
        marks.moveTo(cx - u / 2, cy);
        marks.quadraticCurveTo(cx - u / 4, cy - h * 0.62, cx, cy);
        marks.quadraticCurveTo(cx + u / 4, cy + h * 0.62, cx + u / 2, cy);
        marks.stroke();
      }
      if (kind === 'chevrons') (marks.moveTo(cx - u * 0.27, h * 0.8), marks.lineTo(cx, h * 0.22), marks.lineTo(cx + u * 0.27, h * 0.8), marks.stroke());
      if (kind === 'diamonds') (marks.moveTo(cx, h * 0.12), marks.lineTo(cx + u * 0.32, cy), marks.lineTo(cx, h * 0.88), marks.lineTo(cx - u * 0.32, cy), marks.fill());
      if (kind === 'steps') {
        marks.moveTo(cx - u / 2, h * 0.78);
        for (const [dx, y] of [[-1 / 6, 0.78], [-1 / 6, 0.24], [1 / 6, 0.24], [1 / 6, 0.78], [1 / 2, 0.78]]) marks.lineTo(cx + dx! * u, y! * h);
        marks.stroke();
      }
      if (kind === 'kawung')
        for (let a = 0; a < 4; a++) {
          const turn = (a + 0.5) * (Math.PI / 2);
          marks.beginPath();
          marks.ellipse(cx + Math.cos(turn) * h * 0.27, cy + Math.sin(turn) * h * 0.27, h * 0.24, h * 0.13, turn, 0, 7);
          marks.fill();
        }
      if (kind === 'checks') marks.fillRect(cx - u / 2, i % 2 ? 0 : h / 2, u, h / 2);
      if (kind === 'stripes') (marks.moveTo(cx - u * 0.18, h * 0.9), marks.lineTo(cx + u * 0.18, h * 0.1), marks.stroke());
    }
    marks.restore();
  });

  // ---- Icons, drawn in a box from -1 to 1. `cut` removes, so that details stay white.
  const cell = size / iconColumns;
  const c = marks;
  const cut = (draw: () => void) => {
    c.globalCompositeOperation = 'destination-out';
    draw();
    c.globalCompositeOperation = 'source-over';
  };
  const box = (x: number, y: number, w: number, h: number, r = 0.08) => (c.beginPath(), c.roundRect(x, y, w, h, r), c.fill());
  const disc = (x: number, y: number, r: number) => (c.beginPath(), c.arc(x, y, r, 0, 7), c.fill());
  const line = (...points: number[]) => {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
    c.stroke();
  };
  const shape = (...points: number[]) => {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!);
    c.closePath();
    c.fill();
  };
  const word = (text: string, px: number, y: number) => ((c.font = `${px}px Bagel`), c.fillText(text, 0, y));
  const draw: Record<string, () => void> = {
    // A newspaper for Kabar, a ketupat for Rezeki.
    kabar() {
      box(-0.8, -0.72, 1.6, 1.44, 0.12);
      cut(() => {
        box(-0.6, -0.5, 1.2, 0.26, 0.04);
        box(-0.6, -0.08, 0.52, 0.56, 0.04);
        c.lineWidth = 0.1;
        for (const y of [-0.02, 0.2, 0.42]) line(0.12, y, 0.55, y);
      });
    },
    rezeki() {
      shape(0, -0.72, 0.72, 0, 0, 0.72, -0.72, 0);
      c.lineWidth = 0.09;
      line(0, 0.6, -0.16, 0.95);
      line(0, 0.6, 0.16, 0.95);
      line(0, -0.6, 0.05, -0.95);
      cut(() => {
        c.lineWidth = 0.075;
        for (const d of [-0.24, 0, 0.24]) (line(d - 0.36, d + 0.36, d + 0.36, d - 0.36), line(d - 0.36, 0.36 - d, d + 0.36, -0.36 - d));
      });
    },
    pajak() {
      disc(0, 0, 0.85);
      cut(() => ((c.lineWidth = 0.07), c.beginPath(), c.arc(0, 0, 0.7, 0, 7), c.stroke(), word('Rp', 0.8, 0.27)));
    },
    bus() {
      box(-0.9, -0.55, 1.8, 0.98, 0.16);
      cut(() => [-0.72, -0.3, 0.12].forEach((x) => box(x, -0.36, 0.32, 0.32, 0.05)));
      cut(() => box(0.54, -0.36, 0.22, 0.56, 0.05));
      cut(() => (disc(-0.48, 0.43, 0.27), disc(0.48, 0.43, 0.27)));
      disc(-0.48, 0.45, 0.19);
      disc(0.48, 0.45, 0.19);
    },
    kapal() {
      shape(-0.92, 0.12, 0.92, 0.12, 0.62, 0.66, -0.62, 0.66);
      box(-0.55, -0.24, 0.98, 0.3, 0.05);
      box(-0.34, -0.72, 0.2, 0.42, 0.03);
      box(0.0, -0.62, 0.2, 0.32, 0.03);
      cut(() => [-0.38, -0.1, 0.18].forEach((x) => disc(x, -0.08, 0.07)));
    },
    kereta() {
      box(-0.58, -0.85, 1.16, 1.36, 0.26);
      cut(() => (box(-0.4, -0.6, 0.8, 0.46, 0.08), disc(-0.3, 0.2, 0.11), disc(0.3, 0.2, 0.11)));
      c.lineWidth = 0.13;
      line(-0.36, 0.6, -0.62, 0.92);
      line(0.36, 0.6, 0.62, 0.92);
      line(-0.45, 0.76, 0.45, 0.76);
    },
    feri() {
      c.lineWidth = 0.17;
      c.beginPath();
      c.arc(0, -0.66, 0.17, 0, 7);
      c.stroke();
      line(0, -0.46, 0, 0.75);
      line(-0.36, -0.2, 0.36, -0.2);
      c.beginPath();
      c.arc(0, 0.08, 0.68, 0.25, Math.PI - 0.25);
      c.stroke();
      shape(-0.92, 0.36, -0.72, -0.08, -0.45, 0.3);
      shape(0.92, 0.36, 0.72, -0.08, 0.45, 0.3);
    },
    gajian() {
      box(-0.62, -0.78, 1.24, 0.9, 0.06);
      cut(() => (disc(0, -0.38, 0.2), box(-0.5, -0.66, 0.12, 0.12, 0.02), box(0.38, -0.66, 0.12, 0.12, 0.02)));
      cut(() => shape(-0.98, -0.2, 0, 0.42, 0.98, -0.2, 0.98, 0.3, -0.98, 0.3));
      shape(-0.9, -0.06, 0, 0.5, 0.9, -0.06, 0.9, 0.78, -0.9, 0.78);
    },
    listrik() {
      // A windmill for power.
      shape(-0.07, 0.95, -0.035, -0.18, 0.035, -0.18, 0.07, 0.95);
      for (let i = 0; i < 3; i++) {
        c.save();
        c.translate(0, -0.22);
        c.rotate((i * Math.PI * 2) / 3);
        shape(-0.05, 0, -0.14, -0.2, 0, -0.74, 0.06, 0);
        c.restore();
      }
      cut(() => disc(0, -0.22, 0.13));
      disc(0, -0.22, 0.08);
    },
    air() {
      // A dam: a drop above a wall with three gates.
      c.beginPath();
      c.moveTo(0, -0.98);
      c.bezierCurveTo(0.5, -0.38, 0.38, 0.02, 0, 0.02);
      c.bezierCurveTo(-0.38, 0.02, -0.5, -0.38, 0, -0.98);
      c.fill();
      shape(-0.92, 0.2, 0.92, 0.2, 0.7, 0.92, -0.7, 0.92);
      cut(() => [-0.42, 0, 0.42].forEach((x) => box(x - 0.12, 0.42, 0.24, 0.5, 0.1)));
    },
    macet() {
      shape(-0.14, -0.85, 0.14, -0.85, 0.52, 0.6, -0.52, 0.6);
      box(-0.82, 0.58, 1.64, 0.22, 0.06);
      cut(() => (shape(-0.29, -0.3, 0.29, -0.3, 0.35, -0.06, -0.35, -0.06), shape(-0.42, 0.2, 0.42, 0.2, 0.47, 0.42, -0.47, 0.42)));
    },
    bandara() {
      c.save();
      c.rotate(Math.PI / 4);
      c.beginPath();
      c.ellipse(0, 0, 0.15, 0.95, 0, 0, 7);
      c.fill();
      shape(0, -0.3, 0.92, 0.26, 0.92, 0.46, 0, 0.2, -0.92, 0.46, -0.92, 0.26);
      shape(0, 0.55, 0.38, 0.82, 0.38, 0.96, 0, 0.86, -0.38, 0.96, -0.38, 0.82);
      c.restore();
    },
  };
  icons.forEach((icon, i) => {
    c.save();
    c.beginPath();
    const [x, y] = [(i % iconColumns) * cell, patterns.length * band + Math.floor(i / iconColumns) * cell];
    c.rect(x, y, cell, cell);
    c.clip();
    c.translate(x + cell / 2, y + cell / 2);
    c.scale(cell * 0.44, cell * 0.44);
    draw[icon]!();
    c.restore();
  });

  // ---- Turn coverage into distance to the nearest edge (Felzenszwalb and Huttenlocher), 0.5 on the edge itself.
  const n = size * FINE;
  const far = 1e12;
  const f = new Float64Array(n);
  const z = new Float64Array(n + 1);
  const v = new Int32Array(n);
  const transform = (grid: Float64Array, offset: number, step: number) => {
    for (let q = 0; q < n; q++) f[q] = grid[offset + q * step]!;
    let k = 0;
    v[0] = 0;
    z[0] = -far;
    z[1] = far;
    for (let q = 1; q < n; q++) {
      let s: number;
      do {
        const r = v[k]!;
        s = (f[q]! + q * q - f[r]! - r * r) / (2 * (q - r));
      } while (s <= z[k]! && --k > -1);
      v[++k] = q;
      z[k] = s;
      z[k + 1] = far;
    }
    for (let q = 0, j = 0; q < n; q++) {
      while (z[j + 1]! < q) j++;
      grid[offset + q * step] = (q - v[j]!) ** 2 + f[v[j]!]!;
    }
  };
  const distances = (inside: (i: number) => boolean) => {
    const grid = new Float64Array(n * n);
    for (let i = 0; i < grid.length; i++) grid[i] = inside(i) ? 0 : far;
    for (let x = 0; x < n; x++) transform(grid, x, n);
    for (let y = 0; y < n; y++) transform(grid, y * n, 1);
    return grid;
  };
  const atlas = new Uint8ClampedArray(size * size * 4).fill(255);
  [names, prices, marks].forEach((ctx, channel) => {
    const { data } = ctx.getImageData(0, 0, n, n);
    const filled = (i: number) => data[i * 4 + 3]! > 127;
    const [outside, inside] = [distances(filled), distances((i) => !filled(i))];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * FINE + 1) * n + x * FINE + 1;
        const distance = (Math.sqrt(inside[i]!) - Math.sqrt(outside[i]!)) / FINE;
        atlas[(y * size + x) * 4 + channel] = 127.5 + (distance / spread) * 127.5;
      }
  });

  // ---- The table: four planks, tiling in both directions.
  const table = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  const ctx = table.getContext('2d')!;
  let seed = 99;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let plank = 0; plank < 4; plank++) {
    const y = plank * 128;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y, 512, 128);
    ctx.clip();
    ctx.fillStyle = `hsl(${22 + random() * 5} ${38 + random() * 8}% ${26 + random() * 5}%)`;
    ctx.fillRect(0, y, 512, 128);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(${random() > 0.5 ? '20,8,2' : '190,130,80'},${0.04 + random() * 0.09})`;
      ctx.lineWidth = 0.4 + random() * 1.5;
      const at = y + random() * 128;
      ctx.beginPath();
      ctx.moveTo(0, at);
      ctx.bezierCurveTo(170, at + random() * 12 - 6, 340, at + random() * 12 - 6, 512, at);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(10,4,0,.7)';
    ctx.fillRect(0, y, 512, 1.5);
    ctx.restore();
  }

  const text = (bytes: Uint8Array | Uint8ClampedArray) => {
    let out = '';
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(out);
  };
  return { atlas: text(atlas), wood: table.toDataURL('image/webp', 0.9).split(',')[1]! };
}
