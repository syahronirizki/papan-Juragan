import { z } from 'zod';

// Phase 01 only: just enough to prove one server roll reaches every browser.
// Phase 03 replaces the two message unions with the full list in PRD 5.6.

/** 31 characters that cannot be mistaken for one another: no 0, O, 1, I or L. */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;
export const roomCodeSchema = z.string().regex(/^[2-9A-HJKMNP-Z]{5}$/);

export const createdRoomSchema = z.object({ code: roomCodeSchema });

const dieSchema = z.int().min(1).max(6);
export const rollSchema = z.object({
  /** Counts up from 1 within a room. */
  n: z.int().positive(),
  dice: z.tuple([dieSchema, dieSchema]),
});
export type Roll = z.infer<typeof rollSchema>;

const clientMessageSchema = z.discriminatedUnion('t', [z.object({ t: z.literal('roll') })]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

const serverMessageSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('welcome'), lastRoll: rollSchema.nullable() }),
  z.object({ t: z.literal('rolled'), roll: rollSchema }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;

/** Close codes the server uses. A browser cannot read the HTTP status of a failed upgrade, so these carry the reason. */
export const CLOSE = { badMessage: 4400, roomNotFound: 4404 } as const;

const MAX_CLIENT_MESSAGE_BYTES = 4096;

function parse<T>(schema: z.ZodType<T>, raw: string): T | null {
  try {
    return schema.safeParse(JSON.parse(raw)).data ?? null;
  } catch {
    return null; // not JSON
  }
}

/** Returns null for anything the server should refuse, including binary and oversized frames. */
export function parseClientMessage(raw: string | ArrayBuffer): ClientMessage | null {
  if (typeof raw !== 'string') return null;
  if (new TextEncoder().encode(raw).byteLength > MAX_CLIENT_MESSAGE_BYTES) return null;
  return parse(clientMessageSchema, raw);
}

export function parseServerMessage(raw: string): ServerMessage | null {
  return parse(serverMessageSchema, raw);
}

/** Uniform integer in [0, limit), limit up to 256. Rejects the uneven tail so no value is favoured. */
export function randomBelow(limit: number): number {
  const fair = 256 - (256 % limit);
  const byte = new Uint8Array(1);
  let value: number;
  do {
    crypto.getRandomValues(byte);
    value = byte[0]!;
  } while (value >= fair);
  return value % limit;
}

export function newRoomCode(): string {
  let code = '';
  while (code.length < ROOM_CODE_LENGTH) code += ROOM_CODE_ALPHABET[randomBelow(ROOM_CODE_ALPHABET.length)];
  return code;
}
