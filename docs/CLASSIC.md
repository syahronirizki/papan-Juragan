# The full classic rules in the mode Klasik

On 2026-12-31 Roni gave a list of 125 criteria and 18 scenarios for the full classic rules, and asked that the scenarios pass before a release. This file says for each one what proves it. The numbers are those of his list (AC-001 to AC-125, TC-001 to TC-018); they have nothing to do with the IDs in `spec/acceptance.md`, such as AC-1.1.

With patch 1.0.10, **all 125 criteria and all 18 scenarios hold in Klasik.** The last two, 023 and 041, came with the board of 40 tiles. The three other modes have rules of their own, and this list is not about them.

## How to read this

The game uses its own names: Gajian is the start, Kabar and Rezeki are the two decks, Macet is where one gets stuck, Jalan Tikus is the card that leads out of it, Pasar Malam is the corner where one rests, Bandara is the corner that sends to Macet, and transports are the four stations and harbours.

Proofs name a file and the test in it:

| Short | File |
|---|---|
| `engine/x` | `packages/engine/test/x.test.ts` |
| `server/x` | `apps/server/test/x.test.ts`, in the Workers runtime |
| `web/x` | `apps/web/test/x.test.ts` |
| `e2e/x` | `e2e/x.spec.ts`, in a real browser |

What differs from the table at home, because one plays at a distance:

- There are clocks, and when one runs out, the server makes the safe move.
- Rent is collected by itself, at once. Nobody has to claim it, so no claim can expire.
- One builds and trades only in one's own turn, with at most three offers a turn. Two players therefore never ask for the last house at the same moment, and nothing has to be auctioned between them: whoever's turn it is gets it, and the others wait until some come back.
- Auctions go up in steps of 10.

Two rules are not covered by the descriptions that could be read, and were decided here. A hotel sold while the bank has fewer than four houses takes the whole region down evenly to what there is. And a match ends after 1,000 rounds, so that bots which never finish do not keep the server busy for ever; for two people that is about nine hours.

## 1. Starting

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 001 | At least two players | yes | `engine/turn`, "refuses fewer than two and more than four players"; `server/match`, "AC-3.9 refuses every step that does not fit the phase" |
| 002 | Everybody has a token of their own | yes | `server/match`, "the host fills seats with bots and removes them; nobody else can"; `e2e/picker`, "every character can be seen and chosen at" |
| 003 | Everybody starts with 1,500 | yes | `engine/klasik`, "starts without land, with 1,500 for everybody" |
| 004 | Nobody owns anything at the start | yes | `engine/klasik`, "starts without land, with 1,500 for everybody" |
| 005 | Both decks are shuffled | yes | `engine/turn`, "gives each seat its bonus, two cities up to 280 and shuffled decks"; `engine/klasik`, "has no card that sends a player to Bandara" |
| 006 | 32 houses and 12 hotels | yes, new | `engine/classic`, "start with 32 and 12 in the bank, in Klasik only" |
| 007 | The dice decide who starts | yes, new | `engine/classic`, "is whoever rolls the most, and the others follow in the order of their seats", "equal ones roll again, only they", "gives everybody the same chance"; `server/classic`, "in Klasik everybody rolls for who starts, on the server, and there is no last round"; `e2e/klasik`, "the dice that decide who begins are told for a moment" |
| 008 | The bank never runs out of money | yes | `engine/property`, "only changes the total through the bank, and never breaks the state": the bank has no purse that could be empty |
| 009 | Everybody starts on Gajian | yes | `engine/klasik`, "starts without land, with 1,500 for everybody" |

