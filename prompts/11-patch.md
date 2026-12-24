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
| 1.0.1 | The camera turns to the side of your token. A build plugin with known weaknesses is gone | live since 2026-12-24 |
| 1.0.2 | Nobody misses their turn: the screen stays on, the tab says when it is your turn, and there is a list of what happened | live since 2026-12-24 |
| 1.0.3 | Everybody can see how they stand: net worth and tiles of every player, who leads, and when the last round begins | built on 2026-12-24, waits for Roni to try it |

### 1.0.1

1. **The camera turns to the side your token is on.** Today it always looks from the near side, so in close-ups the names on the side rows are sideways and those on the far row are upside down. `docs/screenshots/phase-10/camera-choice.jpg` shows both ways side by side.
   - It applies when your turn starts, and while your token walks round a corner.
   - It takes the short way round and moves smoothly, without a jump at a corner.
   - The view of the whole table stays as it is, so nobody loses their bearings. "Less motion" stays without close-ups. Whoever moves the camera themselves keeps it.
   - Still true afterwards: no panel covers the token (AC-6.8), and the camera does not go through a building, the jar or the glass.
2. **Remove `@preact/preset-vite`.** It brings the six known weaknesses deferred in `docs/QA.md`. Vite reads the same settings from `tsconfig.json` by itself: a trial build on 2026-12-24 without the plugin gave exactly the same files. The line in PRD 5.3 changes with it.

**Done when** the tests prove both, `npm audit` finds nothing, and Roni has played a few turns and is content with how the camera moves.

### 1.0.2

Nothing new was reported from real play, so this comes from looking for what can go wrong while others play. Measured on the live site on 2026-12-24, in two practice matches: 21 to 33 seconds pass between your own turns with three bots. With people it takes longer.

1. **The screen stays on during a match.** Phones often lock after 30 seconds without a touch. Then the connection ends, and after 60 seconds a bot takes the seat. Nothing in 1.0.1 prevents that.
   - Browsers have a function for it, the Screen Wake Lock. It needs no permission question and no change to our security headers.
   - Only while a match is being played. In the menu, in the lobby, on the results and during a pause the phone may sleep as usual.
   - The browser takes it away when the page is out of sight, so it is asked for again on coming back. If the phone refuses, for example with a low battery, everything goes on as before, without a message.
2. **The tab says when it is your turn.** Whoever looks at another tab gets no sign today, because sound is off there on purpose. The title of the page becomes "Giliran kamu!" while the match waits for you, also in an auction, for an offer or for a debt, and goes back afterwards.
3. **A list of what happened.** The panel shows the last two sentences. In 400 simulated Normal matches with four players, your money had changed during the others' turns before 37% of your turns, and before 30% it was because of something the panel no longer showed. Such a payment was Rp107 jt on average.
   - "Putaran 3 dari 12" at the top becomes a button that opens the list, so it takes no extra room on a phone. There is a key for it as well.
   - The newest is at the top, grouped by turn, and what changed your own money stands out. It uses the sentences that exist already.
   - It holds the last 60 events. After a reload it begins anew, because the server does not keep it.

The rules, the numbers and the server stay as they are.

**Done when** browser tests prove all three, in both languages and at the seven screen sizes for the list, and Roni has laid his iPhone down for two minutes during a match without it locking. A browser on a computer cannot prove that last one.

Built on 2026-12-24, with two choices the plan left open:

- When the match starts to wait for you while the list is open, it stays open. Its button then says "Giliran kamu!" with the time running round it. If it closed by itself, a finger on its way to "Tutup" would land on "Tawar" or "Terima tawaran".
- The key is R. Whoever gave R to something else keeps that, and the list gets another free key.

### 1.0.3

Nothing new was reported from real play, so this comes from looking again. The match is won by net worth when the rounds are over, but the page shows net worth only on the results. During the match there is cash, and cash misleads.

Measured on 2026-12-24 with bots, 400 matches for each line:

| Mode | Matches that end at the last round | Of those, the player with the most cash does not win | Turns in the second half where the leader by cash is not the real leader |
|---|---|---|---|
| Cepat, 4 players | 100% | 49% | 58% |
| Cepat, 2 players | 94% | 38% | 37% |
| Normal, 4 players | 93% | 37% | 48% |
| Normal, 3 players | 84% | 42% | 46% |

In the second half 17 to 24 tiles have an owner (medians). To see what one player owns, you open tile after tile, or look for flags of a few pixels. A tap on a player does nothing.

AC-6.3 says "net worth is score". It counts as passed because of the ranking at the end; this patch makes it true during the match as well.

1. **A tap on a player shows how they stand.** Net worth and place, made up of cash, land and buildings, then their tiles by region, with buildings, mortgages and complete regions.
   - The players at the top become buttons, so it takes no extra room. Inside you can switch between players, and the net worth of each stands under their name. The key is P and starts with yourself.
   - A tap on a tile in it shows that tile on the board.
2. **The leader has a small mark** on their picture at the top, and a word for screen readers. By net worth, not by cash.
3. **The last round is announced.** The top says "Putaran terakhir" instead of "Putaran 12 dari 12", and the panel says once that the richest wins after it, counting tiles and buildings.

Net worth comes from the function of the rules package that also makes the final ranking. The rules, the numbers and the server stay as they are.

**Done when** browser tests prove all three, in both languages and at the seven screen sizes for the new page; what it shows on the last turn equals the final ranking in whole matches; no panel covers the token (AC-6.8) and no tap on a player reaches the board (AC-6.9); and Roni has played a match with it.

## Later, or not at all

| Item | Why it waits |
|---|---|
| Matches get harsher when players trade a lot | Only bots have shown it so far. Decide when it is noticed in real matches |
| A limit on creating rooms | Needs a domain of one's own, see `docs/QA.md` |
| Your own token stands on the name of its tile | The panel says the name. Moving the token would hide the price or a building instead |
| Bots play faster | The wait is mostly watching what they do. Decide when somebody finds it long |
| A tab that stays open during a release | Looked at on 2026-12-24: all 37 files of 1.0.1 still answered after the release of 1.0.2, also the four that 1.0.2 no longer has. Cloudflare keeps them for up to a week, without a promise. If one is missing, the page says so and offers to try again |
| "Buat ruangan" is slow at times | Not seen again since the fix. Look again if it returns |
