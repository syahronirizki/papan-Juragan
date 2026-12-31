// Keyboard, mouse and touch. The test is the server, so every press can be followed to what the page asks for.
import { publicView, routeOf, tileAhead, TILES, type PublicState } from '@juragan/engine';
import type { Snapshot } from '@juragan/protocol';
import type { CDPSession, Page } from '@playwright/test';
import { enter, heard, meIn, moment, say, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { offered, onScreen, still } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const can = (state: PublicState, me: number, type: string) => offered(state, me, type) !== undefined;
/** My turn is as good as over, and there is something to build and to trade. */
const END = publicView(moment((state, me) => state.turn === me && state.step.type === 'end' && can(state, me, 'build') && can(state, me, 'offerTrade')));
const AUCTION = publicView(moment((state, me) => state.step.type === 'auction' && can(state, me, 'bid') && state.players[me]!.cash > 500));
/** Somebody else is thinking, so the whole board is in view. */
const OTHERS = publicView(moment((state, me) => state.turn !== me && state.step.type === 'roll' && state.round > 1));

const dialog = (page: Page) => page.locator('dialog');
const deed = (page: Page) => page.getByTestId('deed').getByRole('heading');
const moves = async (page: Page) => (await heard(page)).flatMap((message) => (message.t === 'action' ? [message.move.type] : []));
/** The server says no, so the same button can be pressed again. */
const refuse = (page: Page) => say(page, { t: 'error', code: 'stale', id: `${END.revision}-0` });

test('AC-4.1 the keyboard does everything in a match', async ({ page }) => {
  await enter(page, snapshotOf(END));
  const start = await still(page);
  await heard(page);

  for (const [key, name] of [['b', 'property'], ['t', 'trade'], ['Escape', 'pause']] as const) {
    await page.keyboard.press(key);
    await expect(dialog(page)).toHaveAttribute('data-testid', name);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
  }
  await page.keyboard.press('m');
  expect(await still(page)).not.toEqual(start);
  await page.keyboard.press('m');
  expect(await still(page)).toEqual(start);

  const { position } = END.players[meIn(END)]!;
  const name = (steps: number) => TILES[tileAhead(routeOf(END), position, steps)]!.name;
  await page.keyboard.press('ArrowLeft');
  await expect(deed(page)).toHaveText(name(1));
  await page.keyboard.press('ArrowLeft');
  await expect(deed(page)).toHaveText(name(2));
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(deed(page)).toHaveText(name(-1));
  await page.keyboard.press('Escape'); // closes the deed first, and only then opens the menu
  await expect(deed(page)).toBeHidden();
  await expect(dialog(page)).toHaveCount(0);
  expect(await still(page)).toEqual(start);

  expect(await moves(page)).toEqual([]); // none of this was a move
  await page.keyboard.press('Space');
  expect(await moves(page)).toEqual(['endTurn']);
  await page.keyboard.press('Space');
  expect(await moves(page)).toEqual([]); // once is enough until the server answers
  await refuse(page);
  await page.keyboard.press('Enter');
  expect(await moves(page)).toEqual(['endTurn']);
});

test('AC-4.1 a key does not press a button that nobody can see', async ({ page }) => {
  await page.setViewportSize({ width: 683, height: 560 }); // here the deed takes the place of the panel
  await enter(page, snapshotOf(END));
  await heard(page);
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByTestId('deed')).toBeVisible();
  await expect(page.locator('[data-testid=controls] .main')).toBeHidden();
  for (const key of ['Space', 'Enter']) await page.keyboard.press(key);
  expect(await moves(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  expect(await moves(page)).toEqual(['endTurn']);
});

test('AC-4.1 the keyboard stays inside a dialog, and goes back to where it was', async ({ page }) => {
  await enter(page, snapshotOf(END));
  const trade = page.locator('[data-key=trade]');
  await trade.focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    // The browser's own bar is part of the round, which the page sees as nothing at all.
    expect(await page.evaluate(() => document.activeElement === document.body || document.activeElement!.closest('dialog') !== null)).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(trade).toBeFocused();
  const outline = await trade.evaluate((element) => getComputedStyle(element).outlineWidth);
  expect(parseFloat(outline)).toBeGreaterThanOrEqual(2);
});

test('AC-4.2 the mouse turns the camera, comes closer, and opens a deed', async ({ page }) => {
  await enter(page, snapshotOf(OTHERS));
  const start = await still(page);
  await page.mouse.move(480, 300);
  await page.mouse.down();
  await page.mouse.move(560, 330, { steps: 4 });
  await page.mouse.up();
  const turned = await still(page);
  expect(turned).not.toEqual(start);
  await expect(page.getByTestId('deed')).toBeHidden(); // a drag is not a click

  const distance = () => page.evaluate(() => window.__juragan.stage.rig.distance);
  const far = await distance();
  await page.mouse.wheel(0, -300);
  await still(page);
  expect(await distance()).toBeLessThan(far);

  await page.keyboard.press('m');
  await still(page);
  const { x, y } = await onScreen(page, 5);
  await page.mouse.click(x, y);
  await expect(deed(page)).toHaveText(TILES[5]!.name);
});

test('AC-4.2 closing a deed leaves the camera where the player put it', async ({ page }) => {
  await enter(page, snapshotOf(END)); // the camera is close to the own token by itself
  await still(page);
  await page.keyboard.press('m');
  const whole = await still(page);
  for (const close of [() => page.getByTestId('deed').getByRole('button', { name: 'Tutup' }).click(), () => page.keyboard.press('Escape')]) {
    const { x, y } = await onScreen(page, 14);
    await page.mouse.click(x, y);
    await expect(deed(page)).toHaveText(TILES[14]!.name);
    await close();
    await expect(page.getByTestId('deed')).toBeHidden();
    expect(await still(page)).toEqual(whole);
  }
});

test.describe('with fingers', () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const fingers = (session: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });

  test('AC-4.3 one finger turns the camera, two come closer, a tap opens a deed', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium lets a test use several fingers');
    await enter(page, snapshotOf(OTHERS));
    const start = await still(page);
    const session = await page.context().newCDPSession(page);
    await fingers(session, 'touchStart', [180, 380]);
    for (let i = 1; i <= 5; i++) await fingers(session, 'touchMove', [180 + i * 14, 380 + i * 4]);
    await fingers(session, 'touchEnd');
    expect(await still(page)).not.toEqual(start);
    await expect(page.getByTestId('deed')).toBeHidden();

    const distance = () => page.evaluate(() => window.__juragan.stage.rig.distance);
    const far = await distance();
    await fingers(session, 'touchStart', [180, 380], [210, 380]);
    for (let i = 1; i <= 5; i++) await fingers(session, 'touchMove', [180 - i * 10, 380], [210 + i * 10, 380]);
    await fingers(session, 'touchEnd');
    await still(page);
    expect(await distance()).toBeLessThan(far);

    const map = page.locator('[data-key=map]');
    await map.tap();
    await still(page);
    const { x, y } = await onScreen(page, 5);
    await page.touchscreen.tap(x, y);
    await expect(deed(page)).toHaveText(TILES[5]!.name);
  });
});

