import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { chooseMove, count, highlightsOf, newTally, waitingFor } from '@juragan/engine';
import { CLOSE, randomBelow } from '@juragan/protocol';
import { describe, expect, it, vi } from 'vitest';
import { connect, edit, expire, join, newRoom, read, startMatch } from './client.ts';
import type { Player, Stub } from './client.ts';

/** Both people play the way a careful bot would. */
async function playToEnd(players: Player[]): Promise<void> {
  while (players[0]!.view.match!.step.type !== 'over') {
    const { match } = players[0]!.view;
    const player = players.find(({ index }) => waitingFor(match!).includes(index))!;
    await player.until('same revision', () => player.view.match!.revision === match!.revision);
    await player.act(chooseMove(match!, player.index, 'careful', randomBelow));
    for (const other of players) await other.until('the news', () => other.view.match!.revision > match!.revision);
  }
}

it('two people play a full match, see the same things, and write at most 2 rows per action', async () => {
  const { room, ani, budi } = await startMatch();
  const start = ani.view.match!;
  let rows = 0;
  await runInDurableObject(room, (_, { storage }) => {
    const [exec, setAlarm] = [storage.sql.exec.bind(storage.sql), storage.setAlarm.bind(storage)];
    vi.spyOn(storage.sql, 'exec').mockImplementation((...args) => {
      const cursor = exec(...args);
      rows += cursor.rowsWritten;
      return cursor as never;
    });
    vi.spyOn(storage, 'setAlarm').mockImplementation((...args) => {
      rows++; // billed as one row
      return setAlarm(...args);
    });
  });

  await playToEnd([ani, budi]);
  for (const player of [ani, budi]) await player.until('results', () => player.view.phase === 'results');
  expect(ani.view.match).toEqual(budi.view.match);
  expect(ani.log.filter(({ t }) => t === 'events')).toEqual(budi.log.filter(({ t }) => t === 'events'));
  expect([...ani.log, ...budi.log].filter(({ t }) => t === 'error')).toEqual([]);

  // The highlights are about this match, and come to everyone when it is over.
  let [tally, before] = [newTally(), start];
  for (const message of ani.log) {
    if (message.t === 'snapshot' && message.snapshot.phase !== 'results') expect(message.snapshot.highlights).toBeNull();
    if (message.t !== 'events') continue;
    tally = count(tally, message.events, before);
    before = message.match;
  }
  expect(highlightsOf(tally).busiest).not.toBeNull();
  for (const player of [ani, budi]) expect(player.view.highlights).toEqual(highlightsOf(tally));

  const actions = ani.view.match!.revision;
  console.log(`rows written per action: ${(rows / actions).toFixed(2)} (${rows} rows, ${actions} actions)`);
  expect(rows).toBeGreaterThan(actions);
  expect(rows / actions).toBeLessThanOrEqual(2);

  // Another match in the same room.
  await budi.pace();
  budi.send({ t: 'rematch' });
  await ani.until('lobby', () => ani.view.phase === 'lobby');
  expect(ani.view).toMatchObject({ match: null, host: ani.seat });
  ani.send({ t: 'start' });
  await budi.until('second match', () => budi.view.match?.revision === 0);
  expect((await read(room)).tally).toEqual(newTally());
}, 40_000);

it('never sends the order of the cards, a token of someone else, or a token hash', async () => {
  const { room, ani, budi, turn } = await startMatch();
  await turn.act({ type: 'roll' });
  const { seats, match } = await read(room);
  expect(match!.decks.kabar.length).toBeGreaterThan(9);
  for (const [player, stranger] of [[ani, budi], [budi, ani]] as const) {
    const everything = player.raw.join('\n');
    expect(everything).not.toContain('decks');
    expect(everything).not.toContain(stranger.token);
    for (const { tokenHash } of seats) expect(everything).not.toContain(tokenHash);
  }
  expect(JSON.stringify(seats)).not.toContain(ani.token);
});

it('reconnects in the middle of a turn, and the newest connection wins', async () => {
  const { room, turn, other } = await startMatch();
  turn.socket.close(1000);
  await other.until('gone', () => other.view.seats.some(({ connected }) => !connected));

  const back = await join(room, 'Name is ignored', turn.token);
  expect(back.seat).toBe(turn.seat);
  expect(back.token).toBe(turn.token);
  expect(back.view.match).toEqual(other.view.match);
  await other.until('returned', () => other.view.seats.every(({ connected }) => connected));
  await back.act({ type: 'roll' });

  const second = await join(room, 'Ani', turn.token);
  expect(await back.closed).toBe(CLOSE.replaced);
  await second.until('still connected', () => second.view.seats.every(({ connected }) => connected));
});

