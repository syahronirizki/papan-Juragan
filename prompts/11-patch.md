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
| 1.0.3 | Everybody can see how they stand: net worth and tiles of every player, who leads, and when the last round begins | live since 2026-12-24 |
| 1.0.4 | Better on a phone: everything fits when it lies down, a back swipe does not end the match, and amounts go quickly by thumb | live since 2026-12-25 |
| 1.0.5 | Less waiting: the board can play twice as fast, arrows on the deed lead to the next tile, and a phone draws less while nobody moves | live since 2026-12-25 |
| 1.0.6 | Classic rules as a fourth mode, owners that can be seen from afar, more details on every screen, a camera that follows everybody, the total of the dice in a puff of smoke, and two new characters | live since 2026-12-26 |
| 1.0.7 | Trading that shows what a tile is good for, less waiting for the others again, and a way to the results once only bots are left | live since 2026-12-26 |
| 1.0.8 | A stronger bot for whoever wants one, building several in one go, and a button that does not change under the finger | live since 2026-12-26 |
| 1.0.9 | The full classic rules in Klasik: houses and hotels that can run out, auctions after a bankruptcy, no limit of rounds, dice for who starts, a list of payments, and reasons when something is not possible | live since 2026-12-31 |
| 1.0.10 | The classic board with 40 tiles for Klasik, with two utilities and the choice at the income tax | live since 2026-12-31 |
| 1.0.11 | The game loads on a poor line: nothing is asked for only once, and a first visit downloads about 3 MB instead of 5 | live since 2027-01-01 |
| 1.0.12 | Giving up without leaving: a button "Menyerah", and the room stays open for the results and a rematch | live since 2027-01-01 |
| 1.0.13 | Every press counts, also in an auction where somebody else was quicker, and the results stay until one has read them | live since 2027-01-01 |
| 1.0.14 | Eight new characters, a note where one lands, building in every city of one's own after a lap in Normal, and messages in one's own words | live since 2027-01-01 |
| 1.0.15 | The buttons are in their place after turning the phone, and two fingers on a panel no longer enlarge the page during a match | live since 2027-01-02 |
| 1.0.16 | The page keeps its normal size when the phone goes from lying to upright, also when it was opened from the home screen | live since 2027-01-02 |
| 1.0.17 | Gaji is 200, and who cannot pay may borrow from the bank | live since 2027-01-02 |
| 1.0.18 | A dead connection is noticed within seconds, and a move that takes long says so | built on 2027-01-03, not released yet |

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

### 1.0.4

Roni asked for a patch for people who play on a phone. Measured on 2026-12-25 on simulated phones, all 27 screens in Indonesian:

| Phone | Visible beside the browser's bars | Screens with something wrong | Text with the highest bid in an auction |
|---|---|---|---|
| Four phones held upright | 360×732 to 390×844 | 0 | whole |
| iPhone with a notch, lying down | 844×342 | 15 | 21 of 39 pixels |
| iPhone SE, lying down | 667×325 | 1 | 4 of 39 |
| Pixel 9, lying down | 756×308 | 2 | nothing |
| Pixel 5, lying down | 802×293 | 4 | nothing |

The tests so far begin at a height of 360. The sizes of the Pixels come from Playwright's list of devices, those of the iPhones were worked out from the screen, the bars and the notch.

1. **Everything fits when the phone lies down.** Today "Bangun" and "Tukar" have their main button partly below the edge on the Pixels, an auction does not say who leads or with how much, and on an iPhone the panel lies over the buttons at the top.
   - The test that goes through all screens gets these four sizes, with the notch, in both languages.
   - Upright and on a computer nothing changes.
2. **A back swipe does not end the match.** Today one swipe back leaves the game at once, also with a page open, and the board is turned by swiping too. Whoever then opens the game without the link of the room sees the plain menu. After 60 seconds a bot has the seat.
   - Back closes what is open. In a match with nothing open it shows the menu of the match, where leaving is a choice. The same in the lobby and on the Plaza.
   - The menu offers "Kembali ke ruangan ABCDE" as its first button for as long as this browser has a seat in that room.
3. **Amounts go quickly by thumb.** One tap on + adds 10. In 1,688 auctions between bots the median final price was 250, which is 24 taps from the lowest bid, and a trade starts at 0. The other way is the keyboard, which covers most of a phone that lies down.
   - Holding + or − goes on by itself, and faster after a moment. A single tap stays 10. On a keyboard the arrow keys work as before.

The rules, the numbers and the server stay as they are.

**Done when** the test of all screens passes at the new sizes in both languages; an auction shows the highest bid at each of them; browser tests prove what back does with a page open, in a match, in the lobby and on the Plaza, and that the menu leads back to the seat; holding is proved for bids and trades and never goes beyond the limits; and Roni has played on his iPhone lying down, with one swipe back in the middle. An Android phone has never been tried by a person: if a friend has one, one match on it.

### 1.0.5

Nobody has reported a problem since 1.0.4, so this comes from the list below and from measuring. Two practice matches against three bots on 2026-12-25, 100 seconds each, frame by frame, with a script that answers at once:

| | First match | Second match |
|---|---|---|
| Watching what happens on the board | 72 s | 83 s |
| Waiting for a bot to decide | 14 s | 14 s |
| Own decisions | 14 s | 3 s |
| Pictures in which nothing had changed since the one before | 0 of 5,996 | 0 of 5,998 |

Seven whole waits between two turns of one's own took 11 to 19 seconds, the median 15.

1. **The board can play faster.** Six out of seven seconds of a wait are animation, not thinking.
   - A new choice in the settings, "Kecepatan": "Normal" as today, and "Cepat", twice as fast. By calculation 15 seconds become about 9. It is saved like the other settings and works at once, also in the middle of a match.
   - Everybody chooses for their own screen. The clock for a decision runs on the server and stays as it is, and the bots think as long as before.
   - "Normal" stays the default, so nobody gets another pace without asking for it.
2. **Arrows on the deed lead to the tile before and after.** With the whole board in view on a phone, half of the tiles are 26 pixels or smaller. By keyboard the arrow keys do this already; a thumb has nothing.
   - They stand in the row of "Tutup". In a trial, two arrows beside the name made the deed 18 to 25 pixels higher, too much for a phone that lies down.
3. **A phone draws less while nobody moves.** The tokens breathe all the time, so the board is drawn at the full rate even while everybody thinks.
   - While nothing but the breathing goes on, every second picture is left out. As soon as something moves, or a finger touches the board, every picture is drawn again. AC-2.2 asks for 30 to 60 on a phone, so this stays inside.
   - The measuring of the first two seconds, which picks the level of quality, keeps drawing every picture.
   - What it does for the battery cannot be measured here.

The rules, the numbers and the server stay as they are.

