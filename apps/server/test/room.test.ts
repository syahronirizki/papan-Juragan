import { env } from 'cloudflare:workers';
import { newRoomCode, randomBelow, roomCodeSchema } from '@juragan/protocol';
import { describe, expect, it } from 'vitest';
import { connect, newRoom } from './client.ts';

describe('GameRoom', () => {
  it('refuses a code that is taken', async () => {
    const room = env.ROOMS.getByName('AAAAA');
    expect((await room.fetch('https://room/', { method: 'POST' })).status).toBe(201);
    expect((await room.fetch('https://room/', { method: 'POST' })).status).toBe(409);
  });

  it('answers ping with pong', async () => {
    const player = await connect(await newRoom());
    player.socket.send('ping');
    await player.until('pong', () => player.raw.includes('pong'));
  });
});

describe('random values', () => {
  it('reaches every value and never leaves the range', () => {
    const seen = new Set(Array.from({ length: 2000 }, () => randomBelow(6)));
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(Math.max(...Array.from({ length: 5000 }, () => randomBelow(801)))).toBeGreaterThan(700);
  });

  it('makes room codes the schema accepts', () => {
    for (let i = 0; i < 500; i++) expect(roomCodeSchema.safeParse(newRoomCode()).success).toBe(true);
  });
});
