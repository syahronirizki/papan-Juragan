import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { chooseMove, count, highlightsOf, newTally, publicView, reduce, waitingFor } from '@juragan/engine';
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

it('the host can ask for a strong bot, which stays one in the match and after a rematch', async () => {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  const kinds = () => ani.view.seats.map(({ sharp }) => sharp);
  budi.send({ t: 'addBot', sharp: true });
  expect(await budi.next('error')).toMatchObject({ code: 'notAllowed' });
  ani.send({ t: 'addBot', sharp: true });
  ani.send({ t: 'addBot' });
  await budi.until('four seats', () => budi.view.seats.length === 4);
  expect(budi.view.seats.map(({ bot, sharp }) => [bot, sharp])).toEqual([[false, false], [false, false], [true, true], [true, false]]);
  budi.send({ t: 'setReady', ready: true });
  await ani.until('ready', () => ani.view.seats[1]!.ready);
  ani.send({ t: 'start' });
  await ani.until('playing', () => ani.view.phase === 'playing');
  expect((await read(room)).seats.map(({ style }) => style === 'sharp')).toEqual([false, false, true, false]);
  expect(kinds()).toEqual([false, false, true, false]);
  await edit(room, (state) => void (state.phase = 'results'));
  ani.send({ t: 'rematch' });
  await ani.until('lobby', () => ani.view.phase === 'lobby');
  expect(kinds()).toEqual([false, false, true, false]);
});

