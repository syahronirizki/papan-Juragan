// Klasik, the mode with the classic rules: chosen in the lobby, explained in its own words, and played to the end.
import { buildingSale, earned, publicView, record as keep, TILES, tileIndex, type GameEvent, type MatchState, type PublicState } from '@juragan/engine';
import type { ServerMessage } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import './debug';
import { enter, ME, meIn, moment, own, record, say, SEATS, serve, show, snapshotOf, table } from './fake';
import { expect, test } from './fixtures';
import { board, create, expected, open, settled } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const at = tileIndex;
/** What the deed of this tile says. */
async function deedOf(page: Page, state: PublicState, id: string): Promise<string> {
  if (await page.getByTestId('deed').isVisible()) await page.keyboard.press('Escape');
  await expect(page.getByTestId('deed')).toHaveCount(0);
  await show(page, snapshotOf(state, { mode: state.mode }));
  const steps = (at(id) - state.players[meIn(state)]!.position + TILES.length) % TILES.length;
  for (let i = 0; i < (steps || TILES.length); i++) await page.keyboard.press('ArrowLeft');
  const text = await page.getByTestId('deed').innerText();
  return text.replaceAll('\u00a0', ' ');
}

test('the host chooses Klasik, reads what is different, and the match starts without land', async ({ page }) => {
  await open(page, 'Ani');
  await create(page, 2);
  const lobby = page.getByTestId('lobby');
  await expect(lobby).not.toContainText('Semua mulai tanpa tanah');
  await lobby.getByRole('radio', { name: 'Klasik' }).click();
  await expect(lobby).toContainText('Semua mulai tanpa tanah');
  await lobby.getByRole('button', { name: 'Mulai main' }).click();
  const { state } = await settled(page);
  expect(state.mode).toBe('klasik');
  expect(state.players.map(({ cash }) => cash)).toEqual([1500, 1500, 1500]);
  expect((await board(page)).owners.every((owner) => owner === null)).toBe(true);
});

test('the page that explains the game says what holds in the mode being played', async ({ page }) => {
  const help = async () => {
    await page.keyboard.press('Escape');
    await page.locator('.pages button').nth(2).click();
    const text = await page.getByTestId('help').innerText();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('dialog')).toHaveCount(0); // or the next Escape comes before the page knows
    return text;
  };
  const start = publicView(moment(({ step }) => step.type === 'roll', 'klasik'));
  await enter(page, snapshotOf(start, { mode: 'klasik' }));
  const klasik = await help();
  expect(klasik).toContain('Rp200');
  expect(klasik).toContain('seluruh wilayah');
  expect(klasik).toContain('cuma lewat');
  expect(klasik).not.toContain('dua kota');
  expect(klasik).not.toContain('terbang di giliran');
  await show(page, snapshotOf(publicView(moment(({ step }) => step.type === 'roll', 'normal')), { mode: 'normal' }));
  const normal = await help();
  expect(normal).toContain('Rp150');
  expect(normal).toContain('dua kota');
  expect(normal).not.toContain('cuma lewat');
});

test('the deeds of the corners say what holds in Klasik', async ({ page }) => {
  const state = publicView(moment(({ step }, me) => step.type === 'roll' && me === 0, 'klasik'));
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  const says = async (id: string) => {
    const steps = (tileIndex(id) - state.players[meIn(state)]!.position + TILES.length) % TILES.length;
    for (let i = 0; i < (steps || TILES.length); i++) await page.keyboard.press('ArrowLeft');
    const text = await page.getByTestId('deed').innerText();
    await page.keyboard.press('Escape');
    return text;
  };
  expect(await says('macet')).toContain('cuma lewat');
  expect(await says('pasar-malam')).toContain('istirahat');
  expect(await says('bandara')).toContain('langsung ke Macet');
  expect(await says('gajian')).toContain('Rp200');
});

