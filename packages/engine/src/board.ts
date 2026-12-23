import board from '../../../spec/board.json' with { type: 'json' };
import cards from '../../../spec/cards.json' with { type: 'json' };
import type { Card, DeckId, ModeId, Tile } from './types.ts';

export const RULES = board.rules;
export const TILES = board.tiles as Tile[];
export const REGIONS: Record<string, { name: string; color: string }> = board.regions;
/** Round cap by number of players. */
export const MODES: Record<ModeId, { rounds: Record<string, number> }> = board.modes;

export const DECKS: Record<DeckId, string[]> = {
  kabar: cards.kabar.map((card) => card.id),
  rezeki: cards.rezeki.map((card) => card.id),
};
export const CARDS: Record<string, Card> = Object.fromEntries(
  [...cards.kabar, ...cards.rezeki].map((card) => [card.id, card as Card]),
);

export const REGION_TILES: Record<string, number[]> = {};
for (const tile of TILES) if (tile.type === 'city') (REGION_TILES[tile.region] ??= []).push(tile.index);

export const TRANSPORTS = TILES.filter((tile) => tile.type === 'transport').map((tile) => tile.index);
export const JAM = tileIndex('macet');

export function tileIndex(id: string): number {
  const index = TILES.findIndex((tile) => tile.id === id);
  if (index < 0) throw new Error(`No tile called ${id}`);
  return index;
}
