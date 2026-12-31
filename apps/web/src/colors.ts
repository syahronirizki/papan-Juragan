// Colours that are both on the board and in the interface, so they are not part of the scene's own download.
import { REGIONS, TILES } from '@juragan/engine';

/** By seat. */
export const PLAYER_COLORS = ['#1D4E9E', '#C4311F', '#F6B73C', '#2F7D4F'] as const;

const SIGN_COLORS: Record<string, string> = { transport: '#1D4E9E', card: '#2F7D4F', utility: '#7B4B2A', tax: '#C4311F', corner: '#1B2350' };

/** The rim of a tile: its region, or what kind of tile it is. */
export const tileColor = (index: number): string => {
  const tile = TILES[index]!;
  return tile.type === 'city' ? REGIONS[tile.region]!.color : SIGN_COLORS[tile.type]!;
};

/** The yellow of a lamp: what is marked, pressed or counted. */
export const LAMP = '#F6B73C';
