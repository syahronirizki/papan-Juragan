# Status

What is finished and what is open. The criteria themselves are in `spec/acceptance.md`.

A row is `passed` only when its Proof column names a test, a measured number or a screenshot. `deferred` needs Roni's agreement. Dates are YYYY-MM-DD.

## Phases

| Phase | State | Date | Notes |
|---|---|---|---|
| 00 Tooling | done | 2026-12-23 | No acceptance IDs in this phase. Tool choices are in `docs/TOOLING.md` |
| 01 Walking skeleton, live on pages.dev | done | 2026-12-23 | Live at https://papan-juragan.pages.dev. Typecheck, 7 unit tests and the build pass; all 9 browser tests pass both locally and against the live site, with the socket on `wss://` at the same host and no Content Security Policy errors |
| 02 Rules engine | done | 2026-12-23 | 91 rule, bot and random-play tests, 10,000 bot matches without an illegal move, stall or negative cash, 98.9% branch coverage. Figures under "Match statistics" |
| 03 Room server | done | 2026-12-23 | 54 tests in the Workers runtime, 11 browser tests. Corrected on 2026-12-24, see "An alarm that came early" under "Technical notes". 25 rooms with 100 players: 95% of actions answered within 45 ms locally, no errors. 1.93 rows written per action |
| 04 Board, light, camera, loading | done | 2026-12-23 | 114 unit and asset tests, 19 browser tests for the scene. All three levels are inside their budgets: 74, 58 and 33 draw calls. Screenshots and critique under "How the board looks". Frames per second were measured in phase 09, see `docs/PERF.md` |
| 05 Playable match in 3D | done | 2026-12-23 | 143 unit and asset tests for the page, 40 browser tests. Two browsers play a full Cepat match, and the board equals the server's state after every turn. Recorded 4-player matches with all 26 kinds of events need no correction either. The controls are plain placeholders until phase 06. Live since 2026-12-23 at https://papan-juragan.pages.dev, where all 40 browser tests pass as well |
| 06 Interface and controls | done | 2026-12-24 | 191 unit and asset tests for the page, 131 browser tests. Whole Cepat matches by mouse, keyboard and touch, using only what can be seen; one test for each of the 21 actions and 9 kinds of tile; no accessibility problem on any of the 22 screens. Closed on 2026-12-24: Roni played a match with someone else and reported that it went smoothly, see `docs/QA.md`. Live since 2026-12-24 at https://papan-juragan.pages.dev, where 130 of the 131 browser tests passed; the other one waited more than 10 seconds for a new room, which matches the fault under "Open items". After the fix the 46 tests that use real rooms or cover the screens pass there |
| 07 Audio and polish | done | 2026-12-24 | 21 effects and 4 pieces of music, all made by code, 1.41 MB together and loaded after the board. 253 unit and asset tests for the page, 103 in the Workers runtime, 153 browser tests. Lanterns, counting money, a camera reaction to big rents, confetti and six emotes. Roni listened to all 25 sounds and kept them. A film of two minutes was reviewed from its pictures and its list of sounds, see "How a match sounds". Live since 2026-12-24 at https://papan-juragan.pages.dev, where 151 of the 153 browser tests passed. The other two expected a busy page to draw faster than it did; they were corrected and then passed there five times in a row |
| 08 Plaza | done | 2026-12-24 | A fenced square with a banyan, two food carts, a ramp, five crates and coins, for the time in the lobby. 358 unit and asset tests for the page, 73 in the Workers runtime, all 168 browser tests pass. At most 60 draw calls. Four browsers with 150 ms of added delay each way see each other move without leaps; the longest standstill was 118 ms. Pictures in `docs/screenshots/phase-08`. Live since 2026-12-24 at https://papan-juragan.pages.dev, where 167 of the 168 browser tests passed. The other one compared where a token stands down to a millionth of a unit; it was corrected and then passed there five times in a row |
| 09 Hardening | done | 2026-12-24 | Done: leak tests, loading, failures in the middle of a turn, whole matches in Chromium, Edge, Firefox and WebKit, five window sizes, security review with a cheating client, code review. All 192 browser tests pass, among them the restart test, which runs alone; the two leak tests passed separately. All 539 unit and asset tests pass. The page is live since 2026-12-24 with `?bench` and the fix from the code review; 50 browser tests pass on the live site after the third speed fix. `?bench` on the laptop led to three speed fixes, see `docs/PERF.md`; laptop, iPhone and MacBook now meet every target. Roni checked Safari on the MacBook, the Plaza on the iPhone and the shadows on all three, and reported that everything is good |
| 10 Release | done | 2026-12-24 | Plan approved by Roni on 2026-12-24. Done: audit of all 107 criteria, code review and security review of everything new, details for sharing with a preview picture (`e2e/sharing.spec.ts`), no name of anybody else in the 96 published files (`tools/names.ts`), `docs/RELEASE.md`. All 196 browser tests, the restart test, 539 unit and asset tests and 195 attempts of the cheating client pass. One of the browser tests failed in the full run, because it wanted to see one exact second of the clock on a busy computer; the test was corrected and then passed ten times in a row. Live since 2026-12-24 at https://papan-juragan.pages.dev, server version `b2af6ec6`, page `d7b2a346`; 89 browser tests pass there. All 107 criteria are passed; two items that are not criteria are deferred with Roni's agreement, see `docs/QA.md`. Roni played a match with someone else and reported that it went smoothly; whether it was on two networks and on a phone was not noted. Tagged `v1.0.0` on 2026-12-24 |
| 11 Patch updates | 1.0.18 live | 2027-01-03 | **1.0.18:** a dead connection is noticed within seconds, a move that takes long says so, and the keyboard focus comes back in Safari. All 499 browser tests pass in Chromium at the first go, and 936 unit and asset tests. Live since 2027-01-03 at https://papan-juragan.pages.dev, where 492 of 499 browser tests pass at the first go and six more when repeated; the other one waits for a better line, see "Open items". Roni played a match with it on 2027-01-03 and had it tagged. Proof under "Patch 1.0.18". **1.0.17:** Gaji is 200, and whoever cannot pay may borrow from the bank. 494 of 496 browser tests pass in Chromium at the first go and the other two after the tests were corrected, and 932 unit and asset tests. Live since 2027-01-02 at https://papan-juragan.pages.dev, where 480 of 496 browser tests pass at the first go and 13 more when repeated; the other three wait for a better line, see "Open items". Roni played a match with it on 2027-01-02 and had it tagged. Proof under "Patch 1.0.17". **1.0.16:** the page keeps its normal size when the phone goes from lying to upright. All 477 browser tests pass in Chromium at the first go, and 905 unit and asset tests. Roni tried it on his iPhone before the release, and the size stays normal. Live since 2027-01-02 at https://papan-juragan.pages.dev, where 471 of 477 browser tests pass at the first go and two more when repeated. The other four are still to be repeated on a better line, see "Open items". Roni played a match with it on 2027-01-02 and had it tagged. Proof under "Patch 1.0.16". **1.0.15:** turning the phone brings an enlarged page back to its normal size, with every button in its place, and two fingers on a panel no longer enlarge the page during a match. All 470 browser tests pass in Chromium, and 905 unit and asset tests. Roni tried it on his own phone before the release, and it works. Live since 2027-01-02 at https://papan-juragan.pages.dev, where 467 of 470 browser tests pass at the first go and the other three when repeated. Roni played a match with it on 2027-01-02 and had it tagged. Proof under "Patch 1.0.15". **1.0.14:** eight new characters, a sign above the token that says where one has landed, building in every city of one's own after one lap in Normal with a Landmark above Mal, and messages in one's own words. In the last full run 456 of 458 browser tests passed; the other two measure time, failed while the computer was slow, and passed three times out of three alone. The restart test; 905 unit and asset tests; whole matches, Klasik, giving up and everything new in Firefox, WebKit and Edge, 76 each; the page of 1.0.13 with the new server, 50 tests, and four whole matches of Normal with both pages in one room. 30 minutes of Klasik took 7.5% more memory and ten matches of Cepat 6.6%, with a limit of 10%; 486 attempts of the cheating client without success; the names check, and `npm audit --omit=dev` finds nothing. Live since 2027-01-01 at https://papan-juragan.pages.dev, where 453 of 458 browser tests pass at the first go. Two of the other five were too hasty and were corrected, and three depend on a steady line or a computer with nothing else to do; see "Patch 1.0.14". Roni played a match with it by 2027-01-02 and had it tagged. Proof under "Patch 1.0.14". **1.0.13:** every press counts, also in an auction where somebody else was quicker, and everybody keeps the results until they have read them. In the full run 437 of 442 browser tests passed. Two of the other five expected the old behaviour and were corrected; three waited in vain for a new room while 80 measuring rooms ran on the same computer. All five pass since. The restart test; 798 unit and asset tests; whole matches, Klasik, giving up and the new tests in Firefox, WebKit and Edge, 60 each; the page of 1.0.12 with the new server, 49 tests, and two more with both pages in one room. With the new server no "Mundur" is lost while the auction is open, with the old one 26% to 65% were. 30 minutes of Klasik took 7.1% more memory and ten matches of Cepat 4.1%, with a limit of 10%; 446 attempts of the cheating client without success; the names check, and `npm audit --omit=dev` finds nothing. Live since 2027-01-01 at https://papan-juragan.pages.dev, where 439 of 442 browser tests pass at the first go. The other three depend on a steady line and passed when repeated, two of them not every time; see "Patch 1.0.13". Roni played a match with it on 2027-01-01 and had it tagged. Proof under "Patch 1.0.13". **1.0.12:** a button "Menyerah" for whoever has no chance left. One stays in the room, can watch, sees the results and plays the rematch, and with two players the match ends at once. "Keluar" says what it really does. All 427 browser tests pass at the first go, among them 19 new ones, and the restart test; 794 unit and asset tests; whole matches, Klasik and giving up in Firefox, WebKit and Edge, 46 each; the page of 1.0.11 with the new server, 47 tests, and two more with both pages in one room. 30 minutes of Klasik took 5.8% more memory and ten matches of Cepat 3.8%, with a limit of 10%; 446 attempts of the cheating client without success; the names check, and `npm audit --omit=dev` finds nothing. Live since 2027-01-01 at https://papan-juragan.pages.dev, where 424 of 427 browser tests pass at the first go and the other three when repeated. Roni played a match with it on 2027-01-01 and had it tagged. Proof under "Patch 1.0.12". **1.0.11:** the game loads on a poor line, with 3.17 MB for a first visit instead of 5.09 MB, and the dice play recorded throws. All 408 browser tests pass at the first go, and the restart test; 775 unit and asset tests; whole matches, Klasik and loading in Firefox, WebKit and Edge, 38 each. One of them failed in WebKit at first: it counted scripts that a private window of WebKit fetches a second time, was corrected and passes. 30 minutes of Klasik took 7.0% more memory and ten matches of Cepat 4.6%, with a limit of 10%; 426 attempts of the cheating client without success; the names check, and `npm audit --omit=dev` finds nothing. Live since 2027-01-01 at https://papan-juragan.pages.dev, where 407 of 408 browser tests pass; the other one needs a steady line, see "Open items". Roni played a match with it on 2027-01-01 and had it tagged. Proof under "Patch 1.0.11". **1.0.10:** a board of 40 tiles for Klasik, with two utilities and the choice at the income tax, so that all 125 criteria of the classic rules hold. The three other modes are unchanged. In the full run 403 of 404 browser tests passed; the other one failed because of a change to a helper of the tests, and passes since that was corrected. The restart test passes too, and so do 759 unit and asset tests; whole matches and the Klasik tests in Firefox, WebKit and Edge, 34 each, two of them in WebKit after the tests were corrected; 30 minutes of Klasik took 5.0% more memory and ten matches of Cepat 2.9%, with a limit of 10%; 426 attempts of the cheating client without success. Live since 2026-12-31 at https://papan-juragan.pages.dev, where 402 of 404 browser tests pass; the other two need a steady line and are still to be repeated, see "Open items". Roni played a match with it on 2026-12-31 and had it tagged. Proof under "Patch 1.0.10". **1.0.9:** the classic rules in full for Klasik, except the utilities and the choice for the income tax: houses and hotels with a stock, bankruptcy, a tenth for mortgaged land that changes hands, no last round, dice that decide who starts. In all modes a list of every payment, and the reason when something is not possible. All 380 browser tests pass on the final code, and the restart test. In the first full run five failed: two counted files and had to learn the five new models, two found the deed whose text the keyboard could not reach, which is repaired, and one about holding a button got too few steps on a busy computer and passed five times in a row alone; 712 unit and asset tests; whole matches, a rematch and the Klasik tests in Firefox, WebKit and Edge (16 each; in WebKit one new test missed a third of a pixel, was corrected and then passed); both leak tests, the long one with Klasik; 205 attempts of the cheating client without success. Live since 2026-12-31 at https://papan-juragan.pages.dev, where 378 of 380 browser tests pass; the other two need a steady line and are still to be repeated, see "Open items". Roni played a match with it on 2026-12-31 and had it tagged. Proof under "Patch 1.0.9". **1.0.8:** a stronger bot that the host can add, a building dialog that stays open for several buildings, and no button any more that changes under the finger. All 355 browser tests pass on the final code, among them 15 new ones, and the restart test. In the full run before that one test about greetings failed: a digit pressed within a few milliseconds after the list is ready again was lost. That was older than this patch; it was shown on purpose with a new test and repaired. 619 unit and asset tests; whole matches in Firefox, WebKit and Edge (4 of 4 each), and the 13 new tests about bots, building and the digit in Firefox and WebKit; 205 attempts of the cheating client without success; the names check, and `npm audit` finds nothing. Live since 2026-12-26 at https://papan-juragan.pages.dev, where 246 browser tests pass. Before the page went up, 31 tests passed with the page of 1.0.7 and the new server. Roni played a match with it on 2026-12-27 and had it tagged. Proof under "Patch 1.0.8". **1.0.7:** trading shows what a tile is good for, the token of others sets off while the total is still there, and a button leads straight to the results once only bots are left. All 340 browser tests pass, among them 13 new ones, and the restart test. Both full runs, one before and one after the last correction, had one failure, each time another test and each time with both halves of the suite running at once: holding + in the trading dialog gave 60 instead of at least 70, and on the Plaza a player went 0.0505 units too far in one picture instead of less than 0.05. Each passed in the other full run and five times in a row alone, and holding + is as quick as on the live page of 1.0.6, also on a processor slowed down six times. 605 unit and asset tests; whole matches in Firefox, WebKit and Edge (4 of 4 each), and the 24 new or changed tests about trading, the total and the button in Firefox and WebKit; 199 attempts of the cheating client without success; the names check, and `npm audit` finds nothing. Live since 2026-12-26 after Roni's approval, where 231 of 231 browser tests pass: server version `927bd998` (before that `1557e146`), page deployment `16e76841`. Before the page followed, the old page was tried with the new server: 23 of 24. In the other one a whole match went right, but ended so early that a player had stood on only 8 tiles, and the test wanted more; by chance that happens once in 270 matches. It counts the tiles of both players now. Roni played a match with it on 2026-12-26 and had it tagged. Proof under "Patch 1.0.7". **1.0.6:** a fourth mode with the classic rules, owners that can be seen from afar, more details on every screen, a camera that follows everybody, the total of the dice in a puff of smoke, and two new characters. All 327 browser tests pass, among them 60 new ones, and the restart test. In the full run four of them failed at first, because they counted the old way: two expected 24 models and textures instead of 26, and the ones about emotes took hidden clouds of smoke for speech bubbles. Only these tests were corrected, and they passed afterwards. After that the flags on roofs became larger, and the 38 tests about owners, cards and the scene ran once more. 595 unit and asset tests; whole matches in Firefox, WebKit and Edge (4 of 4 each), and the new tests in Firefox and WebKit, see "Patch 1.0.6"; 195 attempts of the cheating client without success; `npm audit` finds nothing. Live since 2026-12-26 after Roni's approval, where 218 of 218 browser tests pass: page deployment `7e055598`, and a new server for the first time since 1.0.0, version `1557e146` (before that `b2af6ec6`). Before the page followed, the old page was tried with the new server: 10 of 10. Roni played a match with it on 2026-12-26 and had it tagged. Proof under "Patch 1.0.6". **1.0.5:** the board can play twice as fast, arrows on the deed lead to the next tile, and the board is drawn half as often while nothing moves. All 267 browser tests pass, among them 8 new ones, and the restart test; 555 unit and asset tests; whole matches in Firefox, WebKit and Edge (4 of 4 each); the names check, and `npm audit` finds nothing. Live since 2026-12-25 after Roni's approval, page deployment `bfc2779b`, where 160 of 160 browser tests pass. The server is unchanged and still the version of 1.0.0. Roni played a match with it on 2026-12-25 and had it tagged. Proof under "Patch 1.0.5". **1.0.4:** everything fits on a phone that lies down, back stays in the game, the entrance leads back to a seat, and holding + or − goes on by itself. 258 of 259 browser tests passed at the first go, among them 41 new ones. The other one is about the Plaza, which this patch does not touch: with both halves of the suite running at once all four players saw each other stand still for 300 ms in the same moment, and the limit is just under 300. Alone it passed five times in a row. The restart test; 555 unit and asset tests; whole matches in Firefox, WebKit and Edge (4 of 4 each); the names check, and `npm audit` finds nothing. Live since 2026-12-25 after Roni's approval, page deployment `17b6b583`, where 152 of 152 browser tests pass. The server is unchanged and still the version of 1.0.0. Roni played a match with it on 2026-12-25 and had it tagged. Proof under "Patch 1.0.4". **1.0.3:** a tap on a player shows net worth, place and tiles, the leader has a mark, and the last round is announced. All 218 browser tests pass, among them 11 new ones, and the restart test; 555 unit and asset tests; whole matches in Firefox, WebKit and Edge (4 of 4 each); the names check, and `npm audit` finds nothing. Live since 2026-12-24 after Roni's approval, page deployment `c01969d6`. There 109 of 112 browser tests passed at the first go. The other three waited more than 45 seconds for the files of the board, all between 23:58 and 00:01 and in separate browsers; the code that loads them is the same as in 1.0.2, and afterwards each passed five times in a row. So it was most likely the connection of the laptop. The server is unchanged and still the version of 1.0.0. Proof under "Patch 1.0.3". **1.0.2:** the screen stays on during a match, the tab says when it is your turn, and the round at the top opens a list of what happened. 207 browser tests pass, among them 10 new ones and one that was corrected on the way, because it tapped on the round as a place where nothing happens; the restart test; 549 unit and asset tests; whole matches in Firefox, WebKit and Edge (4 of 4 each); the names check, and `npm audit` finds nothing. Live since 2026-12-24 after Roni's approval, page deployment `8ec9ce4e`, where 105 of 105 browser tests pass. The server is unchanged and still the version of 1.0.0. Proof under "Patch 1.0.2". **1.0.1:** the camera turns to the side your token is on, so the names around it are upright; the build plugin with six known weaknesses is gone. All 197 browser tests and the restart test pass, 544 unit and asset tests, whole matches in Firefox, WebKit and Edge (4 of 4 each), the names check, and `npm audit` finds nothing. Live since 2026-12-24 after Roni's approval, page deployment `6a3a08b7`, where 98 of 98 browser tests pass. The server is unchanged and still the version of 1.0.0. See `prompts/11-patch.md` |