**Done when** a test shows that "Cepat" takes half the time for the same events and ends with the same board, that it is kept after a reload, and that a change in the middle of a match works; the arrows go round the whole board in both directions, and the deed still fits every size, also lying down, in both languages; pictures are counted while nothing moves, while a token walks and while a finger turns the board; and Roni has judged on his iPhone whether "Cepat" can still be followed and whether the breathing looks smooth. The charge of the phone before and after a match would show whether the third change was worth it.

### 1.0.6

Roni asked for these six. Each was looked at or tried out on 2026-12-26, and the trials were taken out again.

1. **A fourth mode, "Klasik", with the classic rules.** The three modes that exist stay exactly as they are, and Normal stays the default.

   | | Today, in every mode | Klasik |
   |---|---|---|
   | Land at the start | two cities each | none |
   | Cash at the start | 1,200, and 20 more for each later seat | 1,500 for everybody |
   | Passing Gajian | 150 | 200 |
   | Building | from two cities of a region on | only with the whole region, and nothing of it mortgaged |
   | Rent with the whole region | bare land double, built land a quarter more | bare land double, built land as the deed says |
   | Mortgaging a city | when it has no building itself | only when the whole region has none |
   | Landing on Macet by dice | stuck | only passing by |
   | Tries to roll out of Macet | 2 | 3 |
   | Bandara | book a flight | the flight is cancelled, straight to Macet |
   | Taxes and fees | into the pot of Pasar Malam | to the bank, and Pasar Malam is a rest |
   | End | after 12 to 60 rounds, depending on the mode | the last one left. After 60 rounds the richest wins |

   - Classic in every mode already: another roll after doubles, Macet after three, an auction when somebody declines, even building, half the price back for buildings, 10% on redeeming, trading.
   - Left out, because they need another board or other prices: the two utilities, a fifth level of building, and a limited number of houses. The card that sends a player to Bandara stays out of the deck in Klasik.
   - It takes long, which is why the other modes differ. Bots, 300 matches for each line, minutes at 16 seconds for a turn as in the PRD, which is an estimate:

   | Players | Tuntas today: minutes, one left at the end, first building | Klasik: minutes, one left at the end, first building |
   |---|---|---|
   | 2 | 24, 79%, round 2 | 32, 40%, round 12 |
   | 3 | 26, 93%, round 1 | 37, 72%, round 8 |
   | 4 | 30, 93%, round 1 | 43, 75%, round 7 |

   - For these figures the bots looked for a trade four times as often as today. With today's habit, four players need 47 minutes. The rule for mortgaging was not part of this trial, so the figures are measured again when it is built. They get the new habit in Klasik only.
   - The page that explains the game, the deed and all sentences say what holds in the mode being played.
2. **Owners can be seen from afar.** Today an owner has a flag of a few pixels. The upper half of an owned tile gets the colour of its owner, with a sign: circle, diamond, square or triangle, the same as on the player's card, because red and green look alike to some people. `docs/screenshots/patch-1.0.6/trial-owners.jpg` shows before and after. A strip in front of the tile and a bigger flag were tried too: on a phone the strip can hardly be seen.
3. **More details on every screen.**
   - The card of a player gets a row of eight dots, one for each region: empty, partly or wholly owned. On a computer and an iPad also the net worth, where a phone has no room.
   - While others play, the panel says what the tile they stopped on costs, whose it is and what the rent is. Today it often holds only "Giliran Bu Sri".
   - On a computer, pointing at a tile shows its name, price, owner and rent without a click. On an iPad and a phone a tap opens the deed as before.
4. **The camera goes to whoever's turn it is.** Today it comes only to your own token, and shows the whole table while others play. It will go to every token at the start of a turn and follow it, a little farther away for the others. The setting "Ikuti semua pemain" turns that off. As before, whoever moves the camera keeps it until their own turn, and "Gerakan: Sedikit" stays without close-ups.
5. **The total of the dice.** The number jumps out of the dish in a puff of smoke, with "Dobel!" below it after doubles: `trial-total.jpg`. It adds about half a second to a roll, half of that with "Cepat". With little motion the number appears without smoke.
6. **Two new characters**, eight in all: ondel-ondel, the giant figure of Betawi feasts, and a komodo. `trial-characters.jpg` shows the first try; the komodo still needs shorter legs and a tail without gaps.

What this changes besides the page:

- **The server, for the first time since 1.0.0**, because it knows the modes and the characters. It goes live before the page. A tab that still has the old page then asks to be reloaded.
- **The PRD**: point 4 of the journey, the rules, and the list of tokens. `spec/board.json` gets the numbers of Klasik. `spec/acceptance.md` stays as it is.

**Done when** each line of the table of Klasik has a test that fails today, 1,000 matches of bots in it end without an illegal move or a stall, and a whole match in it passes in the browser; the numbers of the three old modes are proved unchanged; the four owners can be told apart in a picture without colours; the cards, the panel and the picker with eight characters fit every size, also lying down, in both languages; the camera goes to each player's token, no panel covers it, and the setting is kept; the total equals the dice in every roll of a match; the budgets for drawing hold on every level; `node tools/cheat.ts` finds nothing; and Roni has judged on his iPhone whether the camera moves too much, and has played one match of Klasik.

Built on 2026-12-26. Measured again with the finished rules, 1,000 matches for each line, minutes as medians like above:

| Players | Tuntas: minutes, one left at the end, first building | Klasik: minutes, one left at the end, first building |
|---|---|---|
| 2 | 24, 80%, round 2 | 32, 38%, round 12 |
| 3 | 27, 92%, round 1 | 37, 72%, round 8 |
| 4 | 30, 93%, round 1 | 42, 81%, round 7 |

What came out differently from this plan is under "Patch 1.0.6" in `docs/STATUS.md`.

### 1.0.7

Nobody has reported a problem with 1.0.6, so this comes from measuring on 2026-12-26. The matches are played by bots, four players each.

1. **Trading shows what a tile is good for.** In Klasik nobody builds without a whole region, and hardly anybody gets one without trading:

   | 1,200 matches for each line | Wins | Builds at least once |
   |---|---|---|
   | Klasik, offers trades like a bot | 26% | 71% |
   | Klasik, never offers one | 15% | 50% |
   | Normal, offers trades like a bot | 25% | 74% |
   | Normal, never offers one | 17% | 60% |

   Yet the dialog is a list of names: no price, no region, and nothing that says which tile completes one. Whoever then offers the price on the deed for the last city of a region is refused by a bot in at least 94 of 100 cases, and is not told why.
   - Each tile in the dialog gets its price, and one dot for each city of its region: filled for those that the player who would receive it already owns. The tile that completes a region comes first and is marked, on both sides, so that one also sees what one is about to give away. `docs/screenshots/patch-1.0.7/trial-trade.jpg` shows the dialog of today on the left and the trial on the right, in two different matches.
   - When such a tile is asked from a bot, a line says what bots usually want: about 1.3 times the price in Normal, 1.6 times in Klasik. These are the medians of the least that they accept. This does not make anybody too strong: a player who always paid exactly the least won 21% in Normal and 27% in Klasik, against 25% and 26% without. The line was not part of the trial.
   - The first time that somebody else owns the one city that is missing, a hint points to "Tukar", like the hints for building and for auctions.
