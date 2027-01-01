import { z } from './zod.ts';
import { eventSchema, highlightsSchema, matchSchema, modeSchema, moveSchema } from './match.ts';
import { crateNewsSchema, crateSchema, PLAZA, poseSchema } from './plaza.ts';

export * from './plaza.ts';
export { z };

// ---------------------------------------------------------------- Rooms

/** 31 characters that cannot be mistaken for one another: no 0, O, 1, I or L. */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;
export const roomCodeSchema = z.string().regex(/^[2-9A-HJKMNP-Z]{5}$/);
export const createdRoomSchema = z.object({ code: roomCodeSchema });

export const MAX_SEATS = 4;
export const PIECES = ['becak', 'pinisi', 'angkot', 'gerobak', 'ayam', 'kancil', 'ondel', 'komodo', 'kapibara', 'balok', 'robot', 'kucing', 'orangutan', 'badak', 'penyu', 'pocong'] as const;
export const pieceSchema = z.enum(PIECES);
export type Piece = z.infer<typeof pieceSchema>;

export const EMOTES = ['halo', 'mantap', 'aduh', 'ayo', 'wkwk', 'makasih', 'hoki', 'tukar', 'sewa', 'tunggu', 'maaf', 'selamat'] as const;
export const emoteSchema = z.enum(EMOTES);
export type Emote = z.infer<typeof emoteSchema>;
/** What players write themselves may be so long. */
export const CHAT_LENGTH = 60;
/** One line of anything that can be seen. What cannot is left out: control characters, and those that hide or turn text around. */
export const chatSchema = z
  .string()
  .max(CHAT_LENGTH * 4)
  .transform((text) =>
    text
      .replace(/(\p{M}{3})\p{M}+/gu, '$1') // or a letter grows accents over half the board
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .replace(/\p{C}/gu, '')
      .replace(/ +/g, ' ')
      .trim(),
  )
  .pipe(z.string().min(1).max(CHAT_LENGTH));
/** A player may say something, ready-made or their own, once in this many milliseconds. The server leaves out the rest without a word. */
export const EMOTE_GAP = 2000;