## 2. Dice and turns

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 010 | Two dice, and their sum is the way | yes | `engine/turn`, "moves clockwise by the dice and reports it"; `server/room`, "reaches every value and never leaves the range" |
| 011 | Clockwise | yes | `engine/turn`, "moves clockwise by the dice and reports it" |
| 012 | Stopping on a tile does what the tile does | yes | `e2e/moves`, "AC-11.2 stopping on", one for every kind of tile |
| 013 | Doubles give another roll | yes | `engine/turn`, "gives another roll after doubles" |
| 014 | The third doubles in a row lead to Macet | yes | `engine/classic`, "the third double in a row leads there without moving first" |
| 015 | Nobody rolls in the turn of somebody else | yes | `engine/turn`, "lets only the player whose turn it is act, and only once per roll"; `server/tampering`, "AC-10.3 cannot move for someone else, out of order, or with an old revision" |
| 016 | The turn goes to the next player who is still in | yes | `engine/turn`, "passes the turn on, clears the turn counters and skips bankrupt players" |
| 017 | Being sent to Macet ends the turn | yes | `engine/klasik`, "cancels every flight: Bandara leads straight to Macet, without another roll" |
| 018 | Passing Gajian and landing on it pay | yes | `engine/klasik`, "pays 200 at Gajian" |

## 3. Gajian and the other corners

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 019 | 200 for passing Gajian, once | yes | `engine/klasik`, "pays 200 at Gajian" |
| 020 | 200 for landing on it | yes | the same test |
| 021 | Resting at Pasar Malam pays nothing | yes | `engine/classic`, "gives nothing for resting at Pasar Malam" |
| 022 | Bandara sends to Macet without pay | yes | `engine/klasik`, "cancels every flight: Bandara leads straight to Macet, without another roll" |
| 023 | The income tax lets one choose between 200 and 10% of everything one owns | yes, new | `engine/board40`, "takes 200, or a tenth of everything one owns", "counts cash, the printed price of land also while it is mortgaged, and what buildings cost, rounded down", "is a tenth for whoever lets the clock run out"; `server/classic`, "asks for the answer at the income tax, and takes a tenth when the time is up"; `e2e/klasik`, "the income tax is chosen before anybody knows what the tenth comes to, and the list of payments tells it afterwards" |
| 024 | Other taxes cost what the tile says | yes | `engine/klasik`, "pays taxes, fees and what a bankrupt player leaves to the bank, so Pasar Malam is a rest" |

## 4. Buying

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 025 | Land without an owner can be bought | yes | `engine/turn`, "sells an unowned city or transport at its listed price" |
| 026 | It costs its price | yes | `engine/turn`, "sells an unowned city or transport at its listed price" |
| 027 | It then belongs to the buyer | yes | `engine/turn`, "sells an unowned city or transport at its listed price"; `e2e/moves`, "AC-11.2 the action", `buy` |
| 028 | Buying can be declined | yes | `engine/classic`, "auctions what a player declines, and that player may win it" |
| 029 | What is not bought is auctioned | yes | `engine/classic`, "auctions what a player declines, and that player may win it" |
| 030 | Everybody may bid, also who declined | yes | `engine/money`, "includes every solvent player, also the one who declined, and starts at 10" |
| 031 | The highest bid wins and is paid | yes | `engine/money`, "goes to the highest bidder once everyone else has passed" |
| 032 | Rent on the land of others | yes | `engine/money`, "goes from the visitor to the owner"; `engine/classic`, "whoever is stuck still collects rent, builds, trades and bids" |
| 033 | None on one's own | yes | `engine/turn`, "does nothing on a tile you own" |
| 034 | None on mortgaged land | yes | `engine/classic`, "stays double on bare land when another city of the region is mortgaged, and is nothing on the mortgaged one" |

## 5. Rent

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 035 | As the deed says | yes | `engine/klasik`, "doubles the rent of bare land with the whole region, and leaves built land as the deed says" |
| 036 | Double on bare land with the whole region | yes | the same test |
| 037 | Also when another city of it is mortgaged | yes | `engine/classic`, "stays double on bare land when another city of the region is mortgaged, and is nothing on the mortgaged one" |
| 038 | By the number of houses | yes | `e2e/klasik`, "a deed has a rent for one to four houses and for a hotel, and says how many are left in the bank" |
| 039 | The rent of a hotel | yes, new | `engine/classic`, "of a hotel is what the deed says, a fifth above four houses" |
| 040 | Transports by how many one has | yes | `engine/money`, "grows with the number of transports" |
| 041 | Two utilities, 4 or 10 times the dice | yes, new | `engine/board40`, "charge 4 times the dice when their owner has one, and 10 times with both", "charge nothing while mortgaged, and still count for the other one", "count the dice of this turn, also when a card or the fee of Macet comes between"; `e2e/klasik`, "the deed of a utility names both rents, and marks the one that counts"; `e2e/moves`, "AC-11.2 stopping on", `the utility of somebody else` |
| 042 | One pays what the other gets | yes | `engine/money`, "goes from the visitor to the owner"; `engine/ledger`, "has no hole: what everybody had at the start and what is on the list make up their cash, in every mode" |
| 043 | No rent after its time | yes | `engine/money`, "goes from the visitor to the owner": paid at once, in the same move, so nothing is left to claim |

