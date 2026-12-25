// Screens, the view during a match, pausing, results and settings.
import { netWorth, publicView, rentFor, type PublicState } from '@juragan/engine';
import type { Snapshot } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import { after } from '../apps/web/src/preview';
import { ending, enter, heard, meIn, moment, say, SEATS, serve, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { board, camera, create, expected, hurry, join, offered, onScreen, open, pair, ready, settled, still } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const cost = (n: number) => `Rp${n.toLocaleString('id-ID')} jt`;
const can = (state: PublicState, me: number, type: string) => offered(state, me, type) !== undefined;
const mine = (state: PublicState, me: number) => state.turn === me;
const dialog = (page: Page) => page.locator('dialog');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const BUY = publicView(moment((state, me) => mine(state, me) && can(state, me, 'buy') && state.round > 1));
/** Somebody else is thinking, so the whole board is in view. */
const OTHERS = publicView(moment((state, me) => state.turn !== me && state.step.type === 'roll' && state.round > 1));
const END = publicView(moment((state, me) => mine(state, me) && state.step.type === 'end' && can(state, me, 'build') && can(state, me, 'offerTrade')));

// ---------------------------------------------------------------- Screens

test('AC-6.1 the main menu offers everything there is, and practice leads into a match', async ({ page }) => {
  await page.goto('/?debug&quality=rendah');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Juragan');
  for (const name of ['Buat ruangan', 'Masuk ruangan', 'Latihan lawan bot', 'Pengaturan', 'Kontrol', 'Cara main']) await expect(button(page, name)).toBeVisible();
  await expect(page.getByRole('button', { name: /Keluar|Main lagi/ })).toHaveCount(0); // nothing to leave or repeat yet
  for (const name of ['Pengaturan', 'Kontrol', 'Cara main']) {
    await button(page, name).press('Enter');
    await expect(dialog(page).getByRole('heading', { level: 2 })).toHaveText(name);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page, name)).toBeFocused();
  }
  await ready(page);
  await button(page, 'Latihan lawan bot').click(); // without a name
  await expect(page.getByRole('list', { name: 'Pemain' }).getByRole('listitem')).toHaveCount(4);
  await expect(page.getByText('Putaran 1 dari 12')).toBeVisible();
  await expect(page.locator('.player .note', { hasText: 'bot' })).not.toHaveCount(0);
});

test('an invitation opens the room, a reload brings the seat back, and leaving gives it up', async ({ newPlayer }) => {
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  await open(ani, 'Ani');
  const room = await create(ani);
  expect(new URL(ani.url()).pathname).toBe(`/r/${room}`);
  await budi.goto(`/r/${room.toLowerCase()}`);
  await expect(budi.getByLabel('Kode ruangan')).toHaveValue(room);
  await budi.getByLabel('Nama panggilan').fill('Budi');
  await button(budi, 'Masuk').click();
  const seats = (page: Page) => page.getByTestId('lobby').getByRole('listitem');
  await expect(seats(ani)).toHaveCount(2);

  // The same token cannot be taken twice.
  await expect(ani.getByRole('radio', { name: 'Becak' })).toBeChecked();
  await expect(budi.getByRole('radio', { name: 'Becak' })).toBeDisabled();
  await budi.getByRole('radio', { name: 'Ayam jago' }).check();
  await expect(ani.getByRole('radio', { name: 'Ayam jago' })).toBeDisabled();
  await ani.getByRole('radio', { name: /^Normal/ }).check();
  await expect(budi.getByRole('radio', { name: /^Normal/ })).toBeChecked();
  await expect(button(ani, 'Mulai main')).toHaveAttribute('aria-disabled', 'true');
  await expect(ani.getByText('Menunggu Budi siap.')).toBeVisible();

  await budi.reload();
  await expect(seats(budi)).toHaveCount(2);
  await button(budi, 'Keluar').click();
  await expect(budi.getByTestId('menu')).toBeVisible();
  expect(new URL(budi.url()).pathname).toBe('/');
  await expect(seats(ani)).toHaveCount(1);
  await expect(ani.getByText('Perlu minimal 2 pemain.')).toBeVisible();

  await join(budi, room);
  await expect(seats(ani)).toHaveCount(2);
  await button(ani, 'Keluarkan Budi').click();
  await expect(budi.getByRole('status')).not.toBeEmpty(); // told why
  await expect(seats(ani)).toHaveCount(1);
});

