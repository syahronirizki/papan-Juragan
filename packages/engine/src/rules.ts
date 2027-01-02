import { HOTEL, REGION_TILES, RULES, rulesOf, TILES, TRANSPORTS, UTILITIES } from './board.ts';
import type { Action, CityTile, Goods, MatchState, ModeId, Move, Option, PublicState, Seat, Standing, TaxTile, Tile } from './types.ts';

const OFFERS_PER_TURN = 3;

export function publicView(state: MatchState): PublicState {
  const { decks: _secret, ...view } = state;
  return view;
}

export function solventSeats(state: PublicState): Seat[] {
  return state.players.flatMap((player, seat) => (player.out === null ? [seat] : []));
}

// ---------------------------------------------------------------- Money

export const mortgageValue = (price: number): number => Math.floor(price * RULES.mortgageRate);
/** Rounded to cents first: 100 * 0.55 is slightly more than 55 in floating point. */
export const redeemCost = (price: number): number => Math.ceil(Math.round(price * RULES.unmortgageRate * 100) / 100);
export const buildingSale = (build: number): number => Math.floor(build * RULES.sellBuildingRate);
const interest = (price: number): number => redeemCost(price) - mortgageValue(price);

/** What redeeming this tile costs its owner now. */
export function redeemPrice(state: PublicState, index: number): number {
  const { price } = TILES[index] as Extract<Tile, { price: number }>;
  return state.tiles[index]!.feePaid ? mortgageValue(price) : redeemCost(price);
}

/** What the bank asks from whoever gets these tiles, because of those that are mortgaged. */
export function transferFee(state: PublicState, tiles: readonly number[]): number {
  if (!rulesOf(state.mode).mortgageFee) return 0;
  return tiles.reduce((sum, index) => sum + (state.tiles[index]?.mortgaged ? interest((TILES[index] as Extract<Tile, { price: number }>).price) : 0), 0);
}

/** The most this player could pay after selling and mortgaging everything. */
export function bankruptcyOutlook(state: PublicState, seat: Seat): number {
  return state.tiles.reduce((sum, { owner, level, mortgaged }, index) => {
    const tile = TILES[index]!;
    if (owner !== seat || !('price' in tile)) return sum;
    return sum + (mortgaged ? 0 : mortgageValue(tile.price)) + (tile.type === 'city' ? level * buildingSale(tile.build) : 0);
  }, state.players[seat]!.cash);
}

/** What the bank lends this player now: exactly what is missing for the debt the match waits for, rounded up to ten. 0 when it lends nothing. */
export function loanFor(state: PublicState, seat: Seat): number {
  const { cash, loan } = state.players[seat]!;
  const debt = state.debts[0];
  if (state.step.type !== 'debt' || debt?.seat !== seat || loan) return 0;
  const missing = Math.ceil((debt.amount - cash) / 10) * 10;
  return missing <= rulesOf(state.mode).loanLimit ? missing : 0;
}
/** What has to be paid back after borrowing this much. */
export const toRepay = (amount: number): number => Math.round(amount * (1 + RULES.loanRate));

// ---------------------------------------------------------------- Houses and hotels

export const rentAt = (tile: CityTile, level: number): number => (level === HOTEL ? tile.hotel : tile.rent[level]!);

const inUse = (state: PublicState, count: (level: number) => number): number => state.tiles.reduce((sum, { level }) => sum + count(level), 0);

/** How many the bank still has. Without a limit in modes other than Klasik. */
export function housesLeft(state: PublicState): number {
  return (rulesOf(state.mode).houseStock || Infinity) - inUse(state, (level) => (level < HOTEL ? level : 0));
}
export function hotelsLeft(state: PublicState): number {
  return (rulesOf(state.mode).hotelStock || Infinity) - inUse(state, (level) => (level === HOTEL ? 1 : 0));
}

/**
 * What stands there after selling one level. Selling a hotel puts four houses in its place. When the bank has fewer,
 * the whole region goes down evenly to what there is, and the cheapest cities get the fewest.
 */
export function afterSale(state: PublicState, index: number): { tile: number; level: number }[] {
  const { level } = state.tiles[index]!;
  if (level < HOTEL || housesLeft(state) >= HOTEL - 1) return [{ tile: index, level: level - 1 }];
  const region = REGION_TILES[(TILES[index] as CityTile).region]!;
  // A match from before 1.0.9 may have more houses than there are.
  const houses = Math.max(0, housesLeft(state) + region.reduce((sum, tile) => sum + (state.tiles[tile]!.level < HOTEL ? state.tiles[tile]!.level : 0), 0));
  return region.map((tile, i) => ({ tile, level: Math.floor((houses + i) / region.length) }));
}

