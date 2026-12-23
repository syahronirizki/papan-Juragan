# Status

What is finished and what is open. The criteria themselves are in `spec/acceptance.md`.

A row is `passed` only when its Proof column names a test, a measured number or a screenshot. `deferred` needs Roni's agreement. Dates are YYYY-MM-DD.

## Phases

| Phase | State | Date | Notes |
|---|---|---|---|
| 00 Tooling | done | 2026-12-23 | No acceptance IDs in this phase. Tool choices are in `docs/TOOLING.md` |
| 01 Walking skeleton, live on pages.dev | done | 2026-12-23 | Live at https://papan-juragan.pages.dev. Typecheck, 7 unit tests and the build pass; all 9 browser tests pass both locally and against the live site, with the socket on `wss://` at the same host and no Content Security Policy errors |
| 02 Rules engine | done | 2026-12-23 | 91 rule, bot and random-play tests, 10,000 bot matches without an illegal move, stall or negative cash, 98.9% branch coverage. Figures under "Match statistics" |
| 03 Room server | done | 2026-12-23 | 51 tests in the Workers runtime, 11 browser tests. 25 rooms with 100 players: 95% of actions answered within 45 ms locally, no errors. 1.93 rows written per action |
| 04 Board, light, camera, loading | not started | | |
| 05 Playable match in 3D | not started | | |
| 06 Interface and controls | not started | | |
| 07 Audio and polish | not started | | |
| 08 Plaza | not started | | |
| 09 Hardening | not started | | |
| 10 Release | not started | | |

## Open items

| Item | Needed by |
|---|---|
| The live site still runs phase 01, without the origin check and limits of phase 03, until the next deploy | next deploy |
| A script outside a browser can fake `Origin` and create rooms until the free daily quota is used up. Unused rooms delete themselves after 10 minutes. A limit per address needs a Cloudflare setting | 10 |
| `/security-review` needs a git remote, which this repository does not have. Phase 03 was reviewed by hand with the same checklist instead | 09 |
| Players who trade a lot make matches harsher: with bots offering a trade every third turn, 4-player Normal ended with a bankruptcy in 98% of matches instead of 56%. The numbers in `board.json` are unchanged; decide after real matches | 06 |
| Model name of the Android test phone, for `docs/PERF.md` | 09 |

## Rule clarifications

Cases the PRD leaves open. Each takes the simplest reading and has a test in `packages/engine/test`.

- Building, selling, mortgaging, redeeming and trading are allowed at any point of your own turn when no decision is open, so also before rolling. While deciding on a purchase you may sell and mortgage to afford it.
- Leaving Macet with the fee or a Jalan Tikus card before rolling makes it a normal roll, so doubles then do give another roll.
- A booked flight can be given up by rolling instead. That is also what happens when the clock runs out.
- A drawn card goes to the bottom of its deck. A Jalan Tikus card stays out until it is used, or its holder goes bankrupt.
- A card that pays several players pays them one by one in seat order. The first who cannot be paid in full receives everything that is left.
- Before a bankruptcy everything that can be sold or mortgaged is, so a creditor receives cash and mortgaged tiles. Jalan Tikus cards go back to their decks. Cash left from a debt to the bank goes into the pot.
- A player with nothing to sell goes bankrupt at once, without the 60 seconds.
- Passing in an auction is final. Players who cannot afford the next step are dropped. Bids are whole numbers.
- Both sides of a trade must give something, and not cash for cash. A mortgaged tile changes hands with its mortgage and without a fee.
- The free upgrade cannot be declined. When the clock runs out the most valuable one is chosen.
- Half amounts round against the player: sales down, redeeming up.
- Bankrupt players rank below everyone still in the match, the last to go first.

## Room clarifications

- While nobody is connected the match waits and nothing runs. After 2 hours the room deletes itself. Whoever returns first gets a full clock, and the others get a new 60 seconds.
- Managing property does not add time to the turn clock. Each new decision does.
- "Alone against bots" means one person whose seat is not played by a bot. They can pause without limit. Otherwise only the host can pause.
- Leaving on purpose during a match is final: a bot keeps the seat. When the last person leaves, the room closes.
- The host changes only when the host leaves or stays away for 60 seconds, and does not change back.
- `rematch` returns the room to the lobby, where everyone gets ready again.
- Joining twice with the same seat closes the older connection.
- The server also sends `emote`, which PRD 5.6 does not list among its messages.

## Match statistics

`npm run sim 2000`, 18,000 bot matches with trading, against the bankruptcy column of the PRD (allowed difference: 10 points).

| Mode | Players | Turns | Matches with a bankruptcy | PRD | Wins by seat, % |
|---|---|---|---|---|---|
| Cepat | 2 / 3 / 4 | 42 / 49 / 56 | 6 / 13 / 19% | 7 / 14 / 20% | 4p: 26, 26, 24, 24 |
| Normal | 2 / 3 / 4 | 66 / 79 / 88 | 21 / 51 / 63% | 26 / 49 / 56% | 4p: 25, 25, 25, 26 |
| Tuntas | 2 / 3 / 4 | 102 / 118 / 137 | 77 / 100 / 100% | 83 / 97 / 96% | 4p: 25, 25, 24, 26 |

