import { beforeEach, describe, expect, it } from 'vitest';
import { close, go, open, SCREENS, SHEETS, view, type Screen, type Sheet } from '../src/screen';

const at = (screen: Screen, ...sheets: Sheet[]) => (view.value = { screen, sheets });

/** Everything that can happen, whoever causes it. Each line is a real situation. */
const WAYS: Record<Screen, Screen[]> = {
  menu: ['join', 'lobby'], // a code to type, a new room
  join: ['menu', 'lobby', 'match', 'results'], // a known seat comes back into whatever the room is doing
  lobby: ['menu', 'plaza', 'match', 'results'], // results: the whole match went by without a connection
  plaza: ['lobby'], // the way out goes through the lobby, also when a match begins
  match: ['menu', 'results', 'lobby'],
  results: ['menu', 'lobby', 'match'],
};

describe('AC-3.9 the screens', () => {
  beforeEach(() => at('menu'));

  it('changes only along the ways that exist, and leaves everything as it was otherwise', () => {
    for (const from of SCREENS) {
      for (const to of SCREENS) {
        at(from);
        const before = view.value;
        const may = WAYS[from].includes(to);
        expect(go(to), `${from} to ${to}`).toBe(may);
        if (may) expect(view.value).toEqual({ screen: to, sheets: [] });
        else expect(view.value).toBe(before);
      }
    }
  });

  it('opens a sheet only where it means something', () => {
    const everywhere: Sheet[] = ['settings', 'controls', 'help'];
    for (const screen of SCREENS) {
      for (const sheet of SHEETS) {
        at(screen);
        const may = everywhere.includes(sheet) || screen === 'match';
        expect(open(sheet), `${sheet} in ${screen}`).toBe(may);
        expect(view.value.sheets).toEqual(may ? [sheet] : []);
      }
    }
  });

  it('puts settings on top of the pause menu, and goes back to it', () => {
    at('match', 'pause');
    expect(open('settings')).toBe(true);
    expect(view.value.sheets).toEqual(['pause', 'settings']);
    expect(close()).toBe(true);
    expect(view.value.sheets).toEqual(['pause']);
    expect(close()).toBe(true);
    expect(close()).toBe(false);
  });

  it('opens nothing on top of a decision, and nothing twice', () => {
    expect(SHEETS).toEqual(expect.arrayContaining(['history', 'player']));
    at('match', 'trade');
    for (const sheet of SHEETS) expect(open(sheet), sheet).toBe(false);
    at('match', 'pause');
    for (const sheet of ['pause', 'property', 'trade', 'history', 'player'] as const) expect(open(sheet), sheet).toBe(false);
  });
});