2. **Less waiting for the others.** 1.0.6 made it longer. The same 13 rolls of others, replayed on the live pages of both versions:

   | | On the board for each roll of somebody else |
   |---|---|
   | 1.0.5 | 4.0 s |
   | 1.0.6 | 4.8 s |
   | Trial | 4.4 s |

   - When others roll, their token sets off while the total is still in the air, instead of waiting until it is gone: `trial-total.jpg`. With three others that is about one and a half seconds less between two turns of one's own.
   - The rest of the difference is the camera going to everybody, which was asked for and stays. One's own roll stays as it is.
3. **Straight to the results once only bots are left.** Whoever goes bankrupt against bots can only watch, or leave without seeing the results:

   | 500 matches for each line | Bankrupt before the end | Rolls left to watch: median, longest tenth |
   |---|---|---|
   | Normal | 21% | 16, 32 and more |
   | Tuntas | 49% | 36, 84 and more |
   | Klasik | 50% | 28, 67 and more |

   At 4.8 seconds a roll that is more than two minutes in Klasik, and in every tenth case more than five.
   - A button "Langsung ke hasil" in the panel. It appears only when every player still in the game is a bot, and only for the host, like the pause. Somebody who has lost the connection still counts as a person.
   - The server plays the rest by the same rules and with the same bots, and sends only the end. Nothing is made up, and the highlights count everything.
   - Working out the rest took 1.4 milliseconds in the median and 13 at most on the laptop. The free plan of Cloudflare allows 10 for each message, so the server does it in pieces, with the alarm it already has. This point was calculated, not tried out.

What this changes besides the page: **the server**, by one message. It goes live before the page, as for 1.0.6. The rules, the numbers, the habits of the bots and `spec/acceptance.md` stay as they are. The PRD gets a sentence about the button.

Looked at and left out: showing in advance whether a bot will accept, because that would take the bargaining out of the game; and bots that think faster, because they are the smaller part of the wait.

**Done when** a test for each side of the dialog finds the price, the dots and the mark on the right tiles, in Klasik and in Normal, and the dialog fits every size, also lying down, in both languages; the figures in the line about bots are checked by a test against the bots themselves; the same 13 rolls take at most 4.5 seconds each, and a test shows that one's own roll still waits for the total; the button is missing while a person is still in the game, the server refuses the message then, and a match that is finished this way has the same result as one played to its end with the same dice; no piece takes more than 10 milliseconds; and `node tools/cheat.ts` finds nothing. Roni judges whether the total can still be read when others roll.

What came out differently from this plan is under "Patch 1.0.7" in `docs/STATUS.md`.

### 1.0.8

Nobody has reported a problem with 1.0.7, so this comes from measuring again, on 2026-12-26. The matches are played by bots.

1. **A stronger bot, for whoever wants one.** The bots of today hold back a lot of money and seldom trade. A trial bot keeps only what the next roll can cost in nine of ten cases, offers trades more often, and mortgages before it sells buildings. With four players, 800 matches for each figure, so give or take 3; an equal share is 25%:

   | | One trial bot against three of today | A player as good as today's bots, with one trial bot at the table | The same player against three trial bots |
   |---|---|---|---|
   | Cepat | wins 60% | 12% | 7% |
   | Normal | wins 65% | 13% | 4% |
   | Tuntas | wins 69% | 11% | 2% |
   | Klasik | wins 52% | 19% | 8% |

   - In the lobby the host gets a second button, "Tambah bot jago", beside "Tambah bot". Each bot is chosen by itself, so one can start with a single strong one. The list says "bot jago" behind its name. `docs/screenshots/patch-1.0.8/trial-lobby.jpg` shows today on the left and the trial on the right.
   - It does not cheat: it sees what every player sees, has the same dice and the same money, and thinks as long as the others. Choosing a move takes it about 10 microseconds, like today's bots.
   - The bots of today stay exactly as they are, and so does "Tambah bot". Whoever loses the connection is still replaced by one of them.
   - Matches with three of them are harsher and shorter. In Normal the player in the last column goes bankrupt in 68% of matches instead of 25%, and a match takes 63 turns instead of 74. Offers to trade come one to three times in a match, so nobody is flooded with them.
   - For two players in Cepat it makes little difference: 57% instead of 50%. The match is over too soon.
2. **Building several in one go.** In 55 of 100 turns in which bots build, they build at least two, and in every tenth turn five or more. The dialog closes after each one, so four buildings take 12 presses.
   - The dialog stays open and goes on to the next city of the same region, because levels may differ by only one. It closes by itself when nothing more can be built, and with "Kembali" at any time. The trial needed 7 to 9 presses, because it did not always choose the next city; the goal is 6. `docs/screenshots/patch-1.0.8/trial-build.jpg`: after the first building today, then the trial after the first and after the second.
   - The price for it: while the dialog is open, one does not see the building rise on a phone, and only dimmed on a computer. It is heard, and the steps in the dialog show it.
3. **A button that does not change under the finger.** Found while trying out point 2. Whoever sells their last building today finds "Bangun" in the same place a moment later, and it can be pressed. A second tap buys the building back for twice what the sale brought.
   - When nothing is left of what one was doing, the dialog closes instead of going on to something else. Only while paying a debt it goes on from selling to mortgaging, because there one needs both.

What this changes besides the page: **the server**, which has to know which bots are strong. It goes live before the page, as for 1.0.6 and 1.0.7, and the page of today keeps working with it. The server cannot go back to 1.0.7 while a room with a strong bot is open; `docs/RELEASE.md` gets a line about that. The rules, the numbers and `spec/acceptance.md` stay as they are. The PRD gets a sentence about the two kinds of bot.

Looked at and left out:

- **Ending the turn by itself when nothing is left to do.** In 22 to 33 of 100 turns there is nothing to build or to redeem at the end. But one could still trade, sell or mortgage, and a turn that ends by itself would take that away.
- **Mortgaging before selling when the time for a debt runs out.** The server sells buildings first, as the PRD says. The other way round, a player wins 28% instead of 24% in Tuntas, and hardly more in the other modes. That is a change of the rules for a small gain, and whoever pays the debt themself can do it already.
- **Shorter animations.** In two matches played on the real page against three bots, the board took about 90 of 100 seconds, most of it for dice and tokens. 1.0.7 has just made that shorter, and "Cepat" under "Kecepatan animasi" halves it.

