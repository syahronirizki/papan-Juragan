// Plays the game through the page, the way a person does: with the mouse, with the keyboard only, or with a finger.
import { legalActions, routeOf, type Move, type PublicState } from '@juragan/engine';
import { expect, type Locator, type Page } from '@playwright/test';
import { Color, type InstancedMesh, type Object3D } from 'three';
import { PLAYER_COLORS } from '../apps/web/src/colors.ts';
import { layOut, ring, tileAt } from '../apps/web/src/scene/layout.ts';
import './debug.ts';

export type Hands = 'mouse' | 'keyboard' | 'touch';
export const ready = (page: Page) => page.locator('canvas.ready').waitFor({ timeout: 45_000 });

// ---------------------------------------------------------------- One control at a time

/** Tab until the control has the keyboard. Fails when Tab never gets there. */
export async function reach(page: Page, control: Locator): Promise<void> {
  await control.waitFor();
  const there = () => control.evaluate((element) => element === document.activeElement);
  for (let i = 0; i < 90; i++) {
    if (await there()) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`the keyboard does not reach ${control}`);
}

export async function use(page: Page, control: Locator, hands: Hands): Promise<void> {
  if (hands === 'mouse') return control.click();
  if (hands === 'touch') return control.tap();
  await reach(page, control);
  await page.keyboard.press('Enter');
}

export async function write(page: Page, field: Locator, text: string, hands: Hands): Promise<void> {
  if (hands === 'keyboard') await reach(page, field);
  else await use(page, field, hands);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(text);
}

/** Radio buttons: Tab reaches the group, the arrows go through it. */
async function pick(page: Page, name: string, value: string | number, hands: Hands): Promise<void> {
  const wanted = page.locator(`dialog [name=${name}][value="${value}"]`);
  await page.locator(`dialog [name=${name}]`).first().waitFor();
  if ((await wanted.count()) === 0 || (await wanted.isChecked())) return; // the only kind there is has no choice
  if (hands !== 'keyboard') return use(page, wanted, hands);
  await reach(page, page.locator(`dialog [name=${name}]:checked`));
  for (let i = 0; i < 40 && !(await wanted.isChecked()); i++) await page.keyboard.press('ArrowDown');
  // In Safari the arrows stop at the last one instead of starting again at the first.
  for (let i = 0; i < 40 && !(await wanted.isChecked()); i++) await page.keyboard.press('ArrowUp');
  await expect(wanted).toBeChecked();
}

// ---------------------------------------------------------------- One move

const ON_A_TILE = ['fly', 'freeBuild', 'build', 'sell', 'mortgage', 'redeem'];
const KEYS: Partial<Record<Move['type'], string>> = { decline: 'l', pass: 'l', skipFlight: 'l', taxShare: 'l', rejectTrade: 'l', cancelTrade: 'l' };