test('a deed has a rent for one to four houses and for a hotel, and says how many are left in the bank', async ({ page }) => {
  const state = table((s, me) => {
    own(s, me, 5, 'kupang');
    own(s, me, 4, 'labuan-bajo');
  });
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  const text = await deedOf(page, state, 'kupang');
  for (const part of ['1 rumah', '4 rumah', 'Hotel', 'Rp230 jt', 'Di bank masih ada 28 rumah dan 11 hotel.']) expect(text).toContain(part);
  expect(text).not.toContain('Warung');
  await expect(page.getByTestId('deed').locator('dt.here')).toHaveText('Hotel');
  // The other modes keep their stalls and malls, and nothing of it runs out.
  const other = publicView(moment(({ step }, me) => step.type === 'roll' && me === 0, 'normal'));
  const normal = await deedOf(page, { ...other, revision: other.revision + 1000 }, 'kupang');
  expect(normal).toContain('Warung');
  expect(normal).not.toContain('Hotel');
  expect(normal).not.toContain('Di bank');
});

test('a deed says why something is not possible', async ({ page }) => {
  const timur = ['ambon', 'sorong', 'jayapura'];
  const others = ['semarang', 'yogyakarta', 'surabaya', 'bogor', 'tangerang', 'jakarta', 'ubud', 'denpasar']; // with four houses each that is all there are
  const cases: [string, string, (s: MatchState, me: number) => void, string[]][] = [
    ['a city is missing', 'ambon', (s, me) => own(s, me, 0, 'ambon', 'sorong'), ['Bangun: perlu 3 kota di Maluku & Papua, kamu punya 2.']],
    ['one is mortgaged', 'ambon', (s, me) => (own(s, me, 0, ...timur), (s.tiles[at('sorong')]!.mortgaged = true)), ['Bangun: ada kota di Maluku & Papua yang digadaikan.']],
    ['another city comes first', 'ambon', (s, me) => (own(s, me, 1, ...timur), own(s, me, 2, 'ambon')), ['Bangun: kota lain di Maluku & Papua lebih dulu.', 'Gadai: jual dulu bangunannya.']],
    ['another one is sold first', 'sorong', (s, me) => (own(s, me, 1, ...timur), own(s, me, 2, 'ambon')), ['Jual: kota lain di Maluku & Papua lebih dulu.']],
    ['there is a house next door', 'sorong', (s, me) => (own(s, me, 0, ...timur), own(s, me, 1, 'ambon')), ['Gadai: masih ada bangunan di Maluku & Papua.']],
    ['no house is left', 'ambon', (s, me) => (own(s, me, 0, ...timur), own(s, (me + 1) % 3, 4, ...others)), ['Bangun: rumah di bank habis.']],
    ['the money is short', 'ambon', (s, me) => (own(s, me, 0, ...timur), (s.players[me]!.cash = 20)), ['Bangun: uangmu kurang Rp30 jt.']],
    ['redeeming is too expensive', 'kupang', (s, me) => (own(s, me, 0, 'kupang'), (s.tiles[at('kupang')]!.mortgaged = true), (s.players[me]!.cash = 3)), ['Tebus: uangmu kurang Rp30 jt.']],
    ['it is somebody else who plays', 'ambon', (s, me) => (own(s, me, 0, ...timur), (s.turn = (me + 1) % 3)), ['Bangun, Gadai: bisa sebelum kamu melempar dadu atau di akhir giliranmu.']],
  ];
  let revision = 100;
  const states = cases.map(([, , change]) => ({ ...table(change), revision: revision++ }));
  await enter(page, snapshotOf(states[0]!, { mode: 'klasik' }));
  for (const [i, [name, id, , says]] of cases.entries()) {
    const text = await deedOf(page, states[i]!, id);
    for (const reason of says) expect(text, name).toContain(reason);
  }
  // Nothing to explain about land of somebody else.
  const state = { ...table((s, me) => own(s, (me + 1) % 3, 0, 'kupang')), revision };
  expect(await deedOf(page, state, 'kupang')).not.toContain('Bangun:');
});

