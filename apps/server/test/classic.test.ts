// What Klasik asks of the room since 1.0.9: the list of payments, matches without a last round, the larger board, and what a lost connection may not break.
import { chooseMove, earned, housesLeft, playOut, record, routeOf, RULES, tileIndex, waitingFor } from '@juragan/engine';
import type { GameEvent, MatchState, PublicState, Tally } from '@juragan/engine';
import { randomBelow } from '@juragan/protocol';
import { expect, it } from 'vitest';
import { edit, expire, join, newRoom, read, startMatch } from './client.ts';
import type { Player } from './client.ts';
import from108 from './klasik-1.0.8.json';
import from109 from './klasik-1.0.9.json';

const TILES = { jakarta: 35 };

/** Plays for whoever has to move, and lets everybody hear about it. */
async function step(players: Player[]): Promise<void> {
  const match = players[0]!.view.match!;
  const player = players.find(({ index }) => waitingFor(match).includes(index))!;
  await player.act(chooseMove(match, player.index, 'careful', randomBelow));
  for (const other of players) await other.until('the news', () => other.view.match!.revision > match.revision);
}

/** What somebody has collected who was there from the start. */
const collected = ({ log }: Player, start: PublicState): GameEvent[] =>
  log.reduce<GameEvent[]>((list, message) => (message.t === 'events' ? record(list, message.events, start) : list), []);

async function startKlasik() {
  const room = await newRoom();
  const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
  ani.send({ t: 'configure', mode: 'klasik' });
  budi.send({ t: 'setReady', ready: true });
  await ani.until('ready', () => ani.view.mode === 'klasik' && ani.view.seats[1]!.ready);
  ani.send({ t: 'start' });
  for (const player of [ani, budi]) await player.until('playing', () => player.view.phase === 'playing');
  return { room, ani, budi };
}

it('whoever comes back gets every payment of the match, and a new match begins with none', async () => {
  const { room, ani, budi } = await startMatch();
  const start = ani.view.match!;
  expect(ani.view.payments).toEqual([]);
  for (let i = 0; i < 60; i++) await step([ani, budi]);

  const back = await join(room, 'Budi', budi.token);
  expect(back.view.payments).toEqual(collected(ani, start));
  expect(back.view.payments.length).toBeGreaterThan(5);
  const cash = start.players.map((player, seat) => back.view.payments.reduce((sum, event) => sum + earned(event, seat), player.cash));
  expect(cash).toEqual(back.view.match!.players.map((player) => player.cash));

  // They stay for the results, and go with the match.
  await edit(room, (stored) => {
    const loser = (stored.match!.turn + 1) % 2;
    Object.assign(stored.match!, { step: { type: 'debt' }, debts: [{ seat: loser, to: null, amount: 100_000, reason: 'tax' }] });
    stored.match!.tiles.forEach((tile) => Object.assign(tile, { level: 0, mortgaged: tile.owner !== null }));
  });
  const loser = [ani, back].find(({ index }) => index !== ani.view.match!.turn)!;
  await loser.act({ type: 'settleDebt' });
  await ani.until('results', () => ani.view.phase === 'results');
  expect(ani.view.payments.at(-1)!.type).toBe('bankrupt');
  await ani.pace();
  ani.send({ t: 'rematch' });
  await ani.until('lobby', () => ani.view.phase === 'lobby');
  expect(ani.view.payments).toEqual([]);
  expect((await read(room)).payments).toEqual([]);
}, 20_000);

it('in Klasik everybody rolls for who starts, on the server, and there is no last round', async () => {
  const { room, ani, budi } = await startKlasik();
  const { match } = ani.view;
  expect(match).toMatchObject({ mode: 'klasik', cap: null, round: 1, turn: 0 });
  expect(budi.view.match).toEqual(match);
  const last = match!.opening!.at(-1)!;
  const best = last.reduce((a, b) => (b.dice[0] + b.dice[1] > a.dice[0] + a.dice[1] ? b : a));
  expect(best.seat).toBe(0);
  // Whoever loads the page again before the first move still gets to see it.
  const back = await join(room, 'Budi', budi.token);
  expect(back.view.match!.opening).toEqual(match!.opening);
  await [ani, back].find(({ index }) => index === 0)!.act({ type: 'roll' });
  expect((await read(room)).match).not.toHaveProperty('opening');
});