## Open items

| Item | Needed by |
|---|---|
| Watch whether "Buat ruangan" is ever slow on the live site. On 2026-12-24 Cloudflare sometimes hung for 12 seconds on a new room and then failed, while its status page listed Workers as degraded. Since the same day the page's function takes another code after 2 seconds. Afterwards 177 of 177 rooms were made within 0.8 seconds, but none of them needed a second code, so on the live site the fix is still unproven | 06 |
| `npm run deploy:web` cannot build while `npm run dev` runs, because Vite allows one build per project at a time. Stop the dev server first, or deploy from a fresh copy | 10 |
| Players who trade a lot make matches harsher: with bots offering a trade every third turn, 4-player Normal ended with a bankruptcy in 98% of matches instead of 56%. The numbers in `board.json` are unchanged; decide when it is noticed in real matches | 11 |
| How the camera feels when it swings round a corner. Roni approved the release, but nothing was noted about the speed. It is one number, `SWING_SPEED` in `scene/camera.ts` | 11 |
| Four advisories (high) for `ws` 8.23.1, seen on 2026-12-31. Only the local test server inside wrangler uses it; nothing of it reaches the page or the live server, and `npm audit --omit=dev` finds nothing. The installed wrangler 4.177.0 is still the newest, so there is no version to move to yet | 11 |
| Repeat one browser test on the live site, once the line of the laptop is good for longer, or from another line: four players on the Plaza, `e2e/plaza.spec.ts:209`. It is open since 1.0.16. The line is the likely cause and not a proven one. See "Patch 1.0.18" | 11 |
| Model name of the iPhone, for `docs/PERF.md` | 09 |
| In WebKit, the engine of Safari, a hint that was closed just before a reload comes back in some tries. Seen on 2027-01-02, also with 1.0.14. The cause is not known; it may be that the browser had not stored it yet. For 1.0.18 it did not show in 8 tries, and a value written right before a reload was never lost in 20 | 11 |
| Rows written, active time and requests of one real match, to compare with PRD 5.5. The table for them is in `docs/RELEASE.md` | 11 |
| Watch and hear one film or real match with sound. The balance between music and effects was set by measuring loudness, and nobody has judged it in a match yet | 07 |

## How the board looks

Reviewed against PRD section 4 on 2026-12-23, with `docs/screenshots/phase-04` (table, tile, dice, night). Roni approved the direction from `docs/style-frame/style-frame.png`.

What was wrong in the first round, and is fixed:

- City names were pale, because the enamel reflected the sky and the sun over the ink. Printed ink now reflects far less than the enamel around it, from every side and at every level.
- Bloom made the daylight milky. It now follows the lamps: off by day, on at night.
- White dice were hard to see in a white tray. The floor of the tray is now matt cobalt.
- The sun turned the sea white from the far side. The water is rougher and shines less.
- The tail of a "g" ran on as a thin line under some names.

What works: the plates read as enamel, every region has its own rim pattern besides its colour, and the time of day can be told at a glance. At night only windows, lanterns and the moon light the scene.

Phase 06 was reviewed on 2026-12-24 from `docs/screenshots/phase-06`: 22 screens at 360×800, 800×360, 768×1024, 1024×768, 1366×768, 1920×1080 and 2560×1440, two of these sizes in English too. Found and fixed: on a phone lying down the main button of a dialog was partly below the edge, a hint lay over the round and at 640×360 over the player's own token, and the last links of the main menu were out of sight; amounts broke over two lines; two English sentences were wrong.

What is still weak: names on the far row are small and upside down, and tall buildings cover part of the names on the side rows. A tile can be read by coming closer, and phase 05 adds a panel for it.

## How a match sounds

`node tools/record.ts` films two minutes of a match with its sound, beside `npm run dev`: 50 seconds of the opening, 45 around nightfall and the last 25. It writes `match.webm` and a list of everything that was heard to `tools/assets/dist`, which is not in git. `node tools/assets/sound/listen.ts` makes a page with every sound.

The first film had 165 hops among 321 effects. In 46 of its 120 seconds at least one token hopped, over cards and debts that mattered more, and 17 seconds had six effects or more. **Removed:** the hops of the other players. Now you only hear your own token, and flights. In the second film 64 hops are left, in 15 seconds, and 9 seconds have six effects or more. The loudest moment is at 0.53 of full.

The confetti was too small and too dark to see at night. It is larger now and shines a little.

## Security review

By hand on 2026-12-24, over the page, the functions and the server, because `/security-review` needs a git remote and there was none yet.

`node tools/cheat.ts` is a modified client that goes through the same door as the page, beside `npm run dev`. It tries 195 things: dice and seats of its own, tiles and money it does not have, moves out of turn or with an old revision, the rights of the host, names with markup or invisible letters, broken and oversized messages, a flood, made-up tokens, and other websites. After each it checks that nothing changed for the honest player and that they are still connected. Nothing got through, and an honest move still works afterwards.

Read and found in order: the page never inserts text as HTML; the session token is 128 random bits, is stored on the server only as a hash and is told to its owner only; the order of the cards never leaves the server; an unknown room code stores nothing; crates and coins on the Plaza touch nothing in a match. No secrets are in the files or in the history. No package that reaches the page or the server has a known weakness.

In phase 10, on 2026-12-24, the whole repository was read again with `/security-review`: the server, the functions, the checks of every message, the headers and what the page does with texts of other players. Nothing of high or medium severity was found. The changes since the review by hand touch a shader, the start of the sound, the details for sharing and tests.

What a cheater can still do: open rooms from a script (see "Deferred" in `docs/QA.md`), and use a bot to decide, which no server can tell from a person.

## Code review

The whole repository was read twice on 2026-12-24, by hand. Found and fixed: when the host asked for a rematch while another player's board still showed the end of the match, and somebody had left during that match, the board of that player stopped with an error and kept the old match behind the lobby. `e2e/match.spec.ts`, "a rematch while the board still plays the end: somebody who left takes nothing along", failed before the fix and passes now.

In phase 10 the changes since `b01912d` were reviewed with `/code-review`. Found and fixed: a key that was held down kept putting off the start of the sound. `e2e/sound.spec.ts`, "AC-7.4 a key that is held down does not keep the sound from starting", failed before the fix and passes now. The audit found one more fault, also fixed: a row of black dots along the rim of a tile in close-ups at night, see AC-1.2.

A search for exports, texts, styles and packages that nothing uses found nothing to remove.

## Browsers

Beside the whole matches, the 115 other browser tests of that time ran in Firefox and WebKit on 2026-12-24. That found, now fixed:

- The page tried `eval` once, inside the package that checks messages. The security policy blocked it, and Firefox reported an error.
- Without Web Audio the page failed instead of staying silent.
- In Safari a clicked button does not get the focus, so choosing another key for an action heard nothing.
- In a narrow window with a mouse the round was cut off on the left.

What remains are differences of the test tools: only Chromium lets a test use several fingers or change the screen, and the first Escape after reloading in Firefox does not arrive at the page. `E2E_BROWSER=firefox` or `webkit` runs the tests there.

## Technical notes

- The lettering is a KTX2 file with plain pixels, packed with gzip, not block-compressed. Block compression damages the distances the lettering is made of, and its decoder needs `eval`, which our Content Security Policy forbids. It costs 0.41 MB to download and 5 MB of texture memory, both inside the budget.
- Tools that PRD 5.3 does not list, pinned to exact versions: `@gltf-transform/core`, `extensions` and `functions` 4.5.1, `meshoptimizer` 1.3.0, `gltf-validator` 2.0.0-dev.3.10, `ktx-parse` 1.1.0. They build and check the assets and are not part of the page.
- In the first minute after `npm run deploy:web` Cloudflare can already serve the new page while some of its new files still answer 404. Browsers do not keep such an answer (`no-store`), so reloading helps. Wait a minute before testing a deployment.
- `disposeTree()` from the acceptance list is `World.dispose()` plus the reference-counted asset cache.
- When the browser loses the graphics context and gets it back, the board is built again (`e2e/scene.spec.ts`, "after the graphics card lost everything, the board comes back as it was"). A running match survives it too.
- On Windows the browser tests draw on the graphics card. They still never report frames per second.

- The board shows a state of its own (`shown`) that trails the server (`room`) while events play. Buttons follow what is shown. After every message the scene is compared with the state; a difference is put right and counted in `MatchView.corrections`, which the tests keep at 0.
- After a reconnect that skipped something, the last roll and card are left out, because the server does not tell them again.
- An action that got no answer is sent again with the same ID. It is dropped when the match has moved on in the meantime.
- The camera frames the board for the part of the screen that no panel covers (`scene/area.ts`). The lens is shifted, so nothing in the scene moves.
- What a dialog says a move leads to comes from the engine itself, run on a copy in the page (`preview.ts`). The server still decides.
- Browser tests hold a whole 3D table per page. More than about four pages at once uses up the memory of a computer with 16 GB, so `playwright.config.ts` limits them.
- `node tools/screenshots.ts` photographs every screen at every size. Run it beside `npm run dev`.
- An alarm that came early: when a deadline moved after its alarm had been set, the server treated the new deadline as passed. It could delete a match that everyone had lost the connection to for a moment, or decide for a player who had just moved. Found by the full matches of phase 06. The alarm now acts only on what is really due (`apps/server/test/match.test.ts`).
- Every sound is written as code in `tools/assets/sound`. `npm run assets` makes the files and lists them in `docs/ASSETS.md`. Chromium compresses the music, so another version of it may write slightly different files.
- There is no `AudioContext` before the first tap or key, and it is made half a second after the last one, because that stops the page for up to 0.2 s. A player who comes back after a reload is in the match at once, and hears nothing until they touch something.
- Settings are the one exception to silence during a pause: there the sound is on, because whoever moves a volume wants to hear it.
- An emote that comes within two seconds of the last one is left out by the server, without an error.
- The dice play recorded throws since patch 1.0.11 (`scene/recording.ts`): 100 of them, made with Rapier by `tools/assets/build.ts`, and the same in the mirror. Until the recording is there they follow a script.
- Only the Plaza runs Rapier. The engine and six models are downloaded when somebody enters, and freed when they leave.
- Every file of the game is fetched by `patient.ts`, scripts included, because a browser asks only once for a script and never again. The page carries a list with the name and the size of each, written by `vite.config.ts` after the build. The size matters: when a connection broke, Chromium handed over 26 kB of a file of 103 kB as if that were all.
- `node tools/poorline.ts` opens the built page over a line that is slow and breaks. Playwright's own way of slowing a line down never breaks it.
- On the Plaza every page moves its own token and the crates that token pushes. All others are shown 120 ms in the past (`trail.ts`). A crate follows one player at a time, for 300 ms after their last push; whoever pushes it as well is told where it is.
- The server checks speed, bounds and reach, and keeps positions, crates and coins with the sockets. It writes no row for the Plaza and does not read the room for a step, except for the first one.
- Steps on the Plaza may come in a bunch after a line has stalled. So the limit of 20 messages per second is measured over three seconds for all messages together, and over one second as well for everything that is not a step.
- Four people who walk for five minutes cost about 600 of the 100,000 daily requests. Nothing is sent while a token stands still.

## The pace of a turn

Filmed at normal speed on 2026-12-23, see `turn.png` and `phone.png` in `docs/screenshots/phase-05`; `events.png` shows single events. Roll 1.2 to 1.8 s, a walk of 3 to 10 tiles 0.8 to 2 s, purchase 0.75 s, payment 0.4 to 0.6 s, card 0.95 s, turn change 0.5 s. When the board falls behind it plays faster, and beyond 12 waiting events it jumps to the newest state.

Changed after the first film: the camera is at the token before it walks, and looks at the board beside it instead of at the bare table.

Changed in patch 1.0.1: the camera stands on the side of your token. While it follows, it catches up three and a half times as fast as it turns (`FOLLOW_SPEED` and `SWING_SPEED` in `scene/camera.ts`). With one speed for both, the token left the picture at the far corners for up to a third of a second. The new way was tried on all walks of 2 to 35 tiles from every tile, on the lens of an upright phone: never more than a tenth of a second. On the page itself, eight walks round the board on a wide screen and on a phone never lost it at all; version 1.0.0 lost it for up to 5 of 75 pictures.

## Patch 1.0.2

| What | Proof |
|---|---|
| The screen stays on, only while a match is played | `e2e/waiting.spec.ts`, "the screen stays on while a match is played, and only then": lobby, match, pause, a pause that is over at once, another tab, results. "a phone that refuses …" and "the match goes on in a browser that cannot …". These use a stand-in for the phone |
| Real browsers allow it on our page, with our security headers | Asked by hand on 2026-12-24: WebKit and Firefox grant it in a match, get it back in a pause and grant it again; Edge grants it on the page. The Chromium of the tests refuses it on every page, also on an empty one, so it says nothing about ours |
| A real phone does not lock | Roni laid his iPhone down during a match on the live site on 2026-12-24, and the screen stayed on |
| The tab says when the match waits for you | `e2e/waiting.spec.ts`, "the tab says when the match waits for the player": turn, auction, pause, results |
| The list of what happened | `e2e/waiting.spec.ts`, "the list of what happened …", in both languages, and "… holds the last hundred events", sixty until patch 1.0.14 |
| The amounts in the list are right | `apps/web/test/news.test.ts`, "says what every event did to the cash of a player, exactly as the engine counts it": 240 whole matches with 2, 3 and 4 players, every action, every player |
| It fits every screen | `e2e/look.spec.ts`, "AC-4.3 AC-6.8 the page "history" fits every screen, in both languages", seven sizes; `docs/screenshots/patch-1.0.2/what-happened.jpg` |
| The round still fits beside the buttons | `e2e/look.spec.ts`, "AC-6.8 the round at the top stays on one line on every phone", nine widths from 360 to 450. The first version broke into two lines at 390, the width of many iPhones |

## Patch 1.0.3

| What | Proof |
|---|---|
| A tap on a player shows net worth, place and tiles | `e2e/standing.spec.ts`, "a tap on a player shows net worth, place and tiles", in both languages: every amount, every place and every tile of all four players against the engine |
| The key P, and from there to a tile on the board | `e2e/standing.spec.ts`, "the key shows how you stand yourself, and a tile in it opens on the board" |
| It says during the match what the results say at the end | `apps/web/test/standing.test.ts`, "is in the end exactly the ranking of the results": 240 whole matches with 2, 3 and 4 players; `e2e/standing.spec.ts`, "on the last turn the pages say what the results will say" |
| The mark on the leader goes by net worth, not by cash | `e2e/standing.spec.ts`, "the leader has a mark, …"; nobody has it while two are level |
| The last round is announced | `e2e/standing.spec.ts`, "the last round is announced": not a round too early, and once. Whoever is stuck in Macet or has a flight booked reads about that instead, and sees it only at the top |
| It fits every screen | `e2e/look.spec.ts`, "AC-4.3 AC-6.8 the page "player" fits every screen, in both languages", seven sizes; "a phone lying down has room for tiles …"; `docs/screenshots/patch-1.0.3/net-worth.jpg` |
| A real match | Roni played one with it on the live site on 2026-12-25, and had it tagged afterwards. He noted nothing about the mark on the leader or the last round |

## Patch 1.0.4

