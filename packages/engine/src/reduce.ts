import { CARDS, DECKS, JAM, MODES, RULES, rulesOf, TILES, tileIndex } from './board.ts';
import {
  buildingSale,
  freeBuilds,
  isLegal,
  legalActions,
  mortgageValue,
  nextBid,
  redeemCost,
  rentFor,
  solventSeats,
  standings,
} from './rules.ts';
import type { Action, DeckId, GameEvent, MatchState, ModeId, PayReason, Player, Result, Rolls, Seat, Step, Tile, Trade } from './types.ts';

const SIZE = TILES.length;
type AuctionStep = Extract<Step, { type: 'auction' }>;

/** A private copy of the state being changed, and what happened so far. */
interface Game {
  s: MatchState;
  events: GameEvent[];
}

export function createMatch({ mode, players }: { mode: ModeId; players: string[] }, rolls: Rolls): MatchState {
  const cap = MODES[mode].rounds[players.length];
  if (cap === undefined) throw new Error(`A match needs 2 to 4 players, not ${players.length}`);
  const rules = rulesOf(mode);
  const deeds = shuffled(
    TILES.filter((tile) => tile.type === 'city' && tile.price <= rules.startDeedMaxPrice).map((tile) => tile.index),
    rolls,
  ).slice(0, players.length * rules.startDeeds);
  const usable = (id: string) => rules.flights || !leadsToAirport(id);
  return {
    mode,
    round: 1,
    cap,
    turn: 0,
    revision: 0,
    pot: 0,
    doubles: 0,
    again: false,
    offers: 0,
    step: { type: 'roll' },
    debts: [],
    owedMove: 0,
    players: shuffled(players, rolls).map((id, seat) => ({
      id,
      cash: rules.startCash + rules.seatBonus * seat,
      position: 0,
      jam: 0,
      passes: [],
      flight: false,
      out: null,
    })),
    tiles: TILES.map(({ index }) => ({
      owner: deeds.includes(index) ? deeds.indexOf(index) % players.length : null,
      level: 0,
      mortgaged: false,
    })),
    decks: { kabar: shuffled(DECKS.kabar.filter(usable), rolls), rezeki: shuffled(DECKS.rezeki.filter(usable), rolls) },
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
      pay(g, seat, null, RULES.jamFee, 'jam');
      return leaveJam(g, 'fee');
    case 'usePass':
      returnPass(s, player.passes.shift()!);
      return leaveJam(g, 'pass');
    case 'fly':
      player.flight = false;
      s.again = false;
      return moveForward(g, (action.tile - player.position + SIZE) % SIZE, 'flight');
    case 'endTurn':
      return nextTurn(g);

    case 'buy': {
      const tile = TILES[player.position]! as Extract<Tile, { price: number }>;
      player.cash -= tile.price;
      s.tiles[tile.index]!.owner = seat;
      g.events.push({ type: 'bought', seat, tile: tile.index, amount: tile.price });
      return advance(g);
    }
    case 'decline': {
      const active = solventSeats(s).filter((other) => s.players[other]!.cash >= RULES.auctionStart);
      g.events.push({ type: 'auctionStarted', tile: player.position, seats: active });
      return auction(g, player.position, 0, null, active);
    }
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
      pay(g, seat, null, RULES.flightCost, 'flight');
      player.flight = true;
      s.again = false;
      g.events.push({ type: 'flightBooked', seat });
      return advance(g);
    case 'skipFlight':
      return advance(g);
    case 'freeBuild':
      build(g, seat, action.tile, 0);
      return advance(g);

    case 'build':
      return build(g, seat, action.tile, (TILES[action.tile] as Extract<Tile, { build: number }>).build);
    case 'sell':
    case 'mortgage':
      raise(g, seat, action.type, action.tile);
      if (s.step.type === 'debt') advance(g);
      return;
    case 'redeem': {
      const amount = redeemCost((TILES[action.tile] as Extract<Tile, { price: number }>).price);
      player.cash -= amount;
      s.tiles[action.tile]!.mortgaged = false;
      g.events.push({ type: 'redeemed', seat, tile: action.tile, amount });
      return;
    }
    case 'settleDebt':
      return settle(g, seat);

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
      pay(g, debt.seat, debt.to, debt.amount, debt.reason);
    } else {
      s.step = { type: 'debt' };
      if (legalActions(s, debt.seat).length > 1) {
        if (!announced) g.events.push({ type: 'debtStarted', ...debt });
        return;
      }
      bankrupt(g, debt.seat, debt.to); // nothing left to sell
      if (solventSeats(s).length === 1) return finish(g, 'lastStanding');
    }
    announced = false;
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
  const next = seats.find((seat) => seat > s.turn);
  if (next === undefined && s.round === s.cap) return finish(g, 'roundCap');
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
  const from = player.position;
  player.position = (from + steps) % SIZE;
  g.events.push({ type: 'tokenMoved', seat: s.turn, from, to: player.position, steps, by });
  if (from + steps >= SIZE) {
    const { salary } = rulesOf(s.mode);
    player.cash += salary;
    g.events.push({ type: 'salaryPaid', seat: s.turn, amount: salary });
  }
  land(g);
}

