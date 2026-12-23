import { roomCodeSchema } from '@juragan/protocol';

/** GET /api/rooms/:code/ws: hands the upgrade to the room, unchanged. The room checks Origin. */
export const onRequestGet: PagesFunction<Env, 'code'> = async ({ env, params, request }) => {
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
  const code = roomCodeSchema.safeParse(params.code);
  if (!code.success) return new Response(null, { status: 400 });
  return env.ROOMS.getByName(code.data).fetch(request);
};
