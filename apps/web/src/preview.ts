// What a move would lead to, so that a player sees the consequence before confirming. The engine works it out, with the
// same rules as on the server. Only for moves in which nothing is left to chance, because the decks are not known here.
import { isLegal, needsToBuild, reduce, REGION_TILES, rulesOf, transferFee } from '@juragan/engine';
import type { Action, MatchState, ModeId, PublicState, Seat, Trade } from '@juragan/engine';

type Certain = { type: 'buy' } | { type: 'build' | 'sell' | 'mortgage' | 'redeem' | 'freeBuild'; tile: number };

const open = (state: PublicState): MatchState => ({ ...state, decks: { kabar: [], rezeki: [] } });

function apply(state: MatchState, action: Action): MatchState | null {
  const result = reduce(state, action, () => 0);
  return result.ok ? result.state : null;
}

function close(state: MatchState | null): PublicState | null {
  if (!state) return null;
  const { decks: _none, ...seen } = state;
  return seen;
}

/** The state after this move, or null when it is not allowed. */
export function after(state: PublicState, seat: Seat, move: Certain): PublicState | null {
  const now = open(state);
  // Whoever sells to pay a debt sees what the sale brings. The engine would pay at once and go on, up to drawing a card.
  if (state.step.type === 'debt') Object.assign(now, { turn: seat, step: { type: 'end' }, debts: [], owedMove: 0 } satisfies Partial<MatchState>);
  return close(apply(now, { ...move, seat }));
}

/** The state after this trade, offered already or not. Null when it cannot be offered. */
export function afterTrade(state: PublicState, { from, to, give, get }: Trade): PublicState | null {
  const offered = state.step.type === 'trade' ? open(state) : apply(open(state), { type: 'offerTrade', to, give, get, seat: from });
  return close(offered && apply(offered, { type: 'acceptTrade', seat: to }));
}

export const mayOffer = (state: PublicState, { from, to, give, get }: Trade): boolean => isLegal(state, { type: 'offerTrade', to, give, get, seat: from });

/** Who of the two could not pay the interest on the mortgages they would take over. */
export function cannotPayFee(state: PublicState, { from, to, give, get }: Trade): Seat | null {
  const lacks = (seat: Seat, paid: number, tiles: number[]) => transferFee(state, tiles) > Math.max(state.players[seat]!.cash - paid, 0);
  const paid = give.cash - get.cash;
  return lacks(from, paid, get.tiles) ? from : lacks(to, -paid, give.tiles) ? to : null;
}

/** What a bot usually takes for the tile that completes a region. Measured, and a test compares it with the bots. */
export const botsWant = (mode: ModeId, price: number): number => Math.round((price * (mode === 'klasik' ? 1.6 : 1.3)) / 10) * 10;

const owned = (state: PublicState, seat: Seat, region: string): number => REGION_TILES[region]!.filter((tile) => state.tiles[tile]!.owner === seat).length;

/** Regions that somebody has in full after a change, and those where they own enough now to build. */
export function gains(before: PublicState, next: PublicState, seat: Seat): { complete: string[]; buildable: string[] } {
  const found = { complete: [] as string[], buildable: [] as string[] };
  for (const [region, tiles] of Object.entries(REGION_TILES)) {
    const [had, has] = [owned(before, seat, region), owned(next, seat, region)];
    const needs = next.players[seat]!.lapped ? 1 : needsToBuild(next.mode, region);
    if (has > had && has === tiles.length) {
      found.complete.push(region);
      if (rulesOf(next.mode).regionAsOne && tiles.every((tile) => !next.tiles[tile]!.mortgaged)) found.buildable.push(region);
    } else if (had < needs && has >= needs) found.buildable.push(region);
  }
  return found;
}
