// What time it is on the table. The darker, the closer the end of the match.
import { netWorth, rulesOf, TILES, type PublicState } from '@juragan/engine';

/** From here on it is night. */
export const NIGHT = 0.75;

const CITIES = TILES.flatMap(({ type }, index) => (type === 'city' ? [index] : []));

/** From 0, the afternoon, to 1. */
export function daytime(state: PublicState): number {
  const { mode, step, round, cap, turn, players } = state;
  if (step.type === 'over') return 1;
  if (cap !== null && mode !== 'tuntas' && mode !== 'klasik') return Math.min(Math.max((round - 1 + turn / players.length) / cap, 0), 1);
  // Nobody knows how many rounds these take. Selling the cities takes the first part, so that brings dusk; what comes
  // after is one player pulling away from the others, and that brings the night.
  const dealt = rulesOf(mode).startDeeds * players.length;
  const owned = CITIES.filter((index) => state.tiles[index]!.owner !== null).length;
  const sold = Math.max(owned - dealt, 0) / (CITIES.length - dealt);
  const worth = players.map(({ out }, seat) => (out === null ? Math.max(netWorth(state, seat), 0) : 0));
  const share = Math.max(...worth) / Math.max(worth.reduce((sum, one) => sum + one, 0), 1);
  const lead = Math.max((share - 1 / players.length) / (1 - 1 / players.length), 0);
  return (sold + lead) / 2;
}