| What | Proof |
|---|---|
| Everything fits when a phone lies down | `e2e/look.spec.ts`, "AC-6.8 … fits a phone lying down, beside the bars of its browser": 28 screens at 844×342 with a notch, 667×325, 756×308 and 802×293, in both languages. Nothing over the edge, no panel over another, the main button whole, at least two lines of the text in sight. 15 of the 27 screens there were failed before. `docs/screenshots/patch-1.0.4/lying-down.jpg`, before on the left |
| An auction shows the highest bid, and a deed every price | The same test: on these two the whole text is in sight without scrolling |
| Back closes what is open, then shows the menu of the match, and never leaves it | `e2e/back.spec.ts`, "back closes what is open in a match …" (a page, the greetings, a deed), "after a reload …", "turning the board is enough of a touch …". In Chromium, WebKit and Firefox |
| Back on the Plaza and in the lobby | "back leads from the Plaza to the lobby, and stays there with the way out in sight". The lobby has no menu; there "Keluar" gets the focus |
| Whoever chooses to leave does leave | "whoever chooses to leave the match is at the entrance, and back leaves the page from there" |
| The entrance leads back to the seat | "whoever opened the game again without the link finds the way back to their seat", "… when the room is gone", "a seat of yesterday is not offered": the browser cannot know whether a room still exists, so it offers the seat for three hours. `docs/screenshots/patch-1.0.4/way-back.jpg` |
| Holding + or − | `e2e/amount.spec.ts`, for bids and trades: a tap is one step, holding goes on and after ten steps five at a time, it stops with the thumb or when it slides off, and never passes the limits. By mouse also in WebKit and Firefox |

A browser passes over a step in the history that a page made before anybody touched it. So right after opening a link, before the first touch, back still leaves the page. The tests go back by script, which does not have that rule; Roni played a match on the live site on 2026-12-25 and had the patch tagged afterwards. He reported no fault, and did not say whether he held the phone lying down or swiped back.

## Patch 1.0.5

| What | Proof |
|---|---|
| "Cepat" takes half the time and ends with the same board | `e2e/pace.spec.ts`, "the fast board takes half the time …": the same nine recorded turns side by side, 19.7 seconds and 10.0, and afterwards both boards equal what the server says. The token stays in view, looked at in eight pictures of a walk round a corner |
| It works in the middle of a match and is kept | `e2e/pace.spec.ts`, "another speed works in the middle of a match …"; `e2e/interface.spec.ts`, "AC-6.7 …". `docs/screenshots/patch-1.0.5/speed.jpg`. The setting is called "Kecepatan animasi", because "Cepat" and "Normal" are also the names of two modes |
| The arrows go round the whole board in both directions | `e2e/controls.spec.ts`, "the arrows on a deed lead around the whole board by thumb …": 36 taps each way, and each arrow stays exactly where the thumb is. By keyboard the focus stays on the arrow |
| The deed still fits every size | `e2e/look.spec.ts`, the screens "deed" and "own" in both languages, also on the four phones that lie down. "own" is new: a city of one's own with the most buttons there are. On an iPhone lying down 1.0.4 showed only 101 of 126 pixels of its prices, because its test had only looked at a deed without buttons; now all of them. `docs/screenshots/patch-1.0.5/arrows.jpg`, `arrows-upright.jpg` |
| Fewer pictures while nothing moves, and all of them when something does | `e2e/rest.spec.ts`: about 30 a second at rest, with the breathing as fast as before; more than 90% of all pictures while a token walks, and more than 85% while a hand turns the board. The figures are in `docs/PERF.md` |
| The choice of the quality level sees every picture | `e2e/rest.spec.ts`, "the two seconds that decide about the quality …". Later, pictures at rest are not judged, so that a computer that is slow only while something moves should still be noticed; no test covers that second part |

Only a person can judge whether "Cepat" can be followed and whether the breathing looks smooth at 30 pictures a second. Roni played a match on the live site on 2026-12-25 and had the patch tagged afterwards. He reported no fault, and said nothing about these two or about the charge of the phone, so what the third change saves of a battery is still not known.

## Patch 1.0.6

| What | Proof |
|---|---|
| Klasik follows the classic rules, line by line | `packages/engine/test/klasik.test.ts`, one test or more for each line of the table in the PRD, each seen failing first. `apps/server/test/match.test.ts` starts a match of Klasik in a real room |
| The three older modes are unchanged | `packages/engine/test/klasik.test.ts` compares whole matches of each older mode with a fingerprint taken before the change. The 18,000 matches under "Match statistics" gave the same figures as before |
| Klasik neither stalls nor breaks a rule | 10,000 random matches in the rules tests, a quarter of them Klasik, and 6,000 more for the statistics. `e2e/klasik.spec.ts` plays a whole match in the browser, and the board equals the server's state |
| Every text says what holds in the mode being played | `e2e/klasik.spec.ts`: the choice in the lobby, the page that explains the game, and the deeds of the corners |
| Four owners can be told apart, with and without colours | `e2e/owners.spec.ts` reads the colours of the picture, and then only its brightness. Also with the whole board in view on a phone, a tablet and a computer, whatever is built there: at least a tenth of the face of a tile shows its owner. WebKit at the lowest quality, on a phone lying down, found one mall that left only 9.6%, so the flags on roofs became larger; the least is now 11.0% there and 12.6% in Chromium. `docs/screenshots/patch-1.0.6/owners.jpg` |
| More details, on every size | `e2e/details.spec.ts`; `e2e/look.spec.ts` for all screens in both languages, also on the four phones that lie down. `docs/screenshots/patch-1.0.6/phone.jpg`, `lying-down.jpg` |
| The camera goes to everybody whose turn it is | `e2e/follow.spec.ts`: to each token and along with it, no panel over it at seven sizes, the setting works at once and is kept, whoever moves the camera keeps it until their own turn, and with less motion the whole board stays in view |
| The total equals the dice in every roll of a match | `e2e/total.spec.ts`: every number and word painted during a recorded match, compared with its dice. It can be read at eight sizes, and leaves nothing behind. `docs/screenshots/patch-1.0.6/total.jpg` |
| It works in other browsers | The new tests about Klasik, owners, details, the total and the characters: all 41 pass in Firefox, and 36 in WebKit. The other five, about owners, find the right colours there, but fail because WebKit reports a refused stylesheet for every picture the test tool takes. Without a picture the page reports nothing |
| Eight characters | `npm run assets:check` for both models; `e2e/picker.spec.ts`: two rows of four at eight sizes, each can be chosen by thumb or mouse. `docs/screenshots/patch-1.0.6/characters.jpg`, `picker.jpg` |
| The budgets for drawing hold | `e2e/scene.spec.ts`, "AC-2.4 AC-9.5 …": the same as before the patch. The number and its smoke add at most ten draw calls for less than a second. Figures in `docs/PERF.md` |
| Nobody gets past the server | `node tools/cheat.ts`: 195 attempts, none got through |

Different from the plan:

- In Klasik a city cannot be traded either while its region has a building. That is the classic rule too, and without it the rule for mortgaging could be got round.
- A tile with a building has the colour of its owner on the whole face, not on half of it, and its flag stands on the roof and is larger, because the building hid the coloured half.
- In the lobby the button for the link moved beside the code when it is the only one, so that the choices below it can be seen sooner.
- On small phones (360×640) and on phones that lie down the eight characters are reached by scrolling when four are in the room, as the six were before.

Only a person can judge whether the camera moves too much on a phone, and whether a match of Klasik is fun although it takes long. Roni played a match on the live site on 2026-12-26 and had the patch tagged afterwards. He reported no fault, and did not say in which mode he played or how the camera felt, so both are still open.

## Patch 1.0.7

| What | Proof |
|---|---|
| The trading dialog shows what a tile is good for | `e2e/trade.spec.ts`, for both sides of the dialog, in Klasik and in Normal: the right price and the right dots on a tile of each kind, and the tile that completes a region first and marked. `apps/web/test/standing.test.ts`, "tells what a tile is good for in the hands of somebody else". `docs/screenshots/patch-1.0.7/trade.jpg` |
| The line about bots is true | `apps/web/test/preview.test.ts`, "what bots usually want …": in all four modes the figure is compared with what the bots themselves accept |
| The hint points to "Tukar" once, and only when a trade can complete a region | `e2e/trade.spec.ts`, the test about the hint |
| The dialog fits every size, in both languages | `e2e/trade.spec.ts`, eleven sizes from 360×640, five of them phones that lie down |
| Less waiting when others roll | The same 13 rolls as in the plan: 4.3 seconds each on the board, after 4.8 in 1.0.6 and 4.0 in 1.0.5; the limit was 4.5 |
| Your own roll still waits for the total | `e2e/total.spec.ts`, "the token of somebody else sets off while the total is still there; your own waits until it is gone" |
| The total can be read while the camera leaves with a token | `e2e/total.spec.ts`, at eight sizes: it stays on its spot to within a pixel, and nothing lies over it from the jump until it shrinks. `docs/screenshots/patch-1.0.7/total.jpg` |
| The button is there only when it should be | `e2e/finish.spec.ts`: missing while a person is still in the game, also one who has lost the connection, for anybody but the host, and while the match is paused. `docs/screenshots/patch-1.0.7/results-button.jpg` |
| The server refuses it otherwise | `apps/server/test/match.test.ts`, "nobody can while a person is still in the game …" and "AC-3.9 …" |
| The end is the same as if it had been played | `apps/server/test/match.test.ts`, "it ends as if it had been played, with the same dice": the match and the highlights are equal. `e2e/finish.spec.ts` loses a match on purpose against the real server and then presses the button |
| No piece of the work takes long | A piece is at most 40 moves, `apps/server/test/match.test.ts`, "works it out in pieces …". Reading, playing and storing one took 0.5 to 1 ms in the median and 2.5 at most, over 1,300 pieces in three modes, also right after starting; the limit was 10. This was on the laptop. At Cloudflare, while four matches were skipped to their end on 2026-12-26, none of 184 alarms took more than 3 ms and no message more than 6, according to its own log |
| Nobody gets past the server | `node tools/cheat.ts`: 199 attempts, none got through |

Different from the plan:

- The total stays where it is on the screen when the camera leaves with a token. In the trial it moved along with the board and slid under the plates of the players on phones. The trial did not show that, because its test looked only at the moment when the number is largest. After that was corrected, WebKit showed that the number was still placed before the camera had moved, one picture late, and trembled by up to 15 pixels. It is placed afterwards now.
- The button has no key on the keyboard. Whoever presses the key for the next step just when they go bankrupt would otherwise skip the end, and that cannot be taken back.

Only a person can judge whether the total can still be read when others roll. Roni played a match on the live site on 2026-12-26 and had the patch tagged afterwards. He reported no fault, and said nothing about the total, the trading dialog or the button, so that is still open.

## Patch 1.0.8

| What | Proof |
|---|---|
| The strong bot plays better in every mode | `packages/engine/test/bots.test.ts`, "wins … far more often than its share against three others": more than 40% of 300 matches in each mode, where 25% is its share. Measured with 1,500 matches for each figure, give or take 2.5: 60% in Cepat, 65% in Normal, 73% in Tuntas, 52% in Klasik |
| It breaks no rule and never stalls | `packages/engine/test/matches.test.ts`: 10,000 matches with strong bots in one seat or more, in all modes with 2 to 4 players, beside the 10,000 without |
| The bots of before play as before, move by move | `packages/engine/test/klasik.test.ts`, "… is played exactly as before": the fingerprints of whole matches are the old ones. The one for Klasik is new and was taken before the change |
| It sees no more than a player | It is asked through the same function as the others, which gets only what every player may see |
| The choice reaches the match and stays after a rematch, and only the host has it | `apps/server/test/match.test.ts`, "the host can ask for a strong bot …"; `e2e/bots.spec.ts`, three tests, one of them against the real server |
| The lobby fits every size, in both languages | `e2e/look.spec.ts`, "bots …", with room for one more player and both kinds of bot. `docs/screenshots/patch-1.0.8/lobby.jpg` |
| Four buildings take at most six presses | `e2e/build.spec.ts`, by mouse, by finger upright and lying down, and by keyboard; 12 before. By keyboard the arrows to the first city are not counted. `docs/screenshots/patch-1.0.8/match.jpg`, on the right |
| It goes on with the right city, and closes when the money runs out | `e2e/build.spec.ts`, "building goes on with the next of three cities …" and "the dialog closes when the money for building runs out …" |
| Nothing else is in the same place after the last sale | `e2e/build.spec.ts`, "the dialog closes after the last sale …"; while paying a debt it goes on to mortgaging |
| Nobody gets past the server | `node tools/cheat.ts`: 205 attempts, none got through |

How a player as good as the ordinary bots does, with four at the table and 1,500 matches for each figure:

| | Wins with one strong bot | Wins against three | Bankrupt with one | Bankrupt against three |
|---|---|---|---|---|
| Cepat | 15% | 6% | 13% | 32% |
| Normal | 11% | 4% | 47% | 68% |
| Tuntas | 11% | 3% | 89% | 97% |
| Klasik | 17% | 7% | 79% | 91% |

Different from the plan:

- Whoever builds only once in a turn needs one press more than before, because they close the dialog themselves. That is so in 46 of 100 turns in which bots build. Over all these turns it is still less: 5.3 presses instead of 6.9, closing included.
- The plate of a strong bot says "bot jago" during the match too, not only in the lobby.
- Building from the deed of a tile closes the deed after the first building, so that the board is there when the dialog is closed.
- The greetings list was repaired, see the table of phases above.

The page of 1.0.7 works with the new server: 31 browser tests passed on the live site after the server and before the page, whole matches among them.

On the live site one player also played against three strong bots for 140 seconds, up to round 9 of a Cepat match. The match was not played to its end there; whole matches with strong bots are covered by the tests of the engine. According to Cloudflare's own log, which covered most of that time and also other tests on the site, none of 89 alarms took more than 7 ms and none of 23 messages more than 5; the limit is 10.

Only a person can judge whether the strong bot is fun to play against. Roni played a match on the live site on 2026-12-27 and had the patch tagged afterwards. He reported no fault, and said nothing about the strong bot or the building dialog, so that is still open.

## Patch 1.0.9

Klasik now follows the classic rules except for two. Of the 125 criteria that Roni gave, 123 hold, and all 18 scenarios pass. `docs/CLASSIC.md` names the proof for each; the two that are missing are meant for 1.0.10.

| What | Proof |
|---|---|
| Houses and a hotel, 32 and 12 in all | `packages/engine/test/classic.test.ts`, "houses and hotels", ten tests; `e2e/klasik.spec.ts`, "a deed has a rent for one to four houses and for a hotel …" and "selling a hotel says so when the bank has too few houses …" |
| One can count them on the board | `docs/screenshots/patch-1.0.9/houses-computer.jpg` and `houses-phone.jpg` |
| They fit the budgets for drawing | `e2e/scene.spec.ts`, "the most that can stand on the board in Klasik fits the budget of level …": 74, 60 and 34 draw calls; the limits are 150, 120 and 80 |
| Going bankrupt to a player and to the bank | `packages/engine/test/classic.test.ts`, "going bankrupt", seven tests |
| Mortgaged land that changes hands costs a tenth | The same file, "mortgaged land that changes hands"; `apps/web/test/preview.test.ts`; `e2e/klasik.spec.ts`, "a trade shows what taking over a mortgage costs …" |
| No last round | `packages/engine/test/classic.test.ts`, "the end"; `e2e/klasik.spec.ts`, "there is no last round …" |
| The dice decide who starts | `packages/engine/test/classic.test.ts`, "who starts"; `apps/server/test/classic.test.ts`; `e2e/klasik.spec.ts`, "the dice that decide who begins …" |
| Every payment is on a list that survives a reload | `packages/engine/test/ledger.test.ts`: what everybody had at the start and what is on the list make up their cash, in all four modes; `apps/server/test/classic.test.ts`; `e2e/klasik.spec.ts` |
| The deed says why something is not possible | `packages/engine/test/classic.test.ts`, "why something is not possible": what has no reason against it is allowed, compared more than 10,000 times; `e2e/klasik.spec.ts` |
| The three other modes are unchanged | `packages/engine/test/klasik.test.ts`: the fingerprints of whole matches in Cepat, Normal and Tuntas are the ones of 1.0.8 |
| A match that began with 1.0.8 is played to its end | `apps/server/test/classic.test.ts`, with a room stored by the server of 1.0.8 |
| "Langsung ke hasil" works when the bots never finish | The same file. A piece of 40 moves takes the server 1.5 ms (half of them) to 7.2 ms (the longest); the limit is 10 |
| 10,000 matches of bots end without an illegal move, a stall, negative cash or too many buildings | 5,000 with ordinary bots and 5,000 with strong ones, 2 to 4 players |
| The page of 1.0.8 works with the new server in the three other modes | Its own check of messages read 11,806 of them, all understood. In Klasik it understands none and asks to be loaded again, as planned |
| Nothing is left behind | `e2e/soak.spec.ts`, the long one with Klasik: 7.4% more memory after 30 minutes, 3.9% after ten matches, the limit is 10%; geometries, textures and shader programs stay the same. `docs/PERF.md`, "Nothing is left behind" |
| Nobody gets past the server | `node tools/cheat.ts`: 205 attempts, none got through |
| Everything new fits every size in both languages | `e2e/look.spec.ts`, seven new screens: `docs/screenshots/patch-1.0.9/page.jpg` |

What the bots do with the finished rules, 1,500 matches for each line, minutes at 16 seconds for a turn:

| Players | One left at the end | Half are over after | One in ten takes longer than | A hotel stands in | The houses run out in | Bankrupt to the bank, for each 100 matches |
|---|---|---|---|---|---|---|
| 2 | 99.9% | 34 minutes | 49 minutes | 85% | 3.5% | 3 |
| 3 | 99.9% | 36 minutes | 51 minutes | 97% | 2.7% | 5 |
| 4 | 100% | 40 minutes | 59 minutes | 99.5% | 5.2% | 8 |

In the 10,000 matches above one player was left at the end in 99.9%. The others were stopped after 1,000 rounds.