**Done when** a test plays strong bots against the others in all four modes and they win clearly more than their share; whole matches of today's bots are the same as before, move by move; 10,000 matches with strong bots end without an illegal move or a stall; the choice in the lobby reaches the match, survives a rematch, only the host can make it, and it fits every size in both languages; four buildings take at most 6 presses by mouse, by finger and by keyboard, and the dialog closes when the money or the cities run out; after the last sale nothing else can be pressed in the same place, except while paying a debt; the page of 1.0.7 plays a match with the new server; and `node tools/cheat.ts` finds nothing. Roni judges whether the strong bot is fun to play against.

What came out differently from this plan is under "Patch 1.0.8" in `docs/STATUS.md`.

### 1.0.9

Roni gave a list of 125 criteria and 18 scenarios for the full classic rules, and the scenarios have to pass before a release. They are about the mode Klasik. The three other modes keep their rules. On 2026-12-31 each criterion was compared with the code, the scenarios of the rules were played against the engine, and the missing rules were tried out in a copy outside the project.

| | Hold today | After 1.0.9 | Left for 1.0.10 |
|---|---|---|---|
| 125 criteria | 106 | 123 | 2: the utilities (041) and the choice at the income tax (023) |
| 18 scenarios | 12 | 18 | none |

Of the other six scenarios, four fail today: 008, 009, 013 and 014. Two have no test of their own yet: 016, a reload during an auction, and 017, a connection lost during a payment. Similar tests pass.

1. **Houses and a hotel, and only so many of them** (006, 039, 055 to 058, 061, 064). Today there are four levels and no limit.
   - Klasik gets one to four houses and then a hotel, 32 houses and 12 hotels in all. The hotel costs as much as a house and sends its four houses back to the bank. Its rent is a fifth above that of four houses: Kupang 190 and 230, Jakarta 1,280 and 1,535.
   - `docs/screenshots/patch-1.0.9/trial-houses.jpg` shows three houses, two, one behind the token, and a hotel. The other modes keep warung, ruko, pasar and mal.
   - **When the houses run out, one waits until some come back.** The list allows that or an auction. Here one builds only in one's own turn, so two players never ask at the same moment. The houses ran out in 3 to 7 of 100 matches, and in 2 to 5 of 100 somebody else could have used the last ones as well.
   - A hotel is sold back for half its price and becomes four houses. If the bank has fewer than that, the whole region goes down evenly to what there is. The rules that could be read do not cover this case.
   - The dialog and the deed say how many houses and hotels are left.
2. **Going bankrupt** (095, 097, 098).
   - To a player: the creditor also gets the Jalan Tikus cards, which today go back into the deck.
   - To the bank: the mortgages are cancelled and every tile is auctioned at once, one after the other. Today they wait for somebody to land on them. This happens in 4 to 9 of 100 matches, usually with 6 to 11 tiles; the most was 19.
   - Whoever cannot pay even by selling and mortgaging everything is out at once. Today the server first mortgages all their land.
3. **Mortgaged land that changes hands costs 10%** (070, 097), paid to the bank by whoever gets it, in a trade or from a bankrupt player. Whoever redeems it by the end of their next turn pays only the mortgage itself. The trading dialog shows the fee, and an offer that somebody could not pay is not possible. In matches of four bots this comes twice, about 43 each time.
4. **No limit of rounds** (102). Today the richest wins after 60. Bots, 1,500 matches for each line, minutes at 16 seconds for a turn, which is an estimate:

   | Players | One left at the end: today, then without a limit | Half of the matches are over after | One in ten takes longer than |
   |---|---|---|---|
   | 2 | 38%, 99.9% | 34 minutes | 49 minutes |
   | 3 | 72%, 99.9% | 37 minutes | 52 minutes |
   | 4 | 81%, 99.9% | 41 minutes | 60 minutes |

   - One match in a thousand never ended: all 32 houses stood, and everybody earned more than they paid. So that such a match of bots does not keep the server busy for ever, it ends after 1,000 rounds. People do not get there: for two of them that is about nine hours.
   - The page says "Putaran 9" without a number after it, and nothing about a last round.
5. **The dice decide who starts** (007). Everybody rolls, the highest begins, equal ones roll again, and the others follow in the order of their seats. The server rolls, as always. The page shows the totals for a moment. Today the order is drawn without anybody seeing it.
6. **A list of payments that survives a reload** (109, 114). Today the page keeps the last 60 events and forgets them when it is loaded again. The server will keep every payment of the match, the page gets them back when it returns, and one can look at one's own only. A match has about 240 payments, at most 591 were seen: 15 to 36 KB. This and the next point are for all four modes.
7. **Why something is not possible** (122). Today the page only says "Langkah itu tidak bisa sekarang." The deed will name the reason, for building, selling, mortgaging and redeeming: the region is not complete, something in it is mortgaged, another city comes first, no house left, or not enough money.

What stays different from the table at home, because one plays at a distance: there are clocks, rent is collected by itself at once, one builds and trades only in one's own turn, there are at most three offers a turn, and auctions go up in steps of 10.

What this changes besides the page:

- **The server**, which goes live before the page. The page of 1.0.8 goes on working in the three other modes; in Klasik it asks to be reloaded. A match of Klasik that is running during the release plays on. `docs/RELEASE.md` gets a line about going back.
- **The PRD**: the table of Klasik, and two sentences that hold for it no longer, that mortgaged land changes hands without a fee and that land of the bank stays without an owner. `spec/board.json` gets the numbers. `spec/acceptance.md` stays as it is.
- **A new file `docs/CLASSIC.md`** with all 125 criteria and 18 scenarios and the test or picture that proves each.

Looked at and left out:

- **The two utilities.** The board has 36 tiles and no such tile; the classic one has 40. The board, the lettering, the camera and about 20 test files count on 36. That is a patch of its own, 1.0.10.
- **The choice at the income tax**, 200 or 10% of everything one owns. Two descriptions of the rules say that today's edition asks for a fixed amount, and that the choice was dropped in 2008. Klasik has a fixed amount already, 50. Since the list names the choice, it comes with the board in 1.0.10.
- **Dividing the code into three layers.** It is divided like that already: the engine, the numbers in `spec/board.json`, and the room on the server.
- The maker's own booklet could not be read, only two descriptions of it. Where they say nothing, this plan says so.

**Done when** `docs/CLASSIC.md` names a proof for 123 criteria and all 18 scenarios; each of the seven points has a test that fails today; whole matches in Cepat, Normal and Tuntas are the same as before, move by move; 10,000 matches in Klasik with both kinds of bot end without an illegal move, a stall, negative cash or more than 32 houses and 12 hotels; the times above are measured again with the finished rules, and the strong bot still wins clearly more than its share; the early finish works when the bots never finish; one can count the houses in a picture on a phone and a computer, and the budgets for drawing hold; everything new fits every size in both languages; a match started with 1.0.8 is played to its end by the new server; and `node tools/cheat.ts` finds nothing. Roni judges whether Klasik is fun with these rules and whether it takes too long.

