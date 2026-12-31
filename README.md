# Juragan: build kit

A PRD and eleven prompts that take this folder from empty to a 3D online board game on `pages.dev`.

## How to run it

1. Open this folder in Claude Code (the Code tab in the desktop app, or `claude` in a terminal here).
2. Start a new session in **Plan** mode and send:

   ```
   Read @prompts/00-tooling.md and carry it out.
   ```

3. Approve the plan, let it build, look at the result.
4. Start a **new session** for the next phase with the same line and the next file, `@prompts/01-skeleton.md` and so on. Progress is kept in `docs/STATUS.md`, so nothing is lost.

| Phase | Result you can check |
|---|---|
| 00 Tooling | List of your installed plugins, each assigned to a phase |
| 01 Skeleton | A live `pages.dev` page where two browsers see the same server roll |
| 02 Engine | All rules working, proven by tests and 10,000 bot matches |
| 03 Room server | Rooms, turns, timers, reconnect, bots |
| 04 Scene | The 3D board, lighting, camera, loading |
| 05 Match view | A playable match with dice, tokens and buildings |
| 06 Interface | Menus, HUD, trades, settings, keyboard, mouse, touch |
| 07 Audio and polish | Music, effects, day to night |
| 08 Plaza | Walk-around waiting area (can be skipped) |
| 09 Hardening | Performance, leak, browser and failure tests |
| 10 Release | Production deploy and signed-off checklist |
| 11 Patches | Small updates to the live game, one version number each |

`optional-higgsfield-assets.md` replaces the generated models with nicer ones. It spends Higgsfield credits, so it asks first. Run it any time after phase 05.

## What you need

- Node 22.19 or newer, and Git
- A free Cloudflare account. `npx wrangler login` opens a browser window for you to approve.
- An iPhone for the mobile test in phase 09

## Files

- `PRD.md`: what is being built and why
- `spec/acceptance.md`: your acceptance criteria, numbered, with how each is proved
- `spec/board.json`, `spec/cards.json`: the board and cards; edit these to rebalance or rename
- `spec/economy-sim.mjs`: run `node spec/economy-sim.mjs` after changing numbers
- `docs/CLASSIC.md`: the classic rules one by one, and the test that proves each in the mode Klasik
- `docs/RELEASE.md`: how to deploy, how to go back to an older version, and where to watch the free plan
- `CLAUDE.md`: standing rules for Claude Code in this project
