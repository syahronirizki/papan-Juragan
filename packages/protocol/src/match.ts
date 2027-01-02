// Schemas for the engine's own types. `satisfies` keeps them in step: a field that is missing or
// has another type here is a compile error.
import type { GameEvent, Goods, Highlights, Move, PublicState, Standing, Trade } from '@juragan/engine';
import { z } from './zod.ts';

const whole = z.int();
const amount = z.int().min(0).max(1_000_000);
const seat = z.int().min(0).max(3);
const tile = z.int().min(0).max(63);

// ---------------------------------------------------------------- From the player. Strict: an extra field is refused.

const offered = z.strictObject({
  cash: amount,
  tiles: z.array(tile).max(64),
  passes: z.int().min(0).max(24),
}) satisfies z.ZodType<Goods>;

export const moveSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal([
      'roll', 'payJam', 'usePass', 'endTurn', 'buy', 'decline', 'pass', 'bookFlight', 'skipFlight',
      'acceptTrade', 'rejectTrade', 'cancelTrade', 'settleDebt', 'borrow', 'repay', 'taxFixed', 'taxShare', 'giveUp',
    ]),
  }),
  z.strictObject({ type: z.literal(['fly', 'build', 'sell', 'mortgage', 'redeem', 'freeBuild']), tile }),
  z.strictObject({ type: z.literal('bid'), amount }),
  z.strictObject({ type: z.literal('offerTrade'), to: seat, give: offered, get: offered }),
]) satisfies z.ZodType<Move>;

// ---------------------------------------------------------------- From the server

const goods = z.object({ cash: whole, tiles: z.array(tile), passes: whole }) satisfies z.ZodType<Goods>;
const trade = z.object({ from: seat, to: seat, give: goods, get: goods }) satisfies z.ZodType<Trade>;
const reason = z.enum(['rent', 'tax', 'card', 'jam', 'flight', 'interest']);
const dice = z.tuple([z.int().min(1).max(6), z.int().min(1).max(6)]);
const debt = { seat, to: seat.nullable(), amount: whole, reason, dice: whole.optional() };
const ending = {
  reason: z.enum(['lastStanding', 'roundCap']),
  ranking: z.array(z.object({ seat, netWorth: whole, cash: whole }) satisfies z.ZodType<Standing>),
};

export const modeSchema = z.enum(['cepat', 'normal', 'tuntas', 'klasik']);

export const matchSchema = z.object({
  mode: modeSchema,
  round: whole,
  /**
   * null in a mode without a last round. A page from before 1.0.9 does not know that, and asks to be loaded again.
   * On the board of 40 tiles the server leaves it out altogether, and a page from before 1.0.10 does the same.
   */
  cap: whole.nullable().default(null),
  turn: seat,
  revision: whole,
  pot: whole,
  doubles: whole,
  again: z.boolean(),
  offers: whole,
  step: z.discriminatedUnion('type', [
    z.object({ type: z.literal('roll') }),
    z.object({ type: z.literal('buy'), tile }),
    z.object({ type: z.literal('auction'), tile, bid: whole, bidder: seat.nullable(), active: z.array(seat) }),
    z.object({ type: z.literal('airport') }),
    z.object({ type: z.literal('freeBuild') }),
    z.object({ type: z.literal('tax'), tile }),
    z.object({ type: z.literal('trade'), trade, back: z.enum(['roll', 'end']) }),
    z.object({ type: z.literal('debt') }),
    z.object({ type: z.literal('end') }),
    z.object({ type: z.literal('over'), ...ending }),
  ]),
  debts: z.array(z.object(debt)),
  owedMove: whole,
  players: z.array(
    z.object({
      id: z.string(),
      cash: whole,
      position: tile,
      jam: whole,
      passes: z.array(z.string()),
      flight: z.boolean(),
      out: whole.nullable(),
      gaveUp: z.literal(true).optional(),
      lapped: z.literal(true).optional(),
      loan: whole.optional(),
    }),
  ),
  tiles: z.array(z.object({ owner: seat.nullable(), level: whole, mortgaged: z.boolean(), feePaid: z.literal(true).optional() })),
  sale: z.array(tile).optional(),
  opening: z.array(z.array(z.object({ seat, dice }))).optional(),
}) satisfies z.ZodType<PublicState>;

export const highlightsSchema = z.object({
  rent: z.object({ from: seat, to: seat, tile, amount: whole }).nullable(),
  earner: z.object({ tile, amount: whole }).nullable(),
  busiest: z.object({ tile, visits: whole }).nullable(),
}) satisfies z.ZodType<Highlights>;

export const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('turnStarted'), seat, round: whole }),
  z.object({ type: z.literal('diceRolled'), seat, dice }),
  z.object({
    type: z.literal('tokenMoved'),
    seat,
    from: tile,
    to: tile,
    steps: whole,
    by: z.enum(['dice', 'card', 'flight', 'jam']),
  }),
  z.object({ type: z.literal('auctionStarted'), tile, seats: z.array(seat) }),
  z.object({ type: z.literal('auctionEnded'), seat: seat.nullable(), tile, amount: whole }),
  z.object({ type: z.literal(['bought', 'bidPlaced', 'mortgaged', 'redeemed']), seat, tile, amount: whole }),
  z.object({ type: z.literal('bidPassed'), seat, tile }),
  z.object({ type: z.literal(['salaryPaid', 'potCollected']), seat, amount: whole }),
  // A page from before 1.0.17 does not know `loan` here. It leaves it out, and then this is money from the bank and to the bank.
  z.object({ type: z.literal('received'), seat, amount: whole, loan: whole.optional() }),
  z.object({ type: z.literal('cardDrawn'), seat, card: z.string() }),
  z.object({ type: z.literal('paid'), ...debt, loan: whole.optional() }),
  z.object({ type: z.literal('debtStarted'), ...debt }),
  z.object({ type: z.literal(['jammed', 'flightBooked', 'flightCancelled']), seat }),
  z.object({ type: z.literal('jamRollFailed'), seat, left: whole }),
  z.object({ type: z.literal('jamLeft'), seat, how: z.enum(['fee', 'pass', 'doubles']) }),
  z.object({ type: z.literal(['built', 'sold']), seat, tile, level: whole, amount: whole }),
  z.object({ type: z.literal(['tradeOffered', 'tradeAccepted', 'tradeRejected', 'tradeCancelled']), trade }),
  z.object({ type: z.literal('bankrupt'), seat, to: seat.nullable(), cash: whole, tiles: z.array(tile), gaveUp: z.literal(true).optional() }),
  z.object({ type: z.literal('matchEnded'), ...ending }),
]) satisfies z.ZodType<GameEvent>;
