import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import type { GameRoom } from '../src/index.ts';
import { CLOSE, COIN_SPOTS, CRATES, ENTRANCES, PLAZA, type Crate, type Pose, type ServerMessage } from '@juragan/protocol';
import { describe, expect, it, vi } from 'vitest';
import { join, newRoom, read, startMatch, type Player } from './client.ts';

type State = Extract<ServerMessage, { t: 'plazaState' }>;
const states = (player: Player): State[] => player.log.filter((message): message is State => message.t === 'plazaState');
const pose = (x: number, z: number, y = 0): Pose => ({ x, y, z, turn: 0 });
const entrance = (place: number): Pose => pose(ENTRANCES[place]![0], ENTRANCES[place]![1]);
const move = (player: Player, at: Pose | null, crates: Crate[] = []) => player.send({ t: 'plazaMove', at, crates });
/** Everything sent before this has been dealt with. Only a lobby or a match answers it, so it shows what the Plaza did not say. */
async function settled(player: Player): Promise<void> {
  await player.pace();
  player.send({ t: 'resume' });
  await player.next('error');
}
/** Walks in a straight line, as fast as the rules allow. */
async function walk(player: Player, from: Pose, to: Pose): Promise<void> {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / (PLAZA.speed * (PLAZA.beat / 1000)));
  for (let i = 1; i <= steps; i++) {
    move(player, { ...to, x: from.x + ((to.x - from.x) * i) / steps, z: from.z + ((to.z - from.z) * i) / steps });
    await new Promise((resolve) => setTimeout(resolve, PLAZA.beat));
  }
}
const spot = (i: number): Pose => pose(COIN_SPOTS[i]![0], COIN_SPOTS[i]![2], COIN_SPOTS[i]![1]);

async function three() {
  const room = await newRoom();
  const [ani, budi, citra] = [await join(room, 'Ani'), await join(room, 'Budi'), await join(room, 'Citra')];
  return { room, ani, budi, citra };
}

