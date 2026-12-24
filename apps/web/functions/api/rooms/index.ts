import { isSameOrigin, newRoomCode } from '@juragan/protocol';

const ATTEMPTS = 5;
/** In milliseconds. A new room normally answers within half a second. */
const PATIENCE = 2000;

/** POST /api/rooms: picks a free code and creates the room. */
export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const code = newRoomCode();
    // Cloudflare now and then hangs for 12 seconds on a room that is new, and then fails. Another code is another room.
    // If the first one was made after all, it deletes itself like every room that stays empty.
    const status = await env.ROOMS.getByName(code)
      .fetch('https://room/', { method: 'POST', signal: AbortSignal.timeout(PATIENCE) })
      .then((response) => response.status, () => null);
    if (status === 201) return Response.json({ code }, { status: 201 });
    if (status !== null && status !== 409) break; // 409 means the code is taken, so try another
  }
  return Response.json({ error: 'room_unavailable' }, { status: 503 });
};
