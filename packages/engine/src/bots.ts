import { REGION_TILES, routeOf, RULES, tileAhead, TILES, TRANSPORTS, UTILITIES } from './board.ts';
import { reduce } from './reduce.ts';
import { isLegal, legalActions, publicView, redeemCost, redeemPrice, rentFor, taxFor, transferFee, waitingFor } from './rules.ts';
import type { GameEvent, MatchState, Move, Option, PublicState, Rolls, Seat, TileState, Trade } from './types.ts';

/** `sharp` is the strong one, for whoever asks for it. It sees no more than the others. */
export type BotStyle = 'careful' | 'bold' | 'sharp';

const STYLES: Record<BotStyle, { reserve: number; caution: number; bid: number; share: number }> = {
  // reserve: cash kept back. caution: the same as a part of the worst rent others can charge. bid: how much of a tile's worth it offers in an auction.
  // share: how much of the other side's gain it wants for itself before accepting a trade.
  careful: { reserve: 150, caution: 1.2, bid: 0.85, share: 0.5 },
  bold: { reserve: 80, caution: 0.8, bid: 1.05, share: 0.25 },
  // Instead of a part of the worst rent it keeps back what its next roll can cost.
  sharp: { reserve: 30, caution: 0, bid: 0.95, share: 0.5 },
};
/** What `sharp` keeps back is enough for this many of the 36 ways the dice can fall. */
const ENOUGH = 33;
/**
 * odds: a bot looks for a trade once in this many turns. Every offer is priced to be accepted, so more often makes matches much harsher. `sharp` looks four times as often.
 * pair, full: extra worth of owning two cities in a region, or all of it, because that allows building.
 */
const TRADING = { odds: 12, pair: 0.35, full: 0.6 };
/** Only a whole region allows building there, and without trades hardly anybody would ever get one. */
const TRADING_KLASIK: typeof TRADING = { odds: 3, pair: 0.15, full: 1 };
const tradingOf = ({ mode }: PublicState): typeof TRADING => (mode === 'klasik' ? TRADING_KLASIK : TRADING);
const PER_TRANSPORT = 0.15;
/** With both of them each charges two and a half times as much. */
const BOTH_UTILITIES = 0.3;

type Trading = Extract<Option, { type: 'offerTrade' }>;

const priceOf = (index: number): number => {
  const tile = TILES[index]!;
  return 'price' in tile ? tile.price : 0;
};

/** Chooses one of the legal moves, knowing only what a player may see. */
export function chooseMove(view: PublicState, seat: Seat, style: BotStyle, rolls: Rolls): Move {
  const options = legalActions(view, seat);
  const { cash, position } = view.players[seat]!;
  const { bid } = STYLES[style];
  const reserve = reserveFor(view, seat, style);
  const has = (type: Option['type']) => options.some((option) => option.type === type);
  const tilesFor = (type: 'fly' | 'build' | 'redeem' | 'freeBuild') =>
    options.flatMap((option) => (option.type === type ? [option.tile] : []));
  const { step } = view;

  switch (step.type) {
    case 'buy':
      return has('buy') && cash - priceOf(step.tile) >= reserve ? { type: 'buy' } : { type: 'decline' };

    case 'auction': {
      const [offer] = options;
      if (offer?.type !== 'bid') break;
      const worth = gain(view, seat, { from: seat, to: seat, give: NOTHING, get: { ...NOTHING, tiles: [step.tile] } });
      const limit = Math.min(cash - 20, Math.floor(worth * bid * (0.75 + rolls(36) / 100)));
      if (offer.min > limit) return { type: 'pass' };
      // Jumps towards its limit, so an auction takes a few bids instead of twenty.
      return { type: 'bid', amount: Math.max(offer.min, offer.min + Math.floor((limit - offer.min) / 20) * 10) };
    }

    case 'airport': {
      const target = bestFlight(view, cash - RULES.flightCost - reserve, -1);
      return { type: target === undefined ? 'skipFlight' : 'bookFlight' };
    }

    case 'freeBuild':
      return { type: 'freeBuild', tile: tilesFor('freeBuild').at(-1)! };

    case 'tax':
      return { type: taxFor(view, seat, 'taxShare') < taxFor(view, seat, 'taxFixed') ? 'taxShare' : 'taxFixed' };

    case 'trade':
      return { type: accepts(view, seat, step.trade, style) ? 'acceptTrade' : 'rejectTrade' };

    case 'debt': {
      // Settling sells buildings first, for half of what they cost. A mortgage can be paid back, and so can a loan.
      const [cheapest] = style === 'sharp' ? options.flatMap((option) => (option.type === 'mortgage' ? [option.tile] : [])).sort((a, b) => priceOf(a) - priceOf(b)) : [];
      if (cheapest !== undefined) return { type: 'mortgage', tile: cheapest };
      return { type: has('borrow') && has('sell') ? 'borrow' : 'settleDebt' };
    }

    case 'roll': {
      if (has('usePass')) return { type: 'usePass' };
      const target = has('fly') ? bestFlight(view, cash - reserve, position) : undefined;
      if (target !== undefined) return { type: 'fly', tile: target };
      const landLeft = view.tiles.filter(({ owner }, index) => owner === null && priceOf(index) > 0).length;
      return { type: has('payJam') && cash > reserve * 3 && landLeft > 6 ? 'payJam' : 'roll' };
    }

    case 'end': {
      if (has('repay') && cash - view.players[seat]!.loan! >= reserve * 1.5) return { type: 'repay' };
      const redeemable = tilesFor('redeem').find((index) => cash - redeemPrice(view, index) >= reserve * 2);
      if (redeemable !== undefined) return { type: 'redeem', tile: redeemable };
      const buildable = tilesFor('build').findLast((index) => {
        const tile = TILES[index]!;
        return tile.type === 'city' && cash - tile.build >= reserve + (style === 'sharp' ? 0 : 60);
      });
      if (buildable !== undefined && (style === 'sharp' || rolls(4) > 0)) return { type: 'build', tile: buildable };
      const trading = options.find((option) => option.type === 'offerTrade');
      if (trading?.type === 'offerTrade' && view.offers === 0 && rolls(Math.ceil(tradingOf(view).odds / (style === 'sharp' ? 4 : 1))) === 0) {
        const offer = bestTrade(view, seat, trading, style);
        if (offer) return offer;
      }
    }
  }
  return { type: 'endTurn' };
}

