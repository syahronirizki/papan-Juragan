import { tileIndex, waitingFor } from '@juragan/engine';
import { CLOSE } from '@juragan/protocol';
import { describe, expect, it } from 'vitest';
import { edit, expire, join, newRoom, read, startMatch } from './client.ts';
import type { Player } from './client.ts';

const secondsLeft = ({ view }: Player) => (view.clock!.at - view.now) / 1000;

describe('deadlines', () => {
  it('turn: 45 seconds, then the safe move', async () => {
    const { room, turn, other } = await startMatch();
    expect(turn.view.clock!.kind).toBe('turn');
    expect(secondsLeft(turn)).toBe(45);
    const news = other.next('events');
    await expire(room);
    expect((await news).events[0]).toMatchObject({ type: 'diceRolled', seat: turn.index });
  });

  it('turn: managing property does not add time', async () => {
    const { room, turn } = await startMatch();
    const tile = turn.view.match!.tiles.findIndex(({ owner }) => owner === turn.index);
    const { at } = turn.view.clock!;
    await turn.act({ type: 'mortgage', tile });
    expect(turn.view.clock!.at).toBe(at);
    expect((await read(room)).timers.find(({ kind }) => kind === 'clock')!.at).toBe(at);
  });

  it('auction: 15 seconds, 8 after each bid, then the highest bidder gets the tile', async () => {
    const { room, turn, other } = await startMatch();
    const tile = tileIndex('jakarta');
    await edit(room, ({ match }) => {
      match!.players[turn.index]!.position = tile;
      match!.step = { type: 'buy', tile };
    });
    await turn.act({ type: 'decline' });
    expect([turn.view.clock!.kind, secondsLeft(turn)]).toEqual(['auction', 15]);
    await other.until('auction', () => other.view.match!.step.type === 'auction');
    await other.act({ type: 'bid', amount: 40 });
    expect(secondsLeft(other)).toBe(8);
    await expire(room);
    await other.until('sold', () => other.view.match!.tiles[tile]!.owner === other.index);
    expect(other.view.clock!.kind).toBe('turn');
  });

  it('trade: 30 seconds, then it counts as refused', async () => {
    const { room, turn, other } = await startMatch();
    const tile = turn.view.match!.tiles.findIndex(({ owner }) => owner === turn.index);
    await turn.act({
      type: 'offerTrade',
      to: other.index,
      give: { cash: 0, tiles: [tile], passes: 0 },
      get: { cash: 10, tiles: [], passes: 0 },
    });
    expect([turn.view.clock!.kind, secondsLeft(turn)]).toEqual(['trade', 30]);
    const news = turn.next('events');
    await expire(room);
    expect((await news).events[0]).toMatchObject({ type: 'tradeRejected' });
  });

  it('debt: 60 seconds for each debtor, then the server sells', async () => {
    const { room, turn, other } = await startMatch();
    await edit(room, ({ match }) => {
      for (const player of match!.players) player.cash = 0;
      match!.debts = [
        { seat: turn.index, to: null, amount: 20, reason: 'card' },
        { seat: other.index, to: turn.index, amount: 20, reason: 'card' },
      ];
      match!.step = { type: 'debt' };
    });
    await turn.act({ type: 'settleDebt' });
    expect([turn.view.clock!.kind, secondsLeft(turn)]).toEqual(['debt', 60]);
    expect(waitingFor(turn.view.match!)).toEqual([other.index]);
    await other.until('second debt', () => other.view.match!.debts.length === 1);
    const news = other.next('events');
    await expire(room);
    expect((await news).events.map(({ type }) => type)).toEqual(['mortgaged', 'paid']);
  });

  it('debt: when the time runs out the server borrows what sales do not bring in', async () => {
    const { room, turn } = await startMatch(1);
    await edit(room, ({ match }) => {
      match!.players[turn.index]!.cash = 0;
      match!.tiles.forEach((tile) => tile.owner === turn.index && (tile.owner = null));
      match!.debts = [{ seat: turn.index, to: null, amount: 250, reason: 'tax' }];
      match!.step = { type: 'debt' };
    });
    const news = turn.next('events');
    await expire(room);
    expect((await news).events).toEqual([
      { type: 'received', seat: turn.index, amount: 250, loan: 300 },
      { type: 'paid', seat: turn.index, to: null, amount: 250, reason: 'tax' },
    ]);
    await turn.until('saved', () => turn.view.match!.players[turn.index]!.loan === 300);
    expect(turn.view.match!.players[turn.index]!.out).toBeNull();
  });

  it('turn: paying back a loan gives no more time', async () => {
    const { room, turn } = await startMatch();
    await edit(room, ({ match, timers }) => {
      match!.players[turn.index]!.loan = 300;
      timers.forEach((timer) => timer.kind === 'clock' && (timer.at -= 20_000));
    });
    const { at } = (await read(room)).timers.find(({ kind }) => kind === 'clock')!;
    await turn.act({ type: 'repay' });
    expect(turn.view.match!.players[turn.index]!.loan).toBeUndefined();
    expect((await read(room)).timers.find(({ kind }) => kind === 'clock')!.at).toBe(at);
  });

  it('bots think for 0.8 to 1.6 seconds', async () => {
    const room = await newRoom();
    const ani = await join(room, 'Ani');
    ani.send({ t: 'addBot' });
    await ani.until('bot', () => ani.view.seats.length === 2);
    ani.send({ t: 'start' });
    await ani.until('start', () => ani.view.phase === 'playing');
    if (ani.view.match!.turn === ani.index) {
      await edit(room, ({ match }) => void (match!.step = { type: 'end' }));
      await ani.act({ type: 'endTurn' });
    }
    const { at } = (await read(room)).timers.find(({ kind }) => kind === 'bot')!;
    expect(at - ani.view.now).toBeGreaterThanOrEqual(800);
    expect(at - ani.view.now).toBeLessThanOrEqual(1600);
    const { revision } = ani.view.match!;
    await ani.until('the bot moved by itself', () => ani.view.match!.revision > revision);
  });

  it('pause: 3 minutes, twice per match, by the host only, and the turn clock continues where it stopped', async () => {
    const { room, ani, budi } = await startMatch();
    budi.send({ t: 'pause' });
    expect(await budi.next('error')).toMatchObject({ code: 'notAllowed' });
    for (const left of [1, 0]) {
      await edit(room, ({ timers }) => timers.forEach((timer) => timer.kind === 'clock' && (timer.at -= 10_000)));
      const { at } = (await read(room)).timers.find(({ kind }) => kind === 'clock')!;
      ani.send({ t: 'pause' });
      await budi.until('pause', () => budi.view.phase === 'paused');
      expect(budi.view).toMatchObject({ pausesLeft: left, clock: { kind: 'pause' } });
      expect(secondsLeft(budi)).toBe(180);
      const remaining = at - budi.view.now;
      await expire(room);
      await budi.until('resumed', () => budi.view.phase === 'playing');
      expect(budi.view.clock!.at - budi.view.now).toBe(remaining);
    }
    ani.send({ t: 'pause' });
    expect(await ani.next('error')).toMatchObject({ code: 'notAllowed' });
  });

  it('pause: alone against bots there is no limit', async () => {
    const room = await newRoom();
    const ani = await join(room, 'Ani');
    ani.send({ t: 'addBot' });
    ani.send({ t: 'start' });
    await ani.until('start', () => ani.view.phase === 'playing');
    for (let i = 0; i < 3; i++) {
      ani.send({ t: 'pause' });
      await ani.until('pause', () => ani.view.phase === 'paused');
      expect(ani.view.clock).toBeNull();
      expect((await read(room)).timers.map(({ kind }) => kind)).toEqual(['idle']);
      ani.send({ t: 'resume' });
      await ani.until('resume', () => ani.view.phase === 'playing');
    }
  });

  it('disconnected in the lobby: the seat is free after 60 seconds', async () => {
    const room = await newRoom();
    const [ani, budi] = [await join(room, 'Ani'), await join(room, 'Budi')];
    ani.socket.close(1000);
    await budi.until('gone', () => !budi.view.seats[0]!.connected);
    await expire(room);
    await budi.until('removed', () => budi.view.seats.length === 1);
    expect(budi.view.host).toBe(budi.seat);
  });

  it('idle: a room deletes itself after 2 hours, sooner if nobody ever joined', async () => {
    const room = await newRoom();
    expect((await read(room)).timers).toMatchObject([{ kind: 'idle' }]);
    const early = (await read(room)).timers[0]!.at - Date.now();
    expect(early).toBeLessThanOrEqual(10 * 60_000);
    const ani = await join(room, 'Ani');
    const idle = (await read(room)).timers[0]!.at - ani.view.now;
    expect(idle).toBe(2 * 60 * 60_000);
    await expire(room);
    expect(await ani.closed).toBe(CLOSE.roomNotFound);
    expect((await room.fetch('https://room/', { method: 'POST' })).status).toBe(201); // the code is free again
  });

  it('one alarm handles every deadline that has passed', async () => {
    const { room, turn } = await startMatch();
    turn.socket.close(1000);
    await edit(room, ({ timers }) => timers.forEach((timer) => timer.kind !== 'idle' && (timer.at = Date.now() - 1)));
    const before = (await read(room)).match!.revision;
    await expire(room);
    const after = await read(room);
    expect(after.match!.revision).toBeGreaterThan(before);
    expect(Math.min(...after.timers.map(({ at }) => at))).toBeGreaterThan(Date.now());
    expect(after.alarmAt).toBe(Math.min(...after.timers.map(({ at }) => at)));
  });
});
