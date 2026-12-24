# Phase 11: Patch updates

**Goal:** small, safe improvements to the live game. One version number per patch: 1.0.1, 1.0.2 and so on.

**Read:** `docs/STATUS.md` ("Open items"), `docs/QA.md`, `docs/RELEASE.md`.

## Every patch

1. **Choose.** Problems from real play in `docs/QA.md` come first, then the list below. Few things per patch. Show Roni the plan and wait for his approval.
2. **Build it test-first.** Each change gets a test that fails before it and passes after it, or a before-and-after picture where only a person can judge.
3. **Run everything**: type check, unit tests, both halves of the browser tests, whole matches in Firefox, WebKit and Edge, `node tools/names.ts`. If the server changed, `node tools/cheat.ts` as well.
4. **Release** as `docs/RELEASE.md` says, after asking. Test the live site.
5. **Write it down**: a line in the table below, the state of the item in `docs/QA.md` or `docs/STATUS.md`, then the tag, after asking.

No criterion of `spec/acceptance.md` may get worse. No new packages without asking.

## Patches

| Version | What | State |
|---|---|---|
| 1.0.1 | The camera turns to the side of your token. A build plugin with known weaknesses is gone | built on 2026-12-24, not live yet |

### 1.0.1

1. **The camera turns to the side your token is on.** Today it always looks from the near side, so in close-ups the names on the side rows are sideways and those on the far row are upside down. `docs/screenshots/phase-10/camera-choice.jpg` shows both ways side by side.
   - It applies when your turn starts, and while your token walks round a corner.
   - It takes the short way round and moves smoothly, without a jump at a corner.
   - The view of the whole table stays as it is, so nobody loses their bearings. "Less motion" stays without close-ups. Whoever moves the camera themselves keeps it.
   - Still true afterwards: no panel covers the token (AC-6.8), and the camera does not go through a building, the jar or the glass.
2. **Remove `@preact/preset-vite`.** It brings the six known weaknesses deferred in `docs/QA.md`. Vite reads the same settings from `tsconfig.json` by itself: a trial build on 2026-12-24 without the plugin gave exactly the same files. The line in PRD 5.3 changes with it.

**Done when** the tests prove both, `npm audit` finds nothing, and Roni has played a few turns and is content with how the camera moves.

## Later, or not at all

| Item | Why it is not in 1.0.1 |
|---|---|
| Matches get harsher when players trade a lot | Only bots have shown it so far. Decide when it is noticed in real matches |
| A limit on creating rooms | Needs a domain of one's own, see `docs/QA.md` |
| "Buat ruangan" is slow at times | Not seen again since the fix. Look again if it returns |
