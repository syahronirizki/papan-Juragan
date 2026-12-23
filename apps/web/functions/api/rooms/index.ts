import { isSameOrigin, newRoomCode } from '@juragan/protocol';

const ATTEMPTS = 5;

/** POST /api/rooms: picks a free code and creates the room. */
export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  if (!isSameOrigin(request)) return new Response(null, { status: 403 });
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const code = newRoomCode();
    const { status } = await env.ROOMS.getByName(code).fetch('https://room/', { method: 'POST' });
    if (status === 201) return Response.json({ code }, { status: 201 });
    if (status !== 409) break; // 409 means the code is taken, so try another
  }
  return Response.json({ error: 'room_unavailable' }, { status: 503 });
};