test('AC-4.4 nothing stays held when the window loses the focus', async ({ page }) => {
  await enter(page, snapshotOf(OTHERS));
  await still(page);
  for (const lose of ['blur', 'visibilitychange', 'pointercancel']) {
    await page.mouse.move(400, 300);
    await page.mouse.down();
    await page.mouse.move(430, 300, { steps: 3 });
    const held = await still(page);
    await page.evaluate((type) => {
      if (type === 'blur') dispatchEvent(new Event('blur'));
      if (type === 'visibilitychange') document.dispatchEvent(new Event('visibilitychange'));
      if (type === 'pointercancel') for (const pointerId of [0, 1]) document.querySelector('canvas')!.dispatchEvent(new PointerEvent('pointercancel', { pointerId })); // 0 is the mouse in Firefox
    }, lose);
    await page.mouse.move(520, 340, { steps: 3 }); // the button is still down, but that was another time
    expect(await still(page), lose).toEqual(held);
    await page.mouse.up();
    await expect(page.getByTestId('deed'), lose).toBeHidden();
  }
  // A key that is still down when the page comes back does nothing by itself, and works again after that.
  await show(page, END);
  await heard(page);
  await page.keyboard.down('t');
  await page.evaluate(() => dispatchEvent(new Event('blur')));
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await page.keyboard.down('t'); // repeated by the keyboard, not pressed again
  await expect(dialog(page)).toHaveCount(0);
  await page.keyboard.up('t');
  await page.keyboard.press('t');
  await expect(dialog(page)).toHaveAttribute('data-testid', 'trade');
});

