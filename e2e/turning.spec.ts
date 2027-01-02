// Turning a phone, whatever size its browser gives the page while it turns.
import { publicView } from '@juragan/engine';
import type { Locator, Page } from '@playwright/test';
import { moment, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { visit } from './shots';

test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium can pretend to be touched by two fingers');

/** An iPhone beside the bars of its browser. */
const [UPRIGHT, LYING] = [{ width: 390, height: 664 }, { width: 844, height: 342 }];
type Size = typeof UPRIGHT;
const NOTCH = { left: 47, right: 47, bottom: 21 };
/** So long the page looks on after a turn, and a little more. */
const TURNED = 2300;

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
    await page.waitForTimeout(TURNED);
  }
  expect(await page.evaluate(() => (window as unknown as { limits: string[] }).limits)).toEqual([]);
});

// ---------------------------------------------------------------- A match begins

const size = (page: Page, scale: number) => page.context().newCDPSession(page).then((session) => session.send('Emulation.setPageScaleFactor', { pageScaleFactor: scale }));

test('a lobby that was enlarged leads into a match and onto the Plaza of normal size', async ({ newPlayer }) => {
  const roll = publicView(moment((state, me) => state.turn === me && state.step.type === 'roll'));
  for (const go of [
    async (page: Page) => show(page, snapshotOf(roll)).then(() => page.locator('.now').waitFor()),
    async (page: Page) => page.getByRole('button', { name: 'Ke alun-alun' }).press('Enter').then(() => page.locator('.jump').waitFor()),
  ]) {
    const page = await phone(newPlayer, 'lobby', UPRIGHT);
    await size(page, 1.6);
    await expect.poll(() => enlarged(page)).toBeCloseTo(1.6);
    await go(page);
    await expect.poll(() => enlarged(page)).toBe(1);
    await page.context().close();
  }
});

test('a dialog that was enlarged over a match leaves the match at its normal size', async ({ newPlayer }) => {
  const page = await phone(newPlayer, 'pause', UPRIGHT);
  await page.waitForTimeout(TURNED); // the match has only just begun
  await size(page, 1.6);
  await page.waitForTimeout(500);
  expect(await enlarged(page), 'while it is open').toBeCloseTo(1.6);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);
  await expect.poll(() => enlarged(page)).toBe(1);
});

// ---------------------------------------------------------------- Turning

/** What browsers of phones do to a page that turns, and when after the signal. An iPhone does the second to an app on its home screen. */
const WHIMS: Record<string, [after: number, (page: Page) => Promise<unknown>]> = {
  'it is enlarged at once': [50, (page) => size(page, 1.6)],
  'it is enlarged when the phone has nearly turned': [900, (page) => size(page, 1.6)],
  'it stays as wide as it was, and is shown smaller': [300, (page) => page.evaluate(() => {
    document.querySelector<HTMLMetaElement>('meta[name=viewport]')!.content = 'width=900, viewport-fit=cover';
    document.body.style.minHeight = '9px';
  })],
  'something on it is wider than the screen': [0, (page) => page.evaluate(() => {
    for (const { style } of [document.documentElement, document.body]) style.overflow = 'visible';
    Object.assign(document.body.appendChild(document.createElement('hr')).style, { width: '900px', margin: '0' });
  })],
  'it is scrolled by the height of the bar at the top': [300, (page) => page.evaluate(() => {
    document.documentElement.style.height = '2000px';
    scrollTo(0, 47);
  })],
};
for (const [whim, [after, act]] of Object.entries(WHIMS))
  test(`AC-9.7 the page has its normal size and place after turning, although ${whim}`, async ({ newPlayer }) => {
    const now = (page: Page) => page.evaluate(() => {
      const { top, width, height } = document.querySelector('.now .main')!.getBoundingClientRect();
      const { scale, offsetLeft, offsetTop } = visualViewport!;
      return { scale, left: offsetLeft, top: Math.round(top - offsetTop), width: Math.round(width * scale), height: Math.round(height * scale), scrolled: scrollY };
    });
    for (const [from, to] of [[LYING, UPRIGHT], [UPRIGHT, LYING]] as const) {
      const right = await phone(newPlayer, 'roll', to);
      await right.waitForTimeout(500);
      const expected = await now(right);
      await right.context().close();
      const page = await phone(newPlayer, 'roll', from);
      if (!after) await act(page);
      await turn(page, to);
      if (after) {
        await page.waitForTimeout(after);
        await act(page);
      }
      await page.waitForTimeout(TURNED - after);
      expect(await now(page), to === UPRIGHT ? 'lying to upright' : 'upright to lying').toEqual(expected);
      await page.context().close();
    }
  });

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
      await page.waitForTimeout(TURNED);
      await session.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.5 });
      await expect.poll(() => enlarged(page)).toBe(1.5);
      await page.waitForTimeout(700);
      expect(await enlarged(page)).toBe(1.5);
      await page.context().close();
    }
  });
