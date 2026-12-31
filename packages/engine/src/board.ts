import board from '../../../spec/board.json' with { type: 'json' };
import cards from '../../../spec/cards.json' with { type: 'json' };
import type { Card, DeckId, ModeId, Tile } from './types.ts';

/** What every mode starts from. Where a mode has its own number or rule, ask `rulesOf`. */
export const RULES = board.rules;
export const TILES = board.tiles as Tile[];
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

/** The level of a hotel, in modes that have it. Below it, a level is a number of houses. */
export const HOTEL = 5;

export const TRANSPORTS = TILES.filter((tile) => tile.type === 'transport').map((tile) => tile.index);
export const JAM = tileIndex('macet');

export function tileIndex(id: string): number {
  const index = TILES.findIndex((tile) => tile.id === id);
  if (index < 0) throw new Error(`No tile called ${id}`);
  return index;
}