function ownsRegion(state: PublicState, seat: Seat, region: string): boolean {
  return REGION_TILES[region]!.every((index) => state.tiles[index]!.owner === seat);
}

/** What a roll shows most often. Only for estimates: a utility charges by the real one. */
const USUAL_ROLL = 7;

export function rentFor(state: PublicState, index: number, dice = USUAL_ROLL): number {
  const tile = TILES[index]!;
  const { owner, level, mortgaged } = state.tiles[index]!;
  if (owner === null || mortgaged) return 0;
  if (tile.type === 'transport') {
    return RULES.transportRent[TRANSPORTS.filter((other) => state.tiles[other]!.owner === owner).length - 1]!;
  }
  if (tile.type === 'utility') return dice * RULES.utilityRent[UTILITIES.filter((other) => state.tiles[other]!.owner === owner).length - 1]!;
  if (tile.type !== 'city') return 0;
  const rent = rentAt(tile, level);
  if (!ownsRegion(state, owner, tile.region)) return rent;
  return Math.floor(rent * (level > 0 ? rulesOf(state.mode).fullRegionBuiltBonus : RULES.fullRegionBareMultiplier));
}

export interface Worth {
  cash: number;
  /** Tiles at their price, or half of it while mortgaged. */
  land: number;
  /** Everything built, at what it cost. */
  buildings: number;
  /** Owed to the bank, and taken off. */
  loan: number;
}

export function worthOf(state: PublicState, seat: Seat): Worth {
  const { cash, loan = 0 } = state.players[seat]!;
  const worth = { cash, land: 0, buildings: 0, loan };
  state.tiles.forEach(({ owner, level, mortgaged }, index) => {
    const tile = TILES[index]!;
    if (owner !== seat || !('price' in tile)) return;
    worth.land += mortgaged ? mortgageValue(tile.price) : tile.price;
    if (tile.type === 'city') worth.buildings += tile.build * level;
  });
  return worth;
}

/** What this answer at the income tax costs. The share counts land at its printed price, also while it is mortgaged. */
export function taxFor(state: PublicState, seat: Seat, answer: 'taxFixed' | 'taxShare', tile = TILES[state.players[seat]!.position] as TaxTile): number {
  if (answer === 'taxFixed') return tile.amount;
  const { cash, buildings } = worthOf(state, seat);
  const land = state.tiles.reduce((sum, { owner }, index) => sum + (owner === seat ? (TILES[index] as Extract<Tile, { price: number }>).price : 0), 0);
  // Divided, because a tenth cannot be written exactly: 0.1 times 30 is slightly more than 3.
  return Math.floor((cash + land + buildings) / Math.round(1 / tile.share!));
}

export function netWorth(state: PublicState, seat: Seat): number {
  const { cash, land, buildings, loan } = worthOf(state, seat);
  return cash + land + buildings - loan;
}

/** Best first. Bankrupt players come last, the first to go at the very end. */
export function standings(state: PublicState): Standing[] {
  return state.players
    .map(({ cash, out }, seat) => ({ seat, cash, netWorth: netWorth(state, seat), out: out ?? Infinity }))
    .sort((a, b) => (a.out === b.out ? b.netWorth - a.netWorth || b.cash - a.cash || b.seat - a.seat : b.out - a.out))
    .map(({ seat, netWorth, cash }) => ({ seat, netWorth, cash }));
}

// ---------------------------------------------------------------- What is allowed

/** Levels of the cities this player owns in the region of this tile. */
function levelsInRegion(state: PublicState, seat: Seat, region: string): number[] {
  return REGION_TILES[region]!.flatMap((index) => (state.tiles[index]!.owner === seat ? [state.tiles[index]!.level] : []));
}

/** What stands in the way. `other`: it is not theirs, or nothing of the kind exists here. */
export type Obstacle =
  | 'other' | 'full' | 'region' | 'mortgaged' | 'regionMortgaged' | 'even' | 'houses' | 'hotels' | 'cash' | 'bare' | 'buildings' | 'regionBuildings';

