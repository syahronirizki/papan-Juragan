# PRD: Juragan, a 3D online property board game

Version 1.0, 23 December 2026. Owner: Roni.

Juragan is a browser game for 2–4 players in the Monopoly genre: roll dice, buy cities, build, collect rent, outlast or out-earn the others. It is set on an Indonesian map, rendered in 3D with Three.js, played online through a room code, and hosted on Cloudflare Pages at `<project>.pages.dev`.

This file says what to build. `spec/acceptance.md` lists every acceptance criterion with an ID. `prompts/` holds the build phases. `spec/board.json` and `spec/cards.json` are the source of truth for all game numbers and card text; never retype those numbers in code.

## 1. Decisions already made

| Topic | Decision | Why |
|---|---|---|
| Players | 2–4 seats in total, one device per player, online by room code. The host can fill empty seats with bots. | One person can also play or test alone against bots. |
| Accounts | None. Nickname, plus a random session token kept in `localStorage` for reconnecting. | Nothing to sign up for, no personal data stored. |
| Authority | The server rolls, validates and keeps the state. Clients only send requests and play animations. | AC-10.4. |
| Movement | Tokens on the board move by dice, not by free control. A separate walk-around waiting area, the Plaza, provides free movement, jumping and collisions. | A board game has no free movement, but AC-3 and AC-4 ask for it. The Plaza is phase 08 and can be cut without touching the game. |
| Identity | Original name, board, cards, tokens and art. | The site is public. Do not use the Monopoly name, logo, mascot, street names, card text or board art anywhere, including the URL, page title and metadata. |
| Language | Interface in Bahasa Indonesia by default, English in Settings. | Card text already exists in both. |
| Rendering | Plain Three.js with `WebGLRenderer`. Menus and HUD are HTML drawn with Preact. | Direct control over draw calls and disposal; readable text and real buttons. |

## 2. Player journey

1. Open the link. The menu is usable while the 3D scene loads behind it.
2. Choose **Buat ruangan** (create room) or enter a five-character code. Pick a nickname and token.
3. Wait in the lobby or walk around the Plaza. The host picks the mode, adds bots, and starts once at least two seats are filled and everyone is ready.
4. Play. The camera goes to the token of whoever's turn it is, a little farther away for the others; a setting turns that off. On your turn one main button tells you what to do next.
5. The match ends when one player is left or the round cap is reached. The results screen shows ranking, net worth and highlights, with **Main lagi** (rematch in the same room) and **Keluar** (exit).

## 3. Rules

Numbers come from `spec/board.json`. Money is in juta rupiah, shown as `Rp60 jt`. These are the rules of Cepat, Normal and Tuntas. What is different in the fourth mode is under "Klasik" below.

**Setup.** Seat order is random. Each player starts with 1,200 plus 20 per seat position (0, 20, 40, 60), which offsets the first-player advantage. Each player is dealt 2 random cities priced 280 or less.

**A turn.**
1. Roll two dice and move clockwise. Passing or landing on Gajian by moving forward pays 200, until patch 1.0.17 it was 150. Card moves backwards never pay.
2. Resolve the tile.
3. Doubles give another roll. A third double in the same turn sends you to Macet without moving.
4. Before ending the turn you may build, sell, mortgage, redeem and offer trades.

**Tiles.**

| Tile | Effect |
|---|---|
| City (22), transport (4) | Unowned: buy at the listed price, or decline and it goes to auction. Owned by someone else: pay rent. |
| Tax (2), card (4) | Pay the amount, or draw from the Kabar or Rezeki deck. |
| Gajian | Payday. |
| Macet | Landing here for any reason gets you stuck. |
| Pasar Malam | Collect the pot. All taxes, card payments to the bank, Macet fees and flight fees go into the pot. |
| Bandara | Optionally pay 50. Next turn, instead of rolling, fly to any other tile. Booking ends your movement for this turn, even after doubles. Flying past Gajian pays salary and gives no extra roll. |

**Macet.** On your next turn, before rolling: pay 50, use a Jalan Tikus card, or roll. Doubles free you and you move, with no extra roll. After the second failed roll you pay 50 and move with that roll.

