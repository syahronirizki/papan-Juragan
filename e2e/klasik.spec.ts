// Klasik, the mode with the classic rules: chosen in the lobby, explained in its own words, and played to the end.
import { publicView, TILES, tileIndex } from '@juragan/engine';
import type { ServerMessage } from '@juragan/protocol';
import './debug';
import { enter, ME, meIn, moment, record, serve, show, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { board, create, expected, open, settled } from './play';

test.use({ viewport: { width: 1000, height: 560 } });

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