/** Cash to keep back: a fixed amount, or part of the worst rent on the board once that is higher. */
function reserveFor(view: PublicState, seat: Seat, style: BotStyle): number {
  const { reserve, caution } = STYLES[style];
  if (style === 'sharp') return Math.max(reserve, nextRollCost(view, seat));
  let worst = 0;
  view.tiles.forEach(({ owner }, index) => {
    if (owner !== null && owner !== seat) worst = Math.max(worst, rentFor(view, index));
  });
  return Math.max(reserve, worst * caution);
}

/** The rent or tax that the next roll does not exceed in ENOUGH of its 36 ways. */
function nextRollCost(view: PublicState, seat: Seat): number {
  const costs: number[] = [];
  const route = routeOf(view);
  for (let first = 1; first <= 6; first++) {
    for (let second = 1; second <= 6; second++) {
      const index = tileAhead(route, view.players[seat]!.position, first + second);
      const tile = TILES[index]!;
      const { owner } = view.tiles[index]!;
      const tax = tile.type === 'tax' ? (tile.share ? Math.min(tile.amount, taxFor(view, seat, 'taxShare', tile)) : tile.amount) : 0;
      costs.push(owner !== null && owner !== seat ? rentFor(view, index, first + second) : tax);
    }
  }
  return costs.sort((a, b) => a - b)[ENOUGH - 1]!;
}

/** The most expensive free city within budget. */
function bestFlight(view: PublicState, budget: number, position: number): number | undefined {
  return TILES.findLast(({ index, type }) => type === 'city' && index !== position && view.tiles[index]!.owner === null && priceOf(index) <= budget)
    ?.index;
}

// ---------------------------------------------------------------- Trades

const NOTHING = { cash: 0, tiles: [], passes: 0 };

/** What a player's land is worth to them, counting what it lets them build. */
function landWorth(tiles: TileState[], seat: Seat, { pair, full }: typeof TRADING): number {
  let worth = 0;
  for (const region of Object.values(REGION_TILES)) {
    const mine = region.filter((index) => tiles[index]!.owner === seat);
    const bonus = mine.length < RULES.buildNeedsInRegion ? 0 : mine.length < region.length ? pair : full;
    for (const index of mine) worth += faceWorth(tiles, index) + priceOf(index) * bonus;
  }
  const transports = TRANSPORTS.filter((index) => tiles[index]!.owner === seat);
  for (const index of transports) worth += faceWorth(tiles, index) + priceOf(index) * PER_TRANSPORT * (transports.length - 1);
  const utilities = UTILITIES.filter((index) => tiles[index]?.owner === seat);
  for (const index of utilities) worth += faceWorth(tiles, index) + priceOf(index) * BOTH_UTILITIES * (utilities.length - 1);
  return worth;
}

