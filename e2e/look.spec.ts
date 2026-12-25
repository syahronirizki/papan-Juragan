// Every screen, panel and dialog: accessible, big enough for a finger, nothing cut off, and nothing in the way of something else. In both languages.
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { publicView } from '@juragan/engine';
import { enter, moment, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { SHOTS, visit } from './shots';

/** What a person would notice (the "giliran" tag sticks out of its plate on purpose): text that does not fit, things beyond the edge, and targets too small for a finger. */
const flaws = (page: Page, touch: boolean) =>
  page.evaluate((touch) => {
    const found: string[] = [];
    const name = (element: Element) => `${element.tagName.toLowerCase()}.${element.className} "${(element.textContent || element.ariaLabel || element.id).trim().slice(0, 30)}"`;
    const { innerWidth, innerHeight } = window;
    if (document.documentElement.scrollWidth > innerWidth) found.push('the page is wider than the screen');
    const root = document.querySelector('dialog:last-of-type') ?? document.body;
    for (const element of root.querySelectorAll<HTMLElement>('*')) {
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || element.closest('.spoken, svg, .tag')) continue;
      const style = getComputedStyle(element);
      const text = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
      if (text && style.overflow !== 'visible' && element.scrollWidth > element.clientWidth + 1 && !element.matches('.name, input')) found.push(`cut off: ${name(element)}`);
      const box = element.getBoundingClientRect();
      if (text && (box.left < -1 || box.right > innerWidth + 1)) found.push(`beyond the edge: ${name(element)}`);
      // Text that runs out of the plate, panel or button it is in.
      const plate = element.parentElement?.closest('button, .hint, .plate, dialog, .tabs label')?.getBoundingClientRect();
      if (text && plate && (box.left < plate.left - 1 || box.right > plate.right + 1)) found.push(`outside its plate: ${name(element)}`);
    }
    for (const control of root.querySelectorAll<HTMLElement>('button, input, a')) {
      if (!control.checkVisibility({ visibilityProperty: true }) || control.closest('.spoken')) continue;
      const box = (control.matches('[type=checkbox], [type=radio]') ? control.closest('label')! : control).getBoundingClientRect();
      if (touch && (box.width < 44 || box.height < 44) && !control.matches('.stepper input')) found.push(`${Math.round(box.width)}×${Math.round(box.height)}: ${name(control)}`);
      if (control.matches('.main') && (box.bottom > innerHeight || box.top < 0)) found.push(`the main button is off the screen: ${name(control)}`);
      // Its own panel may cut it off, or something else lie over it.
      const middle = box.left + box.width / 2;
      const isWhole = [box.top + 2, box.bottom - 2].every((y) => control.contains(document.elementFromPoint(middle, y)));
      const panel = control.closest('dialog, .screen, .now')?.getBoundingClientRect();
      if (control.matches('.main') && (!isWhole || (panel && box.bottom + 6 > panel.bottom))) found.push(`the main button is partly hidden: ${name(control)}`);
    }
    const panels = [...document.querySelectorAll('.hint, .round, .tool, .players .plate, .now, .deed')].filter((panel) => panel.checkVisibility({ visibilityProperty: true }));
    for (const [i, one] of panels.entries()) {
      for (const other of panels.slice(i + 1)) {
        const [a, b] = [one.getBoundingClientRect(), other.getBoundingClientRect()];
        const apart = a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
        if (!apart && !one.contains(other) && !other.contains(one)) found.push(`${name(one)} lies over ${name(other)}`);
      }
    }
    return found;
  }, touch);

for (const name of Object.keys(SHOTS))
  test(`AC-4.3 AC-6.8 ${name} can be read, reached and touched`, async ({ newPlayer }) => {
    test.setTimeout(60_000);
    const check = async (language: 'id' | 'en', touch: boolean, ...sizes: [number, number][]) => {
      const page = await newPlayer({ viewport: { width: sizes[0]![0], height: sizes[0]![1] }, hasTouch: touch, isMobile: touch });
      await visit(page, name, { language });
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const where = `${width}×${height} ${language}`;
        await expect.poll(() => flaws(page, touch), where).toEqual([]);
        const { violations } = await new AxeBuilder({ page }).analyze();
        expect(violations.map(({ id, impact, nodes }) => `${impact} ${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`), where).toEqual([]);
      }
      await page.context().close(); // every page holds a whole table in memory
    };
    await check('id', true, [360, 640], [800, 360], [640, 360]);
    await check('en', false, [1366, 768], [360, 800]);
  });

