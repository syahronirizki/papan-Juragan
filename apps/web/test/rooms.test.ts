// POST /api/rooms, with a stand-in for the rooms: Cloudflare sometimes hangs or fails on a room that is new.
import { expect, test } from 'vitest';
import { onRequestPost } from '../functions/api/rooms/index.ts';

type Room = (init: RequestInit) => Promise<Response>;
const answers = (status: number): Room => async () => new Response(null, { status });
const fails: Room = async () => {
  throw new Error('internal error');
};
const hangs: Room = ({ signal }) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));

async function create(...rooms: Room[]) {
  const asked: string[] = [];
  const ROOMS = { getByName: (code: string) => ({ fetch: (_: string, init: RequestInit) => rooms[Math.min(asked.push(code), rooms.length) - 1]!(init) }) };
  const request = new Request('https://game.test/api/rooms', { method: 'POST' });
  Object.defineProperty(request, 'headers', { value: new Headers({ Origin: 'https://game.test' }) });
  const response = (await onRequestPost({ env: { ROOMS }, request } as any)) as Response;
  return { status: response.status, body: await response.json(), asked };
}

test.each([
  ['is taken', answers(409)],
  ['fails', fails],
  ['does not answer', hangs],
])('a room that %s is left alone, and the next code is tried', async (_, first) => {
  const { status, body, asked } = await create(first, answers(201));
  expect(status).toBe(201);
  expect(asked).toHaveLength(2);
  expect(asked[0]).not.toBe(asked[1]);
  expect(body).toEqual({ code: asked[1] });
});

test('it gives up after a few codes, with an answer the page understands', async () => {
  const { status, asked } = await create(fails);
  expect(status).toBe(503);
  expect(asked).toHaveLength(5);
});
