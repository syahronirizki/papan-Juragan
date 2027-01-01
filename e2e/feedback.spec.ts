// What makes a match feel alive besides sound: emotes, counting money, the camera and the confetti.
import { publicView } from '@juragan/engine';
import type { Page } from '@playwright/test';
import { CHAT_LENGTH, EMOTES } from '@juragan/protocol';
import { enter, heard, ME, meIn, moment, record, say, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { pair, settled, still } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const DAY = publicView(moment((state, me) => state.turn === me && state.step.type === 'end' && state.round === 3));
const list = (page: Page) => page.locator('.emotes');
const field = (page: Page) => page.getByRole('textbox', { name: 'Tulis pesan sendiri' });
/** Where the bubbles are in the window, as far as they can be seen. */
const boxes = (page: Page) =>
  page.evaluate(() => {
    const found: { left: number; top: number; right: number; bottom: number }[] = [];
    const { camera } = window.__juragan.stage;
    window.__juragan.table.world!.group.traverseVisible((object) => {
      if (!('isSprite' in object)) return;
      const spot = object.position.clone().project(camera);
      const [lens, { x, y }] = [camera.projectionMatrix.elements, object.scale];
      const [left, bottom] = [((spot.x - (x * lens[0]!) / 2 + 1) / 2) * innerWidth, ((1 - spot.y) / 2) * innerHeight];
      found.push({ left, bottom, right: left + ((x * lens[0]!) / 2) * innerWidth, top: bottom - ((y * lens[5]!) / 2) * innerHeight });
    });
    return found;
  });
/** How many bubbles are drawn over the board. */
const bubbles = (page: Page) =>
  page.evaluate(() => {
    let seen = 0;
    window.__juragan.table.world!.group.traverseVisible((object) => 'isSprite' in object && seen++);
    return seen;
  });

test('emotes are chosen with the mouse or the keyboard, and appear above the token of whoever sends them', async ({ page }) => {
  await enter(page, snapshotOf(DAY));
  await settled(page);
  await heard(page);
  await page.locator('[data-key=emote]').click();
  await expect(list(page).getByRole('button')).toHaveText(['Halo!1', 'Mantap!2', 'Aduh!3', 'Ayo!4', 'Wkwk5', 'Makasih!6', 'Hoki!7', 'Tukar, yuk?8', 'Bayar sewa!9', 'Sebentar ya', 'Maaf ya', 'Selamat!', 'Kirim']);
  await list(page).getByRole('button', { name: 'Mantap!' }).click();
  await expect(list(page)).toBeHidden();
  expect(await heard(page)).toEqual([{ t: 'emote', emote: 'mantap' }]);

  // For two seconds the server would leave out another one, and the list says so.
  await page.keyboard.press('e');
  await expect(list(page).locator('[aria-disabled=true]')).toHaveCount(0);
  const waiting = await page.evaluate(async () => {
    const list = document.querySelector<HTMLElement>('.emotes')!;
    list.querySelector('button')!.click();
    await new Promise((resolve) => setTimeout(resolve, 100));
    document.querySelector<HTMLElement>('[data-key=emote]')!.click();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
    return list.querySelectorAll('[aria-disabled=true]').length;
  });
  expect(waiting).toBe(EMOTES.length + 1); // and the button that sends own words
  expect(await heard(page)).toEqual([{ t: 'emote', emote: 'halo' }]);
  await expect(list(page).locator('[aria-disabled=true]')).toHaveCount(0);
  await page.keyboard.press('3');
  await expect(list(page)).toBeHidden();
  expect(await heard(page)).toEqual([{ t: 'emote', emote: 'aduh' }]);

  // Escape closes the list and nothing else.
  await page.keyboard.press('e');
  await expect(list(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(list(page)).toBeHidden();
  await expect(page.locator('dialog')).toHaveCount(0);
  expect(await bubbles(page)).toBe(0);

  await say(page, { t: 'emote', seat: 's1', emote: 'wkwk' });
  await say(page, { t: 'emote', seat: ME, emote: 'halo' });
  await expect.poll(() => bubbles(page)).toBe(2);
  await expect(page.getByTestId('said')).toHaveText('Roni: Halo!');
  await expect.poll(() => bubbles(page), { timeout: 5000 }).toBe(0);
});

test('a digit chooses an emote from the very moment on when the list says that it is ready again', async ({ page }) => {
  await enter(page, snapshotOf(DAY));
  await settled(page);
  await page.locator('[data-key=emote]').click();
  await list(page).getByRole('button').first().click();
  await heard(page);
  await page.locator('[data-key=emote]').click();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const list = document.querySelector('.emotes')!;
        new MutationObserver((_, observer) => {
          if (list.querySelector('[aria-disabled=true]')) return;
          observer.disconnect();
          document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true }));
          resolve();
        }).observe(list, { subtree: true, attributes: true });
      }),
  );
  expect(await heard(page)).toEqual([{ t: 'emote', emote: 'aduh' }]);
});