function moveBack(g: Game, steps: number): void {
  const player = g.s.players[g.s.turn]!;
  const from = player.position;
  player.position = (from - steps + SIZE) % SIZE;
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
    case 'transport': {
      const { owner } = s.tiles[tile.index]!;
      if (owner === null) {
        s.step = { type: 'buy', tile: tile.index };
        return;
      }
      const rent = owner === seat ? 0 : rentFor(s, tile.index);
      if (rent > 0) s.debts = [{ seat, to: owner, amount: rent, reason: 'rent' }];
      break;
    }
    case 'tax':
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
      return moveForward(g, (tileIndex(effect.tile) - player.position + SIZE) % SIZE, 'card');
    case 'moveBy':
      return effect.steps > 0 ? moveForward(g, effect.steps, 'card') : moveBack(g, -effect.steps);
    case 'nearest': {
      let steps = 1;
      while (TILES[(player.position + steps) % SIZE]!.type !== effect.tileType) steps++;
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
function pay(g: Game, seat: Seat, to: Seat | null, amount: number, reason: PayReason): void {
  g.s.players[seat]!.cash -= amount;
  if (to === null) toBank(g.s, amount);
  else g.s.players[to]!.cash += amount;
  g.events.push({ type: 'paid', seat, to, amount, reason });
}

function build(g: Game, seat: Seat, tile: number, amount: number): void {
  const level = ++g.s.tiles[tile]!.level;
  g.s.players[seat]!.cash -= amount;
  g.events.push({ type: 'built', seat, tile, level, amount });
}

function raise(g: Game, seat: Seat, how: 'sell' | 'mortgage', index: number): void {
  const tile = TILES[index] as Extract<Tile, { price: number }>;
  const state = g.s.tiles[index]!;
  const player = g.s.players[seat]!;
  if (how === 'sell' && tile.type === 'city') {
    const amount = buildingSale(tile.build);
    player.cash += amount;
    g.events.push({ type: 'sold', seat, tile: index, level: --state.level, amount });
  } else {
    const amount = mortgageValue(tile.price);
    player.cash += amount;
    state.mortgaged = true;
    g.events.push({ type: 'mortgaged', seat, tile: index, amount });
  }
}

/** Sells buildings, then mortgages, cheapest first, until the debt can be paid or nothing is left. */
function settle(g: Game, seat: Seat): void {
  const { s } = g;
  while (s.players[seat]!.cash < s.debts[0]!.amount) {
    const sale = cheapest(s, seat, 'sell') ?? cheapest(s, seat, 'mortgage');
    if (sale === undefined) break;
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

function bankrupt(g: Game, seat: Seat, to: Seat | null): void {
  const { s } = g;
  const player = s.players[seat]!;
  const tiles = TILES.map(({ index }) => index).filter((index) => s.tiles[index]!.owner === seat);
  g.events.push({ type: 'bankrupt', seat, to, cash: player.cash, tiles });
  if (to === null) toBank(s, player.cash);
  else s.players[to]!.cash += player.cash;
  for (const index of tiles) {
    s.tiles[index] = { owner: to, level: 0, mortgaged: to !== null && s.tiles[index]!.mortgaged };
  }
  player.passes.forEach((id) => returnPass(s, id));
  const out = s.players.filter((other) => other.out !== null).length + 1;
  Object.assign(player, { cash: 0, jam: 0, passes: [], flight: false, out } satisfies Partial<Player>);
  s.debts = s.debts.filter((debt) => debt.seat !== seat);
}

// ---------------------------------------------------------------- Auctions and trades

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
  if (type === 'tradeAccepted') {
    const [from, to] = [s.players[trade.from]!, s.players[trade.to]!];
    from.cash += trade.get.cash - trade.give.cash;
    to.cash += trade.give.cash - trade.get.cash;
    for (const tile of trade.give.tiles) s.tiles[tile]!.owner = trade.to;
    for (const tile of trade.get.tiles) s.tiles[tile]!.owner = trade.from;
    const [given, gotten] = [from.passes.splice(0, trade.give.passes), to.passes.splice(0, trade.get.passes)];
    from.passes.push(...gotten);
    to.passes.push(...given);
  }
  s.step = { type: back };
  g.events.push({ type, trade });
}