**Rent and building.**
- Bare city: `rent[0]`, doubled if the owner has the whole region.
- Built city: `rent[level]`, times 1.25 if the owner has the whole region, rounded down.
- Transport: 30, 70, 130 or 220 for one to four owned.
- You may build once you own **two cities in a region**, not the whole region. This keeps a 2-player game from stalling and removes the need to trade before anything happens.
- Levels are Warung, Ruko, Pasar, Mal. Among the cities you own in a region, levels may differ by at most one.
- Mortgaged cities earn no rent and cannot be built on.
- **Normal, since patch 1.0.14:** whoever has passed or reached Gajian once may build on any city of their own, without a second one in the region, and the levels there may differ as they like. Until then the rule of two cities holds. Above Mal there is a fifth level, Landmark. It costs as much as any other level, and its rent is `hotel` in `board.json`. Cepat, Tuntas and Klasik have neither.

**Auction.** All solvent players take part, including the one who declined. Starts at 10, minimum step 10. The clock is 15 seconds and resets to 8 after each bid. No bids: the tile stays unowned.

**Trade.** Only on your turn, at most 3 offers per turn, one open at a time, 30 seconds to answer. Cash, cities, transports and Jalan Tikus cards can be exchanged. A city with buildings cannot be traded.

**Debt.** If you cannot pay, you have 60 seconds to sell buildings (50% of cost) or mortgage (50% of price; redeem at 55%). When the time runs out the server sells and mortgages for you, cheapest first. If that is still not enough you are bankrupt. Debt to a player: your cash and tiles go to them, buildings removed, mortgages kept. Debt to the bank: tiles become unowned and unmortgaged. Bankrupt players stay as spectators.

**Pinjam Bank.** Since patch 1.0.17 whoever cannot pay something may also borrow from the bank, but not in Klasik.
- The bank lends exactly what is missing, rounded up to 10, and at most 600. It lends only for something that has to be paid, and nobody has more than one loan at a time.
- It costs 20% once: whoever borrows 250 owes 300.
- Half of every salary goes to the bank until the loan is paid. Whoever has enough cash can pay the rest at once, on their own turn.
- What somebody owes is taken off their net worth, and everybody can see it.
- When the time runs out the server borrows only if nothing is left to sell or mortgage. Whoever could not even pay with the loan is bankrupt.
- Whoever goes bankrupt or gives up pays the bank first, as far as the cash goes. The rest of the loan is gone.
- The money comes from the bank and goes back to it, never into the pot.

**Giving up.** Since patch 1.0.12 a player can give up from the menu whenever the match waits for them, but not during an auction, an open offer or a pause. It is the same as going bankrupt: the land goes to the bank, which auctions it in Klasik, or to the player they owe at that moment. They stay in the room, can watch, see the results and play the rematch. Whoever gives up later gets the better place. With two players the match ends at once. Bots never give up, and nobody does because their time ran out. Leaving is something else: then a bot goes on in their place, and they cannot come back.

**End.** Last solvent player wins, or the highest net worth when the round cap is reached. Net worth is cash, plus tile price (half if mortgaged), plus building cost. Ties go to the player with more cash, then to the later seat.

**Klasik.** The fourth mode, since patch 1.0.6, with the classic rules, and since 1.0.10 with all 125 of the list that was asked for. `docs/CLASSIC.md` names the test for each. Everything not named here is as above.

