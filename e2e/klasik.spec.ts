// Klasik, the mode with the classic rules: chosen in the lobby, explained in its own words, and played to the end.
import { buildingSale, earned, playOut, publicView, record as keep, routeOf, stepsTo, taxFor, tileIndex, type GameEvent, type MatchState, type PublicState } from '@juragan/engine';
import type { ServerMessage } from '@juragan/protocol';
import type { Page } from '@playwright/test';
import old from '../apps/server/test/klasik-1.0.9.json' with { type: 'json' };
import { seeded } from '../packages/engine/test/helpers';
import './debug';
import { enter, ending, heard, ME, meIn, moment, own, record, say, SEATS, serve, show, snapshotOf, table } from './fake';
import { expect, test } from './fixtures';
import { board, covered, create, expected, open, settled, still } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

const at = tileIndex;
/** Opens the deed of this tile, from the token on, the way the play goes. */
async function browseTo(page: Page, state: PublicState, id: string): Promise<void> {
  const steps = stepsTo(routeOf(state), state.players[meIn(state)]!.position, at(id));
  for (let i = 0; i < (steps || routeOf(state).length); i++) await page.keyboard.press('ArrowLeft');
}
/** What the deed of this tile says. */
async function deedOf(page: Page, state: PublicState, id: string): Promise<string> {
  if (await page.getByTestId('deed').isVisible()) await page.keyboard.press('Escape');
  await expect(page.getByTestId('deed')).toHaveCount(0);
  await show(page, snapshotOf(state, { mode: state.mode }));
  await browseTo(page, state, id);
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
  expect(klasik).not.toContain('Pinjam bank');
  await show(page, snapshotOf(publicView(moment(({ step }) => step.type === 'roll', 'normal')), { mode: 'normal' }));
  const normal = await help();
  expect(normal).toContain('Rp200');
  expect(normal).toContain('Pinjam bank');
  expect(normal).toContain('dua kota');
  expect(normal).not.toContain('cuma lewat');
});