const show = async (page: Page, match: PublicState, more: Partial<Snapshot> = {}) => {
  await say(page, { t: 'snapshot', snapshot: snapshotOf(match, more) });
  await page.waitForFunction((revision) => window.__juragan.shown.value?.revision === revision, match.revision);
};

test('AC-4.5 shortcuts of the browser and typing are left alone', async ({ page }) => {
  await enter(page, snapshotOf(END));
  await heard(page);
  const untouched = await page.evaluate(() =>
    ['ctrlKey', 'altKey', 'metaKey'].flatMap((modifier) =>
      ['b', 't', 'm', 'f', 'l', ' ', 'Enter', 'ArrowLeft', 'Escape'].map((key) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key, [modifier]: true, bubbles: true, cancelable: true }))),
    ),
  );
  expect(untouched).toEqual(Array(27).fill(true)); // false when the page keeps the browser from doing its own thing
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('deed')).toBeHidden();
  expect(await page.evaluate(() => document.querySelector('canvas')!.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, ctrlKey: true, cancelable: true })))).toBe(true);

  await show(page, AUCTION);
  const bid = page.locator('#bid');
  await bid.fill('');
  await bid.focus();
  await page.keyboard.type('b1t2m f3l');
  await expect(bid).toHaveValue(/^(123)?$/); // Firefox keeps the letters, and then it is not a number
  await expect(dialog(page)).toHaveCount(0);
  expect(await moves(page)).toEqual([]);
});

test('AC-4.7 keys, camera speed and direction can be chosen, and stay chosen', async ({ page }) => {
  await enter(page, snapshotOf(END));
  /** Which way the camera looks. */
  const heading = () =>
    page.evaluate(() => {
      const { camera } = window.__juragan.stage;
      const { x, z } = camera.getWorldDirection(camera.position.clone());
      return Math.atan2(-x, -z); // 0 is away from the table edge, so nothing wraps around
    });
  /** How far the camera turns for the same drag. */
  const turn = async () => {
    await page.mouse.move(420, 300);
    await page.mouse.down();
    const before = await heading();
    await page.mouse.move(460, 300, { steps: 4 });
    await still(page);
    const after = await heading();
    await page.mouse.up();
    return after - before;
  };
  await still(page);
  const normal = await turn();
  expect(normal).not.toBe(0);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Kontrol' }).click();
  await page.getByRole('button', { name: 'Bangun, jual atau gadai' }).click();
  await page.keyboard.press('x');
  await expect(page.getByRole('button', { name: 'Bangun, jual atau gadai' })).toHaveText('X');
  // A key that is taken changes places.
  await page.getByRole('button', { name: 'Tukar' }).last().click();
  await page.keyboard.press('m');
  await expect(page.locator('[data-binds=map]')).toHaveText('T');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Pengaturan' }).click();
  await page.getByLabel('Kecepatan kamera').fill('2');
  await page.getByLabel('Balik arah seret').check();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await still(page);
  expect((await turn()) / normal).toBeCloseTo(-2, 1);

  const works = async () => {
    await page.keyboard.press('b');
    await expect(dialog(page)).toHaveCount(0);
    for (const [key, name] of [['x', 'property'], ['m', 'trade']] as const) {
      await page.keyboard.press(key);
      await expect(dialog(page)).toHaveAttribute('data-testid', name);
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
    }
    await expect(page.locator('[data-key=build] kbd')).toHaveText('X');
  };
  await works();
  await enter(page, snapshotOf(END));
  await works();

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Kontrol' }).click();
  await page.getByRole('button', { name: 'Kembalikan semula' }).click();
  await expect(page.locator('[data-binds=build]')).toHaveText('B');
});

test('AC-6.9 what happens on a panel stays there', async ({ page }) => {
  await enter(page, snapshotOf(OTHERS));
  const start = await still(page);
  for (const panel of [page.getByTestId('controls'), page.getByRole('list', { name: 'Pemain' }), page.locator('.round')]) {
    const { x, y, width, height } = (await panel.boundingBox())!;
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.wheel(0, 300);
    await page.mouse.down();
    await page.mouse.move(420, 300, { steps: 5 }); // ends on the board
    await page.mouse.up();
    await page.mouse.click(x + width / 2, y + height / 2);
    expect(await still(page)).toEqual(start);
    await expect(page.getByTestId('deed')).toBeHidden();
  }
});