test('the keyboard reads all of a deed that is longer than a low screen', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 360 });
  const state = table((s, me) => (own(s, me, 5, 'ambon', 'sorong'), own(s, me, 4, 'jayapura')));
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  await deedOf(page, state, 'sorong');
  const text = page.getByTestId('deed').getByRole('region', { name: 'Isi kartu' });
  const last = text.getByText('Di bank masih ada');
  await expect(last).not.toBeInViewport({ ratio: 0.9 }); // not 1, because WebKit leaves out a third of a pixel
  for (let i = 0; i < 40 && !(await text.evaluate((element) => element === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(text).toBeFocused();
  await page.keyboard.press('PageDown');
  await expect(last).toBeInViewport({ ratio: 0.9 });
});

test('selling a hotel says so when the bank has too few houses and the whole region goes down', async ({ page }) => {
  const state = table((s, me) => {
    own(s, me, 5, 'ambon', 'sorong', 'jayapura');
    own(s, (me + 1) % 3, 4, 'surabaya', 'yogyakarta', 'semarang', 'bogor', 'tangerang', 'jakarta', 'ubud');
    own(s, (me + 1) % 3, 2, 'padang');
  });
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  await page.keyboard.press('b');
  const dialog = page.getByTestId('property');
  await expect(dialog).toContainText('Rumah di bank tidak cukup, jadi seluruh Maluku & Papua turun:');
  await expect(dialog.locator('[data-key=main]')).toContainText('Jual, terima Rp');
  // Two houses are left in the bank, so of the three hotels only two houses remain.
  await expect(dialog.locator('[data-key=main]')).toContainText(String(5 * buildingSale(50) + 4 * buildingSale(55) + 4 * buildingSale(60)));
});

test('a trade shows what taking over a mortgage costs, and why it cannot be offered', async ({ page }) => {
  const state = table((s, me) => {
    own(s, (me + 1) % 3, 0, 'jakarta');
    s.tiles[at('jakarta')]!.mortgaged = true;
    own(s, me, 0, 'kupang');
  });
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  await page.keyboard.press('t');
  await page.locator('[name=give-tiles]').first().check();
  await page.locator('[name=get-tiles]').first().check();
  const result = page.getByTestId('trade-result');
  await expect(page.locator('.pick').filter({ hasText: 'Jakarta' })).toContainText('digadaikan');
  await expect(result).toContainText('Bunga gadai ke bank: Rp');
  await expect(page.locator('[data-move=offerTrade]')).not.toHaveAttribute('aria-disabled', 'true');
  const poor = { ...state, revision: state.revision + 1, players: state.players.map((player, seat) => (seat === state.turn ? { ...player, cash: 2 } : player)) };
  await show(page, snapshotOf(poor, { mode: 'klasik' }));
  await expect(result).toContainText('Kamu tidak punya cukup uang untuk bunga gadainya');
  await expect(page.locator('[data-move=offerTrade]')).toHaveAttribute('aria-disabled', 'true');
});

test('there is no last round, and a match that began with 60 still has one', async ({ page }) => {
  const state = table((s) => (s.round = 60));
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  await expect(page.locator('.round')).toContainText('Putaran 60');
  await expect(page.locator('.round')).not.toContainText('dari');
  await expect(page.getByTestId('controls')).not.toContainText('terakhir');
  await show(page, snapshotOf({ ...state, cap: 60, revision: state.revision + 1 }, { mode: 'klasik' }));
  await expect(page.locator('.round')).toContainText('Putaran terakhir');
});

test('the dice that decide who begins are told for a moment', async ({ page }) => {
  const state = table((s, me) => {
    s.opening = [[{ seat: 0, dice: [4, 5] }, { seat: 1, dice: [6, 3] }, { seat: 2, dice: [1, 1] }], [{ seat: 0, dice: [2, 2] }, { seat: 1, dice: [6, 5] }]];
    s.turn = 1;
    if (me < 0) throw new Error('nobody here');
  });
  const names = state.players.map(({ id }) => (id === ME ? 'kamu' : SEATS.find((seat) => seat.id === id)!.name));
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  const opening = page.getByTestId('opening');
  await expect(opening).toContainText(new RegExp(`Dadu pembuka: ${names[0]} 9, ${names[1]} 9, ${names[2]} 2\\.`, 'i'));
  await expect(opening).toContainText(new RegExp(`Seri, jadi sekali lagi: ${names[0]} 4, ${names[1]} 11\\.`, 'i'));
  await expect(opening).toContainText(new RegExp(`${names[1]} mulai\\.`, 'i'));
  // A bot goes on within a second. It can still be read then, but not for ever.
  const { opening: _gone, ...later } = state;
  await show(page, snapshotOf({ ...later, revision: state.revision + 1 }, { mode: 'klasik' }));
  await expect(opening).toBeVisible();
  await expect(opening).toHaveCount(0, { timeout: 12_000 });
});

test('the list of payments is whole after a reload, and one can look at one\'s own', async ({ page }) => {
  const { start, batches } = record(2, 'klasik', 3);
  const known = batches.slice(0, 120);
  const list = known.reduce<GameEvent[]>((sum, { events }, i) => keep(sum, events, known[i - 1]?.match ?? start), []);
  const { match } = known.at(-1)!;
  const me = meIn(match);
  await enter(page, snapshotOf(match, { mode: 'klasik', payments: list }));
  await page.keyboard.press('r');
  const sheet = page.getByTestId('history');
  await sheet.getByRole('radio', { name: 'Pembayaran' }).check({ force: true });
  const paid = list.filter(({ type }) => type !== 'turnStarted').length;
  await expect(sheet.locator('li')).toHaveCount(paid);
  await sheet.getByRole('radio', { name: 'Uangku' }).check({ force: true });
  await expect(sheet.locator('li')).toHaveCount(list.filter((event) => earned(event, me) !== 0).length);
  const amounts = await sheet.locator('li b').allInnerTexts();
  const sum = amounts.reduce((total, text) => total + (text.startsWith('+') ? 1 : -1) * Number(text.replace(/\D/g, '')), 0);
  expect(start.players[me]!.cash + sum).toBe(match.players[me]!.cash); // to the last rupiah
  // What happens from here on is added to it.
  await sheet.getByRole('radio', { name: 'Pembayaran' }).check({ force: true });
  const more = batches.slice(120, 150);
  for (const { events, match } of more) await say(page, { t: 'events', events, match, clock: null, now: 0 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const longer = more.reduce<GameEvent[]>((sum, { events }, i) => keep(sum, events, more[i - 1]?.match ?? match), list);
  await expect(sheet.locator('li')).toHaveCount(longer.filter(({ type }) => type !== 'turnStarted').length);
  expect(longer.length).toBeGreaterThan(list.length);
});

test('a whole match of Klasik plays to its end, and the board shows what the server says', async ({ page }) => {
  test.setTimeout(240_000);
  // One that has everything in it that is special about Klasik, and ends with one left.
  const { start, batches } = Array.from({ length: 40 }, (_, i) => record(i + 1, 'klasik', 3)).find(({ kinds, batches }) => {
    const { step } = batches.at(-1)!.match;
    return ['flightCancelled', 'built', 'tradeAccepted', 'bankrupt', 'jamRollFailed'].every((kind) => kinds.has(kind as never)) && step.type === 'over' && step.reason === 'lastStanding';
  })!;
  await serve(page);
  await open(page, 'Roni', { speed: 40, path: '/r/ABCDE' });
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  const welcome: ServerMessage = { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot: snapshotOf(start, { mode: 'klasik' }) };
  const wrong = await page.evaluate(
    async ({ welcome, batches }) => {
      const { say } = window as unknown as { say(message: ServerMessage): void };
      const { shown, table } = window.__juragan;
      say(welcome);
      const found: string[] = [];
      for (const { events, match } of batches) {
        const before = table.match!.corrections;
        say({ t: 'events', events, match, clock: null, now: 0 });
        while (shown.value!.revision !== match.revision) await new Promise((resolve) => setTimeout(resolve, 2));
        if (table.match!.corrections !== before) found.push(`${match.revision}: ${events.map((event) => JSON.stringify(event)).join(' ')}`);
      }
      return found;
    },
    { welcome, batches },
  );
  expect(wrong).toEqual([]);
  const { match } = batches.at(-1)!;
  expect(await board(page)).toEqual(expected(match));
  test.info().annotations.push({ type: 'played', description: `${match.round} rounds, ${batches.length} moves` });
});
