// Turning a phone, also when two fingers have enlarged the page before.
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { visit } from './shots';

test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can pretend to be touched by two fingers');

/** An iPhone beside the bars of its browser. */
const [UPRIGHT, LYING] = [{ width: 390, height: 664 }, { width: 844, height: 342 }];
type Size = typeof UPRIGHT;
const NOTCH = { left: 47, right: 47, bottom: 21 };

async function phone(newPlayer: (options: object) => Promise<Page>, name: string, size: Size): Promise<Page> {
  const page = await newPlayer({ viewport: size, hasTouch: true, isMobile: true });
  await visit(page, name);
  await turn(page, size);
  return page;
}

async function turn(page: Page, size: Size): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setSafeAreaInsetsOverride', { insets: size === LYING ? NOTCH : { left: 0, right: 0, bottom: 0 } });
  await page.setViewportSize(size);
}

const enlarged = (page: Page) => page.evaluate(() => visualViewport!.scale);

/** Two fingers that go apart, each from its own place. */
async function spread(page: Page, one: [number, number], other: [number, number]): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', by = 0) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: one[0] - by, y: one[1], id: 0 }, { x: other[0] + by, y: other[1], id: 1 }] });
  await touch('touchStart');
  for (let by = 5; by <= 75; by += 5) {
    await touch('touchMove', by);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd');
  await page.waitForTimeout(300);
}

const middle = async (element: Locator): Promise<[number, number]> => {
  const { x, y, width, height } = (await element.boundingBox())!;
  return [x + width / 2, y + height / 2];
};

/** Every button, field and panel that can be seen, with its place on the screen as a person sees it. Numbers are left out, because clocks run on. */
const places = (page: Page) =>
  page.evaluate(() => {
    const { scale, offsetLeft, offsetTop } = visualViewport!;
    return [...document.querySelectorAll<HTMLElement>('button, input, .plate, .now, .deed, .screen, .stick, dialog')]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }))
      .map((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        return `${element.tagName} ${element.className || element.id} "${(element.ariaLabel || element.textContent!).trim().slice(0, 20).replace(/\d+/g, '…')}": ${[left - offsetLeft, top - offsetTop, width, height].map((n) => Math.round(n * scale)).join(' ')}`;
      });
  });

// ---------------------------------------------------------------- Two fingers

test('AC-4.3 two fingers on a panel do not enlarge the page during a match', async ({ newPlayer }) => {
  for (const size of [UPRIGHT, LYING]) {
    const page = await phone(newPlayer, 'roll', size);
    const [x, y] = await middle(page.locator('.now h2'));
    await spread(page, [x - 15, y], [x + 15, y]);
    expect(await enlarged(page), 'both on the panel').toBe(1);
    const { x: left, y: top } = (await page.locator('.now').boundingBox())!;
    await spread(page, size === LYING ? [left - 30, top + 20] : [left + 60, top - 30], [left + 90, top + 20]);
    expect(await enlarged(page), 'one on the board, one on the panel').toBe(1);
    await page.context().close();
  }
});

test('AC-4.3 two fingers do not enlarge the page on the Plaza either', async ({ newPlayer }) => {
  const page = await phone(newPlayer, 'plaza', LYING);
  const [stick, jump, back] = [await middle(page.locator('.stick')), await middle(page.locator('.jump')), await middle(page.locator('.walk .tool'))];
  await spread(page, stick, jump);
  expect(await enlarged(page), 'a thumb on the stick and one on the button').toBe(1);
  await spread(page, [back[0] - 10, back[1]], [back[0] + 10, back[1]]);
  expect(await enlarged(page), 'both on "Kembali"').toBe(1);
});

test('whoever needs larger text can still enlarge the menu, the lobby and a dialog', async ({ newPlayer }) => {
  for (const [name, text] of [['menu', 'main h1'], ['lobby', 'main h1'], ['pause', 'dialog h2'], ['history', 'dialog h2']] as const) {
    const page = await phone(newPlayer, name, UPRIGHT);
    const [x, y] = await middle(page.locator(text).first());
    await spread(page, [x - 15, y], [x + 15, y]);
    expect(await enlarged(page), name).toBeGreaterThan(1.2);
    await page.context().close();
  }
});

test('once the phone has turned, two fingers can enlarge the lobby again', async ({ newPlayer }) => {
  const page = await phone(newPlayer, 'lobby', LYING);
  const larger = async () => {
    const [x, y] = await middle(page.locator('main h1'));
    await spread(page, [x - 15, y], [x + 15, y]);
    expect(await enlarged(page)).toBeGreaterThan(1.2);
  };
  await larger();
  for (const size of [UPRIGHT, LYING]) {
    await turn(page, size);
    await expect.poll(() => enlarged(page)).toBe(1);
    await page.waitForTimeout(700);
    await larger();
  }
});

test('turning a page of normal size never forbids to enlarge it, not even for a moment', async ({ newPlayer }) => {
  const page = await phone(newPlayer, 'lobby', LYING);
  await page.evaluate(() => {
    const meta = document.querySelector('meta[name=viewport]')!;
    const limits: string[] = [];
    Object.assign(window, { limits });
    new MutationObserver(() => limits.push(meta.getAttribute('content')!)).observe(meta, { attributes: true });
  });
  for (const size of [UPRIGHT, LYING]) {
    await turn(page, size);
    await page.waitForTimeout(700);
  }
  expect(await page.evaluate(() => (window as unknown as { limits: string[] }).limits)).toEqual([]);
});

// ---------------------------------------------------------------- Turning

for (const name of ['menu', 'lobby', 'plaza', 'roll', 'auction', 'trade', 'pause'])
  test(`AC-9.7 after turning, everything on "${name}" is where it is on a page that was opened that way`, async ({ newPlayer }) => {
    const found: Record<string, string[]> = {};
    for (const size of [UPRIGHT, LYING]) {
      const page = await phone(newPlayer, name, size);
      await page.waitForTimeout(1000);
      found[size.width] = await places(page);
      await page.context().close();
    }
    for (const [from, to] of [[LYING, UPRIGHT], [UPRIGHT, LYING]] as const) {
      const page = await phone(newPlayer, name, from);
      const session = await page.context().newCDPSession(page);
      for (const scale of [1, 1.6]) {
        await turn(page, from);
        await page.waitForTimeout(300);
        await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: scale });
        await turn(page, to);
        await expect.poll(() => places(page), `enlarged ${scale} times, then ${to === UPRIGHT ? 'upright' : 'lying'}`).toEqual(found[to.width]);
      }
      // And once the phone has turned, it can be enlarged again.
      await page.waitForTimeout(700);
      await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
      await expect.poll(() => enlarged(page)).toBe(1.5);
      await page.waitForTimeout(700);
      expect(await enlarged(page)).toBe(1.5);
      await page.context().close();
    }
  });
