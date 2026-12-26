/** Index of a player in turn order, from 0. */
export type Seat = number;
export type ModeId = 'cepat' | 'normal' | 'tuntas' | 'klasik';
export type DeckId = 'kabar' | 'rezeki';

/** Returns a uniform integer in [0, limit). The engine never makes its own randomness. */
export type Rolls = (limit: number) => number;

interface TileBase {
  index: number;
  id: string;
  name: string;
}
export interface CityTile extends TileBase {
  type: 'city';
  region: string;
  price: number;
  build: number;
  /** Index 0 is bare land, 1 to 4 are building levels. */
  rent: number[];
}
export interface TransportTile extends TileBase {
  type: 'transport';
  price: number;
}
export interface TaxTile extends TileBase {
  type: 'tax';
  amount: number;
}
export interface CardTile extends TileBase {
  type: 'card';
  deck: DeckId;
}
export interface CornerTile extends TileBase {
  type: 'corner';
  kind: 'payday' | 'jam' | 'market' | 'airport';
}
export type Tile = CityTile | TransportTile | TaxTile | CardTile | CornerTile;

export type CardEffect =
  | { type: 'cash'; amount: number }
  | { type: 'cashEach'; amount: number }
  | { type: 'perBuilding'; amount: number }
  | { type: 'moveTo'; tile: string }
  | { type: 'moveBy'; steps: number }
  | { type: 'nearest'; tileType: Tile['type'] }
  | { type: 'jam' }
  | { type: 'jamPass' }
  | { type: 'freeBuild' };
export interface Card {
  id: string;
  text: { id: string; en: string };
  effect: CardEffect;
}

export interface Player {
  /** Chosen by the caller. Says who sits in this seat. */
  id: string;
  cash: number;
  position: number;
  /** Failed rolls left before the fee is forced. 0 means not stuck in Macet. */
  jam: number;
  /** Jalan Tikus cards held, by card ID. They return to their deck when used. */
  passes: string[];
  /** Booked at Bandara, to be used instead of the next roll. */
  flight: boolean;
  /** Order of going bankrupt, from 1. null while solvent. */
  out: number | null;
}

export interface TileState {
  owner: Seat | null;
  level: number;
  mortgaged: boolean;
}

export interface Goods {
  cash: number;
  tiles: number[];
  passes: number;
}
export interface Trade {
  from: Seat;
  to: Seat;
  give: Goods;
  get: Goods;
}

export type PayReason = 'rent' | 'tax' | 'card' | 'jam' | 'flight';
export interface Debt {
  seat: Seat;
  /** null pays into the pot. */
  to: Seat | null;
  amount: number;
  reason: PayReason;
}

export interface Standing {
  seat: Seat;
  netWorth: number;
  cash: number;
}

/** What the match is waiting for. */
export type Step =
  | { type: 'roll' }
  | { type: 'buy'; tile: number }
  | { type: 'auction'; tile: number; bid: number; bidder: Seat | null; active: Seat[] }
  | { type: 'airport' }
  | { type: 'freeBuild' }
  | { type: 'trade'; trade: Trade; back: 'roll' | 'end' }
  | { type: 'debt' }
  | { type: 'end' }
  | { type: 'over'; reason: 'lastStanding' | 'roundCap'; ranking: Standing[] };

/** Everything players may see. */
export interface PublicState {
  mode: ModeId;
  round: number;
  cap: number;
  turn: Seat;
  revision: number;
  pot: number;
  /** Doubles rolled in a row this turn. */
  doubles: number;
  /** The last roll was a double that grants another roll. */
  again: boolean;
  /** Trades offered this turn. */
  offers: number;
  step: Step;
  /** Paid in order. The first one is what a `debt` step waits for. */
  debts: Debt[];
  /** Steps still to move once the debts are paid: the forced fee in Macet comes before the move. */
  owedMove: number;
  players: Player[];
  tiles: TileState[];
}
export interface MatchState extends PublicState {
  /** Card IDs, next card first. Secret. */
  decks: Record<DeckId, string[]>;
}

type SimpleMove =
  | { type: 'roll' | 'payJam' | 'usePass' | 'endTurn' }
  | { type: 'fly' | 'build' | 'sell' | 'mortgage' | 'redeem' | 'freeBuild'; tile: number }
  | { type: 'buy' | 'decline' | 'pass' | 'bookFlight' | 'skipFlight' }
  | { type: 'acceptTrade' | 'rejectTrade' | 'cancelTrade' | 'settleDebt' };
/** What a player can ask for. */
export type Move = SimpleMove | { type: 'bid'; amount: number } | { type: 'offerTrade'; to: Seat; give: Goods; get: Goods };
export type Action = Move & { seat: Seat };

/** What a player may ask for now. Bids and trades are described by their limits instead of listed one by one. */
export type Option =
  | SimpleMove
  | { type: 'bid'; min: number; max: number }
  | { type: 'offerTrade'; have: Goods; partners: Array<Goods & { seat: Seat }> };

export type GameEvent =
  | { type: 'turnStarted'; seat: Seat; round: number }
  | { type: 'diceRolled'; seat: Seat; dice: [number, number] }
  /** `steps` is negative when moving back and 0 when sent straight to Macet. */
  | { type: 'tokenMoved'; seat: Seat; from: number; to: number; steps: number; by: 'dice' | 'card' | 'flight' | 'jam' }
  | { type: 'salaryPaid'; seat: Seat; amount: number }
  | { type: 'bought'; seat: Seat; tile: number; amount: number }
  | { type: 'auctionStarted'; tile: number; seats: Seat[] }
  | { type: 'bidPlaced'; seat: Seat; tile: number; amount: number }
  | { type: 'bidPassed'; seat: Seat; tile: number }
  | { type: 'auctionEnded'; seat: Seat | null; tile: number; amount: number }
  | { type: 'cardDrawn'; seat: Seat; card: string }
  /** Card money from the bank. */
  | { type: 'received'; seat: Seat; amount: number }
  /** To another player, or into the pot when `to` is null. */
  | { type: 'paid'; seat: Seat; to: Seat | null; amount: number; reason: PayReason }
  | { type: 'potCollected'; seat: Seat; amount: number }
  | { type: 'jammed'; seat: Seat }
  | { type: 'jamRollFailed'; seat: Seat; left: number }
  | { type: 'jamLeft'; seat: Seat; how: 'fee' | 'pass' | 'doubles' }
  | { type: 'flightBooked'; seat: Seat }
  /** Bandara in a mode without flights: the way leads straight to Macet. */
  | { type: 'flightCancelled'; seat: Seat }
  | { type: 'built' | 'sold'; seat: Seat; tile: number; level: number; amount: number }
  | { type: 'mortgaged' | 'redeemed'; seat: Seat; tile: number; amount: number }
  | { type: 'tradeOffered' | 'tradeAccepted' | 'tradeRejected' | 'tradeCancelled'; trade: Trade }
  | { type: 'debtStarted'; seat: Seat; to: Seat | null; amount: number; reason: PayReason }
  | { type: 'bankrupt'; seat: Seat; to: Seat | null; cash: number; tiles: number[] }
  | { type: 'matchEnded'; reason: 'lastStanding' | 'roundCap'; ranking: Standing[] };

export type Result =
  | { ok: true; state: MatchState; events: GameEvent[] }
  | { ok: false; error: { code: 'illegal'; seat: Seat; move: string; step: Step['type'] } };