const faceWorth = (tiles: TileState[], index: number): number =>
  tiles[index]!.mortgaged ? priceOf(index) - redeemCost(priceOf(index)) : priceOf(index);

/** How much better off this player would be after the exchange. */
function gain(view: PublicState, seat: Seat, trade: Trade): number {
  const after = view.tiles.map((tile, index) => {
    if (trade.give.tiles.includes(index)) return { ...tile, owner: trade.to };
    return trade.get.tiles.includes(index) ? { ...tile, owner: trade.from } : tile;
  });
  const direction = seat === trade.from ? 1 : -1;
  const passes = (trade.get.passes - trade.give.passes) * RULES.jamFee;
  const fee = transferFee(view, (seat === trade.from ? trade.get : trade.give).tiles);
  return -fee + landWorth(after, seat, tradingOf(view)) - landWorth(view.tiles, seat, tradingOf(view)) + direction * (trade.get.cash - trade.give.cash + passes);
}

function accepts(view: PublicState, seat: Seat, trade: Trade, style: BotStyle): boolean {
  const mine = gain(view, seat, trade);
  return mine > 0 && mine >= gain(view, trade.from, trade) * STYLES[style].share;
}

/** Looks for a city in a region where this player already owns something, for cash or for a lonely city of their own. */
function bestTrade(view: PublicState, seat: Seat, { have, partners }: Trading, style: BotStyle): Move | undefined {
  const owned = (region: string, who: Seat) => REGION_TILES[region]!.filter((index) => view.tiles[index]!.owner === who).length;
  const regionOf = (index: number) => {
    const tile = TILES[index]!;
    return tile.type === 'city' ? tile.region : undefined;
  };
  const lonely = have.tiles.filter((index) => regionOf(index) !== undefined && owned(regionOf(index)!, seat) === 1);
  let best: { move: Move; gain: number } | undefined;

  for (const partner of partners) {
    for (const wanted of partner.tiles) {
      const region = regionOf(wanted);
      if (region === undefined || owned(region, seat) === 0) continue;
      for (const swap of [undefined, ...lonely]) {
        if (swap !== undefined && regionOf(swap) === region) continue;
        const bare: Trade = {
          from: seat,
          to: partner.seat,
          give: { ...NOTHING, tiles: swap === undefined ? [] : [swap] },
          get: { ...NOTHING, tiles: [wanted] },
        };
        const mine = gain(view, seat, bare);
        const theirs = gain(view, partner.seat, bare);
        // Enough cash for a careful partner to accept, rounded up. Negative means they pay.
        const { share } = STYLES.careful;
        const cash = Math.ceil((mine * share - theirs) / (1 + share) / 10) * 10 + 10;
        const move: Move = {
          type: 'offerTrade',
          to: partner.seat,
          give: { ...bare.give, cash: Math.max(cash, 0) },
          get: { ...bare.get, cash: Math.max(-cash, 0) },
        };
        const left = mine - cash;
        if (left < 20 || have.cash - cash < reserveFor(view, seat, style) || left <= (best?.gain ?? 0)) continue;
        if (isLegal(view, { ...move, seat })) best = { move, gain: left };
      }
    }
  }
  return best?.move;
}

/** Plays a match to its end with bots in every seat. Throws on an illegal move or a stall. */
export function playOut(start: MatchState, styles: BotStyle[], rolls: Rolls, watch?: (state: MatchState, events: GameEvent[]) => void): MatchState {
  let state = start;
  for (let actions = 0; state.step.type !== 'over'; actions++) {
    if (actions > 100_000) throw new Error(`Stalled during ${state.step.type}`);
    const seats = waitingFor(state);
    const seat = seats[rolls(seats.length)]!;
    const result = reduce(state, { ...chooseMove(publicView(state), seat, styles[seat]!, rolls), seat }, rolls);
    if (!result.ok) throw new Error(`Bot in seat ${seat} tried ${result.error.move} during ${result.error.step}`);
    if (result.state.players.some(({ cash }) => cash < 0)) throw new Error('Negative cash');
    state = result.state;
    watch?.(state, result.events);
  }
  return state;
}
