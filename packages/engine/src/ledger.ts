// The list of payments: everything that changed somebody's cash, for players to look up.
import type { GameEvent, PublicState, Seat } from './types.ts';

/** What it did to the cash of this player: more, less, or 0. */
export function earned(event: GameEvent, seat: Seat): number {
  switch (event.type) {
    case 'salaryPaid':
    case 'received':
    case 'potCollected':
    case 'sold':
    case 'mortgaged':
      return event.seat === seat ? event.amount : 0;
    case 'bought':
    case 'auctionEnded':
    case 'built':
    case 'redeemed':
      return event.seat === seat ? -event.amount : 0;
    case 'paid':
      return event.seat === seat ? -event.amount : event.to === seat ? event.amount : 0;
    case 'bankrupt':
      return event.seat === seat ? -event.cash : event.to === seat ? event.cash : 0;
    case 'tradeAccepted': {
      const { from, to, give, get } = event.trade;
      return seat === from ? get.cash - give.cash : seat === to ? give.cash - get.cash : 0;
    }
    default:
      return 0;
  }
}

const PAYMENTS = new Set<GameEvent['type']>([
  'salaryPaid', 'received', 'potCollected', 'sold', 'mortgaged', 'bought', 'built', 'redeemed', 'paid',
]);
export function isPayment(event: GameEvent): boolean {
  if (event.type === 'tradeAccepted') return event.trade.give.cash + event.trade.get.cash > 0;
  if (event.type === 'auctionEnded') return event.seat !== null;
  if (event.type === 'bankrupt') return event.cash > 0;
  return PAYMENTS.has(event.type) && 'amount' in event && event.amount > 0;
}

/** Enough for about eight matches of the usual length. Only a match of bots that never ends has more. */
const LIMIT = 2000;

/** Adds the payments among these events. The beginning of a turn is kept too, when there was a payment in it or may still be one. */
export function record(list: readonly GameEvent[], events: readonly GameEvent[], start: Pick<PublicState, 'turn' | 'round'>): GameEvent[] {
  const next: GameEvent[] = list.length > 0 ? [...list] : [{ type: 'turnStarted', seat: start.turn, round: start.round }];
  for (const event of events) {
    if (event.type === 'turnStarted' && next.at(-1)!.type === 'turnStarted') next.pop();
    if (event.type === 'turnStarted' || isPayment(event)) next.push(event);
  }
  return next.slice(-LIMIT);
}