export async function press(page: Page, move: Move, hands: Hands = 'mouse'): Promise<void> {
  if (move.type === 'giveUp') {
    await use(page, page.getByRole('button', { name: /^Menu/ }), hands);
    await use(page, page.getByTestId('pause').getByRole('button', { name: 'Menyerah' }), hands);
    return use(page, page.getByTestId('givingUp').getByRole('button', { name: 'Ya, menyerah' }), hands);
  }
  const dialog = page.locator('dialog');
  const onTile = 'tile' in move && ON_A_TILE.includes(move.type);
  const wanted = onTile ? 'property' : move.type === 'offerTrade' ? 'trade' : null;
  const open = (await dialog.count()) > 0 ? await dialog.last().getAttribute('data-testid') : null;
  if (open && open !== wanted) {
    if (hands === 'keyboard') await page.keyboard.press('Escape');
    else await use(page, dialog.getByRole('button', { name: 'Kembali' }), hands);
    await dialog.waitFor({ state: 'detached' });
  }
  if (wanted && open !== wanted) {
    const button = page.locator(move.type === 'offerTrade' ? '[data-testid=controls] [data-key=trade]' : '[data-testid=controls] [data-key=build]');
    const opener = onTile && !(await button.isVisible()) ? page.locator('[data-testid=controls] .main') : button;
    await expect(opener).not.toHaveAttribute('aria-disabled');
    if (hands === 'keyboard') await page.keyboard.press(move.type === 'offerTrade' ? 't' : (await button.isVisible()) ? 'b' : 'Space');
    else await use(page, opener, hands);
  }
  if ('tile' in move) {
    if ((await page.locator('dialog [name=kind]').count()) > 0) await pick(page, 'kind', move.type, hands);
    await pick(page, 'tile', move.tile, hands);
  }
  if (move.type === 'bid') await write(page, page.locator('#bid'), String(move.amount), hands);
  if (move.type === 'offerTrade') {
    await pick(page, 'partner', move.to, hands);
    for (const side of ['give', 'get'] as const) {
      const { cash, tiles, passes } = move[side];
      for (const tile of tiles) {
        const box = page.locator(`[name=${side}-tiles][value="${tile}"]`);
        if (hands !== 'keyboard') await use(page, box, hands);
        else {
          await reach(page, box);
          await page.keyboard.press('Space');
        }
      }
      if (passes) await write(page, page.locator(`#${side}-passes`), String(passes), hands);
      if (cash) await write(page, page.locator(`#${side}-cash`), String(cash), hands);
    }
  }
  // With nothing left to sell, the large button for the loan does the same, and is the only one.
  const button = page.locator(move.type === 'settleDebt' ? 'button[data-move=settleDebt], button.main[data-move=borrow]' : `button[data-move=${move.type}]`);
  await expect(button).not.toHaveAttribute('aria-disabled');
  if (hands !== 'keyboard') return use(page, button, hands);
  if (move.type === 'bid') return page.keyboard.press('Enter');
  if (wanted) return use(page, button, hands);
  const onMain = (await button.getAttribute('data-key')) === 'main';
  if (onMain) return page.keyboard.press('Space');
  const key = KEYS[move.type];
  if (key && (await button.getAttribute('data-key')) === 'decline') return page.keyboard.press(key);
  await use(page, button, hands);
}

// ---------------------------------------------------------------- Into a match

/** From here on the board plays what happened this many times as fast. */
export const hurry = (page: Page, speed: number) =>
  page.evaluate((fast) => void Object.defineProperty(window.__juragan.table.match!.motion, 'speed', { get: () => fast, set: () => {} }), speed);

/** Opens the game and waits for the board. */
export async function open(page: Page, name: string, { speed = 1, hands = 'mouse' as Hands, path = '/' } = {}): Promise<void> {
  await page.goto(`${path}?debug&quality=rendah`);
  await write(page, page.getByLabel('Nama panggilan'), name, hands);
  await ready(page);
  if (speed > 1) await hurry(page, speed);
}

export async function create(page: Page, bots = 0, hands: Hands = 'mouse'): Promise<string> {
  await use(page, page.getByRole('button', { name: 'Buat ruangan' }), hands);
  const seats = page.getByTestId('lobby').getByRole('listitem');
  await expect(seats).toHaveCount(1);
  for (let i = 0; i < bots; i++) {
    await use(page, page.getByRole('button', { name: 'Tambah bot', exact: true }), hands);
    await expect(seats).toHaveCount(i + 2);
  }
  return page.getByTestId('room-code').innerText();
}

export async function join(page: Page, room: string, hands: Hands = 'mouse'): Promise<void> {
  await use(page, page.getByRole('button', { name: 'Masuk ruangan' }), hands);
  await write(page, page.getByLabel('Kode ruangan'), room, hands);
  await use(page, page.getByRole('button', { name: 'Masuk', exact: true }), hands);
}