/** What a phone lying down leaves beside the bars of its browser, and how much of that the notch and the line at the bottom take. */
const LYING: [phone: string, width: number, height: number, side: number, bottom: number][] = [
  ['iPhone with a notch', 844, 342, 47, 21],
  ['iPhone SE', 667, 325, 0, 0],
  ['Pixel 9', 756, 308, 0, 0],
  ['Pixel 5', 802, 293, 0, 0],
];
for (const name of Object.keys(SHOTS))
  test(`AC-6.8 ${name} fits a phone lying down, beside the bars of its browser`, async ({ newPlayer, browserName }) => {
    test.setTimeout(60_000);
    for (const language of ['id', 'en'] as const) {
      const page = await newPlayer({ viewport: { width: 844, height: 342 }, hasTouch: true, isMobile: true });
      await visit(page, name, { language });
      for (const [phone, width, height, side, bottom] of LYING) {
        // Only Chromium can pretend to have a notch.
        if (browserName === 'chromium') await (await page.context().newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: side, right: side, bottom } });
        await page.setViewportSize({ width, height });
        const where = `${phone} ${language}`;
        await expect.poll(() => flaws(page, true), where).toEqual([]);
        const seen = await page.evaluate((name) => {
          const inside = (element: Element) => {
            const { top, bottom } = element.getBoundingClientRect();
            return top >= 0 && bottom <= innerHeight;
          };
          const say = document.querySelector('.deed .say') ?? document.querySelector('.now .say');
          const pages = document.querySelector('.screen .pages');
          return { entrance: name !== 'menu' || inside(pages!), panels: [...document.querySelectorAll('.players .plate, .now, .deed, dialog')].every(inside), text: say ? [say.clientHeight, say.scrollHeight] : [0, 0], emotes: [...document.querySelectorAll('.emotes button')].every(inside) };
        }, name);
        expect(seen.panels && seen.emotes && seen.entrance, `nothing over the edge: ${where}`).toBe(true);
        // A long text may scroll, but two lines can always be seen, and on a deed and in an auction all of it.
        expect(seen.text[0], `text in the panel: ${where}`).toBeGreaterThanOrEqual(['auction', 'deed', 'own'].includes(name) ? seen.text[1]! : Math.min(seen.text[1]!, 38));
      }
      await page.context().close();
    }
  });

for (const name of ['history', 'player'])
  test(`AC-4.3 AC-6.8 the page "${name}" fits every screen, in both languages`, async ({ newPlayer }) => {
    test.setTimeout(90_000);
    for (const language of ['id', 'en'] as const) {
      const page = await newPlayer({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
      await visit(page, name, { language });
      const list = page.getByTestId(name);
      for (const [width, height] of [[360, 640], [640, 360], [360, 800], [800, 360], [768, 1024], [1366, 768], [1920, 1080]] as const) {
        await page.setViewportSize({ width, height });
        const where = `${width}×${height} ${language}`;
        await expect.poll(() => flaws(page, true), where).toEqual([]);
        const box = (await list.boundingBox())!;
        expect(box.y >= 0 && box.y + box.height <= height, where).toBe(true);
        await expect(list.getByRole('button').last(), where).toBeInViewport({ ratio: 1 }); // the way back
        expect(await list.locator('.say').evaluate((element) => element.clientHeight), `room to read at ${where}`).toBeGreaterThan(150);
      }
      await page.context().close();
    }
  });

test('a phone lying down has room for tiles on the page of a player', async ({ newPlayer }) => {
  const page = await newPlayer({ viewport: { width: 640, height: 360 }, hasTouch: true, isMobile: true });
  await visit(page, 'player');
  const sheet = page.getByTestId('player');
  await expect(sheet.getByRole('listitem').first()).toBeInViewport({ ratio: 1 }); // whole, without scrolling
  expect((await sheet.locator('.people').boundingBox())!.height).toBeLessThan(56);
});

test('AC-6.8 the round at the top stays on one line on every phone', async ({ newPlayer }) => {
  const last = { ...publicView(moment(({ step }) => step.type === 'roll', 'normal')), round: 19, cap: 20 };
  const page = await newPlayer({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });
  await enter(page, snapshotOf(last, { mode: 'normal' }));
  const lines = page.locator('.round > span > span').first();
  await expect(lines).toHaveText('Putaran 19 dari 20');
  for (const width of [360, 375, 384, 390, 402, 412, 430, 440, 450]) {
    await page.setViewportSize({ width, height: 740 });
    const { rows, inside, tools } = await lines.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      const chip = element.closest('.round')!.getBoundingClientRect();
      const arrow = element.closest('.round')!.querySelector('svg')!.getBoundingClientRect();
      return { rows: range.getClientRects().length, inside: chip.left >= 0 && text.left >= chip.left && text.right <= arrow.left && arrow.right <= chip.right, tools: [...document.querySelectorAll('.tool')].map((tool) => tool.getBoundingClientRect()).filter(({ width }) => width > 0).every(({ left, right, width }) => left >= chip.right && right <= innerWidth && width >= 44) };
    });
    expect.soft({ width, rows, inside, tools }).toEqual({ width, rows: 1, inside: true, tools: true });
  }
});

test('AC-6.8 words on the board itself can be read on any background', async ({ page }) => {
  await visit(page, 'end');
  const ratio = await page.locator('.round').evaluate((element) => {
    const { color, backgroundColor } = getComputedStyle(element);
    const numbers = (text: string) => [...text.matchAll(/[\d.]+/g)].map(Number);
    const [r, g, b, alpha = 1] = numbers(backgroundColor);
    const light = (rgb: number[]) => {
      const [red, green, blue] = rgb.map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    };
    // White under it is the worst case for white letters.
    const behind = light([r!, g!, b!].map((part) => part * alpha + 255 * (1 - alpha)));
    return (light(numbers(color).slice(0, 3)) + 0.05) / (behind + 0.05);
  });
  expect(ratio).toBeGreaterThan(4.5);
});