## Proof

### 1. 3D rendering and visual quality

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-1.1 | Render with Three.js WebGLRenderer | 04 | review | open | |
| AC-1.2 | No missing textures, broken materials or artifacts | 04 | e2e, review | open | |
| AC-1.3 | Ambient, directional and point lighting | 04 | review | open | |
| AC-1.4 | Shadows without flicker or acne | 04 | device, review | open | |
| AC-1.5 | PBR materials where appropriate | 04 | review | open | |
| AC-1.6 | Correct perspective, FOV and clipping planes | 04 | review | open | |
| AC-1.7 | Consistent position, rotation and scale | 04 | unit | open | |
| AC-1.8 | Consistent look across resolutions | 09 | e2e | open | |
| AC-1.9 | Post-processing without significant slowdown | 09 | device | open | |
| AC-1.10 | No z-fighting, clipping or stretched textures | 04 | review | open | |

### 2. Performance

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-2.1 | Stable 60 FPS on desktop | 09 | device | open | |
| AC-2.2 | 30–60 FPS on mobile | 09 | device | open | |
| AC-2.3 | Delta time, not per-frame movement | 04 | unit | open | |
| AC-2.4 | No unnecessary draw calls | 04 | e2e | open | |
| AC-2.5 | InstancedMesh for repeated objects | 04 | review | open | |
| AC-2.6 | Frustum culling | 04 | unit | open | |
| AC-2.7 | Optimised geometry and textures | 04 | unit | open | |
| AC-2.8 | Texture size fits viewing distance | 04 | unit | open | |
| AC-2.9 | Dispose unused resources | 04 | e2e | open | |
| AC-2.10 | No progressive leaks | 09 | e2e | open | |
| AC-2.11 | Stable in intensive scenes | 09 | device | open | |
| AC-2.12 | Initial load 5 s or less | 09 | e2e | open | |
| AC-2.13 | No sustained severe drops | 09 | device | open | |

### 3. Mechanics and physics

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-3.1 | Movement responds to input | 05, 08 | e2e | open | |
| AC-3.2 | Collision between players, objects, boundaries | 05, 08 | unit | open | |
| AC-3.3 | Gravity, jumping, acceleration | 05, 08 | unit | open | |
| AC-3.4 | Nothing passes through solids | 05, 08 | unit | open | |
| AC-3.5 | Physics independent of frame rate | 05, 08 | unit | open | |
| AC-3.6 | Win and lose conditions | 02 | unit | passed | `packages/engine/test/money.test.ts`, "the end of a match" and "debt" |
| AC-3.7 | NPC behaviour follows its logic | 02 | unit | passed | `packages/engine/test/matches.test.ts`, 10,000 matches, and `bots.test.ts` |
| AC-3.8 | Collectibles and rewards | 02, 08 | unit | open | Salary, pot and cards pass: `packages/engine/test/turn.test.ts`, "rolling and moving", "tiles" and "cards". Coins in the Plaza are phase 08 |
| AC-3.9 | Menu, gameplay, pause, game over transitions | 03, 06 | unit, e2e | open | Server side passes: `apps/server/test/match.test.ts`, "refuses every step that does not fit the phase". Screens are phase 06 |

### 4. Controls

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-4.1 | Keyboard | 06 | e2e | open | |
| AC-4.2 | Mouse camera and interaction | 06 | e2e | open | |
| AC-4.3 | Touch | 06, 08 | e2e, device | open | |
| AC-4.4 | No stuck input after focus loss | 06 | e2e | open | |
| AC-4.5 | Shortcuts do not fight the browser | 06 | e2e | open | |
| AC-4.6 | Responsive under heavy rendering | 09 | device | open | |
| AC-4.7 | Configurable | 06 | e2e | open | |
| AC-4.8 | Clear instructions | 06 | review | open | |

### 5. Camera and animation

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-5.1 | Smooth camera | 04 | review | open | |
| AC-5.2 | Interpolated transitions | 04 | unit | open | |
| AC-5.3 | Smooth player animation changes | 05 | review | open | |
| AC-5.4 | AnimationMixer uses delta time | 05 | unit | open | |
| AC-5.5 | No wrong overlaps | 05 | unit | open | |
| AC-5.6 | Facing matches movement | 05 | unit | open | |
| AC-5.7 | Camera stays out of geometry | 04 | unit | open | |
| AC-5.8 | Animation in sync with game state | 05 | e2e | open | |

### 6. Interface

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-6.1 | Main menu | 06 | e2e | open | |
| AC-6.2 | HUD shows what matters | 06 | e2e | open | |
| AC-6.3 | Health, stamina, score, timer, objectives | 06 | e2e | open | |
| AC-6.4 | Pause suspends gameplay | 06 | e2e | open | |
| AC-6.5 | Correct results screens | 06 | e2e | open | |
| AC-6.6 | Meaningful loading progress | 04 | e2e | open | |
| AC-6.7 | Settings | 06 | e2e | open | |
| AC-6.8 | Readable, not obstructing | 06 | e2e | open | |
| AC-6.9 | UI does not trigger gameplay | 06 | e2e | open | |

