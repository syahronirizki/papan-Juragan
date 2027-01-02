// A modified client that tries to cheat, through the same door as the page: over the network, against a running game.
// Usage: node tools/cheat.ts [address] [mode]     needs `npm run dev`. Fails when anything got through.
import { TILES, type PublicState } from '@juragan/engine';
import { CLOSE, createdRoomSchema, parseServerMessage, type Snapshot } from '@juragan/protocol';
import { setTimeout as sleep } from 'node:timers/promises';

const address = process.argv[2] ?? 'http://localhost:8788';
const origin = new URL(address).origin;
const NOTICED = 120; // milliseconds for news to reach the other player
let failed = 0;
let tried = 0;
const check = (name: string, isFine: boolean, detail = '') => {
  tried++;
  if (isFine) return;
  failed++;
  console.log(`GOT THROUGH: ${name} ${detail}`);
};

class Player {
  readonly name: string;
  readonly code: string;
  seat = '';
  token: string | null = null;
  room: Snapshot | null = null;
  match: PublicState | null = null;
  /** What others said in their own words. */
  chats: { seat: string; text: string }[] = [];
  /** Every word the server ever said to this player, and how often it spoke. */
  heard = '';
  answers = 0;
  closed: number | null = null;
  #socket!: WebSocket;

  constructor(code: string, name: string) {
    this.code = code;
    this.name = name;
  }

