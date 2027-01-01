import board from '../../../spec/board.json' with { type: 'json' };
import cards from '../../../spec/cards.json' with { type: 'json' };
import type { Card, DeckId, ModeId, PublicState, Tile } from './types.ts';

/** What every mode starts from. Where a mode has its own number or rule, ask `rulesOf`. */
export const RULES = board.rules;
/** By number. Not every board has all of them, and `routeOf` says in which order they lie. */
export const TILES = board.tiles as Tile[];
/** The board of 36 tiles, which lie in the order of their numbers. */
export const BASIC_ROUTE: readonly number[] = Array.from({ length: 36 }, (_, index) => index);
const CLASSIC_ROUTE: readonly number[] = board.modes.klasik.route;
export const routeFor = (mode: ModeId): readonly number[] => (mode === 'klasik' ? CLASSIC_ROUTE : BASIC_ROUTE);
/** The tiles of this match in the order one walks over them. A match of Klasik from before 1.0.10 has the 36 of the other modes. */
export const routeOf = ({ tiles }: Pick<PublicState, 'tiles'>): readonly number[] => (tiles.length > BASIC_ROUTE.length ? CLASSIC_ROUTE : BASIC_ROUTE);
/** The tile this many steps further on, or back when negative. */
export const tileAhead = (route: readonly number[], from: number, steps: number): number =>
  route[(route.indexOf(from) + steps + route.length) % route.length]!;
/** Steps forward from one tile to another. */
export const stepsTo = (route: readonly number[], from: number, to: number): number => (route.indexOf(to) - route.indexOf(from) + route.length) % route.length;

export const REGIONS: Record<string, { name: string; color: string }> = board.regions;
/** Round cap by number of players or null for none, and what this mode does differently. */
export const MODES: Record<ModeId, { rounds: Record<string, number> | null; rules?: Partial<typeof RULES> }> = board.modes;

const OF_MODE = Object.fromEntries(Object.entries(MODES).map(([mode, { rules }]) => [mode, { ...RULES, ...rules }])) as Record<ModeId, typeof RULES>;
export const rulesOf = (mode: ModeId): typeof RULES => OF_MODE[mode];

export const DECKS: Record<DeckId, string[]> = {
  kabar: cards.kabar.map((card) => card.id),
  rezeki: cards.rezeki.map((card) => card.id),
};
export const CARDS: Record<string, Card> = Object.fromEntries(
  [...cards.kabar, ...cards.rezeki].map((card) => [card.id, card as Card]),
);

export const REGION_TILES: Record<string, number[]> = {};
for (const tile of TILES) if (tile.type === 'city') (REGION_TILES[tile.region] ??= []).push(tile.index);

/** The fifth level, in modes that have it: a hotel in Klasik, where a level below it is a number of houses, and a Landmark in Normal. */
export const HOTEL = 5;

export const TRANSPORTS = TILES.filter((tile) => tile.type === 'transport').map((tile) => tile.index);
export const UTILITIES = TILES.filter((tile) => tile.type === 'utility').map((tile) => tile.index);
export const JAM = tileIndex('macet');

export function tileIndex(id: string): number {
  const index = TILES.findIndex((tile) => tile.id === id);
  if (index < 0) throw new Error(`No tile called ${id}`);
  return index;
}