/** 2 to 16 characters: letters, digits, spaces and a little punctuation. No invisible or direction-changing characters. */
export const nicknameSchema = z
  .string()
  .max(64)
  .transform((name) => name.normalize('NFC').trim().replace(/\s+/g, ' '))
  .pipe(z.string().regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._'-]{1,15}$/u));

const seatIdSchema = z.string().regex(/^s\d{1,6}$/);
const tokenSchema = z.string().regex(/^[0-9a-f]{32}$/);

export const phaseSchema = z.enum(['lobby', 'playing', 'paused', 'results', 'closed']);
export type Phase = z.infer<typeof phaseSchema>;

const seatSchema = z.object({
  id: seatIdSchema,
  name: z.string(),
  piece: pieceSchema,
  bot: z.boolean(),
  /** A strong bot. A server from before 1.0.8 has none and does not say so. */
  sharp: z.boolean().default(false),
  ready: z.boolean(),
  connected: z.boolean(),
  /** A bot plays for this person until they return. */
  standIn: z.boolean(),
});
export type SeatInfo = z.infer<typeof seatSchema>;

/** How long a decision or a pause may take, in milliseconds. After a bid an auction goes on for less than this. */
export const CLOCK = { turn: 45_000, auction: 15_000, trade: 30_000, debt: 60_000, pause: 180_000 };

const clockSchema = z.object({
  kind: z.enum(['turn', 'auction', 'trade', 'debt', 'pause']),
  /** Server time in milliseconds. */
  at: z.int(),
});

const presence = { host: seatIdSchema.nullable(), seats: z.array(seatSchema) };
const clock = { clock: clockSchema.nullable(), now: z.int() };

const snapshotSchema = z.object({
  phase: phaseSchema,
  mode: modeSchema,
  ...presence,
  /** `players[].id` is the ID of a seat above. */
  match: matchSchema.nullable(),
  /** Everything that was paid in this match so far. What comes later is among the events. A server from before 1.0.9 does not say. */
  payments: z.array(eventSchema).default([]),
  /** Only when the match is over. */
  highlights: highlightsSchema.nullable(),
  pausesLeft: z.int(),
  ...clock,
});
export type Snapshot = z.infer<typeof snapshotSchema>;

// ---------------------------------------------------------------- Messages. Client ones are strict: an extra field is refused.

const profile = { name: nicknameSchema, piece: pieceSchema };

const clientMessageSchema = z.discriminatedUnion('t', [
  /** Always first. A known token gives the old seat back, whatever the profile says. */
  z.strictObject({ t: z.literal('hello'), token: tokenSchema.nullable(), ...profile }),
  z.strictObject({ t: z.literal('setProfile'), ...profile }),
  z.strictObject({ t: z.literal('setReady'), ready: z.boolean() }),
  z.strictObject({ t: z.literal('configure'), mode: modeSchema }),
  z.strictObject({ t: z.literal('addBot'), sharp: z.boolean().optional() }),
  /** Your own seat to leave, or as host someone else's in the lobby. */
  z.strictObject({ t: z.literal('removeSeat'), seat: seatIdSchema }),
  /** `finish`: once only bots are left, the host skips to the results. */
  z.strictObject({ t: z.literal(['start', 'pause', 'resume', 'rematch', 'finish']) }),
  z.strictObject({
    t: z.literal('action'),
    /** Chosen by the client. Sending the same one again is harmless. */
    id: z.string().min(1).max(36),
    /** `match.revision` this was based on. */
    revision: z.int().min(0),
    move: moveSchema,
  }),
  z.strictObject({ t: z.literal('emote'), emote: emoteSchema }),
  z.strictObject({ t: z.literal('chat'), text: chatSchema }),
  /** Where the own token is on the Plaza, and the crates it pushed since the last message. Without a place it has left. */
  z.strictObject({ t: z.literal('plazaMove'), at: poseSchema.nullable(), crates: z.array(crateSchema).max(PLAZA.crates) }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;
/** What a client writes: the nickname and own words before they are cleaned. */
export type ClientMessageInput = z.input<typeof clientMessageSchema>;

export const errorCodeSchema = z.enum([
  'notAllowed', // not in this phase, not the host, or not possible yet
  'illegalMove',
  'stale', // based on an old revision; a snapshot follows
  'pieceTaken',
  'roomFull',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

const serverMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('welcome'), seat: seatIdSchema, token: tokenSchema, snapshot: snapshotSchema }),
  z.object({ t: z.literal('snapshot'), snapshot: snapshotSchema }),
  /** What happened, in order, and the state it led to. */
  z.object({ t: z.literal('events'), events: z.array(eventSchema), match: matchSchema, ...clock }),
  z.object({ t: z.literal('presence'), ...presence }),
  z.object({ t: z.literal('clock'), ...clock }),
  z.object({ t: z.literal('emote'), seat: seatIdSchema, emote: emoteSchema }),
  z.object({ t: z.literal('chat'), seat: seatIdSchema, text: z.string() }),
  z.object({ t: z.literal('error'), code: errorCodeSchema, id: z.string().nullable() }),
  z.object({
    t: z.literal('plazaState'),
    /** Whoever moved or left. The own token is among them only when the server put it back. */
    tokens: z.array(z.object({ seat: seatIdSchema, at: poseSchema.nullable() })),
    /** Crates that others pushed. A player who pushed one that is not theirs right now is told where it really is. */
    crates: z.array(crateNewsSchema),
    /** Which of the places have a coin; null when nothing changed. */
    coins: z.array(z.int()).nullable(),
    /** How many coins a player has taken. */
    purses: z.array(z.object({ seat: seatIdSchema, coins: z.int() })),
  }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;
/** What the server writes: without what a page fills in by itself. */
export type ServerMessageInput = z.input<typeof serverMessageSchema>;

/** Close codes the server uses. A browser cannot read the HTTP status of a failed upgrade, so these carry the reason. */
export const CLOSE = {
  badMessage: 4400,
  removed: 4401,
  roomNotFound: 4404,
  replaced: 4408, // the same seat connected from somewhere else
  matchStarted: 4409,
  roomFull: 4410,
  tooFast: 4429,
} as const;

export const MAX_CLIENT_MESSAGE_BYTES = 4096;
export const MAX_MESSAGES_PER_SECOND = 20;

function parse<T>(schema: z.ZodType<T>, raw: string): T | null {
  try {
    return schema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null; // not JSON
  }
}

/** Returns null for anything the server should refuse, including binary and oversized frames. */
export function parseClientMessage(raw: string | ArrayBuffer): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_CLIENT_MESSAGE_BYTES) return null;
  if (new TextEncoder().encode(raw).byteLength > MAX_CLIENT_MESSAGE_BYTES) return null;
  return parse(clientMessageSchema, raw);
}

export function parseServerMessage(raw: string): ServerMessage | null {
  return parse(serverMessageSchema, raw);
}

/** Browsers always send Origin on a POST and on a WebSocket, so a missing one is refused too. */
export function isSameOrigin(request: { url: string; headers: { get(name: string): string | null } }): boolean {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

// ---------------------------------------------------------------- Randomness

/** Uniform integer in [0, limit). Rejects the uneven tail so no value is favoured. */
export function randomBelow(limit: number): number {
  const fair = 2 ** 32 - (2 ** 32 % limit);
  const word = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(word);
    value = word[0]!;
  } while (value >= fair);
  return value % limit;
}

export function newRoomCode(): string {
  let code = '';
  while (code.length < ROOM_CODE_LENGTH) code += ROOM_CODE_ALPHABET[randomBelow(ROOM_CODE_ALPHABET.length)];
  return code;
}