it('a bot takes over after 60 seconds and gives the seat back', async () => {
  const { room, turn, other } = await startMatch();
  turn.socket.close(1000);
  await other.until('gone', () => other.view.seats.some(({ connected }) => !connected));
  const away = (await read(room)).timers.find(({ kind }) => kind === 'away')!;
  expect(away.at - other.view.now).toBeGreaterThan(55_000);
  expect(away.at - other.view.now).toBeLessThanOrEqual(61_000);

  const standsIn = () => other.view.seats.find(({ id }) => id === turn.seat)!.standIn;
  for (let i = 0; i < 20 && !standsIn(); i++) {
    await edit(room, ({ timers }) => timers.forEach((timer) => timer.kind === 'clock' && (timer.at += 60_000)));
    await expire(room);
  }
  expect(standsIn()).toBe(true);
  expect(other.view.host).toBe(other.seat);
  const revision = other.view.match!.revision;
  for (let i = 0; i < 5 && other.view.match!.revision === revision; i++) {
    await expire(room); // the bot's own deadline, or the person's when it is their turn
    await other.until('a move', () => other.view.match!.revision > revision);
  }

  const back = await join(room, 'Ani', turn.token);
  expect(back.seat).toBe(turn.seat);
  expect(back.view.seats.every(({ standIn, connected }) => !standIn && connected)).toBe(true);
  expect((await read(room)).timers.some(({ kind }) => kind === 'bot')).toBe(false);
});

it('nothing runs while nobody is connected, and the match goes on when someone returns', async () => {
  const { room, ani, budi } = await startMatch(2);
  ani.socket.close(1000);
  budi.socket.close(1000);
  await vi.waitFor(async () => expect((await read(room)).timers.map(({ kind }) => kind)).toEqual(['idle']));
  const back = await join(room, 'Budi', budi.token);
  expect(back.view.phase).toBe('playing');
  expect(back.view.clock!.at - back.view.now).toBe(45_000);
});

// An alarm can already be on its way while something else is handled first and sets a new, later one.
describe('an alarm that comes when its deadline has moved', () => {
  const again = (room: Stub) => runInDurableObject(room, (_, { storage }) => storage.getAlarm());

  it('does not delete a match that everyone just lost the connection to', async () => {
    const { room, ani, budi } = await startMatch();
    for (const { socket } of [ani, budi]) socket.close(1000);
    await vi.waitFor(async () => expect((await read(room)).timers.map(({ kind }) => kind)).toEqual(['idle']));
    await runDurableObjectAlarm(room);
    expect(await again(room)).toBeGreaterThan(Date.now() + 110 * 60_000); // still closes after two hours
    const back = await join(room, 'Budi', budi.token);
    expect(back.view.match).toEqual(budi.view.match);
  });

  it('does not decide for a player who has just got a new decision', async () => {
    const { room, turn } = await startMatch();
    await turn.act({ type: 'roll' });
    const { revision } = (await read(room)).match!;
    await runDurableObjectAlarm(room);
    expect((await read(room)).match!.revision).toBe(revision);
    expect(await again(room)).toBe((await read(room)).timers.find(({ kind }) => kind === 'clock')!.at);
  });
});

it('restores everything after eviction, with sockets kept or dropped', async () => {
  const { room, turn, other } = await startMatch();
  await turn.act({ type: 'roll' });
  const before = turn.view.match!;
  await evictDurableObject(room);
  const mover = [turn, other].find(({ index }) => waitingFor(before).includes(index))!;
  await mover.act(chooseMove(before, mover.index, 'careful', randomBelow));
  await other.until('news after eviction', () => other.view.match!.revision === before.revision + 1);

  // A code update drops every socket.
  await evictDurableObject(room, { webSockets: 'close' });
  const back = await join(room, 'Ani', turn.token);
  expect(back.view.match).toEqual(other.view.match);
  expect(back.view.seats.filter(({ connected }) => connected).map(({ id }) => id)).toEqual([turn.seat]);
});

it('the host changes when the host leaves, before and during a match', async () => {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  expect(ani.view.host).toBe(ani.seat);
  expect(budi.view.seats.map(({ piece }) => piece)).toEqual(['becak', 'pinisi']); // both asked for the first
  ani.send({ t: 'removeSeat', seat: ani.seat });
  expect(await ani.closed).toBe(CLOSE.removed);
  await budi.until('new host', () => budi.view.host === budi.seat && budi.view.seats.length === 1);

  const match = await startMatch();
  match.ani.send({ t: 'removeSeat', seat: match.ani.seat });
  await match.budi.until('new host', () => match.budi.view.host === match.budi.seat);
  expect(match.budi.view.seats.find(({ id }) => id === match.ani.seat)).toMatchObject({ bot: true });
  // Leaving is final: the old token no longer opens the seat.
  const again = await connect(match.room);
  again.send({ t: 'hello', token: match.ani.token, name: 'Ani', piece: 'becak' });
  expect(await again.closed).toBe(CLOSE.matchStarted);
  // The last person out closes the room.
  match.budi.send({ t: 'removeSeat', seat: match.budi.seat });
  await match.budi.closed;
  const late = await connect(match.room);
  expect(await late.closed).toBe(CLOSE.roomNotFound);
});

