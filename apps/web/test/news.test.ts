import { createMatch, playOut, type GameEvent } from '@juragan/engine';
import { afterEach, describe, expect, it } from 'vitest';
import { seeded } from '../../../packages/engine/test/helpers';
import { sentence } from '../src/news';
import { change } from '../src/settings';

const NAMES = ['Ani', 'Budi', 'Citra', 'Dewi'];
const tell = (event: GameEvent, me = 0) => sentence(event, { me, name: (seat) => NAMES[seat]! });

/** These say nothing by themselves, because the event right before or after them does. */
const SILENT = ['flightBooked'];

describe('what happened, in a sentence', () => {
  afterEach(() => change({ language: 'id' }));

  it.each(['id', 'en'] as const)('there is one for every kind of event (%s)', (language) => {
    change({ language });
    const told = new Map<string, string | null>();
    for (let seed = 1; seed < 120; seed += 2) {
      const start = createMatch({ mode: 'cepat', players: ['a', 'b', 'c', 'd'] }, seeded(seed));
      playOut(start, ['bold', 'careful', 'bold', 'careful'], seeded(seed + 1), (_, events) => {
        for (const event of events) {
          const text = tell(event);
          told.set(event.type, told.get(event.type) ?? text);
          if (text !== null) expect(text, JSON.stringify(event)).not.toMatch(/undefined|null|NaN|\{|\}|^[a-z]/);
        }
      });
    }
    expect(told.size).toBeGreaterThanOrEqual(24);
    expect([...told].flatMap(([type, text]) => (text === null ? [type] : []))).toEqual(SILENT);
  });

  it('speaks to the player, and about the others', () => {
    const rent: GameEvent = { type: 'paid', seat: 0, to: 1, amount: 40, reason: 'rent' };
    expect(tell(rent, 0)).toBe('Kamu membayar sewa Rp40\u00a0jt ke Budi.');
    expect(tell(rent, 1)).toBe('Ani membayar sewa Rp40\u00a0jt ke kamu.');
    change({ language: 'en' });
    expect(tell(rent, 0)).toBe('You paid Rp40m rent to Budi.');
    expect(tell(rent, 1)).toBe('Ani paid Rp40m rent to you.');
    expect(tell({ type: 'turnStarted', seat: 0, round: 2 }, 0)).toBe('Your turn.');
  });
});