// Scenario 016
it('an auction goes on where it was for somebody who loads the page again', async () => {
  const { room, turn, other } = await startMatch();
  await edit(room, ({ match }) => {
    match!.step = { type: 'buy', tile: 1 };
    match!.tiles[1]!.owner = null;
    match!.players[turn.index]!.position = 1;
  });
  await turn.act({ type: 'decline' });
  await other.until('auction', () => other.view.match!.step.type === 'auction');
  await other.act({ type: 'bid', amount: 40 });
  await turn.until('the bid', () => turn.view.match!.step.type === 'auction' && turn.view.match!.step.bidder === other.index);
  const { match, clock } = turn.view;

  other.socket.close(1000); // what a reload does
  await turn.until('gone', () => turn.view.seats.some(({ connected }) => !connected));
  const back = await join(room, 'Budi', other.token);
  expect(back.view.match).toEqual(match);
  expect(back.view.match!.step).toMatchObject({ type: 'auction', tile: 1, bid: 40, bidder: other.index });
  expect(back.view.clock).toEqual(clock);

  // The bid counts as it did before, and one can go on bidding.
  await turn.act({ type: 'bid', amount: 50 });
  await back.until('outbid', () => back.view.match!.step.type === 'auction' && back.view.match!.step.bid === 50);
  const { cash } = back.view.match!.players[back.index]!;
  await back.act({ type: 'bid', amount: 60 });
  await turn.until('the answer', () => turn.view.match!.revision === back.view.match!.revision);
  await turn.act({ type: 'pass' });
  await back.until('sold', () => back.view.match!.tiles[1]!.owner === back.index);
  expect(back.view.match!.players[back.index]!.cash).toBe(cash - 60);
});

// Scenario 017
it.each(['before the room heard of it', 'before the answer'])('a payment is made once when the connection is lost %s', async (when) => {
  const { room, turn, other } = await startMatch();
  await edit(room, ({ match }) => {
    const { players, tiles } = match!;
    tiles.forEach((tile) => (tile.owner = null));
    Object.assign(tiles[TILES.jakarta]!, { owner: turn.index });
    players[turn.index]!.cash = 30;
    players[other.index]!.cash = 100;
    Object.assign(match!, { step: { type: 'debt' }, debts: [{ seat: turn.index, to: other.index, amount: 130, reason: 'rent' }] });
  });
  const { revision } = (await read(room)).match!;
  const message = { t: 'action', id: 'the-same', revision, move: { type: 'mortgage', tile: TILES.jakarta } } as const;
  if (when === 'before the answer') {
    turn.send(message);
    await other.until('paid', () => other.view.match!.revision > revision);
  }
  turn.socket.close(1000);
  await other.until('gone', () => other.view.seats.some(({ connected }) => !connected));

  const back = await join(room, 'Ani', turn.token);
  back.send(message); // the page cannot know whether it arrived
  await back.pace();
  back.send({ t: 'emote', emote: 'halo' });
  await back.next('emote'); // so the message before it has been handled
  const { match, payments } = await read(room);
  const { players, debts } = match!;
  expect(match!.revision).toBe(revision + 1);
  expect(debts).toEqual([]);
  expect(players[turn.index]!.cash).toBe(30 + 200 - 130);
  expect(players[other.index]!.cash).toBe(100 + 130);
  expect(payments.filter(({ type }) => type === 'paid')).toHaveLength(1);
});

it('a debt waits for whoever lost the connection, and is paid by the server when they do not come back in time', async () => {
  const { room, turn, other } = await startMatch();
  await edit(room, ({ match }) => {
    match!.tiles.forEach((tile) => (tile.owner = null));
    match!.tiles[TILES.jakarta]!.owner = turn.index;
    match!.players[turn.index]!.cash = 30;
    Object.assign(match!, { step: { type: 'debt' }, debts: [{ seat: turn.index, to: other.index, amount: 130, reason: 'rent' }] });
  });
  turn.socket.close(1000);
  await other.until('gone', () => other.view.seats.some(({ connected }) => !connected));
  expect((await read(room)).match!.debts).toHaveLength(1);
  const { cash } = (await read(room)).match!.players[other.index]!;
  for (let i = 0; i < 6 && (await read(room)).match!.debts.length > 0; i++) await expire(room);
  const { match } = await read(room);
  expect(match!.debts).toEqual([]);
  expect(match!.players[other.index]!.cash).toBe(cash + 130);
  expect(match!.players[turn.index]!.cash).toBe(30 + 200 - 130);
});

// A page of 1.0.9 asks for `cap` in every match, and says that it has to be loaded again when it is missing. It does not know the new tiles.
it('a match on the larger board is told in a way that older pages refuse, from the start to the end', async () => {
  const { ani, budi } = await startKlasik();
  const { match } = ani.view;
  expect(match!.tiles).toHaveLength(41);
  for (let i = 0; i < 4; i++) await step([ani, budi]);
  const told = ani.raw.filter((raw) => raw.includes('"tiles":[{')).map((raw) => JSON.parse(raw) as { match?: object; snapshot?: { match: object } });
  expect(told.length).toBeGreaterThan(4);
  for (const { match: one, snapshot } of told) expect(one ?? snapshot!.match).not.toHaveProperty('cap');
  // The three other modes go on without a word.
  const { turn } = await startMatch();
  expect(turn.raw.filter((raw) => raw.includes('"cap":')).length).toBeGreaterThan(0);
});