## 6. Cards

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 044 | Kabar draws from its deck | yes | `engine/turn`, "go to the bottom of the deck after use"; `e2e/moves`, "AC-11.2 stopping on", `Kabar` |
| 045 | Rezeki draws from its deck | yes | `e2e/moves`, "AC-11.2 stopping on", `Rezeki` |
| 046 | What a card says happens by itself | yes | `engine/turn`, "pay from the bank and charge into the pot", "collect from and pay to every solvent player", "charge per building level, and nothing without buildings" |
| 047 | Cards that move | yes | `engine/turn`, "advance to a tile and resolve it, with salary when passing Gajian", "move back without salary, also past Gajian" |
| 048 | Cards that pay or cost | yes | `engine/turn`, "pay from the bank and charge into the pot" |
| 049 | Cards that send to Macet | yes | `engine/turn`, "send you to Macet without salary" |
| 050 | Jalan Tikus stays with the player | yes | `engine/turn`, "keep a Jalan Tikus card out of the deck while someone holds it" |
| 051 | Used cards go to the bottom | yes | `engine/turn`, "go to the bottom of the deck after use", "takes a Jalan Tikus card and returns it to the bottom of its deck" |
| 052 | Jalan Tikus can be traded | yes | `engine/money`, "exchanges cash, tiles and Jalan Tikus cards when accepted" |

## 7. Houses and hotels

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 053 | Only with the whole region | yes | `engine/klasik`, "allows building only with the whole region, and with nothing of it mortgaged" |
| 054 | Evenly | yes | `engine/classic`, "are built evenly: never two on one city before the others have one" |
| 055 | Four houses at most | yes, new | `engine/classic`, "a hotel needs four houses on every city of the region, sends its own four back, and is the last one" |
| 056 | A hotel needs four houses everywhere in the region | yes, new | the same test |
| 057 | The four houses go back to the bank | yes, new | the same test |
| 058 | One hotel on a city | yes, new | the same test; `engine/classic`, "there is a hotel already" |
| 059 | A building costs what the deed says | yes | `engine/classic`, "a hotel needs four houses on every city of the region, sends its own four back, and is the last one" |
| 060 | Not with a mortgage in the region | yes | `engine/classic`, "another city of the region is mortgaged" |
| 061 | Not more than the bank has | yes, new | `engine/classic`, "cannot be built while the bank has none, and can again once some come back", "no thirteenth hotel, and a hotel needs no house from the bank", "a free building also needs one in the bank" |
| 062 | Sold for half | yes | `engine/classic`, "a hotel is sold for half its price and becomes four houses" |
| 063 | Sold evenly | yes | `engine/classic`, "are never sold unevenly" |
| 064 | A hotel becomes four houses | yes, new | `engine/classic`, "a hotel is sold for half its price and becomes four houses", "a hotel sold while the bank has fewer than four houses takes the whole region down to what there is"; `e2e/klasik`, "selling a hotel says so when the bank has too few houses and the whole region goes down" |