test('players on the same tile do not cover what the other one says', async ({ page }) => {
  const players = DAY.players.map((player) => ({ ...player, position: 9 }));
  await enter(page, snapshotOf({ ...DAY, players }));
  await settled(page);
  for (const seat of ['s0', 's1', 's2', 's3']) await say(page, { t: 'emote', seat, emote: 'makasih' });
  await expect.poll(() => bubbles(page)).toBe(4);
  // A bubble gets its place with the next picture, and a busy page may need a while for that.
  const gaps = async () => (await boxes(page)).sort((a, b) => a.top - b.top).map((box, i, all) => (all[i + 1] ? Math.round(all[i + 1]!.top - box.bottom) + 0 : 0)); // not minus zero
  await expect.poll(gaps).toEqual([0, 0, 0, 0]);
});

test('own words are written below the ready ones, and no digit in them chooses anything', async ({ page }) => {
  await enter(page, snapshotOf(DAY));
  await settled(page);
  await heard(page);
  await page.keyboard.press('e');
  await page.keyboard.press('0');
  await expect(field(page)).toBeFocused();
  await page.keyboard.type('  Sewa 12 jt dulu, ya?  ');
  await page.keyboard.press('Enter');
  await expect(list(page)).toBeHidden();
  expect(await heard(page)).toEqual([{ t: 'chat', text: 'Sewa 12 jt dulu, ya?' }]);
  await expect(page.locator('dialog')).toHaveCount(0);

  // For two seconds nothing is sent, and what was written stays.
  await page.keyboard.press('e');
  await expect(field(page)).toHaveValue('');
  await field(page).fill('Lagi');
  await field(page).press('Enter');
  const early = await heard(page);
  await expect(list(page).locator('[aria-disabled=true]')).toHaveCount(0);
  if (early.length === 0) {
    await expect(field(page)).toHaveValue('Lagi');
    await list(page).getByRole('button', { name: 'Kirim' }).click();
  }
  expect([...early, ...(await heard(page))]).toEqual([{ t: 'chat', text: 'Lagi' }]);

  // Nothing that the server would hang up on: too long, or nothing to be seen.
  await expect(list(page).locator('[aria-disabled=true]')).toHaveCount(0);
  await page.keyboard.press('e');
  await expect(field(page)).toHaveAttribute('maxlength', String(CHAT_LENGTH));
  await field(page).fill(' \u200b ');
  await field(page).press('Enter');
  expect(await heard(page)).toEqual([]);
});

test('what others say is shown as they wrote it, stays in the list, and can be hidden', async ({ page }) => {
  await enter(page, snapshotOf(DAY));
  await settled(page);
  await say(page, { t: 'chat', seat: 's1', text: '<b>Awas</b> {name} $&' });
  await expect(page.getByTestId('said')).toHaveText('Bu Sri: <b>Awas</b> {name} $&');
  await expect.poll(() => bubbles(page)).toBe(1);
  await say(page, { t: 'emote', seat: 's2', emote: 'sewa' });
  await page.keyboard.press('r');
  const lines = page.getByTestId('history').getByRole('listitem');
  await expect(lines.filter({ hasText: 'Bu Sri: <b>Awas</b> {name} $&' })).toHaveCount(1);
  await expect(lines.filter({ hasText: 'Ani: Bayar sewa!' })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog')).toHaveCount(0);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Pengaturan' }).click();
  await page.locator('[name=chat]').uncheck();
  for (const left of [1, 0]) {
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog')).toHaveCount(left);
  }
  await say(page, { t: 'chat', seat: 's1', text: 'tidak terlihat' });
  await say(page, { t: 'emote', seat: 's1', emote: 'maaf' });
  await expect(page.getByTestId('said')).toHaveText('Bu Sri: Maaf ya');
  await say(page, { t: 'chat', seat: 's1', text: 'tidak terlihat' });
  await say(page, { t: 'chat', seat: ME, text: 'punyaku' });
  await expect(page.getByTestId('said')).toHaveText('Roni: punyaku');
  await page.keyboard.press('r');
  await expect(lines.filter({ hasText: 'punyaku' })).toHaveCount(1);
  await expect(lines.filter({ hasText: 'tidak terlihat' })).toHaveCount(0);
});