| | Cepat, Normal, Tuntas | Klasik |
|---|---|---|
| Board | 36 tiles | 40 tiles, in an order of its own: two utilities, one Kabar and one Rezeki more, and Pajak Penghasilan in place of Pajak Parkir. A match that began before patch 1.0.10 keeps its 36 |
| Utilities | none | PLTB Sidrap and Waduk Jatiluhur, 150 each. The rent is 4 times what the dice showed in this turn, or 10 times when one player owns both. Nothing is built on them; otherwise they are like a transport |
| Taxes on the board | Pajak Parkir 50, Pajak Barang Mewah 120 | Pajak Penghasilan: 200, or a tenth of everything one owns, which is cash, the printed price of all land, also mortgaged, and what the buildings cost, rounded down. One chooses before the page says what the tenth comes to. When the time runs out it is the tenth. Pajak Barang Mewah 120 |
| Land at the start | two cities each | none |
| Cash at the start | 1,200, and 20 more for each later seat | 1,500 for everybody |
| Who starts | drawn | everybody rolls, the highest starts, equal ones roll again |
| Passing Gajian | 200, until patch 1.0.17 150 | 200 |
| Pinjam Bank | up to 600 for whoever cannot pay | none |
| Building | from two cities of a region on | only with the whole region, and nothing of it mortgaged |
| Buildings | Warung, Ruko, Pasar, Mal | one to four houses, then a hotel. It costs as much as a house and sends its four houses back to the bank |
| How many there are | no limit | 32 houses and 12 hotels. When they are gone, one waits until some come back |
| Selling the largest one | one level down | the hotel becomes four houses. If the bank has fewer, the whole region goes down evenly to what there is |
| Rent with the whole region | bare land double, built land a quarter more | bare land double, built land as the deed says |
| Mortgaging or trading a city | when it has no building itself | only when its whole region has none |
| Landing on Macet by dice | stuck | only passing by |
| Mortgaged land that changes hands | costs nothing | costs whoever gets it a tenth of the mortgage, to the bank. Until the end of their next turn they redeem it without that tenth |
| Tries to roll out of Macet | 2 | 3 |
| Bandara | book a flight | the flight is cancelled, straight to Macet |
| Where taxes and fees go | into the pot of Pasar Malam | to the bank, and Pasar Malam is a rest |
| Card that sends a player to Bandara | in the deck | left out |
| Not able to pay even by selling and mortgaging everything | the server sells and mortgages it all after 60 seconds | out at once |
| Bankrupt to a player | cash and tiles go to them, mortgaged; Jalan Tikus cards go back to the deck | cash, tiles and cards go to them. What was not mortgaged stays so |
| Bankrupt to the bank | the tiles wait for somebody to land on them | the mortgages are cancelled, and all tiles are auctioned at once, one after the other |
| End | after 12 to 60 rounds, depending on the mode | the last one left. Only a match that never ends, which happens to one in a thousand among bots, is decided after 1,000 rounds |

**Clocks.** 45 seconds per decision, then the server takes the safe option: roll, decline, or end turn. A disconnected player has 60 seconds before a bot takes the seat, and gets the seat back on returning.

**Pause.** Alone against bots, opening the menu stops the game. With other people online, opening your menu does not stop the clock, and the menu says so. The host can pause the room for everyone, twice per match, up to 3 minutes each.

**Only bots left.** Once every player still in the game is a bot, the host can skip to the results. The server plays the rest by the same rules and with the same bots, and sends only the end. Somebody who has lost the connection still counts as a person.

**Another match.** Since patch 1.0.13 everybody keeps the results until they press "Main lagi" or "Keluar" themselves, also when somebody else has already gone back to the lobby. They see who wants another match. Whoever presses "Main lagi" is ready for it, and the host starts once everybody is.

**Messages.** During a match a player can send one of twelve ready messages or, since patch 1.0.14, up to 60 characters of their own. Both appear in a bubble above the token, and in the list of what happened for whoever missed it. One message every two seconds. The server checks the length and the characters, passes the message on and does not keep it. There is no filter for bad words, because only people with the code can enter a room. Each player can hide what the others type; the ready messages stay.

**Where one lands.** Since patch 1.0.14 a small card names the tile when a token stops after a roll, and says what it means: who owns it and what the rent is, what it costs when nobody does, or what happens there.

**Two kinds of bot.** Since patch 1.0.8 the host chooses for each bot whether it is an ordinary one or a strong one, "bot jago". The strong one sees no more than a player does and has the same dice and money. It plays better: it keeps back only what its next roll can cost, offers trades more often, and mortgages before it sells buildings. Against three ordinary bots it wins 52 to 73 of 100 matches, depending on the mode. Whoever loses the connection is always replaced by an ordinary one.

### Balance evidence

`node spec/economy-sim.mjs` plays 6,000 bot games per row. Minutes assume 16 seconds per turn, which is an estimate to check with real players.

| Mode | Players | Round cap | Turns | Minutes | Games with a bankruptcy | Wins by seat, % |
|---|---|---|---|---|---|---|
| Cepat | 2 / 3 / 4 | 18 / 14 / 12 | 42 / 49 / 56 | 11 / 13 / 15 | 7 / 14 / 20% | 4p: 28, 26, 24, 22 |
| Normal | 2 / 3 / 4 | 30 / 24 / 20 | 65 / 78 / 88 | 17 / 21 / 23 | 26 / 49 / 56% | 4p: 28, 26, 24, 23 |
| Tuntas | 2 / 3 / 4 | 60 | 96 / 123 / 156 | 26 / 33 / 42 | 83 / 97 / 96% | 4p: 26, 26, 26, 22 |