## 8. Trading

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 065 | Everybody still in can be asked | yes | `engine/money`, "allows three offers per turn, only on your own turn"; `e2e/moves`, "AC-11.2 the action", `offerTrade` |
| 066 | Land for cash | yes | `engine/money`, "exchanges cash, tiles and Jalan Tikus cards when accepted" |
| 067 | Land for land | yes | the same test |
| 068 | Jalan Tikus cards as well | yes | the same test |
| 069 | Not with a building in the region | yes | `engine/klasik`, "keeps a city while there is a building anywhere in its region: no mortgage, no trade" |
| 070 | Mortgaged land, with what is owed on it | yes, new | `engine/classic`, "costs whoever gets it a tenth of the mortgage at once", "and redeeming it until the end of their next turn costs only the mortgage itself", "an offer is refused when somebody could not pay the fee afterwards"; `e2e/klasik`, "a trade shows what taking over a mortgage costs, and why it cannot be offered" |
| 071 | Both have to agree | yes | `engine/classic`, "a trade needs a yes, and moves nothing before" |
| 072 | Only what one has | yes | `engine/money`, "refuses offers that make no sense or that someone cannot keep" |
| 073 | All of it or nothing | yes | `engine/money`, "blocks the turn while open, and changes nothing when rejected or withdrawn"; `engine/property`, "only changes the total through the bank, and never breaks the state" |

## 9. Mortgages

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 074 | The bank pays half the price | yes | `engine/money`, "pay half the price and cost 55% to redeem, rounded up" |
| 075 | The buildings of the region go first | yes | `engine/klasik`, "keeps a city while there is a building anywhere in its region: no mortgage, no trade" |
| 076 | Mortgaged land earns nothing | yes | `engine/money`, "is zero for mortgaged, unowned and other tiles" |
| 077 | It keeps its owner | yes | `engine/money`, "pay half the price and cost 55% to redeem, rounded up" |
| 078 | Redeeming costs a tenth more | yes | the same test |
| 079 | No rent from it | yes | `engine/classic`, "stays double on bare land when another city of the region is mortgaged, and is nothing on the mortgaged one" |
| 080 | Building goes on once nothing is mortgaged | yes | `engine/klasik`, "allows building only with the whole region, and with nothing of it mortgaged" |
| 081 | Everybody sees it | yes | `e2e/match`, "AC-5.8 every kind of event leaves the board as the server says, without a correction"; `e2e/klasik`, "a deed says why something is not possible" |

## 10. Macet

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 082 | Bandara leads there | yes | `engine/klasik`, "cancels every flight: Bandara leads straight to Macet, without another roll" |
| 083 | A card leads there | yes | `engine/turn`, "send you to Macet without salary" |
| 084 | Three doubles in a row lead there | yes | `engine/classic`, "the third double in a row leads there without moving first" |
| 085 | Whoever stops there by dice only passes | yes | `engine/klasik`, "lets whoever stops on Macet by dice pass, also with another roll after doubles" |
| 086 | Doubles lead out | yes | `engine/classic`, "doubles lead out of it, without another roll" |
| 087 | Jalan Tikus leads out | yes | `engine/turn`, "takes a Jalan Tikus card and returns it to the bottom of its deck" |
| 088 | 50 before the roll leads out | yes | `engine/turn`, "frees you for 50, after which you roll as usual" |
| 089 | The third try costs 50 and moves | yes | `engine/klasik`, "gives three tries out of Macet, then charges 50 and moves" |
| 090 | No other roll after getting out by doubles | yes | `engine/classic`, "doubles lead out of it, without another roll" |
| 091 | One still earns, trades, builds and bids there | yes | `engine/classic`, "whoever is stuck still collects rent, builds, trades and bids" |