for (const [width, height] of [[360, 640], [640, 360], [1000, 560]] as const)
  test(`the longest message can be read at ${width}×${height}, wherever its token is`, async ({ newPlayer }) => {
    const page = await newPlayer({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000 });
    await enter(page, snapshotOf(DAY));
    await settled(page);
    const text = 'Sebentar, aku hitung dulu uangku. Jangan beli Padang ya kak!';
    expect(text).toHaveLength(CHAT_LENGTH);
    // From close by and in every direction, so that the token is beside the picture or behind the camera as well.
    for (const azimuth of [0, 1.5, 3, 4.5]) {
      await page.evaluate((azimuth) => {
        window.__juragan.stage.rig.go({ x: 4, y: 0.2, z: 4, distance: 4, polar: 1, azimuth }, 0);
      }, azimuth);
      await say(page, { t: 'chat', seat: 's1', text });
      await expect.poll(() => bubbles(page)).toBe(1);
      await page.waitForTimeout(400);
      const [box] = await boxes(page);
      const free = await page.evaluate(() => window.__juragan.stage.area);
      for (const side of ['left', 'top'] as const) expect(box![side], `${side} at ${azimuth}`).toBeGreaterThanOrEqual(free[side] - 1);
      for (const side of ['right', 'bottom'] as const) expect(box![side], `${side} at ${azimuth}`).toBeLessThanOrEqual(free[side] + 1);
      expect(box!.bottom - box!.top).toBeGreaterThan(45);
    }
  });

test('own words reach the other players of a real room', async ({ newPlayer }) => {
  const [ani, budi] = [await newPlayer(), await newPlayer()];
  await pair(ani, budi);
  await Promise.all([ani, budi].map((page) => settled(page)));
  await budi.keyboard.press('e');
  await budi.keyboard.press('0');
  await budi.keyboard.type('Halo dari Budi');
  await budi.keyboard.press('Enter');
  for (const page of [ani, budi]) {
    await expect(page.getByTestId('said')).toHaveText('Budi: Halo dari Budi');
    await expect.poll(() => bubbles(page)).toBe(1);
  }
});

for (const calm of [false, true])
  test(`money ${calm ? 'changes at once with less motion' : 'counts to its new amount'}`, async ({ page }) => {
    if (calm) await page.emulateMedia({ reducedMotion: 'reduce' });
    await enter(page, snapshotOf(DAY));
    await settled(page);
    const me = meIn(DAY);
    const before = DAY.players[me]!.cash;
    await page.evaluate((seat) => {
      const seen: string[] = [];
      const plate = document.querySelectorAll('.players .cash')[seat]!;
      new MutationObserver(() => seen.push(plate.textContent!)).observe(plate, { childList: true, characterData: true, subtree: true });
      Object.assign(window, { seen });
    }, me);
    const players = DAY.players.map((player, seat) => (seat === me ? { ...player, cash: before + 400 } : player));
    await show(page, snapshotOf({ ...DAY, players, revision: DAY.revision + 1 }));
    const cash = page.locator('.players .cash').nth(me);
    await expect(cash).toHaveText(`Rp${(before + 400).toLocaleString('id-ID')} jt`);
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen.map((text) => Number(text.replace(/\D/g, ''))));
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
    if (calm) expect(seen).toEqual([before + 400]);
    else expect(seen.length).toBeGreaterThan(1); // how many depends on how fast the page draws
    await expect(cash).toHaveClass('cash '); // and has its own colour again
  });