What came out is under "Patch 1.0.9" in `docs/STATUS.md`. The times there were measured with the finished rules and replace the ones above.

### 1.0.10

The last two of Roni's 125 criteria: the two utilities (041) and the choice at the income tax (023). Only Klasik changes; the three other modes keep their board, their rules and their numbers. On 2026-12-31 the rules were tried out in a copy outside the project, with 20,100 matches of bots, and the look in a trial that was taken out again. `docs/screenshots/patch-1.0.10/trial-board.jpg` shows it: a computer, a phone, both utilities and the income tax.

1. **A board of 40 tiles for Klasik.** Five tiles are new and one goes: the two utilities, one more Kabar, one more Rezeki, and Pajak Penghasilan in place of Pajak Parkir. The transports then stand in the middle of each side.
   - From Gajian on: Kupang, Kabar, Labuan Bajo, Pajak Penghasilan, Terminal Bus Mengwi, Ambon, Rezeki, Sorong, Jayapura; Macet, Pontianak, **PLTB Sidrap**, Banjarmasin, Balikpapan, Pelabuhan Bitung, Kendari, Rezeki, Manado, Makassar; Pasar Malam, Padang, Kabar, Palembang, Medan, Stasiun Tugu, Semarang, Yogyakarta, **Waduk Jatiluhur**, Surabaya; Bandara, Ubud, Denpasar, Kabar, Bogor, Dermaga Merak, Rezeki, Tangerang, Pajak Barang Mewah, Jakarta.
   - Cities and transports keep their prices and rents.
   - The board in the middle of the table grows with it, the islands and the dice tray stay. On a phone that shows the whole board, a tile is 9% smaller than today. In close-ups it is as large as before.
   - On the menu and in the lobby the board of 36 tiles lies on the table, as today. The other one comes with the match.
2. **Two utilities** (041): PLTB Sidrap, the wind farm in Sulawesi, and Waduk Jatiluhur, the reservoir in West Java. Each costs 150. The rent is 4 times the total of the dice, or 10 times when one player owns both. After a card that moves the token, the dice of this turn count.
   - They can be bought, auctioned, traded and mortgaged like a transport, and nothing is built on them.
   - They have a sign of their own, a windmill and a dam, and a rim in brown. The deed names both rents, and the panel says how the amount came about, for example 4 × 9.
   - In the trial a utility cost somebody rent three to five times a match, 43 to 51 each time.
3. **The choice at the income tax** (023): 200, or 10% of everything one owns. That is cash, the printed price of all land, also when it is mortgaged, and what the buildings cost, rounded down.
   - One chooses before it is calculated, as the list says. So the page explains what counts and does not show an amount beside the 10%. The list of payments shows it afterwards.
   - Whoever lets the clock run out pays the 10%. For somebody with little that is less than 200, so being away seldom ruins anybody. It is not always the cheaper one, or waiting would be the best choice.
   - Bots take the cheaper one. In the trial that was the 10% in 23% of cases with two players and in 52% with four.
   - Today this tile takes a fixed 50. Pajak Barang Mewah stays at 120.

How long a match takes, 1,500 matches of bots for each number, minutes at 16 seconds for a turn, which is an estimate:

| Players | Half of the matches are over after: today, then 1.0.10 | One in ten takes longer than |
|---|---|---|
| 2 | 34, 37 minutes | 48, 55 minutes |
| 3 | 36, 40 minutes | 51, 58 minutes |
| 4 | 41, 44 minutes | 61, 63 minutes |

So Klasik gets about three to four minutes longer. With a fixed 200 instead of the choice it was the same. All matches but one or two in a thousand end with one player left. The strong bot still wins 71, 61 and 53 of 100 matches against one, two and three ordinary ones.

How it is built, so that little can go wrong:

- **Every tile keeps its number.** The new ones get the numbers 36 to 40, and each mode has a list with the order of its tiles. Only the places that move a token or lay out the board read that list. For the three other modes it is 0 to 35, which is what they do today.
- **A match of Klasik that is running during the release** keeps its 36 tiles to the end. The number of tiles in the match says which board it is.
- **The server goes live before the page.** The page of 1.0.9 would accept the first messages of a new match of Klasik and fail at a tile it does not know. So the server makes sure that it asks to be reloaded right at the start, as it did last time. The three other modes go on.
- **The PRD** gets the new rows for Klasik, `spec/board.json` the tiles and numbers, `docs/RELEASE.md` a line about going back. In `docs/CLASSIC.md` 023 and 041 get their proof. `spec/acceptance.md` stays as it is.
- Two lines that stand twice in `spec/board.json` since 1.0.9 go. They do no harm.
- No new packages. The lettering of the board needs 72 KB more, once.

Looked at and left out:

- **The same two rules on 36 tiles**, with the utilities in place of two of the four card tiles. That would leave the board as it is, and a match would take about as long. But cards would come up half as often, and it would not be the classic board.
- **A card that leads to the nearest utility.** The list does not ask for one.

**Done when** all 125 criteria and 18 scenarios have a proof in `docs/CLASSIC.md`; tests that fail today show the rent of one and of both utilities, also after a card, and both answers at the income tax, with mortgaged land and with a clock that runs out; whole matches in Cepat, Normal and Tuntas are the same as before, move by move; 10,000 matches in Klasik with both kinds of bot end without an illegal move, a stall or negative cash; the times above are measured again with the finished rules; a match of Klasik begun with 1.0.9 is played to its end by the new server and the new page, and the page of 1.0.9 asks to be reloaded in a new one; on the board of 40 tiles every token stops on the right tile, no panel covers it, all names can be read, and the budgets for drawing hold at every level; after Klasik a match in another mode has its 36 tiles again, and ten matches in turns leave nothing behind in memory; everything new fits every size in both languages; whole matches pass in Firefox, WebKit and Edge; and `node tools/cheat.ts` finds nothing. The two tests that are still open on the live site from 1.0.9 are repeated as soon as the line is steady. Roni judges whether the larger board is easy to read on his phone, and whether Klasik is fun with it.

What came out is under "Patch 1.0.10" in `docs/STATUS.md`. The times there were measured with the finished rules and replace the ones above.

### 1.0.11

**Built on 2026-12-31**, proof in `docs/STATUS.md`, "Patch 1.0.11". Live since 2027-01-01.

- Different from the plan, for Roni to judge: eight files at a time until something breaks off, and only then four, because four from the start made a good but distant line slower than 1.0.10 (3.5 s instead of 2.9 s). And the first script is 1.5 kB, not below 1 kB.
- Found on the way: a browser can take a file that broke off for a whole one. So the page now knows the size of every file and checks it.