These figures are from before patch 1.0.17, with a salary of 150. The script does not know the loan. With the bots of the game, the salary of 200 and the loan, 3 / 6 / 10% of matches in Cepat have a bankruptcy, 21 / 46 / 63% in Normal and 80 / 99 / 100% in Tuntas. Matches of Cepat and Normal last at most a minute longer than before, and those of Tuntas one to four minutes.

The simulated bots do not trade with each other, so real matches may swing more. The script does not know the rule for Normal from patch 1.0.14 either; with the bots of the game that rule changes the length by at most a minute, see "Patch 1.0.14" in `docs/STATUS.md`. Klasik is not in this table, because the script does not know its rules. It was measured with the bots of the game, see "Match statistics" in `docs/STATUS.md`.

## 4. Look and feel

**Idea: an enamel-plate board on a warung table, from afternoon to night.** The white enamel plates and mugs with a blue or green rim that every warung owns become the game's material. Each tile is a small enamel plate whose rim carries the region colour. The board sits on a wooden table beside a glass of coffee and a jar of kerupuk. The centre of the board is a shallow sea with a low-poly archipelago.

**The signature moment is the light.** Time of day follows match progress: warm afternoon at round 1, dusk at the middle, night in the last quarter, when building windows glow and the Pasar Malam lanterns switch on. Players can see how much of the match is left without reading a number. Everything else stays quiet.

| Token | Hex | Use |
|---|---|---|
| Enamel | `#F3F7F5` | Tiles, HUD panels |
| Cobalt rim | `#1D4E9E` | Panel rims, primary buttons, focus ring |
| Pandan | `#2F7D4F` | Gains, confirm |
| Sambal | `#C4311F` | Losses, destructive actions |
| Lamp | `#F6B73C` | Active player, night light |
| Night | `#1B2350` | Text, night sky |

Region colours are in `board.json`. Each region also gets its own rim pattern (dots, waves, chevrons and so on), so colour is never the only cue.

**Type.** Bagel Fat One for the logo, tile names and big numbers, because it resembles hand-painted stall signs. Plus Jakarta Sans for everything else. Both are self-hosted. Money must not shift width while it counts.

**Tokens.** Becak, pinisi, angkot, gerobak bakso, ayam jago, kancil, since patch 1.0.6 ondel-ondel and komodo, and since patch 1.0.14 kapibara, balok (a child made of wooden toy blocks), robot kaleng (a robot made from a kerupuk tin), kucing oren, orang utan, badak, penyu and pocong. All are designs of our own; nobody else's figures are copied. Each is one GLB with four clips: `idle`, `hop`, `cheer`, `slump`. A page loads only those that somebody in the room has chosen.

**Voice.** Short, plain, a little warm. Buttons say what happens: "Beli Rp140 jt", not "OK". Errors say what to do next.

**Avoid** cream backgrounds with terracotta accents, near-black with a neon accent, identical rounded cards, gradient washes, and all-caps labels.

## 5. Technical design

### 5.1 Hosting, and one constraint that shapes everything

Cloudflare Pages cannot define a Durable Object. The room server therefore has to be a **separate Worker**, and Pages binds to it by name. The browser only ever talks to `pages.dev`.

```
Browser ──HTTPS/WSS──> <project>.pages.dev
                        ├─ static files (Vite build)
                        └─ functions/api/*  ──binding ROOMS──> Worker "<project>-server"
                                                                └─ Durable Object GameRoom, one per room
```

Deploy the Worker first, then Pages. This layout was run locally on 23 December 2026 with the versions below: two sockets through `wrangler pages dev`, a server roll sent to both, automatic ping/pong, and an alarm firing.

```jsonc
// apps/server/wrangler.jsonc
{
  "name": "papan-juragan-server",
  "main": "src/index.ts",
  "compatibility_date": "2026-12-01",
  "workers_dev": false,
  "durable_objects": { "bindings": [{ "name": "ROOMS", "class_name": "GameRoom" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["GameRoom"] }]
}
// apps/web/wrangler.jsonc
{
  "name": "papan-juragan",
  "pages_build_output_dir": "./dist",
  "compatibility_date": "2026-12-01",
  "durable_objects": { "bindings": [{ "name": "ROOMS", "class_name": "GameRoom", "script_name": "papan-juragan-server" }] }
}
```