describe('the Plaza', () => {
  it('tells the others who are there where a token is, and nobody else', async () => {
    const { ani, budi, citra } = await three();
    move(ani, entrance(0));
    await ani.until('the square', () => states(ani).length === 1);
    expect(states(ani)[0]).toMatchObject({ tokens: [], crates: [] });
    expect(states(ani)[0]!.coins).toHaveLength(PLAZA.coins);

    move(budi, entrance(1));
    await budi.until('the square', () => states(budi).length === 1);
    expect(states(budi)[0]!.tokens).toEqual([{ seat: ani.seat, at: entrance(0) }]);
    await ani.until('Budi', () => states(ani).length === 2);
    expect(states(ani)[1]).toEqual({ t: 'plazaState', tokens: [{ seat: budi.seat, at: entrance(1) }], crates: [], coins: null, purses: [] });

    const next = { x: -2.7, y: 0.4, z: 9.8, turn: 1.5 };
    move(ani, next);
    await budi.until('Ani', () => states(budi).length === 2);
    expect(states(budi)[1]!.tokens).toEqual([{ seat: ani.seat, at: next }]);
    await settled(ani);
    expect(states(ani)).toHaveLength(2); // nobody hears about their own steps
    expect(states(citra)).toEqual([]);
  });

  it('writes nothing down', async () => {
    const { room, ani, budi } = await three();
    const before = await read(room);
    let rows = 0;
    await runInDurableObject(room, (_, { storage }) => {
      const [exec, setAlarm] = [storage.sql.exec.bind(storage.sql), storage.setAlarm.bind(storage)];
      vi.spyOn(storage.sql, 'exec').mockImplementation((...args) => {
        const cursor = exec(...args);
        rows += cursor.rowsWritten;
        return cursor as never;
      });
      vi.spyOn(storage, 'setAlarm').mockImplementation((...args) => {
        rows++;
        return setAlarm(...args);
      });
    });
    move(ani, entrance(0));
    move(budi, entrance(1));
    await walk(ani, entrance(0), spot(0));
    await budi.until('a coin', () => states(budi).some(({ purses }) => purses.length > 0));
    move(ani, null);
    await settled(ani);
    expect(rows).toBe(0);
    expect(await read(room)).toEqual(before);
  });

  it('is told when somebody leaves or loses the connection', async () => {
    const { ani, budi, citra } = await three();
    for (const [place, player] of [ani, budi, citra].entries()) move(player, entrance(place));
    await settled(citra);
    move(budi, null);
    await ani.until('Budi has left', () => states(ani).some(({ tokens }) => tokens.some(({ seat, at }) => seat === budi.seat && at === null)));
    citra.socket.close();
    await ani.until('Citra has gone', () => states(ani).some(({ tokens }) => tokens.some(({ seat, at }) => seat === citra.seat && at === null)));
    // Whoever comes back starts at the entrance again and sees who is left.
    move(budi, entrance(1));
    await budi.until('the square', () => states(budi).at(-1)!.coins !== null && states(budi).at(-1)!.tokens.length === 1);
    expect(states(budi).at(-1)!.tokens).toEqual([{ seat: ani.seat, at: entrance(0) }]);
  });

  it.each([
    ['too fast', { x: -3, y: 0, z: -6, turn: 0 }],
    ['through the fence', { x: -3, y: 0, z: 12.5, turn: 0 }],
    ['under the ground', { x: -3, y: -2, z: 10, turn: 0 }],
    ['into the sky', { x: -3, y: 50, z: 10, turn: 0 }],
  ])('puts a token back that goes %s', async (_, wrong) => {
    const { ani, budi } = await three();
    move(ani, entrance(0));
    move(budi, entrance(1));
    await settled(budi);
    const [before, seen] = [states(ani).length, states(budi).length];
    move(ani, wrong);
    await ani.until('put back', () => states(ani).length > before);
    expect(states(ani).at(-1)!.tokens).toEqual([{ seat: ani.seat, at: entrance(0) }]);
    await settled(budi);
    expect(states(budi)).toHaveLength(seen);
  });

  it('lets nobody in anywhere but at their entrance', async () => {
    const { ani, budi } = await three();
    move(budi, entrance(1));
    await settled(budi);
    move(ani, spot(4));
    await ani.until('put back', () => states(ani).some(({ tokens }) => tokens.some(({ seat }) => seat === ani.seat)));
    expect(states(ani).flatMap(({ tokens }) => tokens).find(({ seat }) => seat === ani.seat)!.at).toMatchObject({ x: ENTRANCES[0][0], z: ENTRANCES[0][1] });
    expect(states(ani).flatMap(({ purses }) => purses)).toEqual([]);
  });

  it('accepts what a slow line delivers late and all at once', async () => {
    const { ani } = await three();
    move(ani, entrance(0));
    await new Promise((resolve) => setTimeout(resolve, 1500));
    for (let i = 1; i <= 14; i++) move(ani, pose(-3 - i * 0.5, 10));
    await settled(ani);
    expect(states(ani)).toHaveLength(1);
  });

  it('lets a line catch up that held two seconds of steps back, but not a flood', async () => {
    const { ani, budi } = await three();
    move(ani, entrance(0));
    move(budi, entrance(1));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    for (let i = 1; i <= 30; i++) move(ani, pose(-3, 10 - i * 0.3));
    await budi.until('the last step', () => states(budi).at(-1)!.tokens[0]?.at?.z === 1);
    for (let i = 0; i < 40; i++) move(ani, pose(-3, 1));
    expect(await ani.closed).toBe(CLOSE.tooFast);
  });

  it('does not take away somebody who is back when their old connection ends at last', async () => {
    const { room, ani, budi } = await three();
    move(ani, entrance(0));
    move(budi, entrance(1));
    await settled(budi);
    const old = await runInDurableObject(room, (_, state) => state.getWebSockets().find((socket) => (socket.deserializeAttachment() as { seat: string }).seat === ani.seat)!);
    const back = await join(room, 'Ani', ani.token);
    await ani.closed;
    move(back, entrance(0));
    await settled(back);
    const before = states(budi).length;
    await runInDurableObject(room, (object: GameRoom) => object.webSocketClose(old));
    await settled(budi);
    expect(states(budi).slice(before)).toEqual([]);
  });

  it('AC-3.8 gives a coin to the first who touches it, and to nobody else', async () => {
    const { ani, budi, citra } = await three();
    move(ani, entrance(0));
    move(budi, entrance(1));
    await Promise.all([walk(ani, entrance(0), pose(-4, 5)), walk(budi, entrance(1), pose(-2, 5))]);
    const at = [ani, budi].map((player) => states(player).length);
    move(ani, spot(0));
    move(budi, spot(0));
    for (const player of [ani, budi]) await player.until('the coin', () => states(player).some(({ purses }) => purses.length > 0));
    await settled(budi);
    const purses = [ani, budi].map((player, i) => states(player).slice(at[i]).flatMap(({ purses }) => purses));
    expect(purses).toEqual([[{ seat: ani.seat, coins: 1 }], [{ seat: ani.seat, coins: 1 }]]);
    // It lies somewhere else now, where no other coin is.
    const { coins } = states(ani).findLast(({ coins }) => coins !== null)!;
    expect(coins).not.toContain(0);
    expect(new Set(coins).size).toBe(PLAZA.coins);
    // The count is shown in the lobby, so whoever is there hears of it too, also when they come later.
    expect(states(citra)).toEqual([{ t: 'plazaState', tokens: [], crates: [], coins: null, purses: [{ seat: ani.seat, coins: 1 }] }]);
  });

  it('tells a crate that was pushed to everyone, and to whoever comes later', async () => {
    const { ani, budi, citra } = await three();
    move(ani, entrance(0));
    move(budi, entrance(1));
    await settled(budi);
    const crate: Crate = { i: 2, x: -4, y: 0.55, z: 8, turn: [0, 0.6, 0, 0.8] };
    move(ani, { ...entrance(0), x: -3.2 }, [crate]);
    await budi.until('the crate', () => states(budi).some(({ crates }) => crates.length > 0));
    expect(states(budi).at(-1)!.crates).toEqual([{ ...crate, by: ani.seat }]);
    move(ani, { ...entrance(0), x: -3.1 }, [{ ...crate, i: 1, x: 9 }, { ...crate, i: 3, z: 12.4 }]); // out of reach, and outside
    move(citra, entrance(2));
    await citra.until('the square', () => states(citra).length > 0);
    expect(states(citra)[0]!.crates).toEqual([{ ...crate, by: ani.seat }]);
    // Who pushed it knows. What did not count is where it always was.
    const first = (i: number) => ({ i, x: CRATES[i]![0], y: CRATES[i]![1], z: CRATES[i]![2], turn: [0, 0, 0, 1] });
    expect(states(ani).flatMap(({ crates }) => crates)).toEqual([1, 3].map((i) => expect.objectContaining(first(i))));
    // Neither does one that came with a step that was too fast.
    move(ani, { ...entrance(0), z: -10 }, [crate, { ...crate, i: 0 }]);
    await ani.until('put back', () => states(ani).some(({ tokens }) => tokens.some(({ seat }) => seat === ani.seat)));
    expect(states(ani).at(-1)!.crates).toEqual([{ ...crate, by: ani.seat }, expect.objectContaining(first(0))]);
  });

  it('follows a crate that still falls after its player has run off', async () => {
    const { ani, budi } = await three();
    move(ani, entrance(0));
    move(budi, entrance(1));
    await settled(budi);
    const crate: Crate = { i: 2, x: -6.5, y: 1.6, z: 9, turn: [0, 0, 0, 1] };
    move(ani, entrance(0), [crate]);
    move(ani, { ...entrance(0), x: -2.1 }, [{ ...crate, y: 0.55, x: -6.9 }]);
    await budi.until('the crate on the ground', () => states(budi).some(({ crates }) => crates[0]?.y === 0.55));
    move(ani, { ...entrance(0), x: -2.1 }, [{ ...crate, x: 6 }]); // that was not a fall
    await ani.until('the truth', () => states(ani).some(({ crates }) => crates[0]?.x === -6.9));
    // And nobody moves one from afar for as long as they like.
    await new Promise((resolve) => setTimeout(resolve, 2100));
    move(ani, { ...entrance(0), x: -2.1 }, [{ ...crate, y: 0.55, x: -7.2 }]);
    await ani.until('the truth again', () => states(ani).filter(({ crates }) => crates[0]?.x === -6.9).length === 2);
  });

  it('lets one player at a time decide where a crate is', async () => {
    const { ani, budi } = await three();
    move(ani, entrance(0));
    move(budi, entrance(1));
    await settled(budi);
    const crate: Crate = { i: 2, x: -2, y: 0.55, z: 8, turn: [0, 0, 0, 1] };
    move(ani, entrance(0), [crate]);
    move(budi, entrance(1), [{ ...crate, z: 9 }]);
    await budi.until('the truth', () => states(budi).filter(({ crates }) => crates.length > 0).length === 2);
    expect(states(budi).slice(-2).map(({ crates }) => crates)).toEqual([[{ ...crate, by: ani.seat }], [{ ...crate, by: ani.seat }]]);
    // A moment after Ani has let go of it, it is Budi's.
    await new Promise((resolve) => setTimeout(resolve, PLAZA.hold + 50));
    move(budi, entrance(1), [{ ...crate, z: 9 }]);
    await ani.until('the crate', () => states(ani).some(({ crates }) => crates.length > 0));
    expect(states(ani).at(-1)!.crates).toEqual([{ ...crate, z: 9, by: budi.seat }]);
  });

  it('remembers the square while the room sleeps', async () => {
    const { room, ani, budi, citra } = await three();
    const crate: Crate = { i: 0, x: -4, y: 0.55, z: 8, turn: [0, 0, 0, 1] };
    move(ani, entrance(0));
    move(budi, entrance(1));
    await walk(ani, entrance(0), spot(0));
    move(ani, spot(0), [{ ...crate, z: 5 }]);
    await settled(ani);
    await evictDurableObject(room);
    move(citra, entrance(2));
    await citra.until('the square', () => states(citra).some(({ coins }) => coins !== null));
    const { tokens, crates, purses } = states(citra).findLast(({ coins }) => coins !== null)!;
    expect(tokens.sort((a, b) => a.seat.localeCompare(b.seat))).toEqual([{ seat: ani.seat, at: spot(0) }, { seat: budi.seat, at: entrance(1) }]);
    expect(crates).toEqual([{ ...crate, z: 5, by: ani.seat }]);
    expect(purses).toEqual([{ seat: ani.seat, coins: 1 }]);
  });

  it('cannot change a match: in one, nothing about the Plaza is heard, answered or stored', async () => {
    const { room, turn, other } = await startMatch();
    const before = await read(room);
    const heard = [turn.log.length, other.log.length];
    move(turn, entrance(0));
    move(turn, spot(0), [{ i: 0, x: 0, y: 0, z: 0, turn: [0, 0, 0, 1] }]);
    move(turn, null);
    await settled(other);
    await settled(turn);
    expect(await read(room)).toEqual(before);
    expect(turn.log.slice(heard[0]).map(({ t }) => t)).toEqual(['error']); // the answer to `resume`
    expect(other.log.slice(heard[1]).map(({ t }) => t)).toEqual(['error']);
  });

  it('is empty after a match has started', async () => {
    const room = await newRoom();
    const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
    move(ani, entrance(0));
    move(budi, entrance(1));
    budi.send({ t: 'setReady', ready: true });
    await ani.until('ready', () => ani.view.seats[1]?.ready);
    ani.send({ t: 'start' });
    await ani.until('start', () => ani.view.phase === 'playing');
    const visits = await runInDurableObject(room, (_, state) => state.getWebSockets().map((socket) => (socket.deserializeAttachment() as { visit?: unknown }).visit));
    expect(visits).toEqual([undefined, undefined]);
  });
});