test('AC-9.6 fullscreen can be switched on and off, and is not offered where it does not exist', async ({ page }) => {
  await enter(page, snapshotOf(END));
  const full = () => page.evaluate(() => document.fullscreenElement !== null);
  const button = page.getByRole('button', { name: 'Layar penuh' });
  await button.click();
  await expect.poll(full).toBe(true);
  await button.click();
  await expect.poll(full).toBe(false);
  await page.keyboard.press('f');
  await expect.poll(full).toBe(true);
  await page.keyboard.press('f');
  await expect.poll(full).toBe(false);

  await page.addInitScript(() => Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false }));
  await enter(page, snapshotOf(END));
  await expect(page.getByRole('button', { name: 'Seluruh papan' })).toBeVisible();
  await expect(button).toHaveCount(0);
});

test('a key pressed the moment a dialog comes or goes is not lost', async ({ page }) => {
  await enter(page, snapshotOf(END));
  await still(page);
  /** Runs in the page, right after the change and before anything is drawn. */
  const escape = (when: 'comes' | 'goes') =>
    page.evaluate(
      (when) =>
        new Promise<void>((done) => {
          new MutationObserver((_, observer) => {
            if ((document.querySelector('dialog') !== null) !== (when === 'comes')) return;
            observer.disconnect();
            document.body.dataset.modal = String(document.querySelector('dialog:modal') !== null);
            if (when === 'goes') document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            done();
          }).observe(document.body, { childList: true, subtree: true });
        }),
      when,
    );
  const came = escape('comes');
  await page.keyboard.press('b');
  await came;
  await expect(page.locator('body')).toHaveAttribute('data-modal', 'true'); // so Escape already closes it
  const went = escape('goes');
  await show(page, OTHERS);
  await went;
  await expect(dialog(page)).toHaveAttribute('data-testid', 'pause');
});

test('a dialog closes by itself when the server has decided first', async ({ page }) => {
  const clock = { kind: 'turn' as const, at: 31_000 };
  await enter(page, snapshotOf(OTHERS));
  for (const key of ['b', 't']) {
    await show(page, END, { clock });
    await page.keyboard.press(key);
    await expect(dialog(page)).toContainText(/\d+ detik/); // the clock is in the dialog too
    await show(page, OTHERS);
    await expect(dialog(page)).toHaveCount(0);
  }
  await page.keyboard.press('Escape'); // and the page can still be used
  await expect(dialog(page)).toHaveAttribute('data-testid', 'pause');
});

test('the arrows on a deed lead around the whole board by thumb, in both directions, and stay where the thumb is', async ({ newPlayer }) => {
  test.setTimeout(90_000);
  const page = await newPlayer({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true });
  await enter(page, snapshotOf(END));
  await heard(page);
  await page.keyboard.press('ArrowLeft');
  const start = END.players[meIn(END)]!.position + 1;
  const next = page.getByRole('button', { name: 'Petak berikutnya' });
  const previous = page.getByRole('button', { name: 'Petak sebelumnya' });
  const [left, right] = [(await next.boundingBox())!, (await previous.boundingBox())!];
  expect(left.x).toBeLessThan(right.x); // on the board, too, the next tile lies on the left
  const route = routeOf(END);
  for (let i = 1; i <= route.length; i++) {
    await next.tap();
    await expect(deed(page)).toHaveText(TILES[tileAhead(route, start, i)]!.name);
    expect(await next.boundingBox()).toEqual(left);
  }
  for (let i = 1; i <= route.length; i++) {
    await previous.tap();
    await expect(deed(page)).toHaveText(TILES[tileAhead(route, start, -i)]!.name);
    expect(await previous.boundingBox()).toEqual(right);
  }
  expect(await moves(page)).toEqual([]);
});

test('AC-4.1 an arrow on a deed that was pressed by keyboard can be pressed again', async ({ page }) => {
  await enter(page, snapshotOf(END));
  await page.keyboard.press('ArrowLeft');
  const start = END.players[meIn(END)]!.position + 1;
  const next = page.getByRole('button', { name: 'Petak berikutnya' });
  await next.focus();
  for (let i = 1; i <= 3; i++) {
    await page.keyboard.press('Tab'); // away and back, as somebody does who reads in between
    await page.keyboard.press('Shift+Tab');
    await next.press('Space');
    await expect(deed(page)).toHaveText(TILES[tileAhead(routeOf(END), start, i)]!.name);
    await expect(next).toBeFocused();
  }
});