The game loads on a poor line. Roni named no wishes for this patch, so it comes from what went wrong on his own Wi-Fi on 2026-12-31, and from measuring that.

On that day the live site was opened eight times with an empty cache, while 13% of the packets were lost. **The board was there within a minute in none of them.** The menu took 3 to 23 seconds in seven, and never came in one. Why:

- The page asks for about 30 files at once, over one connection. When that connection breaks, all of them are lost together, and each starts again from nothing.
- Each file is tried three times. After three breaks grey boxes stand in for whatever is missing.
- The scripts of the board are asked for only once. If one breaks off, there is no board until somebody loads the page again. If the very first script of the page breaks off, the page stays white and says nothing. If the style sheet does, the page works but has no look.

A line like that was then built on this computer: slow, and every few seconds everything on it breaks. Today's page and a trial version were each opened twelve times on it, three times at each speed. The trial is taken out again.

| Line | Today | Trial |
|---|---|---|
| 100 kB a second, breaks every 5 seconds | 2 with grey boxes after 16 and 17 s, 1 without a board | 1 whole after 30 s, 2 white |
| 100 kB a second, every 10 seconds | 3 with grey boxes, 22 to 34 s | 3 whole, 16 to 22 s |
| 200 kB a second, every 5 seconds | 3 with grey boxes, 16 to 17 s | 2 whole, 10 and 12 s, 1 white |
| 400 kB a second, every 3 seconds | 3 with grey boxes, 9 to 10 s | 3 whole, 7 s |
| 1,250 kB a second, no breaks | whole after 3 to 4 s | the same |

The three white pages are the first script. The trial did nothing about that yet, and today's page has the same gap. It is point 1 below.

1. **Nothing is asked for only once.**
   - Four files at a time instead of 30, so a break costs four at most, and what has arrived stays.
   - A try only counts while nothing arrives at all. Grey boxes and "Coba lagi" remain for a line that is really dead.
   - The scripts of the board are asked for again too.
   - A very small script of its own, below 1 kB, fetches the first script and the style sheet, and asks again when one breaks off. Until then the page shows the name of the game and a link to load it again, instead of white. That one sentence has to stand in `index.html` in both languages, because the dictionary is not there yet. It is the only text outside of it.
2. **The lettering of the board weighs 0.4 MB instead of 1.0 MB**, and looks the same to the last point. Its four layers are packed one after another instead of mixed, and it comes in four pieces. It is more than half of what the board waits for: 1.7 MB today, 1.1 MB afterwards.
3. **The dice come along as a recording instead of with the physics engine.** Today every visitor downloads the engine, 1.4 to 1.6 MB, only so that two dice can roll. It is the largest file of all, and on a poor line it takes the way of the match while people play.
   - The same engine makes 100 throws on this computer beforehand. They weigh 0.08 MB. Each can also be shown mirrored, so there are 200, and the same one never comes twice in a row. A long match has about 200 rolls.
   - The numbers still come from the server alone. As today the die is turned inside its body, so any throw can show any number.
   - The simple throw without physics stays for the case that the recording does not arrive.
   - The Plaza still needs the engine, and loads it when somebody goes there.
   - **The PRD changes for this**, so it needs Roni's yes: section 5 says that the page simulates the throw itself, and the table of risks what happens while the engine loads.

A first visit then downloads about 3 MB instead of 5 MB, with all sounds.

What does not change: the server, the rules, the messages. So only the page is released, matches go on during it, and going back is simple. No new packages. `spec/acceptance.md` stays as it is.

What this patch cannot do: the lost packets themselves. On such a line a move still takes longer, and four players on the Plaza still see each other stop.

Looked at and left out:

- **Going on where a download broke off.** The site answers a request for the rest of a file with the whole file. Smaller files do the same job.
- **Keeping the page for visits without a network.** The files are already kept for a year, and a match needs the network anyway.
- **An older physics engine**, which is half as large. The recording saves more, and the pinned version stays.

**Done when** tests that fail today show: the board is whole although every file breaks off four times; it is there although each script and the style sheet break off once, also the first script; never more than four files are under way; and the page says something before the first script has arrived. The new lettering unpacks to exactly the same bytes as the old one. Every recorded throw ends with both dice flat in the tray and never passes through the tray or the other die, mirrored too, and all 36 pairs of numbers show right. No visit loads the engine before somebody enters the Plaza. The table above is measured again with the finished page, all twelve visits on the four breaking lines end with a whole board, and on a good line it is as fast as before. The eight visits to the live site are repeated after the release. The tool that makes the poor line stays in `tools`. All other checks as for every patch, with whole matches in Firefox, WebKit and Edge, and both leak tests. The two live tests that are still open are repeated. Roni judges whether the dice still look real, and whether the board comes up on his Wi-Fi and phone.

### 1.0.12

Nobody reported a problem with 1.0.11 and Roni named no wishes, so this is the candidate noted in the list below since 1.0.10, measured again on 2027-01-01 with bots.

Whoever has no chance left can only press "Keluar" today. A bot then plays on in their place, they cannot come back to the room, and the others have to beat that bot. Two players, 500 matches for each mode, from the moment when one has three times as much as the other, with 16 seconds for a turn:

| Two players | Happens in | Still to play | One in ten longer than | The weaker one still won |
|---|---|---|---|---|
| Normal | 26% | 2.7 min | 8 min | never |
| Tuntas | 61% | 3.5 min | 10 min | never |
| Klasik | 84% | 4.0 min | 12 min | never |

1. **A button "Menyerah" in the menu.**
   - It does the same as going bankrupt. The land goes to the bank, or to the player one owes at that moment. In Klasik the bank auctions it.
   - Whoever gives up stays in the room, can watch, sees the results and plays the rematch. With two players the match ends at once.
   - Only when the game waits for that player, and not during an auction or an open trade. Otherwise the button is grey and says why.
   - A question first says what happens to the land.
   - The others read "Ani menyerah", and the results say "menyerah" instead of "bangkrut".
   - Bots never give up, and nobody does because their time ran out.
2. **"Keluar" tells the truth.** Somebody who is bankrupt is told today that a bot will play on for them, which is wrong. Everybody else gets a line that points to "Menyerah".

With three or four players it is fair, but saves little: the richest player wins 90% of the matches when a bot goes on, and 91% when the weakest gives up (Normal, four players). The match gets 2 to 3 minutes shorter, and in Klasik about six more auctions may use that up. Whoever gives up still waits for the results while the others play on.

The PRD gets a paragraph "Giving up" in section 3, and `docs/CLASSIC.md` a note, because the list of classic rules does not cover it. The server is released first, then the page.

