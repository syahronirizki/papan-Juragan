// The two kinds of bot, from the lobby into the match.
import { enter, heard, ME, SEATS, snapshotOf } from './fake';
import { expect, test } from './fixtures';
import { open, settled } from './play';

const lobby = (host: string) => snapshotOf(null, { phase: 'lobby', host, seats: SEATS.slice(0, 3).map((seat, i) => ({ ...seat, bot: i === 2, sharp: i === 2 })) });

test('the host chooses which kind of bot comes, one at a time', async ({ page }) => {
  await enter(page, lobby(ME));
  await heard(page);
  const seats = page.getByTestId('lobby').getByRole('listitem');
  await expect(seats.nth(2)).toContainText('bot jago');
  await page.getByRole('button', { name: 'Tambah bot', exact: true }).click();
  await page.getByRole('button', { name: 'Tambah bot jago' }).click();
  expect(await heard(page)).toEqual([{ t: 'addBot' }, { t: 'addBot', sharp: true }]);
});

test('a guest sees which bot is strong, but cannot add one', async ({ page }) => {
  await enter(page, lobby('s1'));
  await expect(page.getByTestId('lobby').getByRole('listitem').nth(2)).toContainText('bot jago');
  await expect(page.getByRole('button', { name: 'Tambah bot' })).toHaveCount(0);
});

test('a strong bot from the lobby plays as one in the match', async ({ page }) => {
  await open(page, 'Ani');
  await page.getByRole('button', { name: 'Buat ruangan' }).click();
  const seats = page.getByTestId('lobby').getByRole('listitem');
  await page.getByRole('button', { name: 'Tambah bot jago' }).click();
  await expect(seats).toHaveCount(2);
  await page.getByRole('button', { name: 'Tambah bot', exact: true }).click();
  await expect(seats).toHaveCount(3);
  await expect(seats.nth(1)).toContainText('bot jago');
  await expect(seats.nth(2)).not.toContainText('jago');
  await page.getByRole('button', { name: 'Mulai main' }).click();
  await settled(page);
  expect(await page.evaluate(() => window.__juragan.room.value!.seats.map(({ bot, sharp }) => [bot, sharp]))).toEqual([[false, false], [true, true], [true, false]]);
  await expect(page.getByText('bot jago')).toHaveCount(1);
});