### 5.2 Repository

```
apps/web/         Vite, Three.js, Preact, functions/ (Pages Functions)
apps/server/      Worker with the GameRoom Durable Object
packages/engine/  Pure rules: no DOM, no network, no Date, no Math.random
packages/protocol/ Message schemas (zod), shared by web and server
tools/assets/     Scripts that generate and compress GLB, textures and audio
spec/             board.json, cards.json, economy-sim.mjs, acceptance.md
docs/             TOOLING.md, STATUS.md, PERF.md, QA.md, ASSETS.md
```

npm workspaces, TypeScript strict, ES modules.

### 5.3 Versions, checked 23 December 2026

| Package | Pin | Note |
|---|---|---|
| Node | 22.19 or newer | Required by wrangler |
| three, @types/three | **0.187.0** | 0.188.0 exists, but postprocessing 6.39.6 requires three below 0.188 |
| postprocessing | 6.39.6 | Merges effects into one pass |
| @dimforge/rapier3d-compat | 0.21.0 | 1.67 MB gzipped, so only the Plaza loads it, when somebody goes there. The throws of the dice are recorded with it beforehand |
| vite | 8.4.5 | Reads from `tsconfig.json` that JSX is Preact's. `@preact/preset-vite` is not needed, and brought packages with known weaknesses |
| preact / @preact/signals | 11.3.0 / 2.12.0 | |
| zod | 4.6.7 | |
| typescript | 7.1.2 | |
| wrangler | 4.177.0 | |
| vitest | 5.1.2 | |
| **@cloudflare/vitest-plugin** | 1.13.2 | Replaces `@cloudflare/vitest-pool-workers`, which is deprecated and stops at Vitest 4 |
| @playwright/test | 1.66.1 | |

Use exact versions. In the build test, three + postprocessing + preact came to 237 kB gzipped.

### 5.4 Engine

`reduce(state, action, rolls) -> { state, events }`. Pure and JSON-serialisable. Random values are passed in, never generated inside. `legalActions(state, seat)` drives the HUD, the validation and the bots, so all three agree. Giving up is the one move that is not in the list, so that no bot and no clock can pick it; `mayGiveUp(state, seat)` answers for it. Events are small facts in order, such as `diceRolled`, `tokenMoved`, `rentPaid`, `built`; the client turns them into animation.

**State shape:** match (mode, round, cap, phase, turn seat, pot, revision), players (cash, position, jam, passes, flight, status), tiles (owner, level, mortgaged), pending decision (auction, trade, debt) and deck order. Deck order is secret: strip it from everything sent to clients.

### 5.5 Room server

- WebSocket Hibernation API: `ctx.acceptWebSocket`, `serializeAttachment` for seat and token hash (limit 16 KB), `setWebSocketAutoResponse` for ping/pong.
- No `setTimeout` or `setInterval`. They block hibernation and are lost on eviction. A Durable Object has **one** alarm, so keep a list of deadlines in state and set the alarm to the earliest.
- One SQLite snapshot row per room, overwritten after each accepted action, before broadcasting. It also holds every payment of the match, the newest 2,000 at most, for whoever comes back. Rooms delete themselves after 2 idle hours.
- Randomness from `crypto.getRandomValues` with rejection sampling.
- Every action carries a client message ID and the revision it was based on. Duplicates are ignored. Stale ones get an error and a fresh snapshot. Since patch 1.0.13 an auction is the exception, because there several people press at the same time: a bid or a withdrawal still counts when it was made in the auction that is running and is still possible, whoever was quicker in between.

**Free plan.** The limits are 100,000 requests, 13,000 GB-s of active time and 100,000 rows written per day. A 4-player Normal match is about 256 actions at 2 rows each (snapshot and alarm), so rows allow about 190 matches a day. If a room never hibernated, active time would allow only about 70. That is why hibernation matters.

### 5.6 Protocol

JSON over WSS, validated with zod on both ends, 4 KB maximum per client message, 20 messages per second per socket (Plaza included).