it('a bankrupt player stays and watches', async () => {
  const { room, turn, other } = await startMatch(1);
  await edit(room, ({ match }) => {
    match!.players[turn.index]!.cash = 0;
    match!.tiles.forEach((tile) => tile.owner === turn.index && (tile.owner = other.index));
    match!.debts = [{ seat: turn.index, to: null, amount: 1000, reason: 'tax' }];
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

describe('an auction, where several people press at the same time', () => {
  const A = 1;
  const B = 3;
  /** Both may bid for one tile, and `sale` comes under the hammer after it. */
  async function auction(...sale: number[]) {
    const match = await startMatch();
    const { room, turn, other } = match;
    await edit(room, ({ match }) => void Object.assign(match!, { step: { type: 'buy', tile: A }, players: match!.players.map((player, seat) => (seat === turn.index ? { ...player, position: A } : player)), ...(sale.length > 0 && { sale }) }));
    await turn.act({ type: 'decline' });
    await other.until('the auction', () => other.view.match!.step.type === 'auction');
    return { ...match, opened: turn.view.match!.revision };
  }
  const late = (player: Player, move: Parameters<Player['act']>[0], revision: number) => player.send({ t: 'action', id: `late-${Math.random()}`, revision, move });
  const errors = ({ log }: Player) => log.flatMap((message) => (message.t === 'error' ? [message.code] : []));

  it('counts a withdrawal although somebody else was quicker', async () => {
    const { turn, other, opened } = await auction();
    await turn.act({ type: 'bid', amount: 10 });
    await turn.pace();
    late(other, { type: 'pass' }, opened);
    await other.until('the end of the auction', () => other.view.match!.tiles[A]!.owner === turn.index);
    expect(errors(other)).toEqual([]);
  });

  it('counts a bid that is still high enough, and tells whoever is too low that somebody was first', async () => {
    const { room, turn, other, opened } = await auction();
    await turn.act({ type: 'bid', amount: 20 });
    const before = (await read(room)).match;
    const snapshot = other.next('snapshot');
    late(other, { type: 'bid', amount: 20 }, opened);
    expect((await snapshot).snapshot.match).toEqual(turn.view.match);
    expect(errors(other)).toEqual(['stale']);
    expect((await read(room)).match).toEqual(before);
    late(other, { type: 'bid', amount: 50 }, opened);
    await turn.until('the higher bid', () => turn.view.match!.revision > before!.revision);
    expect(turn.view.match!.step).toMatchObject({ type: 'auction', bid: 50, bidder: other.index });
    expect(errors(other)).toEqual(['stale']);
  });

  it('does not count in the next auction what was meant for the one before', async () => {
    const { room, turn, other, opened } = await auction(B);
    await turn.act({ type: 'pass' });
    await other.act({ type: 'pass' });
    await turn.until('the next auction', () => turn.view.match!.step.type === 'auction' && turn.view.match!.revision === opened + 2);
    expect(turn.view.match!.step).toMatchObject({ type: 'auction', tile: B, bidder: null });
    const before = (await read(room)).match;
    for (const move of [{ type: 'pass' }, { type: 'bid', amount: 100 }] as const) {
      const refused = turn.next('error');
      late(turn, move, opened + 1);
      expect((await refused).code).toBe('stale');
    }
    expect((await read(room)).match).toEqual(before);
    // Nor anything from the future, or any other kind of move.
    for (const [move, revision] of [[{ type: 'pass' }, opened + 3], [{ type: 'roll' }, opened + 1]] as const) {
      const refused = turn.next('error');
      late(turn, move, revision);
      expect((await refused).code).toBe('stale');
    }
    expect((await read(room)).match).toEqual(before);
  });
});

describe('another match', () => {
  it('whoever asks for it is ready, also when two ask at the same moment', async () => {
    const { room, ani, budi, turn } = await startMatch(1);
    await edit(room, (state) => void (state.phase = 'results'));
    expect(turn.view.phase).toBe('playing');
    ani.send({ t: 'rematch' });
    budi.send({ t: 'rematch' });
    for (const player of [ani, budi]) await player.until('ready', () => player.view.phase === 'lobby' && player.view.seats.length === 3 && player.view.seats.every(({ ready }) => ready));
    expect([...ani.log, ...budi.log].filter(({ t }) => t === 'error')).toEqual([]);
    ani.send({ t: 'start' });
    await budi.until('another match', () => budi.view.phase === 'playing');
  });
});

describe('giving up', () => {
  /** A bot may be the first to roll. */
  const yourTurn = (room: Stub, { index }: Player) => edit(room, ({ match }) => void Object.assign(match!, { turn: index, step: { type: 'roll' } }));

  it('ends a match of two at once, and both play the rematch in the same room', async () => {
    const { room, ani, turn, other } = await startMatch();
    await turn.act({ type: 'giveUp' });
    for (const player of [turn, other]) {
      await player.until('results', () => player.view.phase === 'results');
      expect(player.view.match!.step).toMatchObject({ type: 'over', reason: 'lastStanding' });
      expect(player.view.match!.players[turn.index]).toMatchObject({ out: 1, gaveUp: true });
      expect(player.view.match!.players[other.index]!.gaveUp).toBeUndefined();
    }
    turn.send({ t: 'rematch' });
    await turn.until('lobby', () => turn.view.phase === 'lobby');
    expect((await read(room)).seats.map(({ id, bot }) => [id, bot]).sort()).toEqual([[turn.seat, false], [other.seat, false]].sort());
    other.send({ t: 'setReady', ready: true });
    await ani.until('both ready', () => ani.view.seats.every(({ ready }) => ready));
    ani.send({ t: 'start' });
    await turn.until('another match', () => turn.view.phase === 'playing');
    expect(turn.view.match!.players.every(({ out, gaveUp }) => out === null && gaveUp === undefined)).toBe(true);
  });

  it('with others in the match one stays and watches, and comes back to it after a reload', async () => {
    const { room, turn, other } = await startMatch(1);
    await yourTurn(room, turn);
    const told = other.next('events');
    await turn.act({ type: 'giveUp' });
    expect((await told).events[0]).toMatchObject({ type: 'bankrupt', seat: turn.index, to: null, gaveUp: true });
    expect(turn.view.phase).toBe('playing');
    turn.send({ t: 'emote', emote: 'aduh' });
    expect(await other.next('emote')).toMatchObject({ seat: turn.seat });
    turn.socket.close(1000);
    const back = await join(room, 'Ani', turn.token);
    expect(back.seat).toBe(turn.seat);
    expect(back.view.match!.players[turn.index]).toMatchObject({ out: 1, gaveUp: true });
    expect(back.view.payments).toContainEqual(expect.objectContaining({ type: 'bankrupt', seat: turn.index, gaveUp: true }));
  });

  it('against bots the host can go straight to the results afterwards', async () => {
    const room = await newRoom();
    const ani = await join(room, 'Ani');
    for (let i = 0; i < 2; i++) ani.send({ t: 'addBot' });
    await ani.until('three seats', () => ani.view.seats.length === 3);
    ani.send({ t: 'start' });
    await ani.until('playing', () => ani.view.phase === 'playing');
    await yourTurn(room, ani);
    await ani.act({ type: 'giveUp' });
    ani.send({ t: 'finish' });
    await ani.until('results', () => ani.view.phase === 'results');
    expect(ani.view.match!.step).toMatchObject({ type: 'over', ranking: { 2: { seat: ani.index } } });
  });

  it('waits until a pause is over', async () => {
    const { ani, turn } = await startMatch();
    ani.send({ t: 'pause' });
    await turn.until('paused', () => turn.view.phase === 'paused');
    const giveUp = { t: 'action', id: 'a', revision: 0, move: { type: 'giveUp' } } as const;
    turn.send(giveUp);
    expect(await turn.next('error')).toEqual({ t: 'error', code: 'notAllowed', id: 'a' });
    ani.send({ t: 'resume' });
    await turn.until('playing', () => turn.view.phase === 'playing');
    await turn.act({ type: 'giveUp' });
    await turn.until('results', () => turn.view.phase === 'results');
  });
});

describe('once only bots are left', () => {
  /** Makes this player bankrupt, the way it happens in a match. */
  async function ruin(room: Stub, player: Player, heir: number): Promise<void> {
    await edit(room, ({ match }) => {
      match!.turn = player.index;
      match!.players[player.index]!.cash = 0;
      match!.tiles.forEach((tile) => tile.owner === player.index && (tile.owner = heir));
      match!.debts = [{ seat: player.index, to: null, amount: 1000, reason: 'tax' }];
      match!.step = { type: 'debt' };
    });
    await player.act({ type: 'settleDebt' });
    expect(player.view.match!.players[player.index]!.out).not.toBeNull();
  }
  /** One person who has lost everything, and three bots that go on. */
  async function watching() {
    const room = await newRoom();
    const ani = await join(room, 'Ani');
    for (let i = 0; i < 3; i++) ani.send({ t: 'addBot' });
    await ani.until('four seats', () => ani.view.seats.length === 4);
    ani.send({ t: 'start' });
    await ani.until('playing', () => ani.view.phase === 'playing');
    await ruin(room, ani, (ani.index + 1) % 4);
    return { room, ani };
  }
  const refused = async (player: Player, why: string) => {
    await player.pace();
    player.send({ t: 'finish' });
    expect((await player.next('error')).code, why).toBe('notAllowed');
  };

  it('the host goes straight to the results, and hears nothing but the end', async () => {
    const { ani } = await watching();
    const from = ani.log.length;
    const { revision } = ani.view.match!;
    ani.send({ t: 'finish' });
    await ani.until('results', () => ani.view.phase === 'results');
    expect(ani.view.match!.revision).toBeGreaterThan(revision + 10);
    expect(ani.view.match!.step.type).toBe('over');
    expect(ani.view.highlights!.busiest).not.toBeNull();
    // A bot may have moved between the bankruptcy and the button, but nothing is told of what comes after.
    const told = ani.log.slice(from).filter(({ t }) => t !== 'clock');
    expect(told.filter(({ t }) => t === 'events').length).toBeLessThan(2);
    expect(told.at(-1)!.t).toBe('snapshot');
    await refused(ani, 'it is over');
    ani.send({ t: 'rematch' });
    await ani.until('lobby', () => ani.view.phase === 'lobby');
    ani.send({ t: 'start' });
    await ani.until('another match', () => ani.view.phase === 'playing');
    await refused(ani, 'a new match has begun');
  });

  it('it ends as if it had been played, with the same dice', async () => {
    const { room, ani } = await watching();
    ani.socket.close(1000);
    await vi.waitFor(async () => expect((await read(room)).timers.map(({ kind }) => kind)).toEqual(['idle']));
    const { match, seats, tally } = await read(room);

    /** The same random numbers again from the start. */
    const repeat = () => {
      let a = 7;
      vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
        (array as unknown as Uint32Array)[0] = a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
        return array;
      });
    };
    repeat();
    let [state, counted] = [match!, tally];
    while (state.step.type !== 'over') {
      const bots = waitingFor(state);
      const seat = bots[randomBelow(bots.length)]!;
      const { style } = seats.find(({ id }) => id === state.players[seat]!.id)!;
      const result = reduce(state, { ...chooseMove(publicView(state), seat, style, randomBelow), seat }, randomBelow);
      if (!result.ok) throw new Error('a bot tried something illegal');
      counted = count(counted, result.events, state);
      state = result.state;
    }
    vi.restoreAllMocks();

    const back = await join(room, 'Ani', ani.token);
    await edit(room, (stored) => Object.assign(stored, { match, tally })); // whatever a bot did since then
    repeat();
    back.send({ t: 'finish' });
    await back.until('results', () => back.view.phase === 'results');
    vi.restoreAllMocks();
    expect(back.view.match).toEqual(publicView(state));
    expect(back.view.highlights).toEqual(highlightsOf(counted));
  });

  it('works it out in pieces, and goes on with them when the connection was lost', async () => {
    const { room, ani } = await watching();
    ani.socket.close(1000);
    await vi.waitFor(async () => expect((await read(room)).timers.map(({ kind }) => kind)).toEqual(['idle']));
    await edit(room, (state) => void (state.finishing = true)); // the button was pressed just before
    const sizes: number[] = [];
    let last = (await read(room)).match!.revision;
    await runInDurableObject(room, (_, { storage }) => {
      const exec = storage.sql.exec.bind(storage.sql);
      vi.spyOn(storage.sql, 'exec').mockImplementation((...args) => {
        if (args[0].startsWith('INSERT')) {
          const { revision } = (JSON.parse(args[1] as string) as { match: { revision: number } }).match;
          sizes.push(revision - last);
          last = revision;
        }
        return exec(...args);
      });
    });
    const back = await join(room, 'Ani', ani.token);
    await back.until('results', () => back.view.phase === 'results');
    expect(Math.max(...sizes)).toBeLessThanOrEqual(40);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBeGreaterThan(10);
  });

  it('nobody can while a person is still in the game, also one who has lost the connection', async () => {
    const { room, ani, budi } = await startMatch(2);
    await refused(ani, 'both are in the game');
    await ruin(room, ani, budi.index);
    expect(ani.view.host).toBe(ani.seat);
    await refused(ani, 'Budi is in the game');
    await refused(budi, 'Budi is not the host');
    budi.socket.close(1000);
    await edit(room, ({ seats }) => void (seats.find(({ id }) => id === budi.seat)!.standIn = true));
    await refused(ani, 'Budi may come back');
    const back = await join(room, 'Budi', budi.token);
    await ruin(room, back, [0, 1, 2, 3].find((index) => index !== ani.index && index !== back.index)!);
    await refused(back, 'only the host decides');
    ani.send({ t: 'finish' });
    for (const player of [ani, back]) await player.until('results', () => player.view.phase === 'results');
    expect(back.view.match).toEqual(ani.view.match);
  });
});

it('plays Klasik when the host chooses it: no land, and 1,500 for everybody', async () => {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  ani.send({ t: 'configure', mode: 'klasik' });
  budi.send({ t: 'setReady', ready: true });
  await ani.until('ready', () => ani.view.mode === 'klasik' && ani.view.seats[1]!.ready);
  ani.send({ t: 'start' });
  await budi.until('playing', () => budi.view.phase === 'playing');
  expect(budi.view.match).toMatchObject({ mode: 'klasik', cap: null, players: [{ cash: 1500 }, { cash: 1500 }] });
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

  await refused({ t: 'pause' }, { t: 'resume' }, { t: 'finish' }, roll, { t: 'start' }); // Budi is not ready
  budi.send({ t: 'setReady', ready: true });
  ani.send({ t: 'configure', mode: 'cepat' });
  await ani.until('ready', () => ani.view.mode === 'cepat' && ani.view.seats[1]!.ready);
  ani.send({ t: 'start' });
  await ani.until('playing', () => ani.view.phase === 'playing');
  await refused(...lobbyOnly, { t: 'resume' }, { t: 'rematch' }, { t: 'finish' }, { t: 'setProfile', name: 'Cici', piece: 'ayam' });
  ani.send({ t: 'pause' });
  await ani.until('paused', () => ani.view.phase === 'paused');
  await refused(...lobbyOnly, { t: 'pause' }, { t: 'rematch' }, { t: 'finish' }, roll);
  await edit(room, (state) => void (state.phase = 'results'));
  await refused(...lobbyOnly, { t: 'pause' }, { t: 'resume' }, { t: 'finish' }, roll);
}, 20_000);
