import { describe, expect, it } from 'vitest';
import { wrap } from '../src/scene/bubbles';

const fits = (line: string) => line.length <= 10;

describe('own words in a bubble', () => {
  it.each([
    ['halo', ['halo']],
    ['sewa dulu ya kak', ['sewa dulu', 'ya kak']],
    ['wkwkwkwkwkwkwk lucu', ['wkwkwkwkwk', 'wkwk lucu']],
    ['ah wkwkwkwkwkwkwk', ['ah', 'wkwkwkwkwk', 'wkwk']],
  ])('%s', (text, lines) => expect(wrap(text, fits)).toEqual(lines));

  it('loses nothing of the longest message', () => {
    const text = 'abc '.repeat(15).trim();
    expect(wrap(text, fits).join(' ')).toBe(text);
  });
});