Looked at and left out: loading the decoration later. It would save about 130 of the 1,550 kB before the board is there.

Built on 2027-01-01. What came out differently is in `docs/STATUS.md`, "Patch 1.0.12".

### 1.0.13

Nobody reported a problem with 1.0.12 and Roni named no wishes, so this started with the candidate noted while testing 1.0.12. Measuring on 2027-01-01 showed two faults that matter more.

1. **In an auction a press counts, even if somebody else was quicker.** Today the server refuses "Mundur" and "Tawar" whenever another bid arrives first, and the page says nothing. One player against three bots in Normal, 10 rooms for each row, over 200 seconds:

   | The server answers after | Presses lost in auctions |
   |---|---|
   | 60 ms | 6 of 110 (5%) |
   | 250 ms | 20 of 113 (18%) |
   | 400 ms | 45 of 129 (35%) |
   | 1 second | 95 of 158 (60%) |

   Over the Wi-Fi of the laptop half of 120 answers of the live server came within 67 ms and 90% within 146 ms. Bots have 5 to 12 auctions in a match. From now on "Mundur" always counts while that auction is open, and a bid counts if it is still high enough. If it is not, the page says that somebody bid first.
2. **The results stay until one has read them.** Today one player's "Main lagi" takes the results away from everybody else, 42 ms later in a test. When two press at nearly the same time, the second one reads "Langkah itu tidak bisa sekarang." and counts as "belum siap". From now on everybody keeps the results until they press "Main lagi" or "Keluar" themselves, and sees who already wants another match. "Main lagi" also means ready, when both press at once as well.
3. **A press right after closing the menu counts.** Only alone against bots, where the open menu stops the match: whoever closes it before the server has confirmed the pause, and then presses a button, is refused with "Langkah itu tidak bisa sekarang.", because the match still stands for a moment.

The server changes, so it is released first, and then the page. The rules, the numbers and the packages stay as they are. The PRD changes in section 3, "Another match", and in 5.5; Roni approved both with the plan. One test of the server expected "Main lagi" to be refused in the lobby, and now expects "ready".

Looked at and left out: pressing "Tambah bot" twice adds two bots, and pressing "Mulai main" twice shows "Langkah itu tidak bisa sekarang." for about a second at the start of the match.

**Done when** tests that fail today show all three on a slowed line, and the measurement above, repeated, loses no "Mundur" while the auction is open.

Built on 2027-01-01. Repeated with both servers side by side, no "Mundur" was lost with the new one in 229 presses, and 215 of 464 with the one of 1.0.12. The numbers, the proof and what came out differently are under "Patch 1.0.13" in `docs/STATUS.md`.

### 1.0.14

Roni asked for all four on 2027-01-01, after his match with 1.0.13.

1. **Eight new characters, sixteen in all.** Kapibara, with a small orange on its head; Balok, a child made of wooden toy blocks in a batik shirt; Robot Kaleng, a robot made from a kerupuk tin; Kucing Oren, Orang Utan, Badak, Penyu and Pocong.
   - Roni named two figures from other games as examples. Those belong to others and the site is public, so Balok and Robot Kaleng are our own, with their own names, shapes and colours.
   - Each has the four movements of the others. A page loads only the characters that somebody in the room has chosen, so a first visit stays at about 3 MB.
2. **A note where one lands.** After the token stops, a small card names the tile and says what it means: owner and rent, the price when nobody owns it, or what happens there. For everybody's roll, and never over the token.
3. **Normal: building after one lap.** Whoever has passed or reached Gajian once may build on any city of their own, without a second one in the region and without keeping the levels even. Until then the rule of two cities stays. Above Mal there is a fifth level, Landmark, for the price of any other level and with a rent that `board.json` already has. Cepat, Tuntas and Klasik stay as they are. Tried with 1,000 matches of bots for each row:

   | Players | Matches with a bankruptcy, before | With the new rule | Length |
   |---|---|---|---|
   | 2 | 21% | 26% | 18 and 17 minutes |
   | 3 | 52% | 58% | 21 minutes, the same |
   | 4 | 63% | 73% | 23 minutes, the same |

4. **Messages in one's own words.** The six ready messages stay, and six more join them. Below them is a field for up to 60 characters. They appear in the bubble above the token, and in the list behind "Putaran …". The server checks length and characters, allows one message every two seconds and does not keep them. A setting hides what others type. There is no filter for bad words, because only people with the code can enter a room.

The PRD changes in sections 3, 4, 5.5 and 7; Roni approved that with the plan. The server changes, so it is released first, and then the page. Whoever still has the old page open has to load it again to play with a new character.

**Done when** each part has tests that fail today, the usual checks pass, the cheating client gets nowhere with messages and with building, and Roni has seen pictures of all eight characters.

Built on 2027-01-01. With the real code four players end up with a bankruptcy in 72% of the matches of Normal. The numbers, the proof and what came out differently are under "Patch 1.0.14" in `docs/STATUS.md`.

### 1.0.15

Roni reported on 2027-01-02, after his match with 1.0.14, that the buttons were not in their place when the phone went from lying to upright.

Simulated on the same day: on a page of normal size every button on all screens is where it belongs after turning, also when the page sleeps meanwhile, in full screen, while writing and after several quick turns. It goes wrong when the page is enlarged. Two fingers that touch a panel enlarge the whole page, also when one of them is on the board. The page then stays enlarged while the phone turns, and 11 or 12 buttons are off the screen, "Lempar dadu" among them. Two fingers on the board do not bring it back, because there they move the camera. Whether that was what happened on his phone was not proved at the time of the plan.

1. **Turning the phone puts everything back in place.** In both directions the page returns to its normal size.
2. **Two fingers no longer enlarge the page during a match or on the Plaza.** On the board they bring the camera closer as before. In the menu, in the lobby and in dialogs the page can still be enlarged, for whoever needs larger text.

The page changes. The server, the rules, the PRD and the packages stay as they are.

**Done when** each part has tests that fail today, every button is after turning exactly where it is on a page that was opened that way, the usual checks pass, and Roni has tried it on his own phone before the release.

Built on 2027-01-02, tried by Roni on his own phone and released the same day. The proof and what was found on the way are under "Patch 1.0.15" in `docs/STATUS.md`.

### 1.0.16

Roni reported on 2027-01-02 that the buttons are still not in their place when the phone goes from lying to upright. Asked about it, he said that everything gets **smaller**, that it stays so, and that he opens the game on an iPhone from the icon on the home screen. 1.0.15 was made for a page that gets larger, and does nothing when it gets smaller, so it did not repair what he had seen.

Simulated on the same day: when the browser takes the page for wider than the upright screen, it shows it at 0.46 of its size, and "Lempar dadu" is 26 pixels high instead of 56. Others report the same from iPhones. An app on the home screen of an iPhone cannot be run on this computer, so this is not proved yet. Found on the way: a lobby that was enlarged stays enlarged when the match begins, and since 1.0.15 two fingers cannot undo that.

