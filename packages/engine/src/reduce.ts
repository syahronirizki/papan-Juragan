import { CARDS, DECKS, JAM, MODES, routeFor, routeOf, RULES, rulesOf, stepsTo, tileAhead, TILES, tileIndex } from './board.ts';
import {
  afterSale,
  bankruptcyOutlook,
  buildingSale,
  freeBuilds,
  isLegal,
  legalActions,
  loanFor,
  mortgageValue,
  nextBid,
  redeemPrice,
  rentFor,
  solventSeats,
  standings,
  taxFor,
  toRepay,
  transferFee,
} from './rules.ts';
import type { Action, CityTile, Debt, DeckId, GameEvent, MatchState, ModeId, Opening, Player, Result, Rolls, Seat, Step, Tile, Trade } from './types.ts';

type AuctionStep = Extract<Step, { type: 'auction' }>;

/** A private copy of the state being changed, and what happened so far. */
interface Game {
  s: MatchState;
  events: GameEvent[];
  /** What the dice showed that moved the token in this action. */
  dice?: number;
}

export function createMatch({ mode, players }: { mode: ModeId; players: string[] }, rolls: Rolls): MatchState {
  if (players.length < 2 || players.length > 4) throw new Error(`A match needs 2 to 4 players, not ${players.length}`);
  const rules = rulesOf(mode);
  const start = rules.rollForStart ? rollForStart(players, rolls) : null;
  const deeds = shuffled(
    TILES.filter((tile) => tile.type === 'city' && tile.price <= rules.startDeedMaxPrice).map((tile) => tile.index),
    rolls,
  ).slice(0, players.length * rules.startDeeds);
  const usable = (id: string) => rules.flights || !leadsToAirport(id);
  return {
    mode,
    round: 1,
    cap: MODES[mode].rounds?.[players.length] ?? null,
    turn: 0,
    revision: 0,
    pot: 0,
    doubles: 0,
    again: false,
    offers: 0,
    step: { type: 'roll' },
    debts: [],
    owedMove: 0,
    players: (start?.order ?? shuffled(players, rolls)).map((id, seat) => ({
      id,
      cash: rules.startCash + rules.seatBonus * seat,
      position: 0,
      jam: 0,
      passes: [],
      flight: false,
      out: null,
    })),
    tiles: TILES.slice(0, Math.max(...routeFor(mode)) + 1).map(({ index }) => ({
      owner: deeds.includes(index) ? deeds.indexOf(index) % players.length : null,
      level: 0,
      mortgaged: false,
    })),
    decks: { kabar: shuffled(DECKS.kabar.filter(usable), rolls), rezeki: shuffled(DECKS.rezeki.filter(usable), rolls) },
    ...(start && { opening: start.opening }),
  };
}

/** The highest roll starts, and the others follow in the order they sit in. Whoever is level at the top rolls again. */
function rollForStart(players: string[], rolls: Rolls): { order: string[]; opening: Opening } {
  const opening: Opening = [];
  let left = players.map((_, seat) => seat);
  while (left.length > 1) {
    const round = left.map((seat) => ({ seat, dice: [rolls(6) + 1, rolls(6) + 1] as [number, number] }));
    const best = Math.max(...round.map(({ dice }) => dice[0] + dice[1]));
    left = round.flatMap(({ seat, dice }) => (dice[0] + dice[1] === best ? [seat] : []));
    opening.push(round);
  }
  const first = left[0]!;
  const n = players.length;
  return {
    order: players.map((_, seat) => players[(first + seat) % n]!),
    opening: opening.map((round) => round.map(({ seat, dice }) => ({ seat: (seat - first + n) % n, dice }))),
  };
}

function leadsToAirport(id: string): boolean {
  const { effect } = CARDS[id]!;
  if (effect.type !== 'moveTo') return false;
  const tile = TILES[tileIndex(effect.tile)]!;
  return tile.type === 'corner' && tile.kind === 'airport';
}