## 11. Going bankrupt

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 092 | First one may sell and mortgage | yes | `engine/classic`, "nobody is out who could still pay: they get the time to sell and to mortgage" |
| 093 | With enough money the match goes on | yes | `engine/money`, "waits while the player sells and mortgages, then pays by itself" |
| 094 | Whoever cannot pay is out | yes | `engine/classic`, "to a player: land, cash and cards go to them, land that is not mortgaged stays so, and the fee is due" |
| 095 | Everything goes to the creditor, cards too | yes, new | the same test; "to a player: what the bank pays for the buildings goes to them as well" |
| 096 | Buildings are sold for half first | yes | `engine/classic`, "to a player: what the bank pays for the buildings goes to them as well" |
| 097 | Mortgages stay, and their fee is due | yes, new | `engine/classic`, "to a player: land, cash and cards go to them, land that is not mortgaged stays so, and the fee is due", "a creditor who cannot pay the fee owes it, and may lose everything to the bank" |
| 098 | Owing the bank: every tile is auctioned | yes, new | `engine/classic`, "to the bank: everything is auctioned at once, one after the other, without mortgages" |
| 099 | And the buildings leave the board | yes | the same test; `engine/property`, "only changes the total through the bank, and never breaks the state" checks after every move that unowned land is bare |
| 100 | Whoever is out does nothing more | yes | `engine/classic`, "to the bank: everything is auctioned at once, one after the other, without mortgages"; `server/match`, "a bankrupt player stays and watches" |
| 101 | And gets no turn | yes | `engine/turn`, "passes the turn on, clears the turn counters and skips bankrupt players" |

The list does not say whether a player may give up. Since patch 1.0.12 they can, in all four modes, and it counts as going bankrupt at that moment: to the player they owe, or else to the bank, which then auctions the land as under 098. `engine/giveup` has the tests, among them "in Klasik the bank auctions it all, one tile after the other, among those who are left".

## 12. The end

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 102 | It goes on while two are left | yes, new | `engine/classic`, "does not come by counting rounds: 1,000 is only there so that bots stop at some time"; `e2e/klasik`, "there is no last round, and a match that began with 60 still has one" |
| 103 | The last one left wins | yes | `engine/classic`, "comes when one player is left" |
| 104 | Whoever is out does not bid or trade | yes | `engine/classic`, "to the bank: everything is auctioned at once, one after the other, without mortgages"; `engine/money`, "includes every solvent player, also the one who declined, and starts at 10" |
| 105 | The winner is announced | yes | `e2e/interface`, "AC-6.5 the results after"; `e2e/klasik`, "a whole match of Klasik plays to its end, and the board shows what the server says" |
| 106 | With money, land, buildings and who went out when | yes | `e2e/interface`, "AC-6.5 the results after"; `engine/results`, "is cash, land and buildings, and together they are the net worth" |
| 107 | Nobody rolls afterwards | yes | `engine/classic`, "comes when one player is left" |

## 13. Payments

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 108 | Payments between players change both | yes | `engine/ledger`, "has no hole: what everybody had at the start and what is on the list make up their cash, in every mode" |
| 109 | Every payment of the bank is on record | yes, new | the same test |
| 110 | The bank gets prices, taxes, fees and buildings | yes | `engine/property`, "only changes the total through the bank, and never breaks the state" |
| 111 | The bank pays salaries, mortgages and sold buildings | yes | the same test |
| 112 | Nobody spends what they do not have | yes | the same test, which looks at the cash of everybody after every move |
| 113 | Every payment happens once | yes | `server/tampering`, "cannot act twice with the same message"; `server/classic`, "a payment is made once when the connection is lost" |
| 114 | There is a list of payments | yes, new | `server/classic`, "whoever comes back gets every payment of the match, and a new match begins with none"; `e2e/klasik`, "the list of payments is whole after a reload, and one can look at one's own" |
| 115 | Two requests at once do no harm | yes | `server/tampering`, "AC-10.3 cannot move for someone else, out of order, or with an old revision"; `server/match`, "two people play a full match, see the same things, and write at most 2 rows per action" |

## 14. The page