One strong bot against ordinary ones, 800 matches for each figure, wins 77% with two at the table, 63% with three and 54% with four; its share is 50, 33 and 25.

Found by the tests and repaired: on a low screen the text of a deed scrolls, and the keyboard could not reach that part. With the new reasons that happens more often. `e2e/klasik.spec.ts`, "the keyboard reads all of a deed that is longer than a low screen".

Live since 2026-12-31 after Roni's approval: server version `b8f983e0` (before that `00e087f0`), page deployment `f29a0f77`.

- The page of 1.0.8 with the new server: 44 of its own 45 tests about matches, the interface and Klasik pass, on this computer. The other one starts a match of Klasik and is told to load the page again, as planned. The same trial on the live site failed three times out of three because the page did not load in time or a message came too late.
- The Wi-Fi was the reason for that. It lost up to 20% of the packets on the way to its own router. The server was well: 25 of 25 rooms were made, and in its log every request ended without an error after at most 3 ms.
- Every file of the live site was therefore fetched once and compared with the build that had passed all tests: 101 of 101 are the same, byte for byte. Then the browser tests ran on the live site, with the files under `/assets` taken from that copy and with the live site's own headers; the page itself, the rooms and the matches came from the live site. 375 pass at the first try and three at the second.
- Two do not pass there: how much a second visit downloads cannot be measured that way, and four players on the Plaza stood still for up to 733 ms. Without the copy neither page loaded in time. Every file under `/assets` does tell the browser to keep it for a year.
- A match of Klasik that was begun on the live site with 1.0.8 was still there after the release, with its limit of 60 rounds.

Only a person can judge whether Klasik is fun with these rules and whether it takes too long. Roni played a match on the live site on 2026-12-31 and had the patch tagged afterwards. He reported no fault, and did not say which mode it was or how long it took, so that is still open.

Decided while building, because the plan or the rules say nothing about it:

- Every payment of the bank for a building of a bankrupt player is an entry of its own, so that the list of payments has no hole.
- The list keeps the newest 2,000 payments. In the trial for the plan a match had about 240, and at most 591.
- Trades without cash, auctions without a buyer and a building for free are not payments and are not on the list.
- A match that began with 1.0.8 may have more than 32 houses. Nothing is taken away; one cannot build until there are fewer.

## Patch 1.0.18

A bad line costs less. Nobody reported a problem with 1.0.17 and Roni named no wishes, so this started with the slow line of his laptop. He approved the plan on 2027-01-02. Only the page changes.

| What | Proof |
|---|---|
| After every move the page asks for a sign of life. Without one in 6 seconds it connects again and sends the move again | `apps/web/test/connection.test.ts`, "notices it within 6 seconds when it is asked, which a move does"; `e2e/presses.spec.ts`, "AC-10.6 a move on a line that died without a word …" |
| Whoever only watches notices it after at most 16 seconds, before 30 | The same unit tests, "… within 16 seconds" |
| The first message after connecting still has 30 seconds, because it may hold a whole match: up to 30 kB in Klasik, 10 seconds at 3 kB a second | The same unit tests, "gives the first message more time …" |
| A bid is sent again also when somebody else bid in the meantime. When it is too low by then, the page says "Ada yang menawar lebih dulu." | `e2e/presses.spec.ts`, "AC-10.6 a bid is sent again after the line broke …" |
| "Masih mengirim…" after 1.5 seconds without an answer, in both languages | `e2e/presses.spec.ts`, the same test of the line that died |
| In Safari the focus is back on its button, however quickly the dialog was closed | `e2e/interface.spec.ts`, "AC-6.1 …" in WebKit: 30 of 30 tries pass, before the change 1 of 6 |

How long it takes until a move counts that was pressed on a line that had just died, with the real server on this computer, three tries each: 16, 24 and 29 seconds before, 6.4 to 6.5 now.

Found on the way:

- **A bid was lost without a word.** When the line broke in an auction and somebody else bid before it was back, the page forgot the bid of its own player. The server would still have taken it. It says nothing when it has done a move already, though, so the page sends a bid again only when it is higher than the current one: such a bid cannot have been done.
- **Why Safari lost the focus.** It had nothing to do with "Pengaturan": it happened with every dialog that was open for less than about 0.15 seconds. Right after closing, WebKit still takes the page behind the dialog for blocked, until it works out the styles again. So it cannot put the focus back, and neither could the page at first. Now the page asks for the width of the button, which makes WebKit do that, and then gives it the focus.

A limit of 6 seconds can be too short on a very poor line. Then the page connects again although nothing was broken, which costs about two seconds and loses nothing. Of 953 answers of the live server on Roni's slow line none took longer than 5.4 seconds.

All 499 browser tests pass in Chromium at the first go, the restart test, run alone, as well, and 936 unit and asset tests. The two memory tests were not repeated, because nothing on the board or in the scene changed. In the other browsers ran whole matches, the loan, one test for each move, Klasik, giving up, turning, `e2e/interface.spec.ts` and `e2e/presses.spec.ts`:

| Browser | Passed | Failed |
|---|---|---|
| Edge | 155 of 155 | |
| Firefox 162 | 135 of 136 | "AC-6.7 every setting works at once …", at the same place and with the same message as since 1.0.15 |
| WebKit 27.2 | 135 of 136 | "an invitation opens the room …": "Importing a module script failed", as with 1.0.16, where the cause is written down. Repeated, it fails in 2 of 18 tries |

Another 19 tests for turning need a page that is enlarged or shrunk, which only Chromium and Edge can pretend.

Live since 2027-01-03 after Roni's approval: page deployment `018e1fe1` (before that `e086b23b`). The server stays at version `f911555b`.

- All 115 files under `/assets` and the page itself are the same as the build, byte for byte.
- On the live site a connection was made to die without a word in matches against bots, right before "Lempar dadu" was pressed. The move counted after 8.1 seconds, in both tries in which the board had loaded. That is 1.6 seconds more than on this computer, because connecting again takes that long on this line.
- All browser tests ran on the live site, with the files under `/assets` taken from the build and with the live site's own headers, as before. 492 of 499 pass at the first go. Of the other seven, four had met a page or file that did not come in time and pass when repeated. The music that is asked for again passes in 3 of 7 further tries, because it must really download 347 kB within 20 seconds.
- Two of the three tests left open by 1.0.17 pass now, straight from the live site: the menu can be used after 1.57 seconds, where 5 are allowed, and nothing is asked for twice. A moment earlier, at 15 kB a second, the menu had taken 6.53.
- **One is open:** four players on the Plaza. The tokens of the others stood still for up to 1.7 seconds, where 0.3 is asked for, in all four tries with the files from the build. Straight from the live site the board did not come within 45 seconds, in three tries. It passes on this computer. On the same line the slowest answers of the server take between one and two seconds, which fits, but nobody has tried it from another line.
- The speed of the line jumped between 11 and 385 kB a second from one minute to the next.

Only people can judge whether "Masih mengirim…" calms or disturbs on a poor line.

Roni played a match on the live site on 2027-01-03 and had the patch tagged afterwards, with the test of the Plaza still open. He reported no fault, and did not say whether the line broke during the match.

## Patch 1.0.17

Gaji is 200, and whoever cannot pay something may borrow from the bank. Roni asked for both on 2027-01-02, with rules that keep the game balanced, and approved the plan and the change of PRD section 3 on the same day. Three extras of the plan were not chosen: 100 more at Gajian for the poorest, a salary that grows with every lap, and double for stopping exactly on Gajian. The server, the rules of Cepat, Normal and Tuntas, and the page change. Klasik plays as before.

| What | Proof |
|---|---|
| Passing or reaching Gajian pays 200 in all four modes | `packages/engine/test/turn.test.ts`; the number is in `spec/board.json` |
| The bank lends exactly what is missing, rounded up to 10, at most 600, only for something that has to be paid, and one loan at a time. It costs 20% once | `packages/engine/test/loan.test.ts`, "borrowing" |
| Half of every salary goes to the bank until the loan is paid, and "Lunasi" pays the rest at once on one's own turn. The money never goes into the pot | The same file, "paying back" |
| The loan is taken off the net worth, also in the results, and whoever goes bankrupt or gives up pays the bank first | The same file, "what one owes" |
| When the time runs out the server borrows only if nothing is left to sell or mortgage | The same file, "when the time runs out"; `apps/server/test/deadlines.test.ts`, "debt: when the time runs out the server borrows what sales do not bring in" |
| Klasik knows no loan, and its matches are the same as before | `packages/engine/test/loan.test.ts`, "helps in Cepat and Tuntas as well, but not in Klasik"; the fingerprint of a whole match in `packages/engine/test/klasik.test.ts` is unchanged |
| The page says what is missing, what the bank lends and what has to be paid back, or why it lends nothing. With nothing left to sell, borrowing is the large button and the space bar | `e2e/loan.spec.ts`; `e2e/moves.spec.ts`, "the action borrow" and "the action repay"; `docs/screenshots/patch-1.0.17/loan.jpg` |
| Everybody sees who owes what: on the cards of the players, on the page of a player, in the results, in the list and in "Cara main" | `e2e/loan.spec.ts`, the cards at four sizes from 360×640 with nothing cut off; `apps/web/test/news.test.ts`, "tells a loan from other money of the bank …" in both languages; `e2e/look.spec.ts`, the new screens "loan", "saved" and "owing" in both languages, also on the four phones that lie down |
| Nobody gets anything through that way | `tools/cheat.ts`, 259 attempts in a room of each of the four modes, none got through. New among them: borrowing without a debt or an amount of one's own choice, and paying back what was never borrowed. `apps/server/test/tampering.test.ts` |
| The page of 1.0.16 goes on working with the new server | 107 of its own browser tests pass against it, among them whole matches, Klasik, giving up and the results. In four whole matches of Normal with the old and the new page in one room both agreed after every move, and the browser reported nothing. Five loans were taken in them, one on the old page with nothing left to sell. There "Jual atau gadai" does nothing then, and "Jual otomatis" borrows, as the server also does by itself when the time runs out |

The balance with the real code, `npm run sim`, 2,000 matches for each figure, before and after:

| Mode | Matches with a bankruptcy, 2 / 3 / 4 players | Turns |
|---|---|---|
| Cepat | 6 / 13 / 19% before, 3 / 6 / 10% now | 42 / 49 / 56, the same |
| Normal | 25 / 57 / 72% before, 21 / 46 / 63% now | 65 / 77 / 86 before, 66 / 79 / 88 now |
| Tuntas | 77 / 100 / 100% before, 80 / 99 / 100% now | 102 / 118 / 137 before, 105 / 128 / 152 now |

Bots borrow often. In Normal with four players somebody does so in 95 of 100 matches, 2.3 times a match and 194 on average; 51% of these loans are paid off and 29% are still open when the match ends. In Cepat with two players it is 63 of 100 matches, 0.9 times and 103 on average. Measured with 1,000 matches for each figure. Normal with four players is back at the 63% it had before patch 1.0.14, seven points above the PRD, which allows ten.

Found while building, and repaired:

- Paying back a loan gave 20 more seconds for the turn, so that somebody could have stretched it. It now leaves the clock as it is: `apps/server/test/deadlines.test.ts`, "turn: paying back a loan gives no more time".
- On the smallest phone lying down "Tanah kosong" took two lines on a deed, and the highest rent was out of sight until one scrolled. This is older than the patch; another recorded match showed it. Rents now stay on one line. A deed with a remark below the prices still has to be scrolled there, as since 1.0.6.
- A net worth can be below zero now, and was written "Rp-295 jt". The sign now stands in front: `apps/web/test/news.test.ts`, "has its sign in front …".

Some older browser tests had to be adapted. Recorded matches run differently with the new rules, so four of `e2e/build.spec.ts` and one of `e2e/giveup.spec.ts` now name the moment they need. One expected Rp150 in "Cara main", and one computed the net worth without the loan. Wherever the tests play by themselves, they press the loan when nothing is left to sell, because "Jual otomatis" is not there then.

In the last full run 494 of 496 browser tests passed in Chromium, and the two memory tests are skipped there because they run alone. The two that failed, a whole match by mouse and "a player who gives everything away …", looked for "Jual otomatis" where only the loan was left. That was a fault of the tests and not of the game. Corrected, these two and the same match by keyboard and by touch pass three times out of three. All 932 unit and asset tests pass, `node tools/names.ts` finds nothing, and neither does `npm audit --omit=dev`. The two memory tests were not repeated, because the patch creates nothing new on the board.

In the other browsers ran whole matches, the loan, one test for each move, Klasik, giving up, turning and `e2e/interface.spec.ts`:

| Browser | Passed | Failed |
|---|---|---|
| Edge | 142 of 142 | |
| Firefox 162 | 122 of 123 | "AC-6.7 every setting works at once …", at the same place and with the same message as for 1.0.15 and 1.0.16 |
| WebKit 27.2 | 122 of 123 | "AC-6.1 the main menu …": after closing the settings with Escape the focus is not on their button again, as for 1.0.15 and under "Open items" |

Another 19 tests for turning need a page that is enlarged or shrunk, which only Chromium and Edge can pretend.

The restart test was run alone and passes.

Live since 2027-01-02 after Roni's approval: server version `f911555b` (before that `9ea19ebd`), page deployment `e086b23b` (before that `c0b042ca`).

- The server went first. Two scripted players in each of four rooms then made 632 moves on it over the bare connection, and none was refused. All 32 salaries were 200, and each of the 19 loans cost 20%. The page of 1.0.16, still on the site, played a whole match of 30 rounds with the new server at the third try; two tries broke off because of the line. No loan came up in that match.
- All 115 files under `/assets` and the page itself are the same as the build, byte for byte. Files that did not change had been compared for an earlier version.
- All browser tests ran on the live site, with the files under `/assets` taken from the build and with the live site's own headers, as before. 480 of 496 pass at the first go and 13 more when repeated. Most failed because a page or the lobby did not come in time.
- **Three are open.** The menu took 9.7 seconds instead of 5, and the board did not come within 45. On the Plaza the tokens of the others stood still for up to 1.7 seconds, where 0.3 is asked for, while one's own never stopped for more than 0.1. Nothing that is loaded or that the Plaza uses changed in this patch, and all three pass locally. The line was very slow again: 9 to 90 kB a second from the live site most of the time, and 13 to 20 of 100 packets lost. So the line is the likely reason, but that is not proved.
- Of the four tests left open by 1.0.16 three pass now: the whole match by touch, the dice on a slow line, and music that did not arrive.
- Two whole matches failed at first because one page was read just before the time of an auction ran out and the other one just after, as with 1.0.16. The test now waits until both pages show the same revision, and then compares them.

**A proof that was wrong since phase 06:** AC-11.1 asks for two browsers that play Cepat to the results. The tests were called that, but never chose a mode, and a new room plays Normal. So every "whole Cepat match" in this document, from phase 05 to this patch and on the live site, was a match of Normal. It was seen on 2027-01-02. `e2e/match.spec.ts` now chooses Cepat in the lobby by mouse, by keyboard and by touch, checks the mode, and plays one more match in Normal by mouse. These four matches pass in Chromium, Edge, Firefox and WebKit, 16 of 16, and four of four on the live site at the first go. All 87 other tests with two players pass as well. The game needed no change.

Only people can judge whether the loan is found at the right moment, whether 20% feels fair, and whether Normal is still fun with four players, where 63 of 100 matches of bots still have a bankruptcy.

Roni played a match on the live site on 2027-01-02 and had the patch tagged afterwards, with the three tests still open. He reported no fault, and did not say which mode he played or whether a loan came up.

## Patch 1.0.16

Built on 2027-01-02, see `prompts/11-patch.md`. Roni sees the game on an iPhone, opened from the icon on the home screen, become smaller when the phone goes from lying to upright, and stay so. 1.0.15 was made for a page that gets larger and did nothing about that.

**Tried on the iPhone:** an app on the home screen of an iPhone cannot be run on this computer, and the tests only make the page shrink on purpose, in the two ways that are known to do it. So the patch stood at an address of its own before the release, `uji-1-0-16.papan-juragan.pages.dev`. Roni was asked to open it from a new icon on his home screen and to turn the phone both ways, and reported on 2027-01-02 that the size stays normal. That version shows the measurements of the page in a corner. The line was added to the finished build and is not part of the code. He sent no picture of it, so which of the two ways it was on his iPhone is not known.

| What | Proof |
|---|---|
| After turning, in both directions, the page has its normal size and place, whatever the browser does to it: enlarges it at once or after 0.9 seconds, goes on as if it were as wide as before, shows it smaller because something on it is wider than the screen, or scrolls it | `e2e/turning.spec.ts`, the five tests "AC-9.7 the page has its normal size and place after turning, although …". All five failed before, two of them with the page at 0.43 and 0.46 of its size |
| A match and the Plaza begin at the normal size, also when the lobby was enlarged, and a dialog that was enlarged leaves the match at its normal size. Since 1.0.15 nobody could undo that with two fingers | The same file, "a lobby that was enlarged leads into a match and onto the Plaza of normal size" and "a dialog that was enlarged over a match …" |
| Whoever needs larger text can still enlarge the menu, the lobby and a dialog, also right after a turn | The same file, "whoever needs larger text …", "once the phone has turned, two fingers can enlarge the lobby again" and "turning a page of normal size never forbids to enlarge it …" |

How it works: the page may not be shown smaller than normal (`minimum-scale=1` in `index.html`). For two seconds after each signal that the phone turns, `turning.ts` looks ten times a second whether size and place are right, and corrects them. Two fingers on a screen that may be enlarged end that at once.

Left out: point 3 of the plan, the empty strip at the edge. Roni reported none.