/** Why this player cannot do this with a tile, or null when they can. This is what decides it, so it is always the real reason. */
export function whyNot(state: PublicState, seat: Seat, what: 'build' | 'sell' | 'mortgage' | 'redeem', index: number, cash = state.players[seat]!.cash): Obstacle | null {
  const tile = TILES[index]!;
  const { owner, level, mortgaged } = state.tiles[index]!;
  if (owner !== seat || !('price' in tile)) return 'other';
  if (what === 'redeem') return mortgaged ? (cash < redeemPrice(state, index) ? 'cash' : null) : 'other';
  if (what === 'mortgage') return mortgaged ? 'mortgaged' : isBare(state, index) ? null : level > 0 ? 'buildings' : 'regionBuildings';
  if (tile.type !== 'city') return 'other';
  const anywhere = state.players[seat]!.lapped === true;
  if (what === 'sell') return level === 0 ? 'bare' : !anywhere && level < Math.max(...levelsInRegion(state, seat, tile.region)) ? 'even' : null;

  const { maxLevel, regionAsOne } = rulesOf(state.mode);
  if (level >= maxLevel) return 'full';
  const levels = levelsInRegion(state, seat, tile.region);
  if (!anywhere && levels.length < needsToBuild(state.mode, tile.region)) return 'region';
  if (mortgaged) return 'mortgaged';
  if (regionAsOne && REGION_TILES[tile.region]!.some((other) => state.tiles[other]!.mortgaged)) return 'regionMortgaged';
  if (!anywhere && level !== Math.min(...levels)) return 'even';
  if (level === HOTEL - 1 && hotelsLeft(state) <= 0) return 'hotels';
  if (level < HOTEL - 1 && housesLeft(state) <= 0) return 'houses';
  return cash < tile.build ? 'cash' : null;
}

/** How many cities of this region allow building, for whoever may not build everywhere. */
export const needsToBuild = (mode: ModeId, region: string): number => Math.min(rulesOf(mode).buildNeedsInRegion, REGION_TILES[region]!.length);

/** Whether this tile can be mortgaged or traded as far as buildings go. Klasik looks at the whole region. */
function isBare(state: PublicState, index: number): boolean {
  const tile = TILES[index]!;
  if (tile.type !== 'city' || !rulesOf(state.mode).regionAsOne) return state.tiles[index]!.level === 0;
  return REGION_TILES[tile.region]!.every((other) => state.tiles[other]!.level === 0);
}

type TileMove = 'fly' | 'build' | 'sell' | 'mortgage' | 'redeem' | 'freeBuild';
const forTiles = (state: PublicState, type: TileMove, allowed: (index: number) => boolean): Option[] =>
  tilesWhere(state, allowed).map((tile) => ({ type, tile }));

/** A plain loop: this runs several times for every action of every match. */
function tilesWhere({ tiles }: PublicState, test: (index: number) => boolean): number[] {
  const found: number[] = [];
  for (let index = 0; index < tiles.length; index++) if (test(index)) found.push(index);
  return found;
}

/** Ways to raise cash: selling buildings and mortgaging. */
function sales(state: PublicState, seat: Seat): Option[] {
  return [
    ...forTiles(state, 'sell', (index) => whyNot(state, seat, 'sell', index) === null),
    ...forTiles(state, 'mortgage', (index) => whyNot(state, seat, 'mortgage', index) === null),
  ];
}

/** Everything this player could put into a trade. Cities with buildings stay out. */
function tradable(state: PublicState, seat: Seat): Goods {
  const { cash, passes } = state.players[seat]!;
  return { cash, tiles: tilesWhere(state, (index) => state.tiles[index]!.owner === seat && isBare(state, index)), passes: passes.length };
}

/** What a player may do besides rolling or ending the turn. */
function management(state: PublicState, seat: Seat): Option[] {
  const { cash, loan } = state.players[seat]!;
  const options: Option[] = [
    ...forTiles(state, 'build', (index) => whyNot(state, seat, 'build', index) === null),
    ...sales(state, seat),
    ...forTiles(state, 'redeem', (index) => whyNot(state, seat, 'redeem', index) === null),
    ...(loan && cash >= loan ? [{ type: 'repay' } as const] : []),
  ];
  if (state.offers < OFFERS_PER_TURN) {
    const partners = solventSeats(state).flatMap((other) => (other === seat ? [] : [{ seat: other, ...tradable(state, other) }]));
    options.push({ type: 'offerTrade', have: tradable(state, seat), partners });
  }
  return options;
}

export const nextBid = (bidder: Seat | null, bid: number): number => (bidder === null ? RULES.auctionStart : bid + RULES.auctionStep);