for (const calm of [false, true])
  test(`the end of a match ${calm ? 'has no confetti with less motion' : 'has confetti, and night has fallen'}`, async ({ page }) => {
    if (calm) await page.emulateMedia({ reducedMotion: 'reduce' });
    const { batches } = record(5);
    const [before, last] = batches.slice(-2);
    await enter(page, snapshotOf(before!.match));
    await settled(page);
    await page.evaluate(() => {
      const { world } = window.__juragan.table;
      const flakes = world!.group.getObjectByName('confetti')!;
      let most = 0;
      const look = () => {
        if (flakes.visible) most++;
        Object.assign(window, { flakes: most });
        requestAnimationFrame(look);
      };
      look();
    });
    const flakes = () => page.evaluate(() => (window as unknown as { flakes: number }).flakes);
    expect(await flakes()).toBe(0);
    await say(page, { t: 'events', events: last!.events, match: last!.match, clock: null, now: 0 });
    await settled(page, last!.match.revision);
    if (calm) {
      await page.waitForTimeout(500);
      expect(await flakes()).toBe(0);
    } else await expect.poll(flakes).toBeGreaterThan(10);
    // It is gone again after a few seconds, whatever is on the screen by then.
    await expect.poll(() => page.evaluate(() => window.__juragan.table.world!.group.getObjectByName('confetti')!.visible), { timeout: 8000 }).toBe(false);
  });

test('AC-5.1 AC-5.2 on your turn the camera is on the side of your token, so that the names around it can be read', async ({ page }) => {
  await enter(page, snapshotOf(DAY));
  const me = meIn(DAY);
  let { revision } = DAY;
  const on = (tile: number) => ({ ...DAY, revision: ++revision, players: DAY.players.map((player, seat) => (seat === me ? { ...player, position: tile } : player)) });
  /** How far the name on a tile leans, in degrees. 0 is upright, 180 upside down. */
  const lean = (tile: number) =>
    page.evaluate((tile) => {
      const { stage, table } = window.__juragan;
      const [left, right] = [-0.4, 0.4].map((across) => {
        const e = table.world!.onTile(tile, across, 0.07, 0).elements;
        const point = stage.camera.position.clone().set(e[12]!, e[13]!, e[14]!).project(stage.camera);
        return { x: point.x * stage.camera.aspect, y: point.y };
      });
      return Math.abs(Math.atan2(right!.y - left!.y, right!.x - left!.x) * 180) / Math.PI;
    }, tile);

  for (const tile of [0, 4, 9, 13, 18, 22, 27, 31]) {
    const match = on(tile);
    await show(page, snapshotOf(match));
    await settled(page, match.revision);
    await still(page);
    expect(await lean(tile), `tile ${tile}`).toBeLessThan(15);
  }

  // Dice, then a walk round a corner: one quarter turn, without swinging anywhere in between.
  await show(page, snapshotOf(on(16)));
  await settled(page, revision);
  await still(page);
  await page.evaluate(() => {
    const { stage } = window.__juragan;
    const side = () => Math.atan2(stage.camera.position.x - stage.rig.target.x, stage.camera.position.z - stage.rig.target.z);
    const watch = Object.assign(window, { turned: 0 });
    let last = side();
    requestAnimationFrame(function look() {
      const now = side();
      watch.turned += Math.abs(Math.atan2(Math.sin(now - last), Math.cos(now - last)));
      last = now;
      requestAnimationFrame(look);
    });
  });
  const match = on(21);
  await say(page, {
    t: 'events',
    events: [
      { type: 'diceRolled', seat: me, dice: [2, 3] },
      { type: 'tokenMoved', seat: me, from: 16, to: 21, steps: 5, by: 'dice' },
    ],
    match,
    clock: null,
    now: 0,
  });
  await settled(page, match.revision);
  await still(page);
  expect(await lean(21)).toBeLessThan(15);
  expect((await page.evaluate(() => (window as unknown as { turned: number }).turned)) / (Math.PI / 2)).toBeCloseTo(1, 1);

  // On the turn of somebody else it is on the side of theirs.
  const next = { ...match, revision: ++revision, turn: (me + 1) % DAY.players.length, step: { type: 'roll' as const } };
  await say(page, { t: 'events', events: [{ type: 'turnStarted', seat: next.turn, round: DAY.round }], match: next, clock: null, now: 0 });
  await settled(page, next.revision);
  await still(page);
  expect(await lean(next.players[next.turn]!.position)).toBeLessThan(15);
});