function shuffled<T>(items: T[], rolls: Rolls): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = rolls(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

/** Applies one action. An action that is not allowed returns an error and changes nothing. */
export function reduce(state: MatchState, action: Action, rolls: Rolls): Result {
  if (!isLegal(state, action)) {
    return { ok: false, error: { code: 'illegal', seat: action.seat, move: action.type, step: state.step.type } };
  }
  const g: Game = { s: copy(state), events: [] };
  g.s.revision++;
  delete g.s.opening;
  apply(g, action, rolls);
  return { ok: true, state: g.s, events: g.events };
}

/** Copies what gets changed in place. Steps, debts and trades are always replaced as a whole. */
function copy(state: MatchState): MatchState {
  return {
    ...state,
    players: state.players.map((player) => ({ ...player, passes: [...player.passes] })),
    tiles: state.tiles.map((tile) => ({ ...tile })),
    decks: { kabar: [...state.decks.kabar], rezeki: [...state.decks.rezeki] },
  };
}

function apply(g: Game, action: Action, rolls: Rolls): void {
  const { s } = g;
  const { seat } = action;
  const player = s.players[seat]!;
  switch (action.type) {
    case 'roll':
      return roll(g, [rolls(6) + 1, rolls(6) + 1]);
    case 'payJam':
      pay(g, { seat, to: null, amount: RULES.jamFee, reason: 'jam' });
      return leaveJam(g, 'fee');
    case 'usePass':
      returnPass(s, player.passes.shift()!);
      return leaveJam(g, 'pass');
    case 'fly':
      player.flight = false;
      s.again = false;
      return moveForward(g, stepsTo(routeOf(s), player.position, action.tile), 'flight');
    case 'endTurn':
      return nextTurn(g);

    case 'buy': {
      const tile = TILES[player.position]! as Extract<Tile, { price: number }>;
      player.cash -= tile.price;
      s.tiles[tile.index]!.owner = seat;
      g.events.push({ type: 'bought', seat, tile: tile.index, amount: tile.price });
      return advance(g);
    }
    case 'decline':
      return startAuction(g, player.position);
    case 'bid': {
      const { tile, active } = s.step as AuctionStep;
      g.events.push({ type: 'bidPlaced', seat, tile, amount: action.amount });
      return auction(g, tile, action.amount, seat, active);
    }
    case 'pass': {
      const { tile, bid, bidder, active } = s.step as AuctionStep;
      g.events.push({ type: 'bidPassed', seat, tile });
      return auction(g, tile, bid, bidder, active.filter((other) => other !== seat));
    }
    case 'bookFlight':
      pay(g, { seat, to: null, amount: RULES.flightCost, reason: 'flight' });
      player.flight = true;
      s.again = false;
      g.events.push({ type: 'flightBooked', seat });
      return advance(g);
    case 'skipFlight':
      return advance(g);
    case 'freeBuild':
      build(g, seat, action.tile, 0);
      return advance(g);
    case 'taxFixed':
    case 'taxShare':
      s.debts = [{ seat, to: null, amount: taxFor(s, seat, action.type), reason: 'tax' }];
      return advance(g);

    case 'build':
      return build(g, seat, action.tile, (TILES[action.tile] as Extract<Tile, { build: number }>).build);
    case 'sell':
    case 'mortgage':
      raise(g, seat, action.type, action.tile);
      if (s.step.type === 'debt') advance(g);
      return;
    case 'redeem': {
      const amount = redeemPrice(s, action.tile);
      player.cash -= amount;
      s.tiles[action.tile]!.mortgaged = false;
      delete s.tiles[action.tile]!.feePaid;
      g.events.push({ type: 'redeemed', seat, tile: action.tile, amount });
      return;
    }
    case 'settleDebt':
      return settle(g, seat);
    case 'borrow':
      borrow(g, seat);
      return advance(g);
    case 'repay':
      return repay(g, seat, player.loan!);
    case 'giveUp':
      bankrupt(g, seat, s.step.type === 'debt' ? s.debts[0]!.to : null, true);
      return solventSeats(s).length === 1 ? finish(g, 'lastStanding') : advance(g);

    case 'offerTrade': {
      const trade: Trade = { from: seat, to: action.to, give: action.give, get: action.get };
      s.offers++;
      s.step = { type: 'trade', trade, back: s.step.type === 'end' ? 'end' : 'roll' };
      g.events.push({ type: 'tradeOffered', trade });
      return;
    }
    case 'acceptTrade':
      return closeTrade(g, 'tradeAccepted');
    case 'rejectTrade':
      return closeTrade(g, 'tradeRejected');
    case 'cancelTrade':
      return closeTrade(g, 'tradeCancelled');
  }
}

// ---------------------------------------------------------------- Turn

/** Everything after a tile is resolved goes through here: debts first, then a move still owed, then the next step. */
function advance(g: Game): void {
  const { s } = g;
  let announced = s.step.type === 'debt';
  while (s.debts.length > 0) {
    const debt = s.debts[0]!;
    if (s.players[debt.seat]!.cash >= debt.amount) {
      s.debts = s.debts.slice(1);
      pay(g, debt);
    } else {
      s.step = { type: 'debt' };
      // In Klasik nobody has to mortgage everything first when even that would not be enough.
      const hopeless = rulesOf(s.mode).fullBankruptcy && bankruptcyOutlook(s, debt.seat) < debt.amount;
      if (!hopeless && legalActions(s, debt.seat).length > 1) {
        if (!announced) g.events.push({ type: 'debtStarted', ...debt });
        return;
      }
      bankrupt(g, debt.seat, debt.to); // nothing left to sell
      if (solventSeats(s).length === 1) return finish(g, 'lastStanding');
    }
    announced = false;
  }
  if (s.sale) {
    const [tile, ...rest] = s.sale;
    s.sale = rest;
    if (rest.length === 0) delete s.sale;
    return startAuction(g, tile!);
  }
  if (s.players[s.turn]!.out !== null) return nextTurn(g);
  if (s.owedMove > 0) {
    const steps = s.owedMove;
    s.owedMove = 0;
    leaveJam(g, 'fee');
    return moveForward(g, steps, 'dice');
  }
  s.step = { type: s.again ? 'roll' : 'end' };
}

function nextTurn(g: Game): void {
  const { s } = g;
  const seats = solventSeats(s);
  for (const tile of s.tiles) if (tile.owner === s.turn) delete tile.feePaid;
  const next = seats.find((seat) => seat > s.turn);
  if (next === undefined && s.round === (s.cap ?? RULES.endlessRounds)) return finish(g, 'roundCap');
  if (next === undefined) s.round++;
  Object.assign(s, { turn: next ?? seats[0]!, doubles: 0, again: false, offers: 0, owedMove: 0, step: { type: 'roll' } });
  g.events.push({ type: 'turnStarted', seat: s.turn, round: s.round });
}

function finish(g: Game, reason: 'lastStanding' | 'roundCap'): void {
  const ranking = standings(g.s);
  g.s.debts = [];
  g.s.step = { type: 'over', reason, ranking };
  g.events.push({ type: 'matchEnded', reason, ranking });
}

function roll(g: Game, dice: [number, number]): void {
  const { s } = g;
  const player = s.players[s.turn]!;
  const steps = dice[0] + dice[1];
  const isDouble = dice[0] === dice[1];
  g.events.push({ type: 'diceRolled', seat: s.turn, dice });
  player.flight = false;
  s.again = false;

  if (player.jam > 0) {
    if (isDouble) {
      leaveJam(g, 'doubles');
      return moveForward(g, steps, 'dice');
    }
    if (--player.jam > 0) {
      g.events.push({ type: 'jamRollFailed', seat: s.turn, left: player.jam });
      s.step = { type: 'end' };
      return;
    }
    s.debts = [{ seat: s.turn, to: null, amount: RULES.jamFee, reason: 'jam' }];
    s.owedMove = steps;
    return advance(g);
  }

  if (isDouble && ++s.doubles === RULES.doublesToJam) return sendToJam(g);
  s.again = isDouble;
  moveForward(g, steps, 'dice');
}

// ---------------------------------------------------------------- Moving and landing

function moveForward(g: Game, steps: number, by: 'dice' | 'card' | 'flight'): void {
  const { s } = g;
  const player = s.players[s.turn]!;
  const route = routeOf(s);
  const from = player.position;
  player.position = tileAhead(route, from, steps);
  if (by === 'dice') g.dice = steps;
  g.events.push({ type: 'tokenMoved', seat: s.turn, from, to: player.position, steps, by });
  if (route.indexOf(from) + steps >= route.length) {
    const { salary, buildAfterLap } = rulesOf(s.mode);
    player.cash += salary;
    if (buildAfterLap) player.lapped = true;
    g.events.push({ type: 'salaryPaid', seat: s.turn, amount: salary });
    repay(g, s.turn, salary * RULES.loanHold);
  }
  land(g);
}

function moveBack(g: Game, steps: number): void {
  const player = g.s.players[g.s.turn]!;
  const from = player.position;
  player.position = tileAhead(routeOf(g.s), from, -steps);
  g.events.push({ type: 'tokenMoved', seat: g.s.turn, from, to: player.position, steps: -steps, by: 'card' });
  land(g);
}

function sendToJam(g: Game): void {
  const player = g.s.players[g.s.turn]!;
  g.events.push({ type: 'tokenMoved', seat: g.s.turn, from: player.position, to: JAM, steps: 0, by: 'jam' });
  player.position = JAM;
  getStuck(g);
  advance(g);
}

function getStuck({ s, events }: Game): void {
  s.players[s.turn]!.jam = rulesOf(s.mode).jamTurns;
  s.again = false;
  events.push({ type: 'jammed', seat: s.turn });
}

function leaveJam(g: Game, how: 'fee' | 'pass' | 'doubles'): void {
  g.s.players[g.s.turn]!.jam = 0;
  g.events.push({ type: 'jamLeft', seat: g.s.turn, how });
}

/** Resolves the tile under the current player. Ends in a step that waits for a decision, or in `advance`. */
function land(g: Game): void {
  const { s } = g;
  const seat = s.turn;
  const player = s.players[seat]!;
  const tile = TILES[player.position]!;
  const rules = rulesOf(s.mode);
  switch (tile.type) {
    case 'city':
    case 'transport':
    case 'utility': {
      const { owner } = s.tiles[tile.index]!;
      if (owner === null) {
        s.step = { type: 'buy', tile: tile.index };
        return;
      }
      const rent = owner === seat ? 0 : rentFor(s, tile.index, g.dice);
      if (rent > 0) s.debts = [{ seat, to: owner, amount: rent, reason: 'rent', ...(tile.type === 'utility' && { dice: g.dice }) }];
      break;
    }
    case 'tax':
      if (tile.share) {
        s.step = { type: 'tax', tile: tile.index };
        return;
      }
      s.debts = [{ seat, to: null, amount: tile.amount, reason: 'tax' }];
      break;
    case 'card':
      return draw(g, tile.deck);
    case 'corner':
      if (tile.kind === 'jam') {
        if (rules.jamByLanding) getStuck(g);
      } else if (tile.kind === 'market' && s.pot > 0) {
        g.events.push({ type: 'potCollected', seat, amount: s.pot });
        player.cash += s.pot;
        s.pot = 0;
      } else if (tile.kind === 'airport' && !rules.flights) {
        g.events.push({ type: 'flightCancelled', seat });
        return sendToJam(g);
      } else if (tile.kind === 'airport' && player.cash >= RULES.flightCost) {
        s.step = { type: 'airport' };
        return;
      }
  }
  advance(g);
}

function draw(g: Game, deck: DeckId): void {
  const { s } = g;
  const seat = s.turn;
  const player = s.players[seat]!;
  const id = s.decks[deck].shift()!;
  const { effect } = CARDS[id]!;
  if (effect.type === 'jamPass') player.passes.push(id);
  else s.decks[deck].push(id);
  g.events.push({ type: 'cardDrawn', seat, card: id });

  switch (effect.type) {
    case 'cash':
      if (effect.amount > 0) {
        player.cash += effect.amount;
        g.events.push({ type: 'received', seat, amount: effect.amount });
      } else {
        s.debts = [{ seat, to: null, amount: -effect.amount, reason: 'card' }];
      }
      break;
    case 'cashEach': {
      const amount = Math.abs(effect.amount);
      const others = solventSeats(s).filter((other) => other !== seat);
      s.debts = others.map((other) => {
        const [from, to] = effect.amount > 0 ? [other, seat] : [seat, other];
        return { seat: from, to, amount, reason: 'card' };
      });
      break;
    }
    case 'perBuilding': {
      const levels = s.tiles.reduce((sum, { owner, level }) => sum + (owner === seat ? level : 0), 0);
      if (levels > 0) s.debts = [{ seat, to: null, amount: levels * effect.amount, reason: 'card' }];
      break;
    }
    case 'moveTo':
      return moveForward(g, stepsTo(routeOf(s), player.position, tileIndex(effect.tile)), 'card');
    case 'moveBy':
      return effect.steps > 0 ? moveForward(g, effect.steps, 'card') : moveBack(g, -effect.steps);
    case 'nearest': {
      const route = routeOf(s);
      let steps = 1;
      while (TILES[tileAhead(route, player.position, steps)]!.type !== effect.tileType) steps++;
      return moveForward(g, steps, 'card');
    }
    case 'jam':
      return sendToJam(g);
    case 'freeBuild':
      if (freeBuilds(s, seat).length > 0) {
        s.step = { type: 'freeBuild' };
        return;
      }
  }
  advance(g);
}

function returnPass(s: MatchState, id: string): void {
  s.decks[DECKS.kabar.includes(id) ? 'kabar' : 'rezeki'].push(id);
}

// ---------------------------------------------------------------- Money

/** What the bank takes in lies in the pot of Pasar Malam, where the mode has one. */
function toBank(s: MatchState, amount: number): void {
  if (rulesOf(s.mode).pot) s.pot += amount;
}

/** Moves cash that is known to be there. */
function pay(g: Game, debt: Debt): void {
  const { seat, to, amount } = debt;
  g.s.players[seat]!.cash -= amount;
  if (to === null) toBank(g.s, amount);
  else g.s.players[to]!.cash += amount;
  g.events.push({ type: 'paid', ...debt });
}

function build(g: Game, seat: Seat, tile: number, amount: number): void {
  const level = ++g.s.tiles[tile]!.level;
  g.s.players[seat]!.cash -= amount;
  g.events.push({ type: 'built', seat, tile, level, amount });
}

function sellDown(g: Game, seat: Seat, index: number, level: number): void {
  const state = g.s.tiles[index]!;
  const amount = (state.level - level) * buildingSale((TILES[index] as CityTile).build);
  state.level = level;
  g.s.players[seat]!.cash += amount;
  g.events.push({ type: 'sold', seat, tile: index, level, amount });
}

function raise(g: Game, seat: Seat, how: 'sell' | 'mortgage', index: number): void {
  const tile = TILES[index] as Extract<Tile, { price: number }>;
  const state = g.s.tiles[index]!;
  const player = g.s.players[seat]!;
  if (how === 'sell' && tile.type === 'city') {
    for (const after of afterSale(g.s, index)) if (after.level < g.s.tiles[after.tile]!.level) sellDown(g, seat, after.tile, after.level);
  } else {
    const amount = mortgageValue(tile.price);
    player.cash += amount;
    state.mortgaged = true;
    g.events.push({ type: 'mortgaged', seat, tile: index, amount });
  }
}

/** Borrows what is missing for the debt. */
function borrow(g: Game, seat: Seat): void {
  const amount = loanFor(g.s, seat);
  const loan = toRepay(amount);
  const player = g.s.players[seat]!;
  player.cash += amount;
  player.loan = loan;
  g.events.push({ type: 'received', seat, amount, loan });
}

/** Pays this much of the loan back to the bank, or less when less is owed or there. Without a loan nothing happens. */
function repay(g: Game, seat: Seat, most: number): void {
  const player = g.s.players[seat]!;
  const { loan = 0, cash } = player;
  const amount = Math.min(most, loan, cash);
  if (amount === 0) return;
  player.cash -= amount;
  player.loan = loan - amount;
  if (player.loan === 0) delete player.loan;
  g.events.push({ type: 'paid', seat, to: null, amount, reason: 'interest', loan: loan - amount });
}

/** Sells buildings, then mortgages, cheapest first, until the debt can be paid or nothing is left. Only then it borrows, if that is enough. */
function settle(g: Game, seat: Seat): void {
  const { s } = g;
  while (s.players[seat]!.cash < s.debts[0]!.amount) {
    const sale = cheapest(s, seat, 'sell') ?? cheapest(s, seat, 'mortgage');
    if (sale === undefined) {
      if (loanFor(s, seat) > 0) borrow(g, seat);
      break;
    }
    raise(g, seat, sale.type, sale.tile);
  }
  advance(g);
}

function cheapest(s: MatchState, seat: Seat, type: 'sell' | 'mortgage') {
  const cost = (index: number) => (TILES[index] as Extract<Tile, { price: number }>).price; // building costs follow the same order
  return legalActions(s, seat)
    .flatMap((option) => (option.type === type ? [{ type, tile: option.tile }] : []))
    .sort((a, b) => cost(a.tile) - cost(b.tile))[0];
}

function bankrupt(g: Game, seat: Seat, to: Seat | null, gaveUp = false): void {
  const { s } = g;
  const player = s.players[seat]!;
  const full = rulesOf(s.mode).fullBankruptcy;
  const tiles = s.tiles.flatMap(({ owner }, index) => (owner === seat ? [index] : []));
  if (full) for (const index of tiles) if (s.tiles[index]!.level > 0) sellDown(g, seat, index, 0);
  repay(g, seat, Infinity);
  delete player.loan;
  const fee = to === null ? 0 : transferFee(s, tiles);
  g.events.push({ type: 'bankrupt', seat, to, cash: player.cash, tiles, ...(gaveUp && { gaveUp }) });
  if (to === null) toBank(s, player.cash);
  else s.players[to]!.cash += player.cash;
  for (const index of tiles) {
    s.tiles[index] = { owner: to, level: 0, mortgaged: to !== null && s.tiles[index]!.mortgaged };
  }
  markPaid(s, tiles);
  if (full && to !== null) s.players[to]!.passes.push(...player.passes);
  else player.passes.forEach((id) => returnPass(s, id));
  const out = s.players.filter((other) => other.out !== null).length + 1;
  Object.assign(player, { cash: 0, jam: 0, passes: [], flight: false, out, ...(gaveUp && { gaveUp }) } satisfies Partial<Player>);
  s.debts = s.debts.filter((debt) => debt.seat !== seat && debt.to !== seat);
  if (fee > 0) s.debts = [{ seat: to!, to: null, amount: fee, reason: 'interest' }, ...s.debts];
  if (full && to === null && tiles.length > 0) s.sale = [...(s.sale ?? []), ...tiles];
}

/** Whoever gets a mortgaged tile pays for it once, and may then redeem it without paying again for a while. */
function markPaid(s: MatchState, tiles: number[]): void {
  if (rulesOf(s.mode).mortgageFee) for (const index of tiles) if (s.tiles[index]!.mortgaged) s.tiles[index]!.feePaid = true;
}

// ---------------------------------------------------------------- Auctions and trades

function startAuction(g: Game, tile: number): void {
  const seats = solventSeats(g.s).filter((seat) => g.s.players[seat]!.cash >= RULES.auctionStart);
  g.events.push({ type: 'auctionStarted', tile, seats });
  auction(g, tile, 0, null, seats);
}

/** Keeps the auction open, or closes it when only the highest bidder (or nobody) is left. */
function auction(g: Game, tile: number, bid: number, bidder: Seat | null, seats: Seat[]): void {
  const { s } = g;
  const active = seats.filter((seat) => seat === bidder || s.players[seat]!.cash >= nextBid(bidder, bid));
  if (active.some((seat) => seat !== bidder)) {
    s.step = { type: 'auction', tile, bid, bidder, active };
    return;
  }
  if (bidder !== null) {
    s.players[bidder]!.cash -= bid;
    s.tiles[tile]!.owner = bidder;
  }
  g.events.push({ type: 'auctionEnded', seat: bidder, tile, amount: bid });
  advance(g);
}

function closeTrade(g: Game, type: 'tradeAccepted' | 'tradeRejected' | 'tradeCancelled'): void {
  const { s } = g;
  const { trade, back } = s.step as Extract<Step, { type: 'trade' }>;
  s.step = { type: back };
  g.events.push({ type, trade });
  if (type === 'tradeAccepted') {
    const [from, to] = [s.players[trade.from]!, s.players[trade.to]!];
    from.cash += trade.get.cash - trade.give.cash;
    to.cash += trade.give.cash - trade.get.cash;
    for (const tile of trade.give.tiles) s.tiles[tile]!.owner = trade.to;
    for (const tile of trade.get.tiles) s.tiles[tile]!.owner = trade.from;
    const [given, gotten] = [from.passes.splice(0, trade.give.passes), to.passes.splice(0, trade.get.passes)];
    from.passes.push(...gotten);
    to.passes.push(...given);
    for (const [seat, tiles] of [[trade.from, trade.get.tiles], [trade.to, trade.give.tiles]] as const) {
      const fee = transferFee(s, tiles);
      if (fee > 0) pay(g, { seat, to: null, amount: fee, reason: 'interest' });
      markPaid(s, tiles);
    }
  }
}