test('the deeds of the corners say what holds in Klasik', async ({ page }) => {
  const state = publicView(moment(({ step }, me) => step.type === 'roll' && me === 0, 'klasik'));
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  const says = async (id: string) => {
    await browseTo(page, state, id);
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

test('the deed of a utility names both rents, and marks the one that counts', async ({ page }) => {
  const cases: [string, (s: MatchState, me: number) => void, here: string[]][] = [
    ['nobody owns it', () => undefined, []],
    ['somebody has one', (s, me) => own(s, (me + 1) % 3, 0, 'pltb-sidrap'), ['1 dari 2']],
    ['two people have one each', (s, me) => (own(s, me, 0, 'pltb-sidrap'), own(s, (me + 1) % 3, 0, 'waduk-jatiluhur')), ['1 dari 2']],
    ['one person has both', (s, me) => own(s, me, 0, 'pltb-sidrap', 'waduk-jatiluhur'), ['2 dari 2']],
    ['it is mortgaged', (s, me) => (own(s, me, 0, 'pltb-sidrap'), (s.tiles[at('pltb-sidrap')]!.mortgaged = true)), []],
  ];
  const states = cases.map(([, change], i) => ({ ...table(change), revision: 100 + i }));
  await enter(page, snapshotOf(states[0]!, { mode: 'klasik' }));
  for (const [i, [name, , here]] of cases.entries()) {
    const text = await deedOf(page, states[i]!, 'pltb-sidrap');
    expect(text, name).toMatch(/PLTB Sidrap[^]*Rp150 jt[^]*1 dari 2\s+4 × dadu\s+2 dari 2\s+10 × dadu/);
    expect(text, name).not.toContain('Bangun');
    expect(await page.getByTestId('deed').locator('dt.here').allInnerTexts(), name).toEqual(here);
  }
  expect(await deedOf(page, { ...states[0]!, revision: 200 }, 'pajak-penghasilan')).toContain('Bayar Rp200 jt, atau 10% dari semua milikmu');
  expect(await deedOf(page, { ...states[0]!, revision: 201 }, 'pajak-barang-mewah')).toContain('Bayar Rp120 jt saat');
});

test('the income tax is chosen before anybody knows what the tenth comes to, and the list of payments tells it afterwards', async ({ page }) => {
  const state = table((s, me) => {
    own(s, me, 0, 'kupang', 'padang');
    s.tiles[at('padang')]!.mortgaged = true;
    s.players[me]!.position = at('pajak-penghasilan');
    s.step = { type: 'tax', tile: at('pajak-penghasilan') };
  });
  const me = meIn(state);
  const share = taxFor(state, me, 'taxShare');
  await enter(page, snapshotOf(state, { mode: 'klasik' }));
  await settled(page);
  const controls = page.getByTestId('controls');
  await expect(controls).toContainText('Pajak Penghasilan');
  await expect(controls).toContainText('juga yang digadaikan');
  await expect(controls).toContainText('Kalau waktunya habis, kamu membayar 10%.');
  expect(await controls.innerText()).not.toContain(String(share));
  await heard(page);
  await page.keyboard.press('l');
  expect(await heard(page)).toMatchObject([{ t: 'action', move: { type: 'taxShare' } }]);
  const match: PublicState = { ...state, revision: state.revision + 1, step: { type: 'end' }, players: state.players.map((player, seat) => (seat === me ? { ...player, cash: player.cash - share } : player)) };
  await say(page, { t: 'events', events: [{ type: 'paid', seat: me, to: null, amount: share, reason: 'tax' }], match, clock: null, now: 0 });
  await settled(page, match.revision);
  await page.keyboard.press('r');
  await page.getByTestId('history').getByRole('radio', { name: 'Pembayaran' }).check({ force: true });
  await expect(page.getByTestId('history')).toContainText(new RegExp(`Kamu membayar pajak Rp${share}\\sjt`));
  // Whoever only watches does not get the buttons.
  await page.keyboard.press('Escape');
  await show(page, snapshotOf({ ...state, revision: match.revision + 1, turn: (me + 1) % 3 }, { mode: 'klasik' }));
  await expect(page.locator('[data-move=taxFixed]')).toHaveCount(0);
});

for (const [width, height] of [[360, 640], [800, 360], [768, 1024], [1366, 768]] as const)
  test(`every token stands where it should on the board of 40 tiles, and no panel covers it at ${width}×${height}`, async ({ newPlayer }) => {
    test.setTimeout(90_000);
    const page = await newPlayer({ viewport: { width, height }, hasTouch: width < 1100, isMobile: width < 1100 });
    const state = table((s) => (s.step = { type: 'end' }));
    const me = meIn(state);
    await enter(page, snapshotOf(state, { mode: 'klasik' }));
    await settled(page);
    // The way there is tested elsewhere.
    await page.evaluate(() => {
      const { rig } = window.__juragan.stage;
      const go = rig.go.bind(rig);
      rig.go = (view) => go(view, 0);
    });
    const route = routeOf(state);
    expect(route).toHaveLength(40);
    for (const [i, position] of route.entries()) {
      const match = { ...state, revision: state.revision + 1 + i, players: state.players.map((player, seat) => (seat === me ? { ...player, position } : player)) };
      await show(page, snapshotOf(match, { mode: 'klasik' }));
      await settled(page, match.revision);
      await still(page);
      expect((await board(page)).tokens[me]).toBe(position);
      expect(await covered(page, me), `on tile ${position}`).toEqual([]);
    }
  });

test('the board goes with the match, and ten matches in turns leave nothing behind', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  const matches = (['klasik', 'cepat'] as const).map((mode) => ({ mode, ...record(4, mode), results: ending(4, mode) }));
  await enter(page, snapshotOf(null, { phase: 'lobby' }), { query: 'debug&quality=tinggi' });
  const session = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
  const counts = [];
  let revision = 0;
  for (let round = 0; round < 5; round++) {
    for (const { mode, batches, results } of matches) {
      const played = batches.slice(-60, -40).map(({ events, match }) => ({ events, match: { ...match, revision: ++revision } }));
      const [first, ...rest] = played;
      await show(page, snapshotOf(first!.match, { mode }));
      for (const { events, match } of rest) await say(page, { t: 'events', events, match, clock: null, now: 0 });
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // straight to the end of it
      const { state } = await settled(page, revision);
      const seen = await board(page);
      expect(seen).toEqual(expected(state, seen.corrections));
      expect(seen.owners).toHaveLength(mode === 'klasik' ? 41 : 36);
      await show(page, { ...results, match: { ...results.match!, revision: ++revision } });
      await page.getByRole('button', { name: 'Main lagi' }).click();
      await show(page, snapshotOf(null, { phase: 'lobby' }));
      await expect(page.getByTestId('lobby')).toBeVisible();
    }
    await session?.send('HeapProfiler.collectGarbage');
    await session?.send('HeapProfiler.collectGarbage');
    const heap = (await session?.send('Runtime.getHeapUsage'))?.usedSize ?? 0;
    counts.push({ heap, ...(await page.evaluate(() => (({ geometries, textures, programs }) => ({ geometries, textures, programs }))(window.__juragan.metrics()))) });
  }
  const [, second, , , last] = counts;
  test.info().annotations.push({ type: 'memory', description: JSON.stringify(counts) });
  for (const what of ['geometries', 'textures', 'programs'] as const) expect(last![what], what).toBeLessThanOrEqual(second![what]);
  if (session) expect(last!.heap / second!.heap).toBeLessThan(1.05);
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

/** Plays all of this on the page, and says after which moves the board had to be put right. */
async function follow(page: Page, start: PublicState, batches: ReturnType<typeof record>['batches']): Promise<string[]> {
  await serve(page);
  await open(page, 'Roni', { speed: 40, path: '/r/ABCDE' });
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  const welcome: ServerMessage = { t: 'welcome', seat: ME, token: '0'.repeat(32), snapshot: snapshotOf(start, { mode: 'klasik' }) };
  return page.evaluate(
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
}

test('a match that was begun with 1.0.9 keeps its 36 tiles, and is played to its end', async ({ page }) => {
  test.setTimeout(240_000);
  const { players } = old.match;
  const start = { ...old.match, players: players.map((player, i) => ({ ...player, id: `s${i}` })) } as unknown as MatchState;
  const batches: ReturnType<typeof record>['batches'] = [];
  playOut(start, ['bold', 'careful', 'bold'], seeded(5), (state, events) => batches.push({ events, match: publicView(state) }));
  expect(await follow(page, publicView(start), batches)).toEqual([]);
  const { match } = batches.at(-1)!;
  expect(match.tiles).toHaveLength(36);
  expect(match.step.type).toBe('over');
  expect(await board(page)).toEqual(expected(match));
  test.info().annotations.push({ type: 'played', description: `rounds ${start.round} to ${match.round}, ${batches.length} moves` });
});

test('a whole match of Klasik plays to its end, and the board shows what the server says', async ({ page }) => {
  test.setTimeout(240_000);
  // One that has everything in it that is special about Klasik, and ends with one left.
  const { start, batches } = Array.from({ length: 40 }, (_, i) => record(i + 1, 'klasik', 3)).find(({ kinds, batches }) => {
    const { step } = batches.at(-1)!.match;
    const paid = batches.flatMap(({ events }) => events.flatMap((event) => (event.type === 'paid' ? [event] : [])));
    const taxes = new Set(paid.flatMap(({ reason, amount }) => (reason === 'tax' && amount !== 120 ? [amount === 200 ? 'fixed' : 'share'] : [])));
    return ['flightCancelled', 'built', 'tradeAccepted', 'bankrupt', 'jamRollFailed'].every((kind) => kinds.has(kind as never)) && paid.some(({ dice }) => dice) && taxes.size === 2 && step.type === 'over' && step.reason === 'lastStanding';
  })!;
  expect(await follow(page, start, batches)).toEqual([]);
  const { match } = batches.at(-1)!;
  expect(match.tiles).toHaveLength(41); // 40 on the table, and one that only the other board has
  expect(await board(page)).toEqual(expected(match));
  test.info().annotations.push({ type: 'played', description: `${match.round} rounds, ${batches.length} moves` });
});