it('asks for the answer at the income tax, and takes a tenth when the time is up', async () => {
  const { room, ani, budi } = await startKlasik();
  const tile = tileIndex('pajak-penghasilan');
  const arrive = () => edit(room, ({ match }) => {
    match!.players[match!.turn]!.position = tile;
    match!.players[match!.turn]!.cash = 1500;
    match!.step = { type: 'tax', tile };
  });
  await arrive();
  const { turn } = ani.view.match!;
  const payer = [ani, budi].find(({ index }) => index === turn)!;
  await payer.act({ type: 'taxFixed' });
  expect((await read(room)).match!.players[turn]!.cash).toBe(1300);
  expect((await read(room)).payments.at(-1)).toEqual({ type: 'paid', seat: turn, to: null, amount: 200, reason: 'tax' });
  await arrive();
  await expire(room);
  expect((await read(room)).match!.players[turn]!.cash).toBe(1350);
});

// Made by the engines of those versions. 1.0.8: more buildings than there are houses now, 60 rounds, and nothing of what 1.0.9 has added.
// 1.0.9: houses, hotels and no last round, on the board of 36 tiles.
it.each([['1.0.8', from108, 60], ['1.0.9', from109, null]] as const)('a match of Klasik that began with %s is played to its end', async (version, old, cap) => {
  const room = await newRoom();
  const ani = await join(room, 'Ani');
  for (let i = 0; i < 2; i++) ani.send({ t: 'addBot' });
  ani.send({ t: 'configure', mode: 'klasik' });
  await ani.until('ready', () => ani.view.seats.length === 3 && ani.view.mode === 'klasik');
  ani.send({ t: 'start' });
  await ani.until('playing', () => ani.view.phase === 'playing');
  const { match, tally } = old as unknown as { match: MatchState; tally: Tally };
  expect(housesLeft(match) < 0).toBe(version === '1.0.8');
  expect(routeOf(match)).toHaveLength(36);
  await edit(room, (stored) => {
    Object.assign(stored, { match: structuredClone(match), tally });
    delete (stored as Partial<typeof stored>).payments;
  });

  const back = await join(room, 'Ani', ani.token);
  expect(back.view.match).toMatchObject({ round: match.round, cap });
  expect(JSON.parse(back.raw[0]!).snapshot.match).toHaveProperty('cap', cap); // so that an older page goes on as well
  for (let i = 0; i < 25 && back.view.phase === 'playing'; i++) {
    const { revision } = back.view.match!;
    if (waitingFor(back.view.match!).includes(back.index)) await back.act(chooseMove(back.view.match!, back.index, 'careful', randomBelow));
    else await expire(room);
    await back.until('a move', () => back.view.match!.revision > revision);
  }
  expect(back.view.match!.revision).toBeGreaterThan(match.revision + 10);
  expect((await read(room)).payments.length).toBeGreaterThan(1);
  // The rest with the engine alone, many times over.
  for (let i = 0; i < 40; i++) {
    const end = playOut(structuredClone(match), ['careful', 'bold', 'sharp'], randomBelow, ({ players }) => expect(Math.min(...players.map(({ cash }) => cash))).toBeGreaterThanOrEqual(0));
    expect(end.step.type).toBe('over');
    expect(end.round).toBeLessThanOrEqual(cap ?? RULES.endlessRounds);
    expect(end.tiles).toHaveLength(36);
  }
}, 30_000);

it('the results come even when the bots would never finish', async () => {
  const room = await newRoom();
  const ani = await join(room, 'Ani');
  for (let i = 0; i < 2; i++) ani.send({ t: 'addBot' });
  ani.send({ t: 'configure', mode: 'klasik' });
  await ani.until('ready', () => ani.view.seats.length === 3 && ani.view.mode === 'klasik');
  ani.send({ t: 'start' });
  await ani.until('playing', () => ani.view.phase === 'playing');
  await edit(room, ({ match }) => {
    // Two bots with more money than either can lose, shortly before the end.
    match!.players.forEach((player, seat) => Object.assign(player, seat === ani.index ? { cash: 0, out: 1 } : { cash: 900_000 }));
    Object.assign(match!, { round: RULES.endlessRounds - 60, turn: (ani.index + 1) % 3 });
  });
  await ani.pace();
  ani.send({ t: 'finish' });
  await ani.until('results', () => ani.view.phase === 'results');
  expect(ani.view.match).toMatchObject({ round: RULES.endlessRounds, step: { type: 'over', reason: 'roundCap' } });
}, 20_000);