Found while building, and repaired: at first two fingers in the lobby were undone as well for two seconds after every turn. The older test "whoever needs larger text …" found it.

All 477 browser tests pass in Chromium at the first go, and three are skipped there because they run alone. The restart test was run alone and passes. All 905 unit and asset tests pass, `node tools/names.ts` finds nothing, and neither does `npm audit --omit=dev`. The two memory tests were not repeated, because the patch creates nothing during a match. The server did not change, so the cheating client was not run again either.

In the other browsers ran whole matches, Klasik, giving up, turning and `e2e/interface.spec.ts`:

| Browser | Passed | Failed |
|---|---|---|
| Edge | 93 of 93 | |
| Firefox 162 | 73 of 74 | "AC-6.7 every setting works at once …", at the same place and with the same message as for 1.0.15 |
| WebKit 27.2 | 73 of 74 | "an invitation opens the room …": the browser reported "Importing a module script failed". Repeated, it fails in three of ten tries, and with the page of 1.0.15 in one of ten. The message comes when a page is loaded again while it still fetches the board, and only from the page that is being left: 6 times in 24 reloads, and never from the page that stays. Nobody who plays sees it |

The tests for turning need a page that is enlarged or shrunk, which only Chromium and Edge can pretend.

Live since 2027-01-02 after Roni's approval: page deployment `c0b042ca` (before that `11bccd6c`). The server stays at version `9ea19ebd`.

- Every file under `/assets` was fetched once and compared with the build: 115 of 115 are the same, byte for byte. Six of six new players were greeted, the slowest after 6.3 seconds. The line with the measurements is not on the live site.
- All browser tests ran on the live site, with the files under `/assets` taken from that build and with the live site's own headers, as for the versions before. 471 of 477 pass at the first go, among them everything new.
- Two of the other six cannot be judged with that copy. Straight from the live site both pass: the menu within 5 seconds, and nothing asked for twice.
- **Four are open:** the whole match by touch, the dice on a slow line, music that did not arrive, and four players on the Plaza. Repeated straight from the live site, each failed three times out of three, mostly because something did not arrive in time. All four pass locally with the same code. The line of the laptop was very slow meanwhile: 57 to 68 kB a second from the live site, 21 to 31 from an unrelated one, and one of 20 packets lost. A first visit needs about 3 MB. In the next 47 minutes the line was measured 25 times and never was good enough to repeat them. So the line is the likely reason, but that is not proved.
- In the first run the match by touch failed because the test read one page just before the time of an auction ran out and the other one just after. Each showed what the server had said at that moment.

Roni played a match on the live site on 2027-01-02 and had the patch tagged afterwards, with the four tests still open. He reported no fault.

## Patch 1.0.15

The buttons are in their place after turning the phone. Roni reported after his match with 1.0.14 that they were not when the phone went from lying to upright. Only the page changes; the server, the rules and the PRD stay as they are. Roni approved the plan on 2027-01-02.

What was wrong: two fingers that touched a panel enlarged the whole page, also when one of them was on the board. The page then stayed enlarged while the phone turned, and 11 or 12 buttons were off the screen. Nothing else that was tried moves a button: on a page of normal size every button on all screens is after turning where it is on a page that was opened that way, also when the page sleeps meanwhile, in full screen, while writing and after several quick turns. So this fits the report, but whether it is what happened on Roni's phone only his phone can show.

| What | Proof |
|---|---|
| After turning, everything on the menu, in the lobby, on the Plaza, during a match, in an auction, in a trade and on the pause page is exactly where it is on a page that was opened that way, in both directions, enlarged before or not | `e2e/turning.spec.ts`, the seven tests "AC-9.7 after turning, everything on … is where it is on a page that was opened that way". The eighth AC-9.7 test, in `e2e/interface.spec.ts`, also runs in Firefox and WebKit |
| Two fingers on a panel, or one on the board and one on a panel, leave the page as it is during a match and on the Plaza | The same file, the two "AC-4.3 …" tests. On the board they bring the camera closer as before: `e2e/controls.spec.ts`, "AC-4.3 one finger turns the camera, two come closer, a tap opens a deed" |
| Whoever needs larger text can still enlarge the menu, the lobby and every dialog, also after turning | The same file, "whoever needs larger text …", "once the phone has turned, two fingers can enlarge the lobby again" and "turning a page of normal size never forbids to enlarge it, not even for a moment" |

Found while building, and repaired:

- Taking the limit away again was not enough. Chrome looks at a new limit only when the page is laid out anew, and in a lobby where nothing moves that did not happen. Nobody could have enlarged the lobby after turning the phone.
- At first every turn forbade enlarging for half a second, also on a page nobody had enlarged. The accessibility check in `e2e/look.spec.ts` found it on 48 screens. Now only an enlarged page is held.
- The test "AC-6.8 the sign does not cover the token at 1366×768" failed now and then, also with the page of 1.0.14: at times it took the last moment of the sign before for the new one, and looked too early. It now waits until the old sign is gone, and looks at all four signs instead of at least three.

These tests need two fingers and a page that is enlarged, which only Chromium and Edge can pretend.

In the last full run all 470 browser tests passed in Chromium, and three are skipped there because they run alone. The restart test was run alone and passes. After that run only one test changed, and the twelve of `e2e/turning.spec.ts` passed again. All 905 unit and asset tests pass, `node tools/names.ts` finds nothing, and neither does `npm audit --omit=dev`. The two memory tests were not repeated, because the patch creates nothing during a match. The server did not change, so the cheating client was not run again either.

In the other browsers ran whole matches, Klasik, giving up, turning and `e2e/interface.spec.ts`:

| Browser | Passed | Failed |
|---|---|---|
| Edge | 85 of 86 | The new test for the trade compared a text with a clock in it, which had run on. It was corrected, and passes there twice |
| Firefox 162 | 73 of 74 | "AC-6.7 every setting works at once …": after a reload the first key that the test tool presses does not reach the page, the second one does |
| WebKit 27.2 | 72 of 74 | "AC-6.1 the main menu …": after closing the settings with Escape the focus is not on their button again. "AC-4.8 a hint appears … once": in some tries a hint that was closed comes back after a reload |

The failures in Firefox and WebKit are older than this patch. With the page of 1.0.14 the settings fail in two of two tries, the menu in two of two, and the hints in three of ten. They are not repaired here and are under "Open items".

WebKit on this computer cannot pretend to be touched by two fingers, so only a real phone could show that the repair works there and that this was the fault Roni had seen. Before the release the patch stood at an address of its own, `uji-1-0-15.papan-juragan.pages.dev`. Roni tried it there on his own phone on 2027-01-02 and reported that it works. He did not say which phone it is.

Live since 2027-01-02 after Roni's approval: page deployment `11bccd6c` (before that `4b5a93d3`). The server stays at version `9ea19ebd`.

- Every file under `/assets` was fetched once and compared with the build: 115 of 115 are the same, byte for byte. Six of six new players were greeted, the last one after 0.7 seconds.
- All browser tests ran on the live site, with the files under `/assets` taken from that build and with the live site's own headers, as for the versions before. 467 of 470 pass at the first go, among them everything new.
- Two of the other three cannot be judged with that copy. Straight from the live site both pass: the menu within 5 seconds, and nothing asked for twice.
- The total of the dice stood for 1.02 seconds instead of less than 1, with three other tests beside it. Alone it passes four times out of four.

Roni played a match on the live site on 2027-01-02 and had the patch tagged afterwards. He reported no fault.

## Patch 1.0.14

Eight new characters, a sign that says where one has landed, building after one lap in Normal, and messages in one's own words. Roni asked for all four. The server, the page and the rules of Normal change; Cepat, Tuntas and Klasik play as before. Roni approved the changes of the PRD in sections 3, 4, 5.5 and 7 with the plan.

| What | Proof |
|---|---|
| Sixteen characters, each with its own model, picture and the four movements | `apps/web/test/assets.test.ts`, "there are sixteen to choose from …", and the checks every model goes through: size, triangles, movements; `e2e/picker.spec.ts` at every size, each one chosen once; `docs/screenshots/patch-1.0.14/characters.jpg` |
| A page loads only the characters somebody in the room has chosen, and one that comes late takes its place without moving the camera | `e2e/loading.spec.ts`, "AC-2.7 only the characters in the room are downloaded …" |
| The sign names the tile and says what then really happens | `apps/web/test/news.test.ts`, "says what then happens, in every match": 39 matches of bots in each of the four modes, where the rent on the sign is the rent that is paid after it |
| It stands above the token of whoever has moved, inside the free part of the screen, and never over the token | `e2e/landing.spec.ts`, six tests, at 360×640, 640×360, 768×1024 and 1366×768, on all four sides of the board; `docs/screenshots/patch-1.0.14/signs.jpg` |
| One lap is enough to build anywhere in Normal, and nowhere else | `packages/engine/test/lap.test.ts`, 24 tests: passing and reaching Gajian, flights and cards, no lap on the way to Macet, selling, the card that builds for nothing, and that the other modes stay as they were |
| Above Mal there is a Landmark, only in Normal | The same file, "a Landmark"; `e2e/scene.spec.ts`, "the most that can stand on the board in Normal fits the budget of level …", numbers in `docs/PERF.md`; `docs/screenshots/patch-1.0.14/landmark.jpg` |
| Own words reach everybody as they were written, without invisible or direction-changing characters, and nothing of them is kept | `apps/server/test/tampering.test.ts`, the tests under "own words"; `e2e/feedback.spec.ts`, "own words reach the other players of a real room" |
| One message every two seconds, own or ready-made | `apps/server/test/tampering.test.ts`, "cannot flood the others with own words either …" |
| The longest message can be read wherever its token is, also when that is beside the picture, and no bubble covers another one. Where there is no room for everything the sign gives way, because the panel says the same | `e2e/feedback.spec.ts`, "the longest message can be read at …" and "what others say …"; `e2e/landing.spec.ts`, "on a phone the sign gives way …"; `docs/screenshots/patch-1.0.14/messages.jpg` |
| A setting hides what others type, and the ready messages stay | `e2e/feedback.spec.ts`, "what others say is shown as they wrote it, stays in the list, and can be hidden"; `e2e/interface.spec.ts`, "AC-6.7 …" |
| Nobody gets anything through that way | `tools/cheat.ts`, 243 attempts in a room of Normal and as many in one of Klasik, none got through. New among them: messages that are empty, too long or too frequent, and building after a lap that was only claimed |
| The page of 1.0.13 goes on working with the new server | Its own 50 browser tests against it, among them whole matches, auctions, giving up and the results. Four whole matches of Normal with the old and the new page in one room, each of them first twice: a Landmark was built in all four, both pages agreed after every move, and the browser reported nothing. The old page calls a Landmark "Hotel" and leaves its tile empty, and it does not offer what one may build after a lap. With the card that builds for nothing that can mean waiting until the time runs out; then the server goes on by itself. When somebody in the lobby picks one of the new characters, the old page says that it is out of date, and after a reload the player is back in the same seat |

The balance of Normal with the real code, `npm run sim`, 2,000 matches for each row. The other modes gave the same figures as before.

| Players | Matches with a bankruptcy, 1.0.13 | 1.0.14 | Length |
|---|---|---|---|
| 2 | 21% | 25% | 17 minutes |
| 3 | 51% | 57% | 21 minutes |
| 4 | 63% | 72% | 23 minutes |

With four players that is 16 points above the column of the PRD, which allows 10 and was made by a script that does not know this rule. The plan showed 73% and was approved with it. One strong bot against ordinary ones wins 66, 71 and 70% with 2, 3 and 4 at the table, 1,000 matches for each figure, give or take 3; with 1.0.13 it was 68, 70 and 67%.

Different from the plan:

- The names of the new characters are our own, and so are their shapes and colours. Balok is a child of wooden toy blocks in a batik shirt and Robot Kaleng is made from a kerupuk tin. They stand in for the two figures from other games that Roni named as examples, which belong to others.
- The sign also comes after a card, a flight or the way to Macet, not only after a roll, because there it is just as unclear where one is.
- Whoever passes Gajian for the first time in Normal reads on the same sign that they may now build in all their cities.

Found while testing, and repaired before the release:

- A character that arrived after the match had begun pulled the camera to the player whose turn it was, even if somebody was just looking elsewhere.
- The board kept drawing at full speed for as long as a sign stood above a token. Now it rests, as it has done since patch 1.0.5 when nothing moves.
- On a phone a sign of five lines covered the message of another player.
- In the lobby on a phone the last row of characters was hidden behind the buttons at the bottom. Browsers that can share an invitation show one button more, which Chromium on a computer does not, so only the test in Edge noticed. The sentence above the two buttons is gone there, because they say the same.

In the last full run 456 of 458 tests passed in Chromium, and three are skipped there because they run alone. "The fast board takes half the time" and "four players see each other move" failed while the computer was so slow that the run took 21 minutes instead of 14. Alone they passed three times out of three, with at most 102 milliseconds of standstill. In Edge and WebKit two tests each failed at first: one in Edge was the fault in the lobby, the other three looked too early or too late; all pass since.

Live since 2027-01-01 after Roni's approval: server version `9ea19ebd` (before that `7f78154d`), page deployment `4b5a93d3` (before that `5f7cf41f`).

- Before the page followed, the old page that was still live was tried with the new server. With four browsers at once 7 of 24 tests failed while waiting for a room or for the board on a slow line; 28 new players who came right afterwards without a browser were all greeted, half of them within 0.7 seconds and the last one after 2.1. One browser test at a time, 13 of the 14 match tests passed, whole matches by mouse, keyboard and touch among them. In the last one all steps passed as well, but the browser reported 17 files that it could not load while the test had cut the network; on a fast line they are there before that.
- Every file under `/assets` was fetched once and compared with the build: 115 of 115 are the same, byte for byte.
- All browser tests ran on the live site, with the files under `/assets` taken from that build and with the live site's own headers, as for the versions before. 453 of 458 pass at the first go, among them everything new.
- Two of the other five cannot be judged with that copy. Straight from the live site "nothing is asked for twice …" passes in three of three tries. The menu came within 5 seconds in one of three while the line was slow, after 10.4 and 8.5 seconds in the others. Later, on a calmer line and in turns with the page of 1.0.13, which still has an address of its own, it came after 0.65 to 1.03 seconds with 1.0.13 and after 0.59 to 1.20 with this one, and the board after 2.9 to 3.1 and 2.5 to 3.0. The new page downloads less: 2.83 MB instead of 3.08.
- Four players on the Plaza stood still for up to 500 ms with three other tests beside it. Alone it passes three times out of three.
- Two tests were in a hurry, and were corrected: "seventy seconds asleep" did not wait until the match had reached the second player, and giving up by keyboard pressed "Mulai main" while it was still grey. Delaying what the server says to one of the two players brings both failures back with the old tests, and none with the corrected ones.

Only people can judge whether Normal is still fun with four players now that more matches end with a bankruptcy, whether the sign stays long enough to be read, and how writing a message feels on a real phone with its own keyboard, which could not be tried here. Roni played a match on the live site by 2027-01-02 and had the patch tagged afterwards. He reported no fault, and said nothing about these three, so they stay open.

## Patch 1.0.13

Every press counts, also in an auction where somebody else was quicker, and the results stay until one has read them. The server and the page change; the rules, the numbers in `spec` and the messages between page and server do not. Roni approved both changes of the PRD with the plan: "Another match" in section 3, and the exception for auctions in 5.5.

| What | Proof |
|---|---|
| "Mundur" counts while that auction is open, and a bid while it is high enough; a press meant for another auction or another decision does not | `apps/server/test/match.test.ts`, the three tests under "an auction, where several people press at the same time" |
| The page waits for the answer to its own press, whoever bids in the meantime, and another auction is a new question | `e2e/presses.spec.ts`, "in an auction the button waits for the answer to its own press …" |
| A bid that came too late is answered with "Ada yang menawar lebih dulu.", until the next press | The same file, "a bid that came too late is answered with the reason …" |
| On a line that is slowed by 600 ms each way a withdrawal counts although the other one has bid in the meantime | The same file, "a withdrawal counts on a slow line …", two browsers and the real server |
| The results stay until "Main lagi" or "Keluar", with the ranking and the names as they were, and say who wants another match | The same file, "the results stay until one has read them …" and "the results are also shown when somebody else was done with them before the board had shown the end" |
| Two who press "Main lagi" at the same moment are both ready | The same file, "two people who ask for another match at the same moment are both ready", slowed by 400 ms each way; `apps/server/test/match.test.ts`, "another match" |
| That wish survives a lost connection, and ends with the next match | The same file, "whoever presses first goes to the lobby …" and "the wish for another match survives a lost connection …" |
| Alone against bots a press right after closing the menu counts | The same file, "alone against bots a press right after the menu comes after the pause is over" and "… on a slow line the dice roll right after the menu is closed", slowed by 500 ms each way |
| It fits every screen, in both languages | `e2e/look.spec.ts` with the two new screens `eager`, with the longest names there are, and `outbid`; `docs/screenshots/patch-1.0.13/presses-and-results.jpg` |
| Nobody gets anything through that way | `tools/cheat.ts`, 223 attempts in a room of Normal and as many in one of Klasik, none got through |
| A page that is still open from 1.0.12 goes on | The page of 1.0.12 was built again and served with the new server: its own 49 tests with whole matches pass. In two more, an old and a new page played a whole match in one room, pressed at the same moment in the auctions, and began another match, whichever of them asked first |

Eight of the nine first browser tests and three of the four server tests were seen failing before the change. The remaining two describe what already held.