- **Client to server:** `hello`, `setProfile`, `setReady`, `configure`, `addBot`, `removeSeat`, `start`, `action`, `pause`, `resume`, `finish`, `emote`, `chat`, `rematch`, `plazaMove`.
- **Server to client:** `welcome` (seat, token, snapshot), `events` (revision, list), `snapshot`, `presence`, `clock` (deadline, server time), `error` (code, message ID), `plazaState`.

`POST /api/rooms` creates a room. `GET /api/rooms/:code/ws` upgrades. Codes use 31 unambiguous characters, five long: 28.6 million combinations.

### 5.7 Client

- **State flow:** socket, then store, then event queue, then scene. The queue plays one event at a time. If the tab was hidden, or more than 12 events are waiting, skip the animation and snap to the latest snapshot.
- **Loop:** one `requestAnimationFrame`. Delta time is clamped to 0.1 s. Physics uses a fixed 1/60 s step with an accumulator and interpolation.
- **Dice:** the server decides the numbers. The client plays one of 100 throws that `tools/assets/build.ts` recorded in Rapier, as it was or in the mirror, which makes 200. It knows which face landed up and rotates the die mesh inside its body by a constant so the server's number is on top. None comes back before all others were seen. The recording is 82 kB and arrives after the board; until then, or if it never comes, the dice follow a script. In a test of 1,000 throws every die showed the right number. 51 of 2,000 dice came to rest leaning, so the tool discards a throw and tries again if any die's top face is more than about 8° off vertical. (Changed in patch 1.0.11, approved by Roni. Before that every browser simulated its own throws, and downloaded the whole engine for it.)
- **Quality levels:** Tinggi, Sedang, Rendah. Chosen by a two-second benchmark, adjusted at runtime, and overridable in Settings.

| Budget during play | Tinggi | Sedang | Rendah |
|---|---|---|---|
| Draw calls | 150 | 120 | 80 |
| Triangles | 250k | 160k | 90k |
| Pixel ratio cap | 2.0 | 1.5 | 1.0 |
| Shadow map | 2048 | 1024 | off, blob shadows |
| Post-processing | bloom, SMAA, vignette | SMAA | none |
| Texture memory | 96 MB | 64 MB | 32 MB |

- **Lights:** one hemisphere (ambient), one directional with shadows, up to four point lights without shadows at Pasar Malam.
- **Shadows:** update only while something moves.
- **Download:** at most 1.5 MB before the menu works, at most 5 MB before the first roll.

### 5.8 Security

Session tokens are 128-bit random and stored hashed. Requests are checked for `Origin`. A `_headers` file sets the Content Security Policy: `script-src 'self' 'wasm-unsafe-eval'`, `worker-src 'self' blob:`, and `connect-src` with the explicit `wss://` address. Nicknames are 2–16 characters and always rendered as text. No third-party scripts, fonts or model hosts at runtime.

## 6. Reference devices

| Role | Device | Target |
|---|---|---|
| Desktop minimum | ASUS Vivobook M1405YA (integrated Radeon), 1920×1080, Chrome | 60 FPS at Sedang |
| Safari | MacBook Air M2/M3 | 60 FPS at Tinggi |
| Phone | Roni's iPhone; write the model in `docs/PERF.md`. Roni chose it on 2026-12-24 in place of an Android phone | 30 FPS or more at Rendah |

**Representative scene:** 4 players, 26 tiles owned, 40 building levels, night lighting, dice in motion. `?scene=stress` must reproduce it. FPS counts only when measured on these devices; headless browsers render in software.

## 7. Out of scope for v1

Accounts, rankings, matchmaking with strangers, voice chat, payments, native apps, custom boards. Preset emotes are included, and since patch 1.0.14 short messages of one's own to the others in the room: see "Messages" in section 3.

## 8. Risks

| Risk | Plan |
|---|---|
| Rapier is large for a phone | Only the Plaza loads it. The dice play recorded throws, and a scripted tumble if the recording does not arrive. |
| A player leaves mid-match | 60-second grace, then a bot, seat returned on reconnect. |
| Free-plan limits hit | Hibernation, few writes, and a clear "server penuh, coba lagi besok" message. |
| iOS Safari loses the WebGL context in the background | Rebuild the scene from the store. The match itself lives on the server. |
| `pages.dev` name already taken | Confirm the name in phase 01 before anything links to it. |