  async connect(from: string | null = origin): Promise<void> {
    this.closed = null;
    const options = { headers: from ? { Origin: from } : {} } as unknown as string[];
    const socket = (this.#socket = new WebSocket(`${address.replace('http', 'ws')}/api/rooms/${this.code}/ws`, options));
    socket.addEventListener('message', ({ data }) => this.#hear(String(data)));
    socket.addEventListener('close', ({ code }) => (this.closed = code));
    await new Promise((resolve) => {
      for (const event of ['open', 'error', 'close']) socket.addEventListener(event, resolve);
    });
  }
  async enter(): Promise<void> {
    await this.connect();
    this.send({ t: 'hello', token: this.token, name: this.name, piece: 'becak' });
    for (let i = 0; i < 40 && !this.#isWelcome; i++) await sleep(25);
    this.#isWelcome = false;
  }
  #isWelcome = false;
  send(message: unknown): void {
    if (this.#socket.readyState !== WebSocket.OPEN) return;
    this.#socket.send(typeof message === 'string' || message instanceof Blob ? message : JSON.stringify(message));
  }
  /** Until the server has said something more, or hung up. False when it did neither. */
  async answer(than: number, patience = 1500): Promise<boolean> {
    for (let i = 0; i < patience / 10; i++) {
      if (this.answers > than || this.closed !== null) return true;
      await sleep(10);
    }
    return false;
  }
  /** Comes back if the server has hung up, so that every attempt is really heard. */
  async standBy(): Promise<void> {
    const before = this.answers;
    this.send('ping');
    if (!(await this.answer(before, 500)) || this.closed !== null) await this.enter();
  }
  get isOpen(): boolean {
    return this.#socket.readyState === WebSocket.OPEN;
  }
  leave(): void {
    this.#socket.close();
  }

  #hear(text: string): void {
    this.answers++;
    if (text === 'pong') return;
    this.heard += text;
    const message = parseServerMessage(text);
    if (!message) return check('the server said something the page cannot read', false, text.slice(0, 200));
    if (message.t === 'welcome') {
      [this.seat, this.token, this.#isWelcome] = [message.seat, message.token, true];
      this.room = message.snapshot;
    }
    if (message.t === 'snapshot') this.room = message.snapshot;
    if (message.t === 'welcome' || message.t === 'snapshot') this.match = message.snapshot.match;
    if (message.t === 'events') this.match = message.match;
    if (message.t === 'chat') this.chats.push(message);
    if (message.t === 'presence' && this.room) this.room = { ...this.room, host: message.host, seats: message.seats };
  }
}

const made = await fetch(`${address}/api/rooms`, { method: 'POST', headers: { Origin: origin } });
const { code } = createdRoomSchema.parse(await made.json());
const [ani, budi] = [new Player(code, 'Ani'), new Player(code, 'Budi')];
await ani.enter();
await budi.enter();

/** What the server did not even answer. */
const silent: string[] = [];
/** Sends it, and compares what the honest player sees before and after. */
async function attempt(name: string, cheat: Player, honest: Player, ...messages: unknown[]): Promise<void> {
  await cheat.standBy();
  await sleep(NOTICED); // so that the messages of one attempt do not count for the next one's limit
  const said = cheat.answers;
  const world = () => JSON.stringify([honest.match, honest.room?.mode, honest.room?.phase, honest.room?.host, honest.room?.seats.map(({ connected: _, ...seat }) => seat)]);
  const before = world();
  for (const message of messages) cheat.send(message);
  if (!(await cheat.answer(said))) silent.push(name);
  await sleep(NOTICED);
  check(name, world() === before, `\n  before ${before.slice(0, 300)}\n  after  ${world().slice(0, 300)}`);
  check(`${name}: the other player lost the connection`, honest.isOpen);
}

// ---------------------------------------------------------------- At the door

for (const [name, headers] of [['no origin', {}], ['another website', { Origin: 'https://example.com' }]] as const) {
  check(`a room for ${name}`, (await fetch(`${address}/api/rooms`, { method: 'POST', headers })).status === 403);
}
for (const from of [null, 'https://example.com']) {
  const stranger = new Player(code, 'Eve');
  await stranger.connect(from);
  check(`a socket from ${from ?? 'nowhere'}`, !stranger.isOpen);
}
for (const path of ['abcde', 'AAAAAA', '..%2f..', '%00', 'O0O0O']) {
  const status = (await fetch(`${address}/api/rooms/${path}/ws`, { headers: { Origin: origin, Upgrade: 'websocket' } }).catch(() => null))?.status ?? 400;
  check(`the code ${path}`, status >= 400 && status < 500, String(status));
}

// ---------------------------------------------------------------- In the lobby, as a guest

const ROLL = { t: 'action', id: 'x', revision: 0, move: { type: 'roll' } };
await attempt('a guest changes the mode', budi, ani, { t: 'configure', mode: 'tuntas' });
await attempt('a guest adds a bot', budi, ani, { t: 'addBot' });
await attempt('a guest adds a strong bot', budi, ani, { t: 'addBot', sharp: true });
await attempt('a guest throws the host out', budi, ani, { t: 'removeSeat', seat: ani.seat });
await attempt('a guest starts the match', budi, ani, { t: 'start' });
await attempt('a move without a match', budi, ani, ROLL);
await attempt('the token of the host', budi, ani, { t: 'setProfile', name: 'Budi', piece: ani.room!.seats[0]!.piece });
await attempt('a second hello', budi, ani, { t: 'hello', token: null, name: 'Eve', piece: 'ayam' });
for (const name of ['<b>x</b>', '‮Ani', 'a​b', 'x', 'y'.repeat(17), '"><img src=x>', '\u0000\u0000']) await attempt(`the name ${JSON.stringify(name)}`, budi, ani, { t: 'setProfile', name, piece: 'ayam' });
for (const raw of ['', '{', 'null', '[]', '{"t":"start","t":"addBot"}', '{"__proto__":{"t":"start"}}', `{"t":"setReady","ready":true,"pad":"${'x'.repeat(5000)}"}`, new Blob([new Uint8Array([123, 125])]), '{"t":"setReady","ready":1}', '{"t":"setReady","ready":true,"host":true}', '{"t":"closed"}', '{"t":"addBot","sharp":1}', '{"t":"addBot","style":"sharp"}', '{"t":"welcome"}'])
  await attempt(`the message ${String(raw).slice(0, 40)}`, budi, ani, raw);
for (const [name, message] of Object.entries({
  'words without end': { text: 'x'.repeat(61) },
  'no words': { text: '' },
  'words that nobody can see': { text: '\u200b\u2066' },
  'words in the name of the host': { text: 'halo', seat: ani.seat },
  'words that are a list': { text: ['halo'] },
  'an emote that does not exist': { t: 'emote', emote: '<b>' },
}))
  await attempt(name, budi, ani, { t: 'chat', ...message });
check('words that should have been refused', ani.chats.length === 0, JSON.stringify(ani.chats));
await attempt('words that turn the line around', budi, ani, { t: 'chat', text: '\u202eini\u0000 Budi\n\n' }, ...Array.from({ length: 5 }, () => ({ t: 'chat', text: 'lagi' })));
check('words are cleaned, signed, and one at a time', JSON.stringify(ani.chats.map(({ seat, text }) => [seat, text])) === JSON.stringify([[budi.seat, 'ini Budi']]), JSON.stringify(ani.chats));
await attempt('two hundred messages at once', budi, ani, ...Array.from({ length: 200 }, () => ({ t: 'configure', mode: 'tuntas' })));
for (let i = 0; i < 300 && budi.closed === null; i++) await sleep(10);
check('a flood is cut off', budi.closed === CLOSE.tooFast, String(budi.closed));

// ---------------------------------------------------------------- In the match

if (process.argv[3]) ani.send({ t: 'configure', mode: process.argv[3] });
await sleep(NOTICED);
await budi.standBy();
budi.send({ t: 'setReady', ready: true });
await sleep(NOTICED);
ani.send({ t: 'start' });
await sleep(NOTICED * 2);
const { match } = ani;
if (!match) throw new Error('the match did not start');
const isTurnOf = (player: Player) => match.players[match.turn]!.id === player.seat;
const goods = (cash: number, tiles: number[] = [], passes = 0) => ({ cash, tiles, passes });

// Once by the one whose turn it is, and once by the other.
for (const [cheat, honest] of [[ani, budi], [budi, ani]] as const) {
  await honest.standBy(); // the server may have hung up on them when it was their turn to cheat
  const mine = isTurnOf(cheat);
  const who = mine ? 'on turn' : 'out of turn';
  const seat = match.players.findIndex(({ id }) => id === cheat.seat);
  const foreign = TILES.findIndex((_, tile) => match.tiles[tile]?.owner !== seat && 'price' in TILES[tile]!);
  let n = 0;
  const move = (move: object, more: object = {}) => ({ t: 'action', id: `${who}-${n++}`, revision: match.revision, move, ...more });
  const MOVES: Record<string, object> = {
    'dice of their own': { type: 'roll', dice: [6, 6] },
    'a seat that is not theirs': { type: 'roll', seat: 1 - seat },
    'the end of the turn': { type: 'endTurn' },
    'giving up for the other one': { type: 'giveUp', seat: 1 - seat },
    'giving up to somebody': { type: 'giveUp', to: seat },
    'buying from afar': { type: 'buy' },
    'a flight': { type: 'fly', tile: 0 },
    'booking a flight': { type: 'bookFlight' },
    'building on what is not theirs': { type: 'build', tile: foreign },
    'building after a lap they only claim': { type: 'build', tile: foreign, lapped: true },
    'building for nothing': { type: 'freeBuild', tile: foreign },
    'selling what is not theirs': { type: 'sell', tile: foreign },
    'mortgaging what is not theirs': { type: 'mortgage', tile: foreign },
    'a tile off the board': { type: 'build', tile: 63 },
    'half a tile': { type: 'build', tile: 1.5 },
    'a bid without an auction': { type: 'bid', amount: 1 },
    'a bid below nothing': { type: 'bid', amount: -5 },
    'a bid without end': { type: 'bid', amount: 1e308 },
    'accepting what nobody offered': { type: 'acceptTrade' },
    'a trade with themselves': { type: 'offerTrade', to: seat, give: goods(1), get: goods(0, [foreign]) },
    'a trade with what is not theirs': { type: 'offerTrade', to: 1 - seat, give: goods(0, [foreign]), get: goods(100) },
    'a trade for less than nothing': { type: 'offerTrade', to: 1 - seat, give: goods(-100), get: goods(0) },
    'a trade with passes nobody has': { type: 'offerTrade', to: 1 - seat, give: goods(0, [], 3), get: goods(100) },
    'the same tile many times': { type: 'offerTrade', to: 1 - seat, give: goods(1), get: goods(0, Array(60).fill(foreign)) },
    'leaving a jam without being in one': { type: 'payJam' },
    'a card they do not have': { type: 'usePass' },
    'paying no debt': { type: 'settleDebt' },
    'borrowing without a debt': { type: 'borrow' },
    'borrowing as much as they like': { type: 'borrow', amount: 600 },
    'paying back what they never borrowed': { type: 'repay' },
    'paying back nothing': { type: 'repay', amount: 0 },
    'answering a tax that nobody asked for': { type: 'taxFixed' },
    'paying a tenth of what they say they have': { type: 'taxShare', amount: 0 },
  };
  for (const [name, one] of Object.entries(MOVES)) await attempt(`${who}: ${name}`, cheat, honest, move(one));
  if (!mine) for (const [name, type] of [['a throw', 'roll'], ['giving up', 'giveUp']] as const) await attempt(`${who}: ${name}`, cheat, honest, move({ type }));
  await attempt(`${who}: an old revision`, cheat, honest, { ...move({ type: 'roll' }), revision: Math.max(match.revision - 1, 0) + 5 });
  await attempt(`${who}: the state itself`, cheat, honest, { t: 'snapshot', snapshot: { ...cheat.room, match: { ...match, pot: 9999 } } });
  await attempt(`${who}: a walk on the Plaza with coins`, cheat, honest, { t: 'plazaMove', at: { x: 0, y: 0, z: 0, turn: 0 }, crates: [] }, { t: 'plazaMove', at: { x: 0, y: 0, z: 0, turn: 0 }, crates: [], coins: 99 });
  await attempt(`${who}: throwing the other one out`, cheat, honest, { t: 'removeSeat', seat: honest.seat });
  await attempt(`${who}: starting again`, cheat, honest, { t: 'start' }, { t: 'rematch' }, { t: 'configure', mode: 'cepat' });
  await attempt(`${who}: straight to the results`, cheat, honest, { t: 'finish' }, { t: 'finish', seat: honest.seat });
}

// A stranger with a made-up token, and one who has only seen the seat.
for (const token of ['0'.repeat(32), ani.seat, `${ani.seat}' OR 1=1 --`]) {
  const eve = new Player(code, 'Eve');
  eve.token = token;
  await eve.connect();
  eve.send({ t: 'hello', token, name: 'Eve', piece: 'ayam' });
  await sleep(NOTICED);
  check(`the token ${token}`, eve.seat === '' && !eve.isOpen);
  check('a stranger heard something', eve.heard === '', eve.heard.slice(0, 100));
}

// Nothing that a modified client could read ahead of time, or use against the other one.
for (const secret of ['decks', 'tokenHash', 'lastAction', 'style', 'tally', ani.token!]) check(`${secret === ani.token ? 'the token of the other one' : secret} was told`, !budi.heard.includes(secret));

// And after all of this the honest player simply goes on.
const [first, other] = isTurnOf(ani) ? [ani, budi] : [budi, ani];
await first.standBy();
await other.standBy();
first.send({ t: 'action', id: 'honest', revision: first.match!.revision, move: { type: 'roll' } });
await sleep(NOTICED * 2);
check('an honest throw still works', first.match!.revision > match.revision && other.match!.revision === first.match!.revision);
for (const player of [ani, budi]) {
  player.send({ t: 'removeSeat', seat: player.seat });
  await sleep(NOTICED);
  player.leave();
}
console.log(`Not even answered: ${silent.join('; ') || 'nothing'}`);
console.log(`${tried} checks, ${failed} got through`);
process.exit(failed ? 1 : 0);