### 7. Audio

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-7.1 | Music follows state | 07 | review | open | |
| AC-7.2 | Effects at the right events | 07 | unit | open | |
| AC-7.3 | Volume configurable | 07 | e2e | open | |
| AC-7.4 | Autoplay rules respected | 07 | e2e | open | |
| AC-7.5 | Suspends with the game | 07 | e2e | open | |
| AC-7.6 | No uncontrolled overlap | 07 | unit | open | |

### 8. Loading and assets

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-8.1 | Loading does not block the app | 04 | e2e | open | |
| AC-8.2 | GLTF/GLB loads correctly | 04 | unit | open | |
| AC-8.3 | Material and texture references resolve | 04 | e2e | open | |
| AC-8.4 | Progress reflects real status | 04 | unit | open | |
| AC-8.5 | Failed requests handled | 04 | e2e | open | |
| AC-8.6 | Compression where useful | 04 | unit | open | |
| AC-8.7 | Caching | 01, 09 | e2e | open | First half passes locally and on the live site: `e2e/skeleton.spec.ts`, "AC-8.7 hashed files are cached for a year, HTML is revalidated". The size of a second visit is phase 09 |
| AC-8.8 | Release unused assets | 04, 08 | e2e | open | |

### 9. Compatibility

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-9.1 | Chrome, Firefox, Edge, Safari | 09 | e2e, device | open | |
| AC-9.2 | Detect WebGL | 04 | e2e | open | |
| AC-9.3 | Fallback message | 04 | e2e | open | |
| AC-9.4 | Resize updates renderer and camera | 04 | e2e | open | |
| AC-9.5 | Pixel ratio managed | 04 | unit | open | |
| AC-9.6 | Fullscreen | 06 | e2e | open | |
| AC-9.7 | Orientation changes | 06 | e2e | open | |
| AC-9.8 | Context loss and restore | 09 | e2e | open | |

### 10. Security and stability

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-10.1 | Assets from trusted sources | 01 | e2e | passed | `e2e/skeleton.spec.ts`, "AC-10.1 everything comes from our own host, and the browser blocks the rest", locally and on the live site |
| AC-10.2 | User input validated | 03 | unit | passed | `apps/server/test/tampering.test.ts`; the page checks the name and code with the same schemas |
| AC-10.3 | Server-side validation | 03 | unit | passed | `apps/server/test/tampering.test.ts`, "cannot move for someone else, out of order, or with an old revision" |
| AC-10.4 | Client state is not authoritative | 03 | unit | passed | `apps/server/test/tampering.test.ts`, "cannot send dice, cash or anything else outside the protocol" |
| AC-10.5 | WSS/HTTPS only | 03 | unit | passed | `apps/server/test/tampering.test.ts` and `e2e/skeleton.spec.ts`, "other websites" |
| AC-10.6 | Network failure does not crash rendering | 05 | e2e | open | |
| AC-10.7 | Tab suspension and resumption | 05 | e2e | open | |
| AC-10.8 | No critical errors or unhandled exceptions | 01 | e2e | passed | `e2e/fixtures.ts` applies it to every test; the two "AC-10.8 the shared fixture" tests in `e2e/skeleton.spec.ts` prove that it catches both kinds and fails the test |

### 11. Testing

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-11.1 | From first load to completion | 06 | e2e | open | |
| AC-11.2 | All movement and interaction | 06 | e2e | open | |
| AC-11.3 | Collision edge cases | 08 | unit | open | |
| AC-11.4 | High object counts | 09 | device | open | |
| AC-11.5 | 30-minute sessions | 09 | e2e | open | |
| AC-11.6 | Resize and orientation | 09 | e2e | open | |
| AC-11.7 | Context loss | 09 | e2e | open | |
| AC-11.8 | Asset failures and network interruptions | 09 | e2e | open | |
| AC-11.9 | Keyboard, mouse, touch | 09 | e2e | open | |
| AC-11.10 | No critical bugs before release | 10 | review | open | |

### 12. Definition of done

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-12.1 | Core mechanics work | 10 | see spec | open | |
| AC-12.2 | Visual standard met | 10 | see spec | open | |
| AC-12.3 | Performance targets met | 10 | see spec | open | |
| AC-12.4 | No progressive leaks | 10 | see spec | open | |
| AC-12.5 | Controls work | 10 | see spec | open | |
| AC-12.6 | Physics and collisions pass QA | 10 | see spec | open | |
| AC-12.7 | Responsive behaviour | 10 | see spec | open | |
| AC-12.8 | Browser compatibility | 10 | see spec | open | |
| AC-12.9 | No critical or high bugs | 10 | see spec | open | |
| AC-12.10 | Loading, pause, restart, victory, game over | 10 | see spec | open | |
