import { env } from 'cloudflare:workers';
import { CHAT_LENGTH, chatSchema, CLOSE, EMOTE_GAP, isSameOrigin, MAX_MESSAGES_PER_SECOND, nicknameSchema, parseClientMessage } from '@juragan/protocol';
import { describe, expect, it } from 'vitest';
import { connect, join, newRoom, read, startMatch } from './client.ts';

describe('a modified client', () => {
  it('AC-10.2, AC-10.4 cannot send dice, cash or anything else outside the protocol', async () => {
    const { room, turn } = await startMatch();
    const before = (await read(room)).match;
    const action = { t: 'action', id: 'x', revision: 0 };
    const forged: unknown[] = [
      { ...action, move: { type: 'roll', dice: [6, 6] } },
      { ...action, move: { type: 'roll' }, dice: [6, 6] },
      { ...action, move: { type: 'roll' }, seat: 1 },
      { ...action, move: { type: 'roll', cash: 99999 } },
      { ...action, move: { type: 'setCash', amount: 99999 } },
      { ...action, move: { type: 'giveUp', seat: 1 } },
      { ...action, move: { type: 'giveUp', to: 0 } },
      { ...action, move: { type: 'borrow', amount: 600 } },
      { ...action, move: { type: 'repay', amount: 0 } },
      { ...action, move: { type: 'bid', amount: 10.5 } },
      { ...action, move: { type: 'bid', amount: -10 } },
      { ...action, move: { type: 'bid', amount: '10' } },
      { ...action, move: { type: 'build', tile: 1e9 } },
      { ...action, move: { type: 'offerTrade', to: 1, give: { cash: -500, tiles: [], passes: 0 }, get: { cash: 0, tiles: [], passes: 0 } } },
      { ...action, move: { type: 'offerTrade', to: 1, give: { cash: 0 }, get: null } },
      { t: 'snapshot', snapshot: { phase: 'results' } },
      { t: 'plazaMove', at: { x: 0, y: 0, z: null, turn: 0 }, crates: [] },
      { t: 'plazaMove', at: null, crates: [{ i: 5, x: 0, y: 0, z: 0, turn: [0, 0, 0, 1] }] },
      // Not a direction: others would divide by its length.
      { t: 'plazaMove', at: null, crates: [{ i: 0, x: 0, y: 0, z: 0, turn: [0, 0, 0, 0] }] },
      { t: 'hello', token: turn.token, name: 'Ani', piece: 'becak', host: true },
      [],
      null,
      7,
    ];
    for (const message of [...forged.map((value) => JSON.stringify(value)), 'nonsense', '', '{"t":', `"${'x'.repeat(5000)}"`]) {
      expect(parseClientMessage(message), message.slice(0, 80)).toBeNull();
      const player = await join(room, 'Ani', turn.token);
      player.socket.send(message);
      expect(await player.closed, message.slice(0, 80)).toBe(CLOSE.badMessage);
    }
    const binary = await join(room, 'Ani', turn.token);
    binary.socket.send(new Uint8Array([1, 2, 3]));
    expect(await binary.closed).toBe(CLOSE.badMessage);
    expect((await read(room)).match).toEqual(before);
  });

  it('AC-10.3 cannot move for someone else, out of order, or with an old revision', async () => {
    const { room, turn, other } = await startMatch();
    const before = (await read(room)).match;
    const refused = async (player: typeof turn, move: Parameters<typeof turn.act>[0], revision: number) => {
      player.send({ t: 'action', id: `${Math.random()}`, revision, move });
      const { code, id } = await player.next('error');
      expect(id).not.toBeNull();
      return code;
    };
    expect(await refused(other, { type: 'roll' }, 0)).toBe('illegalMove');
    expect(await refused(other, { type: 'giveUp' }, 0)).toBe('illegalMove');
    expect(await refused(turn, { type: 'buy' }, 0)).toBe('illegalMove');
    expect(await refused(turn, { type: 'endTurn' }, 0)).toBe('illegalMove');
    expect(await refused(turn, { type: 'borrow' }, 0)).toBe('illegalMove'); // nothing to pay
    expect(await refused(turn, { type: 'repay' }, 0)).toBe('illegalMove'); // nothing borrowed
    expect(await refused(turn, { type: 'build', tile: 1 }, 0)).toBe('illegalMove');
    expect(await refused(turn, { type: 'bid', amount: 999_999 }, 0)).toBe('illegalMove');
    const snapshot = turn.next('snapshot');
    expect(await refused(turn, { type: 'roll' }, 99)).toBe('stale');
    expect((await snapshot).snapshot.match).toEqual(turn.view.match);
    expect((await read(room)).match).toEqual(before);
  });

  it('cannot act twice with the same message', async () => {
    const { room, turn } = await startMatch();
    const roll = { t: 'action', id: 'same', revision: 0, move: { type: 'roll' } } as const;
    turn.send(roll);
    turn.send(roll);
    turn.send({ t: 'emote', emote: 'ayo' });
    await turn.next('emote');
    expect(turn.log.filter(({ t }) => t === 'events')).toHaveLength(1);
    expect(turn.log.filter(({ t }) => t === 'error')).toHaveLength(0);
    expect((await read(room)).match!.revision).toBe(1);
  });

  it('cannot do anything before saying hello, or with a made-up token', async () => {
    const { room } = await startMatch();
    const silent = await connect(room);
    silent.send({ t: 'action', id: 'x', revision: 0, move: { type: 'roll' } });
    expect(await silent.closed).toBe(CLOSE.badMessage);
    expect(silent.log).toEqual([]);
    const guess = await connect(room);
    guess.send({ t: 'hello', token: '0'.repeat(32), name: 'Ani', piece: 'becak' });
    expect(await guess.closed).toBe(CLOSE.matchStarted);
    expect(guess.log).toEqual([]);
  });

  it('cannot take two seats by saying hello twice at once', async () => {
    const room = await newRoom();
    const greedy = await connect(room);
    const hello = { t: 'hello', token: null, name: 'Ani', piece: 'becak' } as const;
    greedy.send(hello);
    greedy.send(hello);
    expect(await greedy.closed).toBe(CLOSE.badMessage);
    expect((await read(room)).seats).toHaveLength(1);
  });

  it('cannot flood the others with emotes: one every two seconds for each player', async () => {
    const { turn, other } = await startMatch();
    const heard = () => other.log.flatMap((message) => (message.t === 'emote' ? [message.emote] : []));
    for (let i = 0; i < 8; i++) turn.send({ t: 'emote', emote: 'wkwk' });
    turn.send({ t: 'action', id: 'x', revision: 99, move: { type: 'roll' } }); // answered after everything before it
    await turn.next('error');
    other.send({ t: 'emote', emote: 'ayo' }); // somebody else is not held up
    other.send({ t: 'action', id: 'y', revision: 99, move: { type: 'roll' } });
    await other.next('error');
    expect(heard()).toEqual(['wkwk', 'ayo']);

    await new Promise((resolve) => setTimeout(resolve, EMOTE_GAP + 50));
    turn.send({ t: 'emote', emote: 'halo' });
    turn.send({ t: 'action', id: 'z', revision: 99, move: { type: 'roll' } });
    await turn.next('error');
    other.send({ t: 'action', id: 'w', revision: 99, move: { type: 'roll' } });
    await other.next('error');
    expect(heard()).toEqual(['wkwk', 'ayo', 'halo']);
  });

  it('reaches everybody with own words, cleaned, and nothing of them is kept', async () => {
    const { room, turn, other } = await startMatch();
    turn.send({ t: 'chat', text: '  Sewa \u202e naik,\n\tya?\u0000  ' });
    const heard = { t: 'chat', seat: turn.seat, text: 'Sewa naik, ya?' };
    expect(await Promise.all([other.next('chat'), turn.next('chat')])).toEqual([heard, heard]);
    expect(JSON.stringify(await read(room))).not.toContain('Sewa naik');
  });

  it('cannot flood the others with own words either, nor with words and emotes in turns', async () => {
    const { turn, other } = await startMatch();
    for (let i = 0; i < 4; i++) {
      turn.send({ t: 'chat', text: `pesan ${i}` });
      turn.send({ t: 'emote', emote: 'wkwk' });
    }
    turn.send({ t: 'action', id: 'x', revision: 99, move: { type: 'roll' } }); // answered after everything before it
    await turn.next('error');
    other.send({ t: 'action', id: 'y', revision: 99, move: { type: 'roll' } });
    await other.next('error');
    expect(other.log.filter(({ t }) => t === 'chat' || t === 'emote')).toEqual([{ t: 'chat', seat: turn.seat, text: 'pesan 0' }]);
  });

  it.each([
    ['too long', { t: 'chat', text: 'a'.repeat(CHAT_LENGTH + 1) }],
    ['empty', { t: 'chat', text: ' \u200b ' }],
    ['not text', { t: 'chat', text: 5 }],
    ['in the name of somebody else', { t: 'chat', text: 'halo', seat: 's1' }],
  ])('is shown the door with words that are %s', async (_, message) => {
    const { turn, other } = await startMatch();
    turn.socket.send(JSON.stringify(message));
    expect(await turn.closed).toBe(CLOSE.badMessage);
    expect(other.log.filter(({ t }) => t === 'chat')).toEqual([]);
  });

  it('is cut off above 20 messages per second', async () => {
    const room = await newRoom();
    const ani = await join(room, 'Ani');
    for (let i = 0; i <= MAX_MESSAGES_PER_SECOND; i++) ani.send({ t: 'emote', emote: 'halo' });
    expect(await ani.closed).toBe(CLOSE.tooFast);
    expect(ani.log.filter(({ t }) => t === 'emote').length).toBeLessThanOrEqual(MAX_MESSAGES_PER_SECOND);
  });

  it('cannot hold the room with connections that never say hello', async () => {
    const room = await newRoom();
    const first = await connect(room);
    for (let i = 0; i < 16; i++) await connect(room);
    expect(await first.closed).toBe(CLOSE.tooFast);
    await join(room, 'Ani');
  });
});

