# Phase 02: Rules engine

**Goal:** the complete game as a pure TypeScript package, playable by bots, with no graphics and no network.

**Read:** PRD section 3 in full, 5.4, `spec/board.json`, `spec/cards.json`. **Delivers:** AC-3.6, AC-3.7, AC-3.8.

## Build in `packages/engine`

1. **Types** for state, actions and events as discriminated unions. State must survive `JSON.parse(JSON.stringify(state))` unchanged.
2. **`createMatch(config, rolls)`**: seats, starting cash with seat bonus, two starting cities each, shuffled decks.
3. **`reduce(state, action, rolls)`** returning `{ state, events }`. Never mutate the input. Illegal actions return a typed error and change nothing.
4. **`legalActions(state, seat)`**: the only place that decides what is allowed. `reduce` uses it too.
5. **`netWorth`**, **`rentFor`** and **`publicView(state)`**, which removes deck order.
6. **Bots** with two styles, careful and bold. They read `publicView` and choose from `legalActions`. Unlike the ones in `economy-sim.mjs`, they must also make and answer trades.
7. **`npm run sim`**: plays many bot matches and prints the same columns as `spec/economy-sim.mjs`.

Work test-first. Write each rule in PRD section 3 as a failing test before implementing it.

## Cases that are easy to get wrong

- Three doubles in one turn; doubles while stuck in Macet give no extra roll
- A card that moves you onto another card tile, or past Gajian in either direction
- Even building when the owner has two of three cities in a region
- A player bankrupted by a card that pays several players
- The buyer of a mortgaged city; a creditor receiving mortgaged cities
- Trade offered, then the turn clock runs out
- Everyone passes in an auction; the last two bidders tie; a bidder disconnects
- A flight booked, then the player goes bankrupt or a bot takes the seat before it is used
- Round cap reached in the middle of a doubles streak: finish that turn, then end

If the PRD does not settle a case, choose the simplest reading, write a test for it, and list it under "Rule clarifications" in `docs/STATUS.md`.

## Done when

- Every rule and tile type has a test; branch coverage of `packages/engine` is 95% or more
- 10,000 mixed 2, 3 and 4 player matches finish with no illegal move, no stall and no negative cash
- A property test over random legal actions holds: total money changes only through salary, bank payments and the pot
- Same seed and same actions give an identical final state
- `npm run sim` stays within 10 percentage points of the bankruptcy column in the PRD, or the difference is explained. If trading changes the balance a lot, propose new numbers and wait for approval.