test('going back while the game is still connecting gives up', async ({ page }) => {
  await serve(page); // and this server does not answer yet
  await page.goto('/r/ABCDE?debug&quality=rendah');
  await page.locator('#name').fill('Roni');
  await button(page, 'Masuk').click();
  await expect(page.getByRole('status')).toHaveText('Menyambung…');
  await button(page, 'Kembali').click();
  await expect(page.getByTestId('menu')).toBeVisible();
  await expect(page.locator('.notice')).toBeHidden();
  await expect(button(page, 'Latihan lawan bot')).not.toHaveAttribute('aria-disabled');
  await say(page, { t: 'welcome', seat: 's0', token: '0'.repeat(32), snapshot: snapshotOf(BUY) }); // too late
  await page.waitForTimeout(300);
  await expect(page.getByTestId('menu')).toBeVisible();
  expect(await page.evaluate(() => window.__juragan?.room.value ?? null)).toBeNull();
});

test('AC-3.9 going back in the browser or pressing keys never leads to a screen that does not fit', async ({ page }) => {
  await page.goto('/?debug&quality=rendah');
  await ready(page);
  for (const key of ['Space', 'Enter', 'b', 't', 'm', 'Escape', 'ArrowLeft']) await page.keyboard.press(key);
  await expect(page.getByTestId('menu')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  // A message that comes too late does not open a match from the menu.
  await enter(page, snapshotOf(BUY));
  await page.keyboard.press('Escape');
  await button(page, 'Keluar').click();
  await button(page, 'Ya, keluar').click();
  await expect(page.getByTestId('menu')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

// ---------------------------------------------------------------- During a match

test('AC-6.2 AC-6.3 the view shows who plays, the money, the time, the round, and what to do', async ({ page }) => {
  const seats = SEATS.map((seat, i) => ({ ...seat, bot: i === 1, connected: i !== 2, standIn: i === 3 }));
  await enter(page, snapshotOf(BUY, { seats, clock: { kind: 'turn', at: 31_000 } }));
  const me = meIn(BUY);
  await expect(page.getByText(`Putaran ${BUY.round} dari ${BUY.cap}`)).toBeVisible();
  const players = page.getByRole('list', { name: 'Pemain' }).getByRole('listitem');
  await expect(players).toHaveCount(4);
  for (const [i, { id, cash }] of BUY.players.entries()) {
    const { name } = SEATS.find((seat) => seat.id === id)!;
    await expect(players.nth(i)).toContainText(name);
    await expect(players.nth(i)).toContainText(cost(cash));
    if (i === me) await expect(players.nth(i)).toHaveAttribute('aria-current', 'true');
    else await expect(players.nth(i)).not.toHaveAttribute('aria-current');
  }
  await expect(players.nth(me)).toContainText('giliran'); // said, not only coloured
  await expect(page.getByText('giliran', { exact: true })).toHaveCount(1);
  for (const [name, note] of [['Bu Sri', 'bot'], ['Ani', 'terputus'], ['Budi', 'diganti bot']] as const) await expect(players.filter({ hasText: name })).toContainText(note);
  const panel = page.getByTestId('controls');
  const left = async () => Number(/(\d+) detik/.exec(await panel.innerText())![1]);
  const [began, seconds] = [Date.now(), await left()];
  expect(seconds).toBeLessThanOrEqual(31);
  await expect.poll(left, { timeout: 6000 }).toBeLessThanOrEqual(seconds - 3);
  // As fast as a real clock. Not one exact number: a busy computer can look away for longer than a second.
  expect(Math.abs(seconds - (await left()) - (Date.now() - began) / 1000)).toBeLessThan(2);
  // The button says what happens and what it costs, and the text what comes of it.
  const { step } = BUY;
  const next = after(BUY, me, { type: 'buy' })!;
  await expect(panel.locator('.main')).toHaveText(new RegExp(`^Beli ${cost(BUY.players[me]!.cash - next.players[me]!.cash).replace(' ', '\\s')}`));
  await expect(panel).toContainText(`Sisa uang ${cost(next.players[me]!.cash)}`);
  await expect(panel).toContainText(cost(rentFor(next, step.type === 'buy' ? step.tile : 0)));
});

test('the line around the button shows how much of the time is left', async ({ page }) => {
  await enter(page, snapshotOf(END, { clock: { kind: 'turn', at: 10_000 } })); // of 45 seconds
  const gone = (where: string) => page.locator(`${where} .ring .left`).evaluate((line) => line.getAnimations()[0]!.effect!.getComputedTiming().progress!);
  expect(await gone('[data-testid=controls]')).toBeGreaterThan(0.75);
  await page.keyboard.press('b'); // the same time, around another button
  expect(await gone('dialog')).toBeGreaterThan(0.75);
  await page.keyboard.press('Escape');
  await show(page, snapshotOf(END, { clock: { kind: 'turn', at: 45_000 } }));
  await expect.poll(() => gone('[data-testid=controls]')).toBeLessThan(0.2);
});

test('a dialog shows what comes of a choice before it is confirmed', async ({ page }) => {
  await enter(page, snapshotOf(END));
  const me = meIn(END);
  await page.keyboard.press('b');
  for (const kind of ['build', 'mortgage'] as const) {
    if (await page.locator(`[name=kind][value=${kind}]`).count()) await page.locator(`[name=kind][value=${kind}]`).check();
    const tiles = await page.locator('[name=tile]').evaluateAll((all) => all.map((input) => Number((input as HTMLInputElement).value)));
    for (const tile of tiles) {
      await page.locator(`[name=tile][value="${tile}"]`).check();
      const next = after(END, me, { type: kind, tile })!;
      const result = page.locator('dialog .result');
      await expect(result).toContainText(`${cost(rentFor(END, tile))} menjadi ${cost(rentFor(next, tile))}`);
      await expect(result).toContainText(`Sisa uang ${cost(next.players[me]!.cash)}`);
    }
  }
});

test('AC-4.8 a hint appears when it is about something, once, and there are five at most', async ({ page }) => {
  const find = (type: string) => publicView(moment((state, me) => can(state, me, type) && (type !== 'roll' || state.players.every(({ jam, flight }) => !jam && !flight))));
  const hint = page.getByTestId('hint');
  const seen: string[] = [];
  const moments = ['roll', 'buy', 'bid', 'build', 'settleDebt'].map(find);
  await enter(page, snapshotOf(moments[0]!));
  for (const match of moments) {
    await show(page, snapshotOf(match));
    await settled(page, match.revision);
    await expect(hint).toBeVisible();
    seen.push(await hint.locator('p').innerText());
    if (match === moments[1]) await show(page, snapshotOf(moments[2]!)); // goes away by itself as well
    else await button(page, 'Mengerti').click();
  }
  expect(new Set(seen).size).toBe(5);
  await enter(page, snapshotOf(moments[0]!)); // after a reload
  for (const match of moments) {
    await show(page, snapshotOf(match));
    await settled(page, match.revision);
    await expect(hint).toHaveCount(0);
  }
  await expect(page.locator('.main kbd')).toHaveText('Spasi'); // the key is on the button
});

test('what happens is said aloud, and a new screen starts at its title', async ({ page }) => {
  await enter(page, snapshotOf(BUY));
  await hurry(page, 10);
  const me = meIn(BUY);
  const other = (me + 1) % 4;
  const name = SEATS.find(({ id }) => id === BUY.players[other]!.id)!.name;
  const match = { ...BUY, revision: BUY.revision + 1 };
  await say(page, {
    t: 'events',
    match,
    clock: null,
    now: 0,
    events: [{ type: 'turnStarted', seat: other, round: BUY.round }, { type: 'diceRolled', seat: other, dice: [2, 3] }, { type: 'paid', seat: other, to: me, amount: 45, reason: 'rent' }],
  });
  await settled(page, match.revision);
  const log = page.getByRole('log');
  await expect(log).toHaveAttribute('aria-live', 'polite');
  await expect(log).toContainText(`${name} melempar 2 + 3.`);
  await expect(log).toContainText(`${name} membayar sewa Rp45 jt ke kamu.`);
  await show(page, ending(3));
  await expect(page.getByTestId('results').getByRole('heading', { level: 1 })).toBeFocused();
});

// ---------------------------------------------------------------- Pause

test('AC-6.4 against bots the match stands still while the menu is open', async ({ page }) => {
  await open(page, 'Ani');
  await create(page, 3);
  await button(page, 'Mulai main').click();
  await settled(page);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('clock-note')).toHaveText('Permainan berhenti selama menu ini terbuka.');
  const phase = () => page.evaluate(() => window.__juragan.room.value!.phase);
  await expect.poll(phase).toBe('paused');
  const revision = () => page.evaluate(() => window.__juragan.room.value!.match!.revision);
  const before = await revision();
  await expect(dialog(page)).not.toContainText('detik'); // and no clock
  await button(page, 'Cara main').click(); // reading the rules takes a while
  await page.waitForTimeout(6000);
  expect(await revision()).toBe(before);
  await button(page, 'Tutup').click();
  await button(page, 'Lanjut main').click();
  await expect.poll(phase).toBe('playing');
  await page.waitForFunction((before) => window.__juragan.room.value!.match!.revision > before || document.querySelector('[data-move=roll]') !== null, before, { timeout: 20_000 });
});

test('AC-6.4 with others the menu says that the time runs, and only the host can stop it for all', async ({ newPlayer }) => {
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  await pair(ani, budi);
  await Promise.all([ani, budi].map((page) => settled(page)));
  const phase = (page: Page) => page.evaluate(() => window.__juragan.room.value!.phase);
  for (const page of [ani, budi]) {
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('clock-note')).toHaveText('Waktu tetap berjalan, karena kamu main dengan orang lain.');
    await expect(dialog(page)).toContainText('detik');
    expect(await phase(page)).toBe('playing');
  }
  await expect(budi.getByRole('button', { name: /Jeda untuk semua/ })).toHaveCount(0);
  await button(ani, 'Jeda untuk semua (2 kali lagi)').click();
  for (const page of [ani, budi]) {
    await expect(page.getByTestId('clock-note')).toHaveText('Permainan dijeda untuk semua.');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('controls')).toContainText('Permainan dijeda');
    await expect(page.locator('[data-move]')).toHaveCount(0);
  }
  await expect(budi.getByRole('button', { name: 'Lanjutkan' })).toHaveCount(0);
  await ani.getByRole('button', { name: 'Lanjutkan' }).click();
  for (const page of [ani, budi]) await expect.poll(() => phase(page)).toBe('playing');
  await ani.keyboard.press('Escape');
  await expect(button(ani, 'Jeda untuk semua (1 kali lagi)')).toBeVisible();
});

// ---------------------------------------------------------------- Results

const ENDINGS: [string, Snapshot][] = [
  ['the round cap', ending(3)],
  ['the last one standing', Array.from({ length: 200 }, (_, seed) => seed).reduce<Snapshot | null>((found, seed) => {
    if (found) return found;
    const snapshot = ending(seed, 'tuntas', 3);
    return snapshot.match!.step.type === 'over' && snapshot.match!.step.reason === 'lastStanding' ? snapshot : null;
  }, null)!],
];
for (const [name, snapshot] of ENDINGS)
  test(`AC-6.5 the results after ${name} are what the engine counts`, async ({ page }) => {
    const match = snapshot.match!;
    await enter(page, snapshot);
    const results = page.getByTestId('results');
    const rows = results.locator('.ranking li');
    const order = match.players.map((_, seat) => seat).sort((a, b) => (match.players[b]!.out ?? 99) - (match.players[a]!.out ?? 99) || netWorth(match, b) - netWorth(match, a));
    await expect(rows).toHaveCount(match.players.length);
    for (const [place, seat] of order.entries()) {
      await expect(rows.nth(place)).toContainText(SEATS.find(({ id }) => id === match.players[seat]!.id)!.name);
      await expect(rows.nth(place).getByTestId('worth')).toHaveText(cost(netWorth(match, seat)));
    }
    const best = SEATS.find(({ id }) => id === match.players[order[0]!]!.id)!;
    await expect(results.getByRole('heading', { level: 1 })).toHaveText(best.id === 's0' ? 'Kamu juragannya!' : `Juragannya ${best.name}!`);
    await expect(results).toContainText(name === 'the round cap' ? `Batas ${match.cap} putaran tercapai.` : 'Semua lawan bangkrut.');
    await expect(results.getByTestId('highlights').getByRole('listitem')).toHaveCount(3);
    await heard(page);
    await button(page, 'Main lagi').click();
    expect(await heard(page)).toEqual([{ t: 'rematch' }]);
    await button(page, 'Keluar').click();
    await expect(page.getByTestId('menu')).toBeVisible();
  });

// ---------------------------------------------------------------- Settings

test('AC-6.7 every setting works at once and is still there after a reload', async ({ page }) => {
  await enter(page, snapshotOf(END), { query: 'debug' });
  const start = await still(page);
  await page.keyboard.press('Escape');
  await button(page, 'Pengaturan').click();
  await page.getByRole('radio', { name: 'English' }).check();
  await expect(dialog(page).last().getByRole('heading', { level: 2 })).toHaveText('Settings');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const level = () => page.evaluate(() => window.__juragan.metrics().level);
  for (const [name, value] of [['Low', 'rendah'], ['High', 'tinggi'], ['Medium', 'sedang']] as const) {
    await page.getByRole('radio', { name }).check();
    await expect.poll(level).toBe(value);
  }
  await page.locator('[name=motion][value=less]').check();
  await page.locator('[name=pace][value=fast]').check();
  await expect(page.locator('html')).toHaveClass(/calm/);
  for (const [id, value] of [['master', '0.3'], ['music', '0'], ['effects', '1'], ['sensitivity', '1.5']] as const) await page.locator(`#${id}`).fill(value);
  await page.locator('[name=invert]').check();

  const chosen = () => page.locator('dialog input').evaluateAll((all) => (all as HTMLInputElement[]).map(({ name, id, type, checked, value }) => `${name || id} ${type === 'range' ? value : `${value} ${checked}`}`));
  const before = await chosen();
  await enter(page, snapshotOf(END), { query: 'debug' });
  await expect(page.getByTestId('controls')).toContainText('Your turn');
  expect(await level()).toBe('sedang');
  await page.keyboard.press('Escape');
  await button(page, 'Settings').click();
  expect(await chosen()).toEqual(before);
  // With less motion the camera does not go to every token.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  expect(await still(page)).not.toEqual(start);
});

// ---------------------------------------------------------------- Every size

/** The token of whoever plays, wherever it stands, against every panel over the board. */
for (const [width, height] of [[360, 640], [640, 360], [360, 800], [800, 360], [768, 1024], [1366, 768], [1920, 1080]] as const)
  test(`AC-6.8 no panel covers the token that plays at ${width}×${height}`, async ({ newPlayer }) => {
    test.setTimeout(60_000);
    const page = await newPlayer({ viewport: { width, height }, hasTouch: width < 1100, isMobile: width < 1100 });
    await enter(page, snapshotOf(BUY));
    const me = meIn(BUY);
    const covered = () =>
      page.evaluate((seat) => {
        const { stage, table } = window.__juragan;
        const token = table.world!.group.getObjectByName(`token-${seat}`)!;
        const { clientWidth, clientHeight } = stage.renderer.domElement;
        const found: string[] = [];
        for (const up of [0, 0.25, 0.5]) {
          const point = token.position.clone();
          point.y += up;
          point.project(stage.camera);
          const [x, y] = [((point.x + 1) / 2) * clientWidth, ((1 - point.y) / 2) * clientHeight];
          const top = document.elementFromPoint(x, y);
          if (!top?.matches('canvas')) found.push(`${up} at ${Math.round(x)},${Math.round(y)}: ${top?.className ?? 'outside'}`);
        }
        return found;
      }, me);
    await expect(page.getByTestId('hint')).toBeVisible(); // takes room as well
    await still(page);
    await expect.poll(covered, 'beside a hint').toEqual([]);
    for (const [i, tile] of [0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 35].entries()) {
      const match: PublicState = { ...BUY, revision: BUY.revision + 1 + i, step: { type: 'end' }, players: BUY.players.map((player, seat) => (seat === me ? { ...player, position: tile } : player)) };
      await show(page, snapshotOf(match));
      await settled(page, match.revision);
      await still(page);
      expect(await covered(), `on tile ${tile}`).toEqual([]);
    }
  });

for (const [width, height] of [[640, 360], [800, 360], [1000, 560], [1366, 768]] as const)
  test(`AC-6.8 a notice covers nothing else at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page, snapshotOf(BUY));
    await settled(page);
    await say(page, { t: 'error', id: null, code: 'illegalMove' });
    await expect(page.locator('.notice')).not.toBeEmpty();
    const covered = await page.evaluate(() => {
      const notice = document.querySelector('.notice')!.getBoundingClientRect();
      const others = [...document.querySelectorAll('.round, .tool, .hint, .players .plate, .now')].filter((panel) => panel.checkVisibility({ visibilityProperty: true }));
      return others.filter((panel) => {
        const { left, right, top, bottom } = panel.getBoundingClientRect();
        return left < notice.right && right > notice.left && top < notice.bottom && bottom > notice.top;
      }).map(({ className }) => className);
    });
    expect(covered).toEqual([]);
  });

test('AC-6.8 the board makes room again when the window gets wider or narrower', async ({ page }) => {
  await enter(page, snapshotOf(OTHERS));
  const middle = async () => {
    await still(page);
    await page.waitForTimeout(700); // the picture glides on for a moment
    const { x, y } = await onScreen(page, 0);
    return [Math.round(x), Math.round(y)];
  };
  const found: Record<number, number[]> = {};
  for (const width of [1900, 1000]) {
    await page.setViewportSize({ width, height: 560 });
    found[width] = await middle();
  }
  for (const width of [1900, 1000]) {
    await page.setViewportSize({ width, height: 560 });
    await enter(page, snapshotOf(OTHERS)); // as it is when it was that wide from the beginning
    const [x, y] = await middle();
    expect(Math.abs(found[width]![0]! - x!), `${width} wide`).toBeLessThan(4);
    expect(Math.abs(found[width]![1]! - y!), `${width} wide`).toBeLessThan(4);
  }
});

test('AC-9.7 turning the phone in the middle of a match keeps everything', async ({ newPlayer }) => {
  const page = await newPlayer({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  const auction = publicView(moment((state, me) => state.step.type === 'auction' && can(state, me, 'bid') && state.players[me]!.cash > 500));
  await enter(page, snapshotOf(auction));
  await page.locator('#bid').fill('333');
  const inside = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await still(page);
    await expect(page.locator('#bid')).toHaveValue('333');
    expect((await settled(page)).state).toEqual(auction);
    expect(await board(page)).toEqual(expected(auction));
    for (const element of await page.locator('button, .player, #bid').all()) {
      if (!(await element.isVisible())) continue;
      const box = (await element.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
    }
    // The whole board is still between the panels.
    for (const tile of [0, 9, 18, 27]) {
      const { x, y } = await onScreen(page, tile);
      expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.tagName, [x, y]), `tile ${tile} at ${width}`).toBe('CANVAS');
    }
  };
  await inside(390, 780);
  const upright = await camera(page);
  await inside(780, 390);
  await inside(390, 780);
  expect(await camera(page)).toEqual(upright);
  await button(page, 'Tawar').tap();
  expect((await heard(page)).at(-1)).toMatchObject({ t: 'action', move: { type: 'bid', amount: 333 } });
});