it('the host fills seats with bots and removes them; nobody else can', async () => {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  budi.send({ t: 'addBot' });
  expect(await budi.next('error')).toMatchObject({ code: 'notAllowed' });
  ani.send({ t: 'addBot' });
  ani.send({ t: 'addBot' });
  await ani.until('four seats', () => ani.view.seats.length === 4);
  expect(new Set(ani.view.seats.map(({ piece }) => piece)).size).toBe(4);
  expect(new Set(ani.view.seats.map(({ name }) => name)).size).toBe(4);
  ani.send({ t: 'addBot' });
  expect(await ani.next('error')).toMatchObject({ code: 'roomFull' });
  const fifth = await connect(room);
  fifth.send({ t: 'hello', token: null, name: 'Citra', piece: 'ayam' });
  expect(await fifth.closed).toBe(CLOSE.roomFull);

  budi.send({ t: 'removeSeat', seat: ani.seat });
  expect(await budi.next('error')).toMatchObject({ code: 'notAllowed' });
  ani.send({ t: 'removeSeat', seat: ani.view.seats[3]!.id });
  await budi.until('three seats', () => budi.view.seats.length === 3);
  ani.send({ t: 'removeSeat', seat: budi.seat });
  expect(await budi.closed).toBe(CLOSE.removed);
});

it('a bankrupt player stays and watches', async () => {
  const { room, turn, other } = await startMatch(1);
  await edit(room, ({ match }) => {
    match!.players[turn.index]!.cash = 0;
    match!.tiles.forEach((tile) => tile.owner === turn.index && (tile.owner = other.index));
    match!.debts = [{ seat: turn.index, to: null, amount: 100, reason: 'tax' }];
    match!.step = { type: 'debt' };
  });
  await turn.act({ type: 'settleDebt' });
  expect(turn.view.match!.players[turn.index]!.out).toBe(1);
  expect(turn.view.phase).toBe('playing');
  turn.send({ t: 'emote', emote: 'aduh' });
  expect(await other.next('emote')).toEqual({ t: 'emote', seat: turn.seat, emote: 'aduh' });
  turn.send({ t: 'action', id: 'x', revision: turn.view.match!.revision, move: { type: 'roll' } });
  expect((await turn.next('error')).code).toMatch(/illegalMove|stale/);
});

it('plays Klasik when the host chooses it: no land, and 1,500 for everybody', async () => {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  ani.send({ t: 'configure', mode: 'klasik' });
  budi.send({ t: 'setReady', ready: true });
  await ani.until('ready', () => ani.view.mode === 'klasik' && ani.view.seats[1]!.ready);
  ani.send({ t: 'start' });
  await budi.until('playing', () => budi.view.phase === 'playing');
  expect(budi.view.match).toMatchObject({ mode: 'klasik', cap: 60, players: [{ cash: 1500 }, { cash: 1500 }] });
  expect(budi.view.match!.tiles.every(({ owner }) => owner === null)).toBe(true);
});

it('AC-3.9 refuses every step that does not fit the phase', async () => {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  const refused = async (...messages: Parameters<Player['send']>[0][]) => {
    for (const message of messages) {
      await ani.pace();
      ani.send(message);
      expect((await ani.next('error')).code, JSON.stringify(message)).toBe('notAllowed');
    }
  };
  const roll = { t: 'action', id: 'r', revision: 0, move: { type: 'roll' } } as const;
  const lobbyOnly = [{ t: 'configure', mode: 'cepat' }, { t: 'addBot' }, { t: 'setReady', ready: true }, { t: 'start' }] as const;

  await refused({ t: 'pause' }, { t: 'resume' }, { t: 'rematch' }, roll, { t: 'start' }); // Budi is not ready
  budi.send({ t: 'setReady', ready: true });
  ani.send({ t: 'configure', mode: 'cepat' });
  await ani.until('ready', () => ani.view.mode === 'cepat' && ani.view.seats[1]!.ready);
  ani.send({ t: 'start' });
  await ani.until('playing', () => ani.view.phase === 'playing');
  await refused(...lobbyOnly, { t: 'resume' }, { t: 'rematch' }, { t: 'setProfile', name: 'Cici', piece: 'ayam' });
  ani.send({ t: 'pause' });
  await ani.until('paused', () => ani.view.phase === 'paused');
  await refused(...lobbyOnly, { t: 'pause' }, { t: 'rematch' }, roll);
  await edit(room, (state) => void (state.phase = 'results'));
  await refused(...lobbyOnly, { t: 'pause' }, { t: 'resume' }, roll);
}, 20_000);