The measurement of the plan, repeated on 2027-01-01 with the server of 1.0.12 and the new one side by side: one person against three bots in Normal, 10 rooms for each row, 200 seconds. The person passes, or bids as little as possible.

| The server answers after | 1.0.12: "Mundur" lost while the auction was open | New: the same | 1.0.12: all lost presses | New: all lost presses |
|---|---|---|---|---|
| 60 ms | 22 of 85 | 0 of 67 | 29 of 113 (26%) | 7 of 89 (8%) |
| 250 ms | 44 of 113 | 0 of 58 | 58 of 151 (38%) | 12 of 86 (14%) |
| 400 ms | 55 of 121 | 0 of 57 | 74 of 153 (48%) | 16 of 87 (18%) |
| 1 second | 94 of 145 | 0 of 47 | 126 of 183 (69%) | 22 of 68 (32%) |

- What is still lost with the new server are bids that somebody else had already outbid, and none that was still high enough. Two more were a "Mundur" that arrived after the auction was over.
- The shares for 1.0.12 are higher than in the plan, because this person presses sooner. Both servers got the same kind of person here, so the columns can be compared.
- In the new rows 16 further answers "too late" came that belong to none of these presses. They were not seen as they happened. Besides the person only the clock acts for that seat, so most likely the clock was first: in those minutes, with 80 rooms and all browser tests on one computer, the local server took more than 11 seconds to refuse a new room. In four more runs, among them one with 140 rooms at once, 552 more "Mundur" were pressed: none was lost, and no such answer came again.

Different from the plan:

- The browser tests for "Langsung ke hasil" and for ten matches in turns expected the old behaviour, and were changed as well as the one server test the plan names. So were two about giving up.
- The reason why "Ya, menyerah" was grey for a moment after opening the menu alone against bots is gone, so it is not grey any more.
- The button "Lanjutkan" no longer flashes up when the menu is closed alone against bots.
- While building, one more gap was found and closed before the first full run: after a lost connection in the middle of "Main lagi" the button could have stayed grey at the end of the next match.

Live since 2027-01-01 after Roni's approval: server version `7f78154d` (before that `bd5f5c21`), page deployment `5f7cf41f`.

- Before the page followed, the old page that was still live was tried with the new server: 24 of 24 tests at the first go, whole matches among them.
- Every file under `/assets` and the page itself were fetched once and compared with the build: 98 of 98 are the same, byte for byte.
- All browser tests ran on the live site, with the files under `/assets` taken from that build and with the live site's own headers, as for 1.0.9 to 1.0.12. 439 of 442 pass at the first go, among them all ten new ones about presses and results.
- Two of the other three cannot be judged with that copy. Straight from the live site "nothing is asked for twice …" passes in three of three tries, and the menu within 5 seconds in three of five: after 5.9, 2.0, 4.9, 2.9 and 6.3 seconds. That is the line and not this patch: in turns with the page of 1.0.12, which still has an address of its own, the menu came after 3.5 and 3.5 seconds with 1.0.12, and after 3.5 and 4.3 with this one. The board took 16 to 26 seconds with both, and 2.9 on a steady line.
- The last one, four players on the Plaza, missed a limit at first, with three other tests beside it: all four players saw their own token 0.06 units too far in one picture, and less than 0.05 is asked for. Alone it passed once, with 0.00 too far and nobody still for more than 184 ms. Of two more tries one waited in vain for the files of the Plaza, and in the other the page did not open.

Only people can judge whether the waiting in an auction feels right on a real line, and whether anybody misses that the whole room goes to the lobby together. Roni played a match on the live site on 2027-01-01 and had the patch tagged afterwards. He reported no fault, and said nothing about auctions or the results, so both questions stay open.

## Patch 1.0.12

One can give up without leaving the room, and "Keluar" says what it really does. The rules, the messages between page and server, and the page change; the numbers in `spec` do not. Roni approved the new paragraph "Giving up" in PRD section 3 with the plan.

| What | Proof |
|---|---|
| Giving up is going bankrupt: to the bank, in Klasik with an auction, or to the player one owes | `packages/engine/test/giveup.test.ts`, the first four tests |
| It is possible at every decision of one's own, and never during an auction, an open offer, twice, or after the end | The same file, "is possible at every decision of one's own turn", "is refused during an auction …"; during a pause: `apps/server/test/match.test.ts`, "waits until a pause is over" |
| Whoever gives up later gets the better place | The same file, "puts whoever gives up later on a better place, also mixed with a real bankruptcy" |
| No bot and no clock ever does it | The same file, "is never what a bot does, nor what happens when the time runs out …". 300 simulated matches of each kind have exactly the numbers of 1.0.11 |
| Money and land stay right whatever happens before | `packages/engine/test/property.test.ts`: random matches now give up as well, in all four modes |
| Two players, from "Menyerah" to the rematch in the same room | `e2e/giveup.spec.ts`, "with two players it ends the match at once …", by mouse, keyboard and touch; `apps/server/test/match.test.ts`, "giving up" |
| With others one stays, watches, and finds the match again after a reload | The same file, "against bots …" and "after a reload …" |
| Otherwise the button is grey, says why, and sends nothing | The same file, "the button is grey with a reason in every moment when it is not possible …" and "the reason can be read without scrolling …" |
| The question says where the land goes; "Keluar" promises a bot only while that is true | The same file, "the question says where the land goes" and "leaving says that a bot goes on only while that is true …" |
| The others read it, and the results tell it from a bankruptcy | The same file, "the others read it as it happens …"; `apps/web/test/news.test.ts`, "tells giving up from going bankrupt, in both languages" |
| It fits every screen, in both languages | `e2e/look.spec.ts` with the three new screens `waiting`, `leaving` and `givingUp`; `docs/screenshots/patch-1.0.12/giving-up.jpg` |
| Nobody can give up for somebody else | `tools/cheat.ts`, 223 attempts in a room of Normal and as many in one of Klasik, none got through; `apps/server/test/tampering.test.ts` |
| A page that is still open from 1.0.11 goes on | The page of 1.0.11 was built again and served with the new server: its own 47 tests with whole matches pass. In two more, somebody with the new page gave up in a room with an old page: that one says "bangkrut" instead of "menyerah", and plays on to the results, a reload and the rematch without an error |

Different from the plan:

- The button waits for one more thing: alone against bots the open menu stops the match, so the page first lets it go on and only then sends the move.
- The pictures showed that the reason under the grey button was squeezed into half the width, and cut off on a phone lying down. The check of the screens had not noticed, because one could scroll to it. It has a test of its own now.
- While testing an older fault was found and left alone: alone against bots a press right after closing the menu can get lost on a slow line. It is in the list of `prompts/11-patch.md` as a candidate for 1.0.13.

Live since 2027-01-01 after Roni's approval: server version `bd5f5c21` (before that `0c690141`), page deployment `f31a9c35`.

- Before the page followed, the old page that was still live was tried with the new server: 21 of 24 tests at the first go. The other three had waited too long for the board or for a new room, and passed with fewer browsers at once. At the same time plain requests to Cloudflare, which touch nothing of this game, stood still for up to 4.3 seconds.
- Every file under `/assets` and the page itself were fetched once and compared with the build: 98 of 98 are the same, byte for byte.
- All browser tests ran on the live site, with the files under `/assets` taken from that build and with the live site's own headers, as for 1.0.9 to 1.0.11. 424 of 427 pass at the first go.
- Two of the other three cannot be judged with that copy. Straight from the live site "nothing is asked for twice …" passes in three of three tries, and the menu within 5 seconds in two of three: after 1.1, 4.8 and 5.2 seconds.
- The last one, four players on the Plaza, missed its limit by 7 ms at first: one player stood still for 307 ms, and less than 300 is asked for. Of three more tries two ended before the Plaza, because a page or a room did not arrive in time. The third passed, with 149 ms at most. So it passed on the live site for the first time since 1.0.9, and the open item about these two tests is closed.

Only people can judge whether "Menyerah" is easy to find when somebody wants it, and whether nobody presses it by mistake. Roni played a match on the live site on 2027-01-01 and had the patch tagged afterwards. He reported no fault, and said nothing about the button, so both questions stay open.

## Patch 1.0.11

The game loads on a poor line, and a first visit downloads 3.17 MB instead of 5.09 MB. Only the page changes: nothing in `packages`, `apps/server` or `spec` is different from 1.0.10. The PRD changed in 5.3, 5.7 and the table of risks, because the dice play recorded throws; Roni approved that with the plan.

| What | Proof |
|---|---|
| The board is whole although every file breaks off four times | `e2e/loading.spec.ts`, "AC-8.5 the board is whole although every file breaks off four times on its way" |
| Each script and the style sheet may break off once, also the first script | The same file, "AC-8.5 the board comes although every script and the style sheet break off once". The first script of all, 1.5 kB, is the one exception: it has nobody to ask again, so the page shows a link for it |
| The page says something before its first script is there | The same file, "AC-8.5 the page says something before its first script is there, and a tap loads it again"; `docs/screenshots/patch-1.0.11/loading.png` |
| Nothing is asked for twice on a good line, and only a few files at a time | The same file, "AC-2.12 on a good line nothing is asked for twice, at most eight files are under way …"; `apps/web/test/patient.test.ts`, "has eight files under way at most, only four once something broke off …" |
| A dead line is still called dead | `apps/web/test/patient.test.ts`, "says within a minute and a half that a line is dead, however many files are waiting"; `e2e/scene.spec.ts`, "AC-8.5 a file that will not load …" and "a scene that cannot load at all …" |
| A file that arrives too short is noticed | `apps/web/test/patient.test.ts`, "notices a file that is too short although nothing went wrong …" |
| Whole boards on lines that break | `node tools/poorline.ts`: twelve visits of twelve, after 6 to 28 seconds; with 1.0.10 none of twelve. A good line is faster than before. `docs/PERF.md`, "Loading over a line that breaks" |
| The lettering is the same to the last byte | The unpacked file was compared with the one of 1.0.10 before that was removed; `apps/web/test/scene.test.ts` and `assets.test.ts` cover the packing |
| Every recorded throw ends flat in the tray, goes through nothing and shows any pair of numbers, also in the mirror | `apps/web/test/dice.test.ts`, "the recorded throws", eight tests: 200 throws, 36 pairs each |
| No throw comes back before all others were seen | The same tests, "come one after the other …" |
| The physics engine is only downloaded for the Plaza | `e2e/loading.spec.ts`, the "AC-2.12 …" test: no request for it before, one after "Ke alun-alun" |

Different from the plan:

- Eight files at a time until something breaks off, and only then four. With four from the start a good but distant line was slower than with 1.0.10, and the plan asked for both.
- The first script of all is 1.5 kB instead of less than 1 kB. Half of it is what Vite adds to load the next one.
- One gap is left. When the line breaks during the first moments, while the page itself or its first script is on the way, nobody can ask again: the browser shows its own message, or the page shows its link. In the twelve visits that count this did not happen, in an earlier run it happened twice.
- The check of the sizes was not planned. It turned out to be needed: without it seven of the twelve visits ended with a board without lettering.

Live since 2027-01-01 after Roni's approval: page deployment `d5487ce5`. The server is still `0c690141`, because nothing in it changed.

- Every file under `/assets` and the page itself were fetched once and compared with the build that had passed all tests: 98 of 98 are the same, byte for byte.
- All browser tests ran on the live site, with the files under `/assets` taken from that build and with the live site's own headers, as for 1.0.9 and 1.0.10. 396 of 408 pass at the first try and nine more at the second. In those nine the page or the room had not answered in time.
- Two more cannot be judged with that copy, because the browser keeps nothing of it. They pass without it, straight from the live site: "nothing is asked for twice …" in two of three tries, and the menu within 5 seconds in one of three.
- One is left, four players on the Plaza. The line stood still for up to 4.3 seconds.
- Over the real Wi-Fi the gain is much smaller than on the line that breaks, see `docs/PERF.md`, "The same over the real Wi-Fi".
- `tools/poorline.ts` gave out files from outside its folder, and to the whole network, while a measurement ran. An automatic check of the pushed commits found that. It now answers this computer only, and nothing outside the folder. It is a tool for measuring and not part of the page.

Only a person can judge whether the recorded dice look real, and whether the board comes up on a phone, over Wi-Fi and over mobile data. Roni played a match on the live site on 2027-01-01 and had the patch tagged afterwards. He reported no fault, and said nothing about the dice or the loading, so both questions stay open.

## Patch 1.0.10

Klasik is played on a board of 40 tiles, with two utilities and the choice at the income tax. With that all 125 criteria that Roni gave hold, and all 18 scenarios. `docs/CLASSIC.md` names the proof for each. The three other modes keep their board of 36 tiles and their rules.

| What | Proof |
|---|---|
| Tokens and cards go round the new board in its order | `packages/engine/test/board40.test.ts`, "the board of 40 tiles", five tests |
| A utility costs 4 times the dice, two of one owner 10 times | The same file, "the utilities", four tests. In 2,100 more matches every one of the 7,987 landings that owed this rent was charged, and always the right amount |
| 200 or a tenth, with mortgaged land and with a clock that runs out | The same file, "the choice at the income tax", seven tests; `apps/server/test/classic.test.ts`, "asks for the answer at the income tax, and takes a tenth when the time is up" |
| The page does not say what the tenth comes to before the choice, and the list of payments does afterwards | `e2e/klasik.spec.ts`, "the income tax is chosen before anybody knows what the tenth comes to …" |
| The deed names both rents and marks the one that counts | `e2e/klasik.spec.ts`, "the deed of a utility names both rents …" |
| The panel and the list say how an amount came about, for example 4 × 9 | `apps/web/test/news.test.ts`; `e2e/moves.spec.ts`, "AC-11.2 stopping on the utility of somebody else" |
| Every token stops on the right tile, and no panel covers it | `e2e/klasik.spec.ts`, "every token stands where it should on the board of 40 tiles …": all 40 tiles at four sizes; `apps/web/test/scene.test.ts` and `tokens.test.ts` run for both boards |
| All names can be read, and the whole board fits | `e2e/hardening.spec.ts`, "AC-1.8 at …", five sizes for both boards; `docs/screenshots/patch-1.0.10/board.jpg` |
| It fits the budgets for drawing | `e2e/scene.spec.ts`, "the most that can stand on the board in Klasik fits the budget of level …": 73, 59 and 34 draw calls; the limits are 150, 120 and 80 |
| The board goes with the match, and nothing is left behind | `e2e/klasik.spec.ts`, "the board goes with the match, and ten matches in turns leave nothing behind": 3.2% more memory between the fourth match and the tenth, with the same geometries, textures and shader programs. The long tests are in `docs/PERF.md`, "Nothing is left behind" |
| Whole matches need no correction | `e2e/klasik.spec.ts`, "a whole match of Klasik plays to its end …", with rent for a utility and both answers at the tax in it |
| A match that began with 1.0.9 keeps its 36 tiles and is played to its end | `apps/server/test/classic.test.ts`, with a room stored by the server of 1.0.9; on the page `e2e/klasik.spec.ts`, "a match that was begun with 1.0.9 …" |
| The page of 1.0.9 with the new server | Its own build was played against it: it asks to be loaded again when a match of Klasik starts, and plays Cepat, Normal and Tuntas, 25 decisions in each. `apps/server/test/classic.test.ts`, "a match on the larger board is told in a way that older pages refuse …", fails when the server leaves that out |
| The three other modes are unchanged | `packages/engine/test/klasik.test.ts`: the fingerprints of whole matches in Cepat, Normal and Tuntas are the ones of 1.0.9 |
| Matches of bots end without an illegal move, a stall or negative cash | 10,500 matches of Klasik with ordinary and strong bots, 2 to 4 players, beside the 20,000 in all modes of `packages/engine/test/matches.test.ts` |
| Nobody gets past the server | `node tools/cheat.ts`, now also with the answers at the tax and in Klasik (`node tools/cheat.ts http://localhost:8788 klasik`): 213 checks each, none got through |
| Everything new fits every size in both languages | `e2e/look.spec.ts`, "tax …", "power …" and "utility …": `docs/screenshots/patch-1.0.10/page.jpg` |

What the bots do with the finished rules, minutes at 16 seconds for a turn. 2,000 matches for each line, all of them ordinary bots; in brackets what 1.0.9 gave:

| Players | One left at the end | Half are over after | One in ten takes longer than | Rent for a utility, for each match | The tenth is chosen in |
|---|---|---|---|---|---|
| 2 | 100% | 39 minutes (34) | 56 minutes (49) | 2.8 times, 49 on average | 19% |
| 3 | 100% | 41 minutes (36) | 58 minutes (51) | 3.7 times, 44 | 37% |
| 4 | 100% | 44 minutes (40) | 65 minutes (59) | 4.7 times, 42 | 49% |

So Klasik takes four to five minutes longer than before; the trial for the plan had shown three to four. One strong bot against ordinary ones, 1,500 matches for each figure, wins 72% with two at the table, 59% with three and 53% with four; its share is 50, 33 and 25.

Decided while building, because the plan or the rules say nothing about it:

- No card leads to a utility today. The rule for the dice after a card is there and tested with a card that was changed for the test, but it cannot happen in a match.
- The payment of a utility keeps what the dice showed, so that the list can still say "4 × 9" after a reload.
- On the menu and in the lobby the board of 36 tiles lies on the table, also when Klasik is chosen. It changes when the match starts.
- Two older browser tests failed in WebKit, with the page of 1.0.9 as well. One clicked a tile that lies under a panel for a moment when the other player begins, the other one looked at the board before WebKit had reported the lost graphics card. The game was right both times; the tests were corrected.
- `npm run sim` counts the land of each board, 26 or 28.
- Tests that play many matches may now take up to 30 seconds instead of 5. Five of them ran out of time when all tests ran side by side; alone they need up to four seconds, as with 1.0.9. The rules themselves are as fast as before: 36 microseconds for a move in Klasik.