/** Two people in one match that has started. A new room plays Normal, and Cepat stands just before it. */
export async function pair(ani: Page, budi: Page, { speed = 1, hands = 'mouse' as Hands, mode = 'normal' as 'cepat' | 'normal' } = {}): Promise<void> {
  await Promise.all([open(ani, 'Ani', { speed, hands }), open(budi, 'Budi', { speed, hands })]);
  const room = await create(ani, 0, hands);
  if (mode === 'cepat') {
    if (hands === 'keyboard') {
      await reach(ani, ani.locator('[name=mode]:checked'));
      await ani.keyboard.press('ArrowUp');
    } else await use(ani, ani.getByRole('radio', { name: /^Cepat/ }), hands);
  }
  await expect(ani.locator(`[name=mode][value=${mode}]`)).toBeChecked();
  await join(budi, room, hands);
  await use(budi, budi.getByRole('button', { name: 'Siap', exact: true }), hands);
  await expect(ani.getByRole('listitem').filter({ hasText: 'Budi' })).toContainText(/(?<!belum )siap/);
  await use(ani, ani.getByRole('button', { name: 'Mulai main' }), hands);
}

/** What the page knows, once the board has shown everything up to this revision. */
export async function settled(page: Page, revision = 0): Promise<{ state: PublicState; me: number }> {
  await page.waitForFunction(
    (least) => {
      const { room, shown } = window.__juragan;
      return shown.value && shown.value.revision >= least && shown.value.revision === room.value!.match!.revision;
    },
    revision,
    { timeout: 30_000, polling: 'raf' },
  );
  return page.evaluate(() => {
    const { room, shown } = window.__juragan;
    const mine = room.value!.seats.find(({ name }) => name === localStorage.getItem('name'))!;
    return { state: shown.value!, me: shown.value!.players.findIndex(({ id }) => id === mine.id) };
  });
}

export const offered = (state: PublicState, seat: number, type: string) => legalActions(state, seat).find((option) => option.type === type);

// ---------------------------------------------------------------- What the picture shows

const COLORS = PLAYER_COLORS.map((color) => new Color(color).toArray());

/** Reads the picture itself: where the tokens stand, and which flags and buildings are drawn where. */
export async function board(page: Page) {
  const seen = await page.evaluate(() => {
    const { world, match } = window.__juragan.table;
    const tokens: (number[] | null)[] = [];
    const copies: Record<string, { x: number; z: number; size: number; tint: number[] }[]> = {};
    world!.group.traverse((object: Object3D) => {
      const seat = /^token-(\d)$/.exec(object.name)?.[1];
      if (seat) tokens[Number(seat)] = object.visible ? [object.position.x, object.position.z] : null;
      const mesh = object as InstancedMesh;
      if (!mesh.isInstancedMesh || !/^(flag|plate|warung|ruko|pasar|mal|landmark|rumah\d|hotel)$/.test(mesh.name)) return;
      const tint = mesh.geometry.getAttribute('tint');
      copies[mesh.name] = Array.from({ length: mesh.visible ? mesh.count : 0 }, (_, i) => {
        const m = mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16);
        return { x: m[12]!, z: m[14]!, size: Math.hypot(m[4]!, m[5]!, m[6]!), tint: [tint.getX(i), tint.getY(i), tint.getZ(i)] };
      });
    });
    return { tokens, copies, corrections: match!.corrections, tiles: window.__juragan.shown.value?.tiles ?? [] };
  });
  layOut(routeOf(seen)); // the same board as on the table; without a match the one of 36 tiles
  const near = (a: number[], b: number[]) => a.every((value, i) => Math.abs(value - b[i]!) < 0.01);
  const owners: (number | null)[] = seen.tiles.map(() => null);
  for (const { x, z, size, tint } of seen.copies.flag!) if (size > 0.99) owners[tileAt(x, z)!] = COLORS.findIndex((color) => near(color, tint));
  const levels: number[] = seen.tiles.map(() => 0);
  for (const row of [['warung', 'ruko', 'pasar', 'mal', 'landmark'], ['rumah1', 'rumah2', 'rumah3', 'rumah4', 'hotel']])
    row.forEach((name, i) => {
      for (const { x, z, size } of seen.copies[name]!) if (size > 0.99) levels[tileAt(x, z)!] = i + 1;
    });
  const grey = new Color('#8A8F9C').toArray();
  return {
    tokens: seen.tokens.map((at) => at && tileAt(at[0]!, at[1]!)),
    owners,
    levels,
    mortgaged: seen.copies.plate!.flatMap(({ tint }, i) => (near(grey, tint) ? [ring[i]!] : [])).sort((a, b) => a - b),
    corrections: seen.corrections,
  };
}

