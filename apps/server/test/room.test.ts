import { evictDurableObject, runDurableObjectAlarm } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { CLOSE, newRoomCode, parseServerMessage, randomBelow, roomCodeSchema, type ServerMessage } from '@juragan/protocol';
import { describe, expect, it } from 'vitest';

type Stub = ReturnType<typeof env.ROOMS.getByName>;

const create = (room: Stub) => room.fetch('https://room/', { method: 'POST' });

/** Joins a room and buffers what arrives, so a message can never slip past between two awaits. */
async function join(room: Stub) {
  const response = await room.fetch('https://room/', { headers: { Upgrade: 'websocket' } });
  const socket = response.webSocket;
  if (!socket) throw new Error(`expected a socket, got ${response.status}`);
  const inbox: string[] = [];
  const waiting: Array<(raw: string) => void> = [];
  socket.addEventListener('message', ({ data }) => {
    const next = waiting.shift();
    if (next) next(String(data));
    else inbox.push(String(data));
  });
  const closed = new Promise<number>((resolve) => socket.addEventListener('close', ({ code }) => resolve(code)));
  socket.accept();
  const raw = () => {
    const first = inbox.shift();
    return first === undefined ? new Promise<string>((resolve) => waiting.push(resolve)) : Promise.resolve(first);
  };
  const next = async (): Promise<ServerMessage> => {
    const message = parseServerMessage(await raw());
    if (!message) throw new Error('server sent something outside the protocol');
    return message;
  };
  return { socket, raw, next, closed };
}

describe('GameRoom', () => {
  it('sends one server roll to every socket and keeps it for late joiners', async () => {
    const room = env.ROOMS.getByName('AAAAA');
    expect((await create(room)).status).toBe(201);
    const [a, b] = [await join(room), await join(room)];
    expect(await a.next()).toEqual({ t: 'welcome', lastRoll: null });
    expect(await b.next()).toEqual({ t: 'welcome', lastRoll: null });

    a.socket.send(JSON.stringify({ t: 'roll' }));
    const seenByA = await a.next();
    expect(seenByA).toMatchObject({ t: 'rolled', roll: { n: 1 } });
    expect(await b.next()).toEqual(seenByA);

    const late = await join(room);
    expect(await late.next()).toEqual({ t: 'welcome', lastRoll: seenByA.t === 'rolled' ? seenByA.roll : null });
  });

  it('survives eviction: sockets stay open and the roll count continues', async () => {
    const room = env.ROOMS.getByName('BBBBB');
    await create(room);
    const player = await join(room);
    await player.next();
    player.socket.send(JSON.stringify({ t: 'roll' }));
    await player.next();

    await evictDurableObject(room);
    player.socket.send(JSON.stringify({ t: 'roll' }));
    expect(await player.next()).toMatchObject({ t: 'rolled', roll: { n: 2 } });
  });

  it('answers ping with pong', async () => {
    const room = env.ROOMS.getByName('CCCCC');
    await create(room);
    const player = await join(room);
    await player.raw();
    player.socket.send('ping');
    expect(await player.raw()).toBe('pong');
  });

  it('refuses unknown rooms, taken codes and anything outside the protocol', async () => {
    const room = env.ROOMS.getByName('DDDDD');
    expect(await (await join(room)).closed).toBe(CLOSE.roomNotFound);

    await create(room);
    expect((await create(room)).status).toBe(409);
    for (const bad of ['nonsense', '{"t":"setDice","dice":[6,6]}', JSON.stringify({ t: 'roll', pad: 'x'.repeat(5000) })]) {
      const player = await join(room);
      player.socket.send(bad);
      expect(await player.closed).toBe(CLOSE.badMessage);
    }
  });

  it('deletes an idle room when its alarm fires', async () => {
    const room = env.ROOMS.getByName('EEEEE');
    await create(room);
    const player = await join(room);
    expect(await runDurableObjectAlarm(room)).toBe(true);
    expect(await player.closed).toBe(CLOSE.roomNotFound);
    expect((await create(room)).status).toBe(201);
  });
});

describe('random values', () => {
  it('reaches every value and never leaves the range', () => {
    const seen = new Set(Array.from({ length: 2000 }, () => randomBelow(6)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('makes room codes the schema accepts', () => {
    for (let i = 0; i < 500; i++) expect(roomCodeSchema.safeParse(newRoomCode()).success).toBe(true);
  });
});