Live since 2026-12-31 after Roni's approval: server version `0c690141` (before that `b8f983e0`), page deployment `f0f2260b`. The page followed the server by about a minute.

- The first run on the live site passed only 19 of 34 tests about matches and Klasik. Of the 15 others, 14 stopped before a match was open, because the page did not load in time or the room was not reached. The Wi-Fi still lost 6 to 10% of the packets on the way to its own router.
- Every file under `/assets`, apart from the page for missing files, was therefore fetched once and compared with the build: 92 of 92 are the same, byte for byte, and so is the page itself. That took almost seven minutes for 13 MB, and 21 downloads broke off.
- Then all browser tests ran on the live site, with the files under `/assets` taken from that build and with the live site's own headers, as for 1.0.9. The page itself, the rooms and the matches came from the live site. 398 of 404 pass at the first try, and three more at the second.
- One more, about music that did not arrive, asks for its second download past that copy, and needs it within 20 seconds. The file took more than 30 seconds in two of three tries. From the copy the test passes in 4 seconds.
- The two that do not pass are the same as with 1.0.9: how much a second visit downloads cannot be measured that way, and four players on the Plaza stood still for up to 1,150 ms.

Only a person can judge whether the names on the larger board can be read on a phone, and whether Klasik is fun and not too long. Roni played a match on the live site on 2026-12-31 and had the patch tagged afterwards. He reported no fault, and did not say which mode it was, on which device, or how long it took, so that question stays open.

## Rule clarifications

Cases the PRD leaves open. Each takes the simplest reading and has a test in `packages/engine/test`.

- Building, selling, mortgaging, redeeming and trading are allowed at any point of your own turn when no decision is open, so also before rolling. While deciding on a purchase you may sell and mortgage to afford it.
- Leaving Macet with the fee or a Jalan Tikus card before rolling makes it a normal roll, so doubles then do give another roll.
- A booked flight can be given up by rolling instead. That is also what happens when the clock runs out.
- A drawn card goes to the bottom of its deck. A Jalan Tikus card stays out until it is used, or its holder goes bankrupt.
- A card that pays several players pays them one by one in seat order. The first who cannot be paid in full receives everything that is left.
- Before a bankruptcy everything that can be sold or mortgaged is, so a creditor receives cash and mortgaged tiles. Jalan Tikus cards go back to their decks. Cash left from a debt to the bank goes into the pot. In Klasik all of this is different since patch 1.0.9, see the table in the PRD.
- A player with nothing to sell goes bankrupt at once, without the 60 seconds.
- Passing in an auction is final. Players who cannot afford the next step are dropped. Bids are whole numbers.
- Both sides of a trade must give something, and not cash for cash. A mortgaged tile changes hands with its mortgage and without a fee, except in Klasik since patch 1.0.9.
- The free upgrade cannot be declined. When the clock runs out the most valuable one is chosen.
- Half amounts round against the player: sales down, redeeming up.
- Bankrupt players rank below everyone still in the match, the last to go first.
- Nightfall in Tuntas, approved by Roni on 2026-12-24 in place of "the share of cities owned": the cities that are sold, without those dealt at the start, bring dusk, and the lead of the richest player brings the night. With the share of cities alone it would be night long before the end. In 200 bot matches each for 2, 3 and 4 players night fell after 87, 87 and 81% of the match (median). In 114, 18 and 7 of them the match ended before, and then night comes with the results.
- The time of day only moves at the start of a turn, and never backwards within a match. So the lanterns always come on at a moment when everybody looks at the table (`e2e/sound.spec.ts`, "in Tuntas night waits for the next turn, …").

## Room clarifications

- While nobody is connected the match waits and nothing runs. After 2 hours the room deletes itself. Whoever returns first gets a full clock, and the others get a new 60 seconds.
- Managing property does not add time to the turn clock. Each new decision does.
- "Alone against bots" means one person whose seat is not played by a bot. They can pause without limit. Otherwise only the host can pause.
- Leaving on purpose during a match is final: a bot keeps the seat. When the last person leaves, the room closes.
- The host changes only when the host leaves or stays away for 60 seconds, and does not change back.
- `rematch` returns the room to the lobby, where everyone gets ready again.
- Joining twice with the same seat closes the older connection.
- The server also sends `emote`, which PRD 5.6 does not list among its messages.
- Coins from the Plaza last as long as the connection. After a reload the count begins again at 0.
- On the Plaza the walking keys cannot be changed. The main key jumps, whichever it is, also when it is W or an arrow. After five minutes without a step the player is back in the lobby.

## Match statistics

`npm run sim 2000`, 24,000 bot matches with trading, against the bankruptcy column of the PRD (allowed difference: 10 points).

| Mode | Players | Turns | Matches with a bankruptcy | PRD | Wins by seat, % |
|---|---|---|---|---|---|
| Cepat | 2 / 3 / 4 | 42 / 49 / 56 | 3 / 6 / 10% | 7 / 14 / 20% | 4p: 25, 27, 25, 24 |
| Normal | 2 / 3 / 4 | 66 / 79 / 88 | 21 / 46 / 63% | 26 / 49 / 56% | 4p: 28, 25, 25, 23 |
| Tuntas | 2 / 3 / 4 | 105 / 128 / 152 | 80 / 99 / 100% | 83 / 97 / 96% | 4p: 26, 26, 25, 23 |
| Klasik | 2 / 3 / 4 | 175 / 186 / 205 | 100 / 100 / 100% | none | 4p: 27, 24, 27, 22 |

The rows for Cepat, Normal and Tuntas are from 2027-01-02, with the salary of 200 and the loan of patch 1.0.17. Every one is within ten points of the PRD again; before, Normal with four players was 16 points above it. The figures from before are under "Patch 1.0.17". The row for Klasik is from 2026-12-31, when its board became larger, and came out the same again. At 16 seconds for a turn a match of Klasik takes 47, 50 and 55 minutes on average for 2, 3 and 4 players, and Tuntas 28, 34 and 41. With 1.0.9 Klasik took 42, 45 and 52 minutes, and before that 35, 43 and 49, when many matches were decided after 60 rounds instead of by the last one standing. How long half of the matches take, and one in ten, is under "Patch 1.0.10". In half of the matches the first building stands by round 14, 9 and 7, because it takes a whole region; with 1.0.9 it was 12, 8 and 7.

## Proof

### 1. 3D rendering and visual quality

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-1.1 | Render with Three.js WebGLRenderer | 04 | review | passed | `docs/screenshots/phase-04/table.png`; the only renderer is in `apps/web/src/scene/stage.ts` |
| AC-1.2 | No missing textures, broken materials or artifacts | 04 | e2e, review | passed | `e2e/scene.spec.ts`, "AC-1.2 AC-8.3 the gallery shows every asset without a missing file or a shader error"; "AC-1.2 no row of black dots runs along the rim of a tile at night", found and repaired in the audit of phase 10 |
| AC-1.3 | Ambient, directional and point lighting | 04 | review | passed | `docs/screenshots/phase-04/table.png`, `docs/screenshots/phase-04/night.png`: hemisphere light, sun or moon with shadows, two lamps at Pasar Malam |
| AC-1.4 | Shadows without flicker or acne | 04 | device, review | passed | Review passed: `docs/screenshots/phase-04/tile.png`, `docs/screenshots/phase-04/table.png` show no acne. The shadow frame does not move with the camera, so it needs no texel snapping. Roni looked at them on the laptop, the MacBook and the iPhone on 2026-12-24 and found nothing wrong |
| AC-1.5 | PBR materials where appropriate | 04 | review | passed | `docs/screenshots/phase-04/tile.png`, `docs/screenshots/phase-04/dice.png`: Standard for wood and buildings, Physical with clearcoat for enamel and dice |
| AC-1.6 | Correct perspective, FOV and clipping planes | 04 | review | passed | `apps/web/test/scene.test.ts`, "fits the whole board in view on a phone and on a wide screen (AC-1.6)"; near 0.1, far 160 for a table of 160 |
| AC-1.7 | Consistent position, rotation and scale | 04 | unit | passed | `npm run assets:check`, "AC-1.7 stands on the ground in tile units, with nothing scaled or turned" |
| AC-1.8 | Consistent look across resolutions | 09 | e2e | passed | `e2e/hardening.spec.ts`, "AC-1.8 at …": at each of the five sizes no panel covers a tile, nothing is cut off and the picture is as sharp as the screen. Pictures in `docs/screenshots/phase-09` |
| AC-1.9 | Post-processing without significant slowdown | 09 | device | passed | Laptop at Tinggi: 1.9 ms, limit 2.5, after 2.9 ms at first; off at Rendah. `docs/PERF.md`, "Changes for speed"; `e2e/scene.spec.ts`, "AC-1.9 …", two tests |
| AC-1.10 | No z-fighting, clipping or stretched textures | 04 | review | passed | `docs/screenshots/phase-04/table.png`, `docs/screenshots/phase-04/tile.png`; closest and farthest zoom looked at again on 2026-12-24 with the final effects, by day and by night: nothing flickers, cuts through or is stretched |

### 2. Performance

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-2.1 | Stable 60 FPS on desktop | 09 | device | passed | Laptop at Sedang: median 59.9 on a screen of 60 Hz, and none of 7,202 frames late, limit 1%, `docs/PERF.md`. Roni changed the criterion on 2026-12-24 from a p95 of 16.7 ms, which measured 17.1 |
| AC-2.2 | 30–60 FPS on mobile | 09 | device | passed | iPhone at Rendah: p95 17 ms, limit 33.3, and 60 pictures a second, `docs/PERF.md` |
| AC-2.3 | Delta time, not per-frame movement | 04 | unit | passed | `apps/web/test/scene.test.ts`, "moves the same way at 30, 60 and 144 frames per second (AC-2.3)" |
| AC-2.4 | No unnecessary draw calls | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-2.4 AC-9.5 the stress scene fits the budget of level …"; numbers in `docs/PERF.md` |
| AC-2.5 | InstancedMesh for repeated objects | 04 | review | passed | `apps/web/src/scene/world.ts`: tiles, buildings, flags, palms, lanterns, coins and soft shadows are instanced; 72 draw calls with 16 buildings |
| AC-2.6 | Frustum culling | 04 | unit | passed | `e2e/scene.spec.ts`, "AC-2.6 whatever is instanced has a bounding sphere around all its copies". In the browser instead of a unit test, because it needs the real scene |
| AC-2.7 | Optimised geometry and textures | 04 | unit | passed | `npm run assets:check`, "AC-2.7 stays inside its triangle budget" |
| AC-2.8 | Texture size fits viewing distance | 04 | unit | passed | `npm run assets:check`, "AC-2.8 AC-8.6 the lettering is 1024 pixels of KTX2" |
| AC-2.9 | Dispose unused resources | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-2.9 AC-8.8 opening and closing 20 times leaves nothing behind": 30 geometries and 4 textures each time it opens, 0 and 1 each time it closes |
| AC-2.10 | No progressive leaks | 09 | e2e | passed | `e2e/soak.spec.ts`: 6.4% more memory after 30 minutes, geometries and textures flat; 3.7% more after ten matches in one tab. Measured after the last speed fix, and again for patch 1.0.10: 5.0% and 2.9%, for 1.0.11: 7.0% and 4.6%, for 1.0.12: 5.8% and 3.8%, for 1.0.13: 7.1% and 4.1%, and for 1.0.14: 7.5% and 6.6%. Plot and numbers in `docs/PERF.md` |
| AC-2.11 | Stable in intensive scenes | 09 | device | passed | The stress scene on the three devices of PRD 6, `docs/PERF.md`: laptop, one picture of 18,004 late, over both levels; iPhone at Rendah, none of 3,606; MacBook in Safari at Tinggi, seven of 7,193 |
| AC-2.12 | Initial load 5 s or less | 09 | e2e | passed | `e2e/hardening.spec.ts`, "AC-2.12 AC-8.7 …": usable after 0.7 to 0.9 s on the live site; with patch 1.0.11 after 0.5 s on this computer. On the live site on 2027-01-01 with patch 1.0.12 after 1.1 s while the Wi-Fi was steady, and after 4.8 and 5.2 s while it was not; see "Patch 1.0.12". With patch 1.0.13 on the same day after 2.0 to 6.3 s on an unsteady line, as quick as 1.0.12 in turns; see "Patch 1.0.13". With patch 1.0.14 after 2.8 s on this computer beside three other browsers, with 2.91 MB instead of 3.5 MB at most, because only the characters in the room are loaded |
| AC-2.13 | No sustained severe drops | 09 | device | passed | Laptop at Sedang and Tinggi, iPhone at Rendah: no picture took more than twice the target, `docs/PERF.md` |

### 3. Mechanics and physics

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-3.1 | Movement responds to input | 05, 08 | e2e | passed | Plaza: `e2e/plaza.spec.ts`, "AC-3.1 the token answers a key within 100 milliseconds" (measured: 19 to 50 ms for six keys). Board: `e2e/match.spec.ts`, "AC-5.8 AC-3.1 AC-11.1 AC-11.9 two browsers go from the menu to the results of a Cepat match by mouse / keyboard / touch …" |
| AC-3.2 | Collision between players, objects, boundaries | 05, 08 | unit | passed | Plaza: `apps/web/test/square.test.ts`, "AC-3.2 AC-11.3 crates and other tokens"; `npm run assets:check`, "AC-3.2 what stands on the Plaza looks as big as it is solid". Dice: `apps/web/test/dice.test.ts`, "never pass through each other (AC-3.2)" for 1,000 throws and for the 200 that the page plays |
| AC-3.3 | Gravity, jumping, acceleration | 05, 08 | unit | passed | Plaza: `apps/web/test/square.test.ts`, "AC-3.3 walking and jumping". Dice: `apps/web/test/dice.test.ts`, "fall with the same gravity until they touch something (AC-3.3)", for new throws and for the recorded ones |
| AC-3.4 | Nothing passes through solids | 05, 08 | unit | passed | Plaza: `apps/web/test/square.test.ts`, "AC-3.4 nothing passes through what is solid": 60 seconds at top speed against the fence in eight directions, at 30, 60 and 144 pictures a second. Dice: `apps/web/test/dice.test.ts`, "show the server's number in 1,000 throws, level, inside the tray, at 30, 60 and 144 Hz", and the same for the 200 recorded ones |
| AC-3.5 | Physics independent of frame rate | 05, 08 | unit | passed | Plaza: `apps/web/test/square.test.ts`, "AC-3.5 jumps equally high at 30 / 60 / 144 pictures a second, within 2%" and "AC-3.5 ends in the same place on every display". Dice: the same 1,000 throws. Both always step by 1/60 s |
| AC-3.6 | Win and lose conditions | 02 | unit | passed | `packages/engine/test/money.test.ts`, "the end of a match" and "debt" |
| AC-3.7 | NPC behaviour follows its logic | 02 | unit | passed | `packages/engine/test/matches.test.ts`, 10,000 matches, and `bots.test.ts` |
| AC-3.8 | Collectibles and rewards | 02, 08 | unit | passed | Salary, pot and cards: `packages/engine/test/turn.test.ts`, "rolling and moving", "tiles" and "cards". Coins in the Plaza: `apps/server/test/plaza.test.ts`, "AC-3.8 gives a coin to the first who touches it, and to nobody else"; `e2e/plaza.spec.ts`, "AC-3.8 a coin counts for whoever found it, and only the lobby shows it" |
| AC-3.9 | Menu, gameplay, pause, game over transitions | 03, 06 | unit, e2e | passed | `apps/server/test/match.test.ts`, "refuses every step that does not fit the phase"; `apps/web/test/screen.test.ts`, "changes only along the ways that exist, and leaves everything as it was otherwise"; `e2e/interface.spec.ts`, "an invitation opens the room, a reload brings the seat back, and leaving gives it up"; since patch 1.0.13 everybody leaves the results by themselves, `e2e/presses.spec.ts` |

### 4. Controls

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-4.1 | Keyboard | 06 | e2e | passed | `e2e/controls.spec.ts`, the three "AC-4.1 …" tests: everything by keyboard, focus stays inside a dialog, no key presses a hidden button. Plaza: `e2e/plaza.spec.ts`, the two "AC-4.1 …" tests |
| AC-4.2 | Mouse camera and interaction | 06 | e2e | passed | `e2e/controls.spec.ts`, "AC-4.2 the mouse turns the camera, comes closer, and opens a deed" |
| AC-4.3 | Touch | 06, 08 | e2e, device | passed | Browser half passes: `e2e/controls.spec.ts`, "AC-4.3 one finger turns the camera, two come closer, a tap opens a deed"; `e2e/look.spec.ts` measures every target at 44 px or more; `e2e/plaza.spec.ts`, "AC-4.3 a thumb on the stick walks while another one jumps or looks around", upright and lying down; `e2e/turning.spec.ts`, two fingers on a panel do not enlarge the page. Roni tried the Plaza on his iPhone on 2026-12-24 and was content with the stick, the jump button and the camera |
| AC-4.4 | No stuck input after focus loss | 06 | e2e | passed | `e2e/controls.spec.ts`, "AC-4.4 nothing stays held when the window loses the focus" |
| AC-4.5 | Shortcuts do not fight the browser | 06 | e2e | passed | `e2e/controls.spec.ts`, "AC-4.5 shortcuts of the browser and typing are left alone" |
| AC-4.6 | Responsive under heavy rendering | 09 | device | passed | From the finger to the picture, limit 100 ms, `docs/PERF.md`: laptop 18 to 34 ms, iPhone 28 to 53 ms, MacBook 32 to 78 ms. One of 20 taps on the MacBook took 134 ms and did not come back in three more runs. `e2e/sound.spec.ts`, "AC-4.6 the first press is answered before the sound is set up …" |
| AC-4.7 | Configurable | 06 | e2e | passed | `e2e/controls.spec.ts`, "AC-4.7 keys, camera speed and direction can be chosen, and stay chosen"; `apps/web/test/settings.test.ts` |
| AC-4.8 | Clear instructions | 06 | review | passed | `e2e/interface.spec.ts`, "AC-4.8 a hint appears when it is about something, once, and there are five at most"; `docs/screenshots/phase-06`: hints, the Kontrol page and the keys on the buttons |

