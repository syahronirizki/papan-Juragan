# Phase 01: Walking skeleton, live on pages.dev

**Goal:** prove the whole path in production before any game exists. Two browsers open the public URL, join the same room and see the same server roll.

**Read:** PRD 5.1, 5.2, 5.3, 5.8. **Delivers:** AC-10.1, AC-10.8, first half of AC-8.7.

## Ask Roni first

The Pages project name. It becomes the public address. Suggest `juragan`, then `juragan-game`. Use it in place of `juragan` everywhere, with `<name>-server` for the Worker.

## Build

1. The workspace layout from PRD 5.2 with the exact versions from 5.3.
2. `apps/server`: a `GameRoom` Durable Object with hibernating sockets, automatic ping/pong, a stored last roll, and one alarm. Use the config in PRD 5.1.
3. `apps/web`: a Vite and Preact page with a room code field and a Roll button, plus one lit, rotating Three.js cube so the 3D bundle is exercised.
4. Pages Functions: `POST /api/rooms` and `GET /api/rooms/:code/ws`. Forward the upgrade request to the Durable Object unchanged.
5. `public/_headers`: Content Security Policy from PRD 5.8, `immutable` caching for `/assets/*`, revalidation for HTML. Self-host the two fonts.
6. Root scripts named in `CLAUDE.md`. `npm run dev` starts the server on 8787, then `wrangler pages dev` on 8788, and must work on Windows as well as macOS.
7. Tests: one Vitest test in the Workers runtime with `@cloudflare/vitest-plugin`; one Playwright test with two browser contexts in one room. Add a shared fixture that fails any test on `pageerror` or `console.error`.
8. `.claude/launch.json` so the preview panel can start the dev server.

## Deploy

Ask before running these. Roni signs in himself with `npx wrangler login`; never ask him to paste a token.

```
npx wrangler deploy                                   # in apps/server, always first
npx wrangler pages project create <name> --production-branch main
npm run build && npx wrangler pages deploy            # in apps/web, so functions/ is picked up
```

## Watch out

- Pages fails to deploy if the Worker it binds to does not exist yet.
- `wrangler pages deploy` only finds `functions/` in the folder it runs from.
- If you add an `env.preview` block, repeat every binding inside it. Bindings are not inherited.
- Do not run `wrangler pages download config`. It overwrites the local file.

## Done when

- `npm test`, `npm run typecheck`, `npm run e2e` and `npm run build` pass
- The Playwright two-browser test also passes against the production URL
- The socket on the live site is `wss://` on the same host
- No Content Security Policy violations in the console
