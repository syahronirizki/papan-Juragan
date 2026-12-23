// Where everything is. Plain numbers, shared by the scene, the tests and the tool that draws the textures.

export const TILES = 36;
const SIDE = 9;
/** Distance from the middle of the board to the middle of an edge tile. */
export const EDGE = 4.5;
export const PLATE_TOP = 0.07;
export const TABLE_Y = -0.16;
/** Buildings stand towards the middle of the board, so the name in front of them stays free. */
export const BUILDING_BACK = -0.14;
/** The enamel tray the dice land in: open sea south of the islands. */
export const DISH = { x: 0, y: 0.075, z: 2.45, radius: 1.1 } as const;
export const ISLANDS = { x: 0, y: 0.055, z: -1.05 } as const;

export interface Spot {
  x: number;
  z: number;
  /** Rotation around y. At 0 the tile is read from +z. */
  turn: number;
}

/** Tile 0 is the near right corner; play goes clockwise seen from above. */
export function spotOf(index: number): Spot {
  const side = Math.floor(index / SIDE);
  const step = index % SIDE;
  switch (side) {
    case 0:
      return { x: EDGE - step, z: EDGE, turn: 0 };
    case 1:
      return { x: -EDGE, z: EDGE - step, turn: -Math.PI / 2 };
    case 2:
      return { x: -EDGE + step, z: -EDGE, turn: Math.PI };
    default:
      return { x: EDGE, z: -EDGE + step, turn: Math.PI / 2 };
  }
}

/** Things tall enough to get in the camera's way: x, z, radius, top. */
export const OBSTACLES = [
  { x: -6.5, z: -6.3, radius: 0.82, top: 0.96 },
  { x: 6.7, z: -6.4, radius: 0.66, top: 1.56 },
] as const;

// ---------------------------------------------------------------- Texture atlas

export const REGIONS = ['nusa', 'timur', 'kalimantan', 'sulawesi', 'sumatra', 'jawa', 'bali', 'jakarta'] as const;
export type Region = (typeof REGIONS)[number];
export const PATTERNS: Record<Region, string> = {
  nusa: 'dots',
  timur: 'waves',
  kalimantan: 'chevrons',
  sulawesi: 'diamonds',
  sumatra: 'steps',
  jawa: 'kawung',
  bali: 'checks',
  jakarta: 'stripes',
};
export const ICONS = ['kabar', 'rezeki', 'pajak', 'bus', 'kapal', 'kereta', 'feri', 'gajian', 'macet', 'bandara'] as const;

export const ATLAS = {
  size: 1024,
  /** Names and prices: 3 × 12 cells over the whole texture. */
  columns: 3,
  rows: 12,
  /** Patterns: 8 bands of this height, 16 repeats each. Icons fill the lower half. */
  band: 64,
  iconColumns: 6,
  /** Texels from the edge of a letter to where the distance saturates. */
  spread: 6,
} as const;