| No. | Criterion | Holds | Proof |
|---|---|---|---|
| 116 | Whose turn it is | yes | `e2e/interface`, "AC-6.2 AC-6.3 the view shows who plays, the money, the time, the round, and what to do" |
| 117 | What the dice show | yes | `e2e/total`, "the total equals the dice in every roll of a match" |
| 118 | Who owns what | yes | `e2e/owners`, "four owners can be told apart by the colour of half the tile, and without colours by the sign on it" |
| 119 | What is mortgaged | yes | `e2e/match`, "AC-5.8 every kind of event leaves the board as the server says, without a correction"; `docs/screenshots/patch-1.0.9/mortgaged.jpg` |
| 120 | Houses and hotels | yes | `e2e/scene`, "fits the budget of level", the scene `houses`; `docs/screenshots/patch-1.0.9/houses-computer.jpg`, `docs/screenshots/patch-1.0.9/houses-phone.jpg` |
| 121 | What was paid is told | yes | `web/news`, "says what every event did to the cash of a player, exactly as the engine counts it"; `e2e/waiting`, "the list of what happened shows the newest first, and what changed your own money" |
| 122 | Why something is not possible | yes, new | `engine/classic`, "and whatever has no reason against it is allowed, for every tile of many matches"; `e2e/klasik`, "a deed says why something is not possible" |
| 123 | A decision that is due cannot be missed | yes | `e2e/moves`, "AC-11.2 the action", 21 kinds of decision; `engine/turn`, "rolls, declines, skips, passes, rejects, settles or ends the turn" |
| 124 | Macet, bankruptcy, auction and the end are told | yes | `web/news`, "there is one for every kind of event"; `e2e/look`, "can be read, reached and touched" |
| 125 | A reload changes nothing | yes | `server/match`, "reconnects in the middle of a turn, and the newest connection wins"; `e2e/interface`, "an invitation opens the room, a reload brings the seat back, and leaving gives it up" |

## 15. The scenarios

| No. | Scenario | Passes | Proof |
|---|---|---|---|
| TC-001 | Declining starts an auction | yes | `engine/classic`, "auctions what a player declines, and that player may win it" |
| TC-002 | Who declined may win it | yes | the same test |
| TC-003 | Three doubles in a row | yes | `engine/classic`, "the third double in a row leads there without moving first" |
| TC-004 | Passing Gajian, then a card that leads there: 400 | yes | `engine/classic`, "pays 400 to whoever passes Gajian and then draws the card that leads there" |
| TC-005 | Resting pays nothing | yes | `engine/classic`, "gives nothing for resting at Pasar Malam" |
| TC-006 | One city of the region is mortgaged | yes | `engine/classic`, "stays double on bare land when another city of the region is mortgaged, and is nothing on the mortgaged one" |
| TC-007 | Two houses on one city first | yes, refused | `engine/classic`, "are built evenly: never two on one city before the others have one" |
| TC-008 | A hotel without four houses everywhere | yes, refused; new | `engine/classic`, "a hotel needs four houses on every city of the region, sends its own four back, and is the last one" |
| TC-009 | The last house | yes, new | `engine/classic`, "cannot be built while the bank has none, and can again once some come back" |
| TC-010 | Stopping on mortgaged land | yes | `engine/classic`, "stays double on bare land when another city of the region is mortgaged, and is nothing on the mortgaged one" |
| TC-011 | Doubles in Macet | yes | `engine/classic`, "doubles lead out of it, without another roll" |
| TC-012 | Three tries without doubles | yes | `engine/classic`, "the third try without doubles costs 50 and moves by that roll" |
| TC-013 | Bankrupt to a player | yes, new | `engine/classic`, "to a player: land, cash and cards go to them, land that is not mortgaged stays so, and the fee is due" |
| TC-014 | Bankrupt to the bank | yes, new | `engine/classic`, "to the bank: everything is auctioned at once, one after the other, without mortgages" |
| TC-015 | A trade without a yes | yes, nothing moves | `engine/classic`, "a trade needs a yes, and moves nothing before" |
| TC-016 | A reload during an auction | yes | `server/classic`, "an auction goes on where it was for somebody who loads the page again" |
| TC-017 | The connection is lost during a payment | yes | `server/classic`, "a payment is made once when the connection is lost", "a debt waits for whoever lost the connection, and is paid by the server when they do not come back in time" |
| TC-018 | One player is left | yes | `engine/classic`, "comes when one player is left" |

## 16. The numbers

All of them are in `spec/board.json`, under `rules` and for this mode under `modes.klasik.rules`, and the engine reads them from there: 1,500 to start with, 200 at Gajian, 50 to leave Macet, three tries, a tenth on mortgages, half the price for a building that is sold, 32 houses, 12 hotels, four houses before a hotel, nothing at Pasar Malam. Players cannot lend each other money.