describe('AC-10.5 other websites', () => {
  it('cannot open a socket', async () => {
    const room = await newRoom();
    for (const origin of ['https://evil.example', 'http://room', 'null', undefined]) {
      const headers: Record<string, string> = { Upgrade: 'websocket' };
      if (origin !== undefined) headers.Origin = origin;
      const response = await room.fetch('https://room/', { headers });
      expect(response.status, origin).toBe(403);
      expect(response.webSocket).toBeNull();
    }
    expect(isSameOrigin(new Request('https://a.pages.dev/api/rooms', { headers: { Origin: 'https://a.pages.dev' } }))).toBe(true);
  });

  it('an unknown room is refused without storing anything', async () => {
    const room = env.ROOMS.getByName('22222');
    expect(await (await connect(room)).closed).toBe(CLOSE.roomNotFound);
  });
});

describe('own words', () => {
  it.each([
    ['Ayo cepat!', 'Ayo cepat!'],
    ['👍 mantap <b>sekali</b> & "aman"', '👍 mantap <b>sekali</b> & "aman"'], // shown as text wherever it appears
    ['a'.repeat(CHAT_LENGTH), 'a'.repeat(CHAT_LENGTH)],
    ['  dua   spasi ', 'dua spasi'],
    ['kiri\u2066kanan\u2069', 'kirikanan'],
    [`z${'\u0301'.repeat(40)}algo`, `${`z${'\u0301'.repeat(3)}algo`.normalize('NFC')}`],
  ])('%s', (text, clean) => expect(chatSchema.parse(text)).toBe(clean));

  it.each(['', '   ', '\u200b\u200d', '\ud800', 'a'.repeat(CHAT_LENGTH + 1)])('refuses %j', (text) => expect(chatSchema.safeParse(text).success).toBe(false));
});

describe('AC-10.2 nicknames', () => {
  it.each(['Ani', 'Pak Budi', '  Siti   Aminah ', 'Jo', "D'Arc-1", 'Nyoman_7', '王小明', 'X'.repeat(16)])('accepts %j', (name) => {
    expect(nicknameSchema.parse(name)).toBe(name.trim().replace(/\s+/g, ' '));
  });
  it.each(['', 'A', ' A ', 'X'.repeat(17), '<b>x</b>', 'a\u202Eb', 'a\u200Bb', 'a\u0000b', '\u0301\u0301', '...'])('refuses %j', (name) => {
    expect(nicknameSchema.safeParse(name).success).toBe(false);
  });
});