1. **Never smaller than normal.** The page may not shrink any more.
2. **Looking on after a turn.** For two seconds after every turn the page corrects its size and place. 1.0.15 looked once, too early.
3. **No empty strip.** If the measurements from Roni's phone show that the page is too short after turning, it takes its real height again.
4. **Every match and the Plaza begin at the normal size**, also when the lobby was enlarged.
5. **Roni tries it from his home screen before the release.** The version for that shows its measurements in a corner. The live game never does.

The page changes. The server, the rules, the PRD and the packages stay as they are.

**Done when** each part has tests that fail today, the usual checks pass, and Roni has tried it from the icon on his home screen.

### 1.0.17

Roni asked on 2027-01-02 for a higher salary, because land is not cheap, and for a loan from the bank, "Pinjam Bank", against going bankrupt too easily, with rules that keep the game balanced.

Measured before the plan, with the bots of the game on a copy of the rules, 1,000 to 3,000 matches for each figure: a higher salary alone hardly prevents a bankruptcy. In Normal with four players 73% of matches have one today, 72% with 200 and 71% with 250, because the money goes into buildings and the rents rise as well. The loan does it.

1. **Gaji is 200** instead of 150 in Cepat, Normal and Tuntas.
2. **Pinjam Bank**, in the same three modes:
   - Only for whoever cannot pay something, next to selling and mortgaging. It is exactly what is missing, rounded up to 10, and at most 600. One loan at a time.
   - It costs 20% once: whoever borrows 250 owes 300.
   - Half of every Gaji goes to the bank until it is paid. On one's own turn "Lunasi" pays the rest at once.
   - What one owes is taken off the net worth.
   - Whoever goes bankrupt pays the bank first, as far as the cash goes.
   - When the time runs out the server borrows only if selling and mortgaging everything is not enough.
3. **Everybody sees it:** on the player's card, in the list of payments and in "Cara main". Bots use it too.

| Normal | Matches with a bankruptcy | Out before half of the rounds, in 100 matches |
|---|---|---|
| 2 players | 26% to 22% | 6 to 3 |
| 3 players | 57% to 46% | 15 to 7 |
| 4 players | 73% to 63% | 21 to 9 |

Left out, and why: borrowing whenever one likes. With four equal players the one who does it wins 32 of 100 matches instead of 25, so everybody would have to. A ban on building during the loan changes nothing in the figures. Whoever spends everything because the bank will help wins 1 to 4 more matches in 100 than the same player does without loans.

Ideas that Roni did not choose: 100 more at Gajian for the poorest player, 25 more with every lap up to 300, and double for stopping exactly on Gajian.

The rules, the server and the page change, and section 3 of the PRD with them. Klasik stays as it is: it pays 200 already, and the classic rules know no loan. No new packages. A match that runs during the release goes on with the new rules.

**Done when** each part has tests that fail today, the usual checks pass, among them the cheating client with the loan and the old page with the new server, and the figures above hold in `npm run sim`.

Built on 2027-01-02, with three choices the plan left open:

- With nothing left to sell or mortgage, borrowing is the large button and there is no "Jual otomatis".
- The panel says why the bank lends nothing: because the last loan is still open, or because more than 600 is missing. In the second case one can sell something first and borrow the rest.
- Whoever gives up pays the bank first as well, like somebody who goes bankrupt.

### 1.0.18

Nobody reported a problem with 1.0.17 and Roni named no wishes, so this started with the slow line of his laptop, on which three tests of the live site are still open.

Measured before the plan, on 2027-01-02:

| What | Result |
|---|---|
| The connection dies without a word, and then somebody presses "Lempar dadu" | The move counted after 16, 24 and 29 seconds, in three simulated tries. A turn lasts 45 seconds, an auction 15 |
| The same with a limit of 5 seconds, as a trial | 5.4 to 5.6 seconds, in three tries |
| Answers of the live server on the slow line | 953 pings: half within 0.2 to 0.3 seconds, 9 of 10 within 0.7 to 0.9, the longest 5.4 |
| WebKit: a dialog opened and closed by keyboard while the board loads | The focus was lost in 80 of 115 tries when it closed at once, in 10 of 25 after 0.1 seconds, and in none of 82 from 0.15 seconds on |

1. **A dead connection is noticed sooner.** After every move the page asks for a sign of life. Without one in 6 seconds it connects again and sends the move again, and the server does it once at most. Whoever only watches waits at most 16 seconds instead of 30. A bid is sent again as well when somebody else has bid in the meantime; until now it was dropped without a word.
2. **A move that takes long says so:** "Masih mengirim…" after 1.5 seconds without an answer.
3. **Safari:** the keyboard focus is back on its button after a dialog, however quickly it was closed.

Left out, and why: the closed hint that comes back in WebKit did not show in 8 tries, so the cause is still unknown and it stays under "Open items". Music only when it is needed would save up to 840 kB, but on a slow line the night and the results would get theirs late.

Only the page changes. The server, the rules, the PRD and the packages stay as they are.

**Done when** each part has a test that fails today, and the usual checks pass.

## Later, or not at all

| Item | Why it waits |
|---|---|
| Matches get harsher when players trade a lot | Only bots have shown it so far. Decide when it is noticed in real matches |
| A limit on creating rooms | Needs a domain of one's own, see `docs/QA.md` |
| Your own token stands on the name of its tile | The panel says the name. Moving the token would hide the price or a building instead |
| Bots think faster | They take about one second of every seven that one waits. Since 1.0.5 the board can play twice as fast |
| A tab that stays open during a release | Looked at on 2026-12-24: all 37 files of 1.0.1 still answered after the release of 1.0.2, also the four that 1.0.2 no longer has. Cloudflare keeps them for up to a week, without a promise. If one is missing, the page says so and offers to try again |
| The phone buzzes when it is your turn | Looked at on 2026-12-25: works in Chrome on Android, not in Safari on the iPhone. Worth doing once somebody with an Android phone can say how it feels |
| Tiles are small under a finger | With the whole board in view on a phone, half of the tiles are 26 pixels or smaller, the narrowest 16. Two fingers bring them closer, and the page of a player has them as large rows since 1.0.3. Since 1.0.5 arrows on the deed lead to the next one |
| The phone gets warm | Since 1.0.5 the board is drawn 30 times a second while nothing moves. How much battery a match takes is still not known: note the charge of a phone before and after one |
| The first one out waits long for the results | With four players more than 13 minutes in half of the matches, measured with bots on 2026-12-31 and the same after giving up. They can close the page and come back later to the same seat |
| "Buat ruangan" is slow at times | Not seen again since the fix. Look again if it returns |