### 5. Camera and animation

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-5.1 | Smooth camera | 04 | review | passed | `apps/web/test/scene.test.ts`, "follows a moving target equally fast at any frame rate, without overshoot (AC-5.1)", "keeps a walking token in the picture, wherever it starts and however far it goes (AC-5.1)" and two more on turning; `e2e/feedback.spec.ts`, "AC-5.1 AC-5.2 on your turn the camera is on the side of your token …"; `docs/screenshots/patch-1.0.1/round-a-corner.jpg` |
| AC-5.2 | Interpolated transitions | 04 | unit | passed | `apps/web/test/scene.test.ts`, "eases to the next view and arrives exactly (AC-5.2)", "takes longer for a longer turn, so that the board never whirls past (AC-5.2)" and "gives way to any input at once" |
| AC-5.3 | Smooth player animation changes | 05 | review | passed | `apps/web/test/tokens.test.ts`, "do one thing at a time, and fade from one to the next in 0.15 s (AC-5.3, AC-5.5)"; one turn reviewed in `docs/screenshots/phase-05/turn.png` |
| AC-5.4 | AnimationMixer uses delta time | 05 | unit | passed | `apps/web/test/tokens.test.ts`, "walk along the ring and stand on the right tile, however often a frame comes (AC-5.4)" |
| AC-5.5 | No wrong overlaps | 05 | unit | passed | `apps/web/test/queue.test.ts`, "plays one event at a time, in order, and then says which state was reached (AC-5.5)"; `apps/web/test/tokens.test.ts`, "do one thing at a time …" |
| AC-5.6 | Facing matches movement | 05 | unit | passed | `apps/web/test/tokens.test.ts`, "look where they are going: along the edge, around corners, and backwards too (AC-5.6)" |
| AC-5.7 | Camera stays out of geometry | 04 | unit | passed | `apps/web/test/scene.test.ts`, "stays above the table and out of buildings and jars, whatever the player does (AC-5.7)" |
| AC-5.8 | Animation in sync with game state | 05 | e2e | passed | `e2e/match.spec.ts`, "AC-5.8 AC-3.1 AC-11.1 AC-11.9 two browsers go from the menu to the results …" and "AC-5.8 every kind of event leaves the board as the server says, without a correction" |

### 6. Interface

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-6.1 | Main menu | 06 | e2e | passed | `e2e/interface.spec.ts`, "AC-6.1 the main menu offers everything there is, and practice leads into a match" |
| AC-6.2 | HUD shows what matters | 06 | e2e | passed | `e2e/interface.spec.ts`, "AC-6.2 AC-6.3 the view shows who plays, the money, the time, the round, and what to do" |
| AC-6.3 | Health, stamina, score, timer, objectives | 06 | e2e | passed | The same test, and the ranking by net worth under AC-6.5. During the match net worth could not be seen until patch 1.0.3: `e2e/standing.spec.ts` |
| AC-6.4 | Pause suspends gameplay | 06 | e2e | passed | `e2e/interface.spec.ts`, the two "AC-6.4 …" tests: against bots, and with a host and a guest; since patch 1.0.13 a press right after closing the menu counts, `e2e/presses.spec.ts` |
| AC-6.5 | Correct results screens | 06 | e2e | passed | `e2e/interface.spec.ts`, "AC-6.5 the results after the round cap …" and "… after the last one standing are what the engine counts"; since patch 1.0.12 they tell giving up from a bankruptcy, `e2e/giveup.spec.ts`, and since 1.0.13 they stay until one has read them, `e2e/presses.spec.ts` |
| AC-6.6 | Meaningful loading progress | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-6.6 AC-8.1 the menu works while the board loads, and the progress is honest" |
| AC-6.7 | Settings | 06 | e2e | passed | `e2e/interface.spec.ts`, "AC-6.7 every setting works at once and is still there after a reload"; what the volumes do is under AC-7.3 |
| AC-6.8 | Readable, not obstructing | 06 | e2e | passed | `e2e/interface.spec.ts`, "AC-6.8 no panel covers the token that plays at …", seven sizes from 360×640, also beside a hint; `e2e/look.spec.ts`: contrast, nothing cut off, no panel over another and the main button always whole, for 29 screens, panels and dialogs in both languages; since patch 1.0.4 also at the four sizes that a phone lying down leaves beside the bars of its browser, from 293 pixels of height; since patch 1.0.14 `e2e/landing.spec.ts`, "AC-6.8 the sign does not cover the token at …", four sizes; reviewed in `docs/screenshots/phase-06` |
| AC-6.9 | UI does not trigger gameplay | 06 | e2e | passed | `e2e/controls.spec.ts`, "AC-6.9 what happens on a panel stays there"; `e2e/standing.spec.ts`, "AC-6.9 a tap on a player does not reach the board" |

### 7. Audio

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-7.1 | Music follows state | 07 | review | passed | Roni heard all four pieces and their loops on 2026-12-24 and kept them. `e2e/sound.spec.ts`, "AC-7.1 the menu, the afternoon, the night and the results have their own music, and it changes without a gap", and two tests of the same ID in `apps/web/test/sound.test.ts` |
| AC-7.2 | Effects at the right events | 07 | unit | passed | `apps/web/test/sound.test.ts`, "AC-7.2 what happened decides what is heard": each of the 28 events has one sound or is one of five that are silent on purpose. In a real page: `e2e/sound.spec.ts`, "AC-7.2 a match sounds like what happens in it" |
| AC-7.3 | Volume configurable | 07 | e2e | passed | `e2e/sound.spec.ts`, "AC-7.3 all, music, effects and mute work at once, and are still set after a reload" |
| AC-7.4 | Autoplay rules respected | 07 | e2e | passed | `e2e/sound.spec.ts`, "AC-7.4 no sound before the first tap or key, and none is loaded before the board", in a browser that insists on a tap |
| AC-7.5 | Suspends with the game | 07 | e2e | passed | `e2e/sound.spec.ts`, "AC-7.5 it is silent within half a second when the tab is hidden / match is paused, and goes on afterwards". Measured: silent after 225 ms when hidden and 227 ms when paused. The hidden tab is simulated |
| AC-7.6 | No uncontrolled overlap | 07 | unit | passed | `apps/web/test/sound.test.ts`, "AC-7.6 sounds do not pile up": fifty coins in one second never sound more than five at a time, and there are never more than 16 voices |

### 8. Loading and assets

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-8.1 | Loading does not block the app | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-6.6 AC-8.1 the menu works while the board loads, and the progress is honest" |
| AC-8.2 | GLTF/GLB loads correctly | 04 | unit | passed | `npm run assets:check`, "AC-8.2 passes the glTF validator" |
| AC-8.3 | Material and texture references resolve | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-1.2 AC-8.3 the gallery shows every asset without a missing file or a shader error" |
| AC-8.4 | Progress reflects real status | 04 | unit | passed | `apps/web/test/scene.test.ts`, "reports progress by bytes and never says 100% early (AC-8.4)" |
| AC-8.5 | Failed requests handled | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-8.5 a file that will not load is tried again, replaced by a plain shape, and can be asked for once more"; `apps/web/test/patient.test.ts`; since patch 1.0.11 also `e2e/loading.spec.ts`, three "AC-8.5 …" tests: files, scripts and the style sheet that break off on their way |
| AC-8.6 | Compression where useful | 04 | unit | passed | `npm run assets:check`, "AC-8.6 …". The KTX2 file holds plain pixels and is packed with gzip, see "Technical notes"; since patch 1.0.11 layer after layer, 0.41 MB instead of 1.0 MB |
| AC-8.7 | Caching | 01, 09 | e2e | passed | `e2e/skeleton.spec.ts`, "AC-8.7 hashed files are cached for a year, HTML is revalidated"; `e2e/hardening.spec.ts`, "AC-2.12 AC-8.7 …": a second visit to the live site downloads 0.6 kB |
| AC-8.8 | Release unused assets | 04, 08 | e2e | passed | `e2e/scene.spec.ts`, "AC-2.9 AC-8.8 opening and closing 20 times leaves nothing behind"; `e2e/plaza.spec.ts`, "AC-8.8 leaving the Plaza gives back all it took, and a match begins as if nobody had been there": geometries, textures and assets are back at what the lobby had |

### 9. Compatibility

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-9.1 | Chrome, Firefox, Edge, Safari | 09 | e2e, device | passed | Whole Cepat matches from the menu to the results (`e2e/match.spec.ts`, "AC-5.8 …"): Chromium, WebKit 27.2, Firefox 162 and Edge 159 by mouse, keyboard and touch. Until 2027-01-02 these were matches of Normal, see "Patch 1.0.17". Real Safari 27.2 on the MacBook: Roni checked it on 2026-12-24 and reported that everything is good |
| AC-9.2 | Detect WebGL | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-9.2 AC-9.3 without WebGL 2 the page explains what to do and downloads no scene" |
| AC-9.3 | Fallback message | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-9.2 AC-9.3 without WebGL 2 the page explains what to do and downloads no scene" |
| AC-9.4 | Resize updates renderer and camera | 04 | e2e | passed | `e2e/scene.spec.ts`, "AC-9.4 a new window size reaches the renderer and the camera" |
| AC-9.5 | Pixel ratio managed | 04 | unit | passed | `apps/web/test/scene.test.ts`, "steps down only after three slow seconds, first the pixels, then the level (AC-9.5)"; `e2e/scene.spec.ts`, "AC-9.5 a window moved to a sharper screen is drawn sharper" |
| AC-9.6 | Fullscreen | 06 | e2e | passed | `e2e/controls.spec.ts`, "AC-9.6 fullscreen can be switched on and off, and is not offered where it does not exist" |
| AC-9.7 | Orientation changes | 06 | e2e | passed | `e2e/interface.spec.ts`, "AC-9.7 turning the phone in the middle of a match keeps everything"; `e2e/turning.spec.ts`, "AC-9.7 after turning, everything on … is where it is on a page that was opened that way", seven screens in both directions, enlarged or not, and "AC-9.7 the page has its normal size and place after turning, although …", five things that browsers do to a page while it turns |
| AC-9.8 | Context loss and restore | 09 | e2e | passed | `e2e/hardening.spec.ts`, "AC-9.8 AC-11.7 the graphics card is lost while a token hops …" and "AC-9.8 the graphics card is lost on the Plaza …" |

### 10. Security and stability

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-10.1 | Assets from trusted sources | 01 | e2e | passed | `e2e/skeleton.spec.ts`, "AC-10.1 everything comes from our own host, and the browser blocks the rest", locally and on the live site |
| AC-10.2 | User input validated | 03 | unit | passed | `apps/server/test/tampering.test.ts`; the page checks the name and code with the same schemas |
| AC-10.3 | Server-side validation | 03 | unit | passed | `apps/server/test/tampering.test.ts`, "cannot move for someone else, out of order, or with an old revision". Since patch 1.0.13 there is one exception, a press for the auction that is running: `apps/server/test/match.test.ts`, "an auction, where several people press at the same time". Since patch 1.0.14 also messages in one's own words, the tests under "own words" in the first file |
| AC-10.4 | Client state is not authoritative | 03 | unit | passed | `apps/server/test/tampering.test.ts`, "cannot send dice, cash or anything else outside the protocol" |
| AC-10.5 | WSS/HTTPS only | 03 | unit | passed | `apps/server/test/tampering.test.ts` and `e2e/skeleton.spec.ts`, "other websites" |
| AC-10.6 | Network failure does not crash rendering | 05 | e2e | passed | `e2e/match.spec.ts`, "AC-10.6 losing the network in the middle of a hop: the scene goes on, the move is sent again, the state is right"; `e2e/presses.spec.ts`, the two "AC-10.6 …" tests: a line that dies without a word, and a bid that is sent again; `apps/web/test/connection.test.ts` |
| AC-10.7 | Tab suspension and resumption | 05 | e2e | passed | `e2e/match.spec.ts`, "AC-10.7 a tab hidden for 60 s comes back to the present, without playing what it missed" |
| AC-10.8 | No critical errors or unhandled exceptions | 01 | e2e | passed | `e2e/fixtures.ts` applies it to every test; the two "AC-10.8 the shared fixture" tests in `e2e/skeleton.spec.ts` prove that it catches both kinds and fails the test |

### 11. Testing

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-11.1 | From first load to completion | 06 | e2e | passed | `e2e/match.spec.ts`, "AC-5.8 AC-3.1 AC-11.1 AC-11.9 two browsers go from the menu to the results of a Cepat match by mouse / keyboard / touch …". Really in Cepat only since 2027-01-02, see "Patch 1.0.17" |
| AC-11.2 | All movement and interaction | 06 | e2e | passed | `e2e/moves.spec.ts`: one test for each of the 21 actions and 9 kinds of tile, and since patch 1.0.12 for giving up |
| AC-11.3 | Collision edge cases | 08 | unit | passed | `apps/web/test/square.test.ts`, "AC-3.2 AC-11.3 crates and other tokens": a crate in a corner, stacked crates, and four tokens pushing one crate in the open, at the fence and in a corner, each with 30, 150 and 300 ms of delay. Two dice stacked: `apps/web/test/dice.test.ts`, "never pass through each other (AC-3.2)" |
| AC-11.4 | High object counts | 09 | device | passed | Laptop at Sedang: 59.9 pictures a second and none late, with 5.8 of 16.7 ms on the graphics card, `docs/PERF.md` |
| AC-11.5 | 30-minute sessions | 09 | e2e | passed | `e2e/soak.spec.ts`, "AC-2.10 AC-11.5 30 minutes with four players at normal speed leave nothing behind" |
| AC-11.6 | Resize and orientation | 09 | e2e | passed | `e2e/hardening.spec.ts`, "AC-11.6 another size and shape of the window while a token hops" |
| AC-11.7 | Context loss | 09 | e2e | passed | `e2e/hardening.spec.ts`, "AC-9.8 AC-11.7 …" |
| AC-11.8 | Asset failures and network interruptions | 09 | e2e | passed | `e2e/hardening.spec.ts`, the "AC-11.8" tests: a model that never arrives, 5 and 70 seconds without a network, 70 seconds asleep, the server starting again (with `RESTART=1`), and a second tab with the same seat |
| AC-11.9 | Keyboard, mouse, touch | 09 | e2e | passed | `e2e/match.spec.ts`, "AC-5.8 AC-3.1 AC-11.1 AC-11.9 …": one whole match each by mouse, keyboard and touch |
| AC-11.10 | No critical bugs before release | 10 | review | passed | No critical or high item is open in `docs/QA.md`. Code and security were reviewed on 2026-12-24, see "Code review" and "Security review"; two items are deferred with Roni's agreement |

### 12. Definition of done

| ID | Criterion | Phase | Proof type | Status | Proof |
|---|---|---|---|---|---|
| AC-12.1 | Core mechanics work | 10 | see spec | passed | All of section 3, AC-11.1 and AC-11.2 are passed; their tests ran again on 2026-12-24 after the last change to the game |
| AC-12.2 | Visual standard met | 10 | see spec | passed | Section 1 is passed, and Roni approved `docs/screenshots/phase-10` on 2026-12-24 |
| AC-12.3 | Performance targets met | 10 | see spec | passed | AC-2.1, 2.2, 2.11, 2.12 and 2.13 are passed, with numbers from the laptop, the iPhone and the MacBook in `docs/PERF.md` |
| AC-12.4 | No progressive leaks | 10 | see spec | passed | AC-2.10 is passed: `e2e/soak.spec.ts`, 30 minutes of play and ten matches in one tab. Measured again for the patches 1.0.9 to 1.0.14 |
| AC-12.5 | Controls work | 10 | see spec | passed | All of section 4 is passed; its browser tests ran again on 2026-12-24 after the last change to the game |
| AC-12.6 | Physics and collisions pass QA | 10 | see spec | passed | AC-3.2 to 3.5 and AC-11.3 are passed; their tests ran again on 2026-12-24 |
| AC-12.7 | Responsive behaviour | 10 | see spec | passed | AC-1.8, 9.4 and 9.7 are passed; their tests ran again on 2026-12-24. Pictures in `docs/screenshots/phase-10` |
| AC-12.8 | Browser compatibility | 10 | see spec | passed | AC-9.1 is passed; whole matches in Firefox, WebKit and Edge ran again on 2026-12-24, 4 of 4 tests in each |
| AC-12.9 | No critical or high bugs | 10 | see spec | passed | AC-11.10 is passed |
| AC-12.10 | Loading, pause, restart, victory, game over | 10 | see spec | passed | On https://papan-juragan.pages.dev on 2026-12-24: `e2e/interface.spec.ts` and `e2e/scene.spec.ts`, all 50 tests, among them AC-6.1, 6.4, 6.5 and 6.6; `e2e/match.spec.ts`, whole matches with two browsers by mouse, keyboard and touch, and a rematch |