/** The only place that decides what a player may do. The server, the interface and the bots all ask here. */
export function legalActions(state: PublicState, seat: Seat): Option[] {
  const player = state.players[seat];
  if (!player || !waitingFor(state).includes(seat)) {
    return state.step.type === 'trade' && seat === state.turn ? [{ type: 'cancelTrade' }] : [];
  }
  const { step } = state;
  switch (step.type) {
    case 'roll':
      return [
        { type: 'roll' },
        ...(player.jam > 0 && player.cash >= RULES.jamFee ? [{ type: 'payJam' } as const] : []),
        ...(player.jam > 0 && player.passes.length > 0 ? [{ type: 'usePass' } as const] : []),
        ...(player.flight ? forTiles(state, 'fly', (index) => index !== player.position) : []),
        ...management(state, seat),
      ];
    case 'buy': {
      const tile = TILES[step.tile]!;
      const affordable = 'price' in tile && player.cash >= tile.price;
      return [...(affordable ? [{ type: 'buy' } as const] : []), { type: 'decline' }, ...sales(state, seat)];
    }
    case 'auction':
      return [{ type: 'bid', min: nextBid(step.bidder, step.bid), max: player.cash }, { type: 'pass' }];
    case 'airport':
      return [{ type: 'bookFlight' }, { type: 'skipFlight' }];
    case 'freeBuild':
      return freeBuilds(state, seat);
    case 'tax':
      return [{ type: 'taxFixed' }, { type: 'taxShare' }];
    case 'trade':
      return [{ type: 'acceptTrade' }, { type: 'rejectTrade' }];
    case 'debt':
      return [...sales(state, seat), ...(loanFor(state, seat) > 0 ? [{ type: 'borrow' } as const] : []), { type: 'settleDebt' }];
    case 'end':
      return [{ type: 'endTurn' }, ...management(state, seat)];
    case 'over':
      return [];
  }
}

export const freeBuilds = (state: PublicState, seat: Seat): Option[] =>
  forTiles(state, 'freeBuild', (index) => whyNot(state, seat, 'build', index, Infinity) === null);

/** Players the match cannot continue without. */
export function waitingFor(state: PublicState): Seat[] {
  const { step } = state;
  if (step.type === 'over') return [];
  if (step.type === 'auction') return step.active.filter((seat) => seat !== step.bidder);
  if (step.type === 'trade') return [step.trade.to];
  if (step.type === 'debt') return [state.debts[0]!.seat];
  return [state.turn];
}

const SAFE = new Set<Option['type']>(['roll', 'decline', 'pass', 'skipFlight', 'freeBuild', 'rejectTrade', 'settleDebt', 'endTurn', 'taxShare']);

/** What the server does for a player whose time ran out: roll, decline or end the turn, whichever applies. */
export function defaultMove(state: PublicState, seat: Seat): Move | null {
  if (!waitingFor(state).includes(seat)) return null;
  // Last, because a free building is the only one with several options, and those run from cheap to expensive.
  return legalActions(state, seat).findLast((option) => SAFE.has(option.type)) as Move;
}

/** Whenever the match waits for this player alone. In an auction they can pass, and an offer is answered first. */
export const mayGiveUp = (state: PublicState, seat: Seat): boolean =>
  state.step.type !== 'auction' && state.step.type !== 'trade' && waitingFor(state).includes(seat);

export function isLegal(state: PublicState, { seat, ...move }: Action): boolean {
  if (move.type === 'giveUp') return mayGiveUp(state, seat);
  return legalActions(state, seat).some((option) => allows(state, option, move));
}

function allows(state: PublicState, option: Option, move: Move): boolean {
  if (option.type === 'bid') return move.type === 'bid' && within(move.amount, option.min, option.max);
  if (option.type === 'offerTrade') {
    if (move.type !== 'offerTrade') return false;
    const partner = option.partners.find(({ seat }) => seat === move.to);
    const swapsCash = move.give.cash > 0 && move.get.cash > 0;
    if (partner === undefined || swapsCash || !canGive(option.have, move.give) || !canGive(partner, move.get)) return false;
    const paid = move.give.cash - move.get.cash;
    return option.have.cash - paid >= transferFee(state, move.get.tiles) && partner.cash + paid >= transferFee(state, move.give.tiles);
  }
  return option.type === move.type && (!('tile' in option) || ('tile' in move && option.tile === move.tile));
}

const within = (value: number, min: number, max: number): boolean => Number.isInteger(value) && value >= min && value <= max;

function canGive(have: Goods, { cash, tiles, passes }: Goods): boolean {
  return (
    within(cash, 0, have.cash) &&
    within(passes, 0, have.passes) &&
    new Set(tiles).size === tiles.length &&
    tiles.every((index) => have.tiles.includes(index)) &&
    cash + passes + tiles.length > 0
  );
}
