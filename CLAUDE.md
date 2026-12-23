# Juragan

3D online property board game for 2–4 players. Three.js client on Cloudflare Pages, room server on a Worker with Durable Objects.

## Read first
- `PRD.md`: what to build and the decisions already made
- `spec/board.json`, `spec/cards.json`: source of truth for numbers and card text
- `spec/acceptance.md`: acceptance criteria with IDs
- `docs/STATUS.md`: what is finished and what is open
- `docs/TOOLING.md`: which installed plugin, skill or MCP server to use for what

## How to run a phase
When asked to carry out a file from `prompts/`:
1. Read `docs/STATUS.md` and `docs/TOOLING.md` if they exist, then the PRD sections and acceptance rows the phase names.
2. Check that the previous phase is marked done. If not, say what is missing and ask whether to continue.
3. Write a short plan: files, order, and the test or measurement that will prove each acceptance ID. Wait for approval.
4. Build it, using the plugins that `docs/TOOLING.md` assigns to this phase.
5. Run every check under "Done when". Fix what fails and run them again.
6. Update `docs/STATUS.md`: phase, date, each acceptance ID with its proof, and anything left open.
7. Commit, then stop. Report what works, what does not, and what Roni should look at himself.

## Working rules
- Work on one phase at a time from `prompts/`. Do not start the next phase unasked.
- Pin the exact versions in PRD 5.3. If one fails to install or is withdrawn, say so and propose a replacement; do not upgrade quietly.
- Your training data may be older than these libraries. Check current docs before using an API of three, wrangler, vitest or Rapier. The Workers test package is `@cloudflare/vitest-plugin`, not `vitest-pool-workers`.
- A criterion is done only when its proof exists: a passing test, a measured number or a screenshot. Never mark one done from reading code.
- Never report FPS from a headless browser. Software rendering says nothing about real devices.
- If the PRD is wrong or contradicts itself, stop and ask. Do not work around it.

## Code rules
- TypeScript strict, no `any` outside tests, ES modules.
- `packages/engine` stays pure: no DOM, network, `Date` or `Math.random`.
- The server is the only authority. The client never computes dice, cash or ownership.
- No `setTimeout` or `setInterval` in `apps/server`. Use the single Durable Object alarm.
- Everything created in Three.js has an owner that disposes it.
- No allocation inside the frame loop. Reuse vectors, quaternions and matrices.
- Interface text goes through the `id` / `en` dictionary, never inline.
- Never use the Monopoly name, characters, place names, card text or artwork.

## Commands
Phase 01 creates these; keep them working: `npm run dev`, `npm test`, `npm run typecheck`, `npm run e2e`, `npm run build`, `npm run deploy:server`, `npm run deploy:web`.

## Git
- Conventional commits, small and focused.
- Never add `Co-Authored-By` or any AI attribution to commits, pull requests or merge requests.
- Ask before pushing or deploying.
