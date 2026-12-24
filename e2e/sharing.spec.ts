// What others see of the game before they open it: in a chat, in a browser tab and on a home screen.
import { expect, test } from './fixtures';

const LIVE = 'https://papan-juragan.pages.dev';
const TAGLINE = 'Beli kota, bangun warung, jadi juragan.';

/** Width and height, read from the picture itself. */
const sizeOf = (picture: Buffer): [number, number] => {
  if (picture.toString('latin1', 1, 4) === 'PNG') return [picture.readUInt32BE(16), picture.readUInt32BE(20)];
  let at = 2; // a JPEG: go from part to part until the one with the size
  while (picture[at + 1]! < 0xc0 || picture[at + 1]! > 0xc3) at += 2 + picture.readUInt16BE(at + 2);
  return [picture.readUInt16BE(at + 7), picture.readUInt16BE(at + 5)];
};

for (const path of ['/', '/r/ABCDE'])
  test(`a link to ${path} shows a title, a sentence and a picture in a chat`, async ({ request }) => {
    const page = await (await request.get(path)).text();
    const says = (name: string) => page.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1];
    expect(says('description')).toContain(TAGLINE);
    expect(says('og:description')).toBe(says('description'));
    expect(says('og:title')).toMatch(/^Juragan/);
    expect(says('og:type')).toBe('website');
    expect(says('twitter:card')).toBe('summary_large_image');
    expect(says('og:image:alt')).toBeTruthy();
    // Chats only take a whole address.
    const address = says('og:image')!;
    expect(address.startsWith(`${LIVE}/`)).toBe(true);
    const answer = await request.get(address.slice(LIVE.length));
    expect(answer.headers()['content-type']).toBe('image/jpeg');
    const picture = await answer.body();
    expect(sizeOf(picture)).toEqual([1200, 630]);
    expect(picture.length).toBeLessThan(300_000); // WhatsApp leaves out bigger ones
  });

test('the game has an icon, and can be put on a home screen', async ({ page, request }) => {
  await page.goto('/');
  const link = (rel: string) => page.locator(`link[rel="${rel}"]`).getAttribute('href');
  const manifest = await (await request.get((await link('manifest'))!)).json();
  expect(manifest).toMatchObject({ name: 'Juragan', short_name: 'Juragan', lang: 'id', start_url: '/', display: 'standalone', description: TAGLINE });
  const icons = [
    { src: (await link('icon'))!, sizes: '48x48' },
    { src: (await link('apple-touch-icon'))!, sizes: '180x180' },
    ...(manifest.icons as { src: string; sizes: string }[]),
  ];
  expect(manifest.icons.map(({ sizes, purpose }: { sizes: string; purpose: string }) => `${sizes} ${purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
  for (const { src, sizes } of icons) {
    const answer = await request.get(src);
    expect(answer.headers()['content-type'], src).toBe('image/png');
    expect(sizeOf(await answer.body()).join('x'), src).toBe(sizes);
  }
});
