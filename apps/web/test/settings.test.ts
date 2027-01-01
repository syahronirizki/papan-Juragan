import { describe, expect, it } from 'vitest';
import { bind, DEFAULT_KEYS, parseSettings } from '../src/settings';

describe('AC-6.7 stored settings', () => {
  const defaults = parseSettings(null);

  it('starts with defaults that need no choice', () => {
    expect(defaults).toMatchObject({ language: 'id', quality: 'auto', motion: 'auto', pace: 'normal', sensitivity: 1, invert: false, follow: true, chat: true, keys: DEFAULT_KEYS, seen: [] });
  });

  it('keeps what is good and repairs only what is not', () => {
    const stored = JSON.stringify({ language: 'en', quality: 'ultra', pace: 'warp', music: 7, sensitivity: '2', invert: true, keys: { build: 'q', trade: 5 } });
    expect(parseSettings(stored)).toEqual({ ...defaults, language: 'en', invert: true, keys: { ...DEFAULT_KEYS, build: 'q' } });
  });

  it('survives anything else in that place', () => {
    for (const text of ['', '{', 'null', '[]', '"x"', '12']) expect(parseSettings(text), text).toEqual(defaults);
  });

  it('comes back the same after storing', () => {
    const chosen = { ...defaults, quality: 'rendah' as const, master: 0, keys: { ...DEFAULT_KEYS, map: 'z' }, seen: ['roll'] };
    expect(parseSettings(JSON.stringify(chosen))).toEqual(chosen);
  });
});

describe('AC-4.7 choosing keys', () => {
  it('gives an action that is new a free key when somebody uses its own for something else', () => {
    const { keys } = parseSettings(JSON.stringify({ keys: { ...DEFAULT_KEYS, build: 'e', map: 'u', emote: undefined, mute: undefined } }));
    expect(keys).toMatchObject({ build: 'e', map: 'u' }); // what was chosen stays
    expect(new Set(Object.values(keys)).size).toBe(Object.keys(DEFAULT_KEYS).length);
    expect([keys.emote, keys.mute].sort()).toEqual([DEFAULT_KEYS.build, DEFAULT_KEYS.map].sort());
  });

  it('gives an action a new key', () => {
    expect(bind(DEFAULT_KEYS, 'build', 'x')).toEqual({ ...DEFAULT_KEYS, build: 'x' });
  });

  it('swaps when another action has that key, so that none is left without one', () => {
    expect(bind(DEFAULT_KEYS, 'build', DEFAULT_KEYS.trade)).toEqual({ ...DEFAULT_KEYS, build: DEFAULT_KEYS.trade, trade: DEFAULT_KEYS.build });
  });
});