/** The same description, made from the state. */
export const expected = ({ players, tiles }: PublicState, corrections = 0) => ({
  tokens: players.map(({ position, out }) => (out === null ? position : null)),
  owners: tiles.map(({ owner }) => owner),
  levels: tiles.map(({ level }) => level),
  mortgaged: tiles.flatMap(({ mortgaged }, tile) => (mortgaged ? [tile] : [])),
  corrections,
});

/** Where a point of a tile is on the screen. */
export const onScreen = (page: Page, tile: number, height = 0.07): Promise<{ x: number; y: number }> =>
  page.evaluate(
    ([index, height]) => {
      const { stage, table } = window.__juragan;
      const e = table.world!.onTile(index!, 0, height!, 0).elements;
      const point = stage.camera.position.clone().set(e[12]!, e[13]!, e[14]!).project(stage.camera);
      const { clientWidth, clientHeight } = stage.renderer.domElement;
      return { x: ((point.x + 1) / 2) * clientWidth, y: ((1 - point.y) / 2) * clientHeight };
    },
    [tile, height],
  );

/** The parts of a token that a panel lies over, or that are outside the window. */
export const covered = (page: Page, seat: number): Promise<string[]> =>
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
  }, seat);

/** Where the bubbles are in the window, as far as they can be seen, and in the same picture the token of a seat. */
export const boxes = (page: Page, seat = 0) =>
  page.evaluate((seat) => {
    const found: { left: number; top: number; right: number; bottom: number; foot: { x: number; y: number }; head: { x: number; y: number } }[] = [];
    const { camera } = window.__juragan.stage;
    const at = (up: number) => {
      const point = window.__juragan.table.world!.group.getObjectByName(`token-${seat}`)!.position.clone();
      point.y += up;
      point.project(camera);
      return { x: ((point.x + 1) / 2) * innerWidth, y: ((1 - point.y) / 2) * innerHeight };
    };
    window.__juragan.table.world!.group.traverseVisible((object) => {
      if (object.name !== 'bubble' && object.name !== 'sign') return;
      const spot = object.position.clone().project(camera);
      const [lens, { x, y }] = [camera.projectionMatrix.elements, object.scale];
      const [left, bottom] = [((spot.x - (x * lens[0]!) / 2 + 1) / 2) * innerWidth, ((1 - spot.y) / 2) * innerHeight];
      found.push({ left, bottom, right: left + ((x * lens[0]!) / 2) * innerWidth, top: bottom - ((y * lens[5]!) / 2) * innerHeight, foot: at(0), head: at(0.5) });
    });
    return found;
  }, seat);

/** Where the camera is, rounded so that it can be compared. */
export const camera = (page: Page): Promise<number[]> => page.evaluate(() => window.__juragan.stage.camera.position.toArray().map((n) => Math.round(n * 100) / 100));
/** Until the camera stands still: it is not on its way, does not make room for a panel, and stays where it is for a few frames. */
export async function still(page: Page): Promise<number[]> {
  await page.evaluate(async () => {
    const { rig, camera } = window.__juragan.stage;
    const before = camera.position.clone();
    let lens = '';
    for (let quiet = 0, i = 0; quiet < 8; i++) {
      if (i > 900) throw new Error('the camera keeps moving');
      await new Promise(requestAnimationFrame);
      const now = [camera.view?.offsetX ?? 0, camera.view?.offsetY ?? 0].map(Math.round).join();
      quiet = !rig.moving && before.distanceTo(camera.position) < 0.001 && now === lens ? quiet + 1 : 0;
      lens = now;
      before.copy(camera.position);
    }
  });
  return camera(page);
}
