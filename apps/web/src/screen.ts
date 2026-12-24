// Where the player is. Every change goes through here, and one that does not exist is refused.
import { signal } from '@preact/signals';

export const SCREENS = ['menu', 'join', 'lobby', 'plaza', 'match', 'results'] as const;
export type Screen = (typeof SCREENS)[number];
/** Opens on top of a screen, one on top of the other. */
export const SHEETS = ['settings', 'controls', 'help', 'pause', 'property', 'trade', 'history', 'player'] as const;
export type Sheet = (typeof SHEETS)[number];

const NEXT: Record<Screen, readonly Screen[]> = {
  menu: ['join', 'lobby'],
  join: ['menu', 'lobby', 'match', 'results'], // a known seat comes back into whatever the room is doing
  lobby: ['menu', 'plaza', 'match', 'results'],
  plaza: ['lobby'], // also when a match begins or the room is gone: whoever leaves has to clear up first
  match: ['menu', 'results', 'lobby'],
  results: ['menu', 'lobby', 'match'],
};
const PAGES: readonly Sheet[] = ['settings', 'controls', 'help'];

export interface View {
  screen: Screen;
  /** The last one is on top. */
  sheets: readonly Sheet[];
}
export const view = signal<View>({ screen: 'menu', sheets: [] });

/** Returns false, and changes nothing, when there is no way from here to there. */
export function go(to: Screen): boolean {
  if (!NEXT[view.value.screen].includes(to)) return false;
  view.value = { screen: to, sheets: [] };
  return true;
}

export function open(sheet: Sheet): boolean {
  const { screen, sheets } = view.value;
  const below = sheets.at(-1);
  const fits = below === undefined ? PAGES.includes(sheet) || screen === 'match' : below === 'pause' && PAGES.includes(sheet);
  if (fits) view.value = { screen, sheets: [...sheets, sheet] };
  return fits;
}

/** Closes the sheet on top. */
export function close(): boolean {
  const { screen, sheets } = view.value;
  if (sheets.length === 0) return false;
  view.value = { screen, sheets: sheets.slice(0, -1) };
  return true;
}
