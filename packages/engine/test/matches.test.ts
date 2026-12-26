import { expect, inject, it } from 'vitest';
import { createMatch, playOut } from '../src/index.ts';
import type { BotStyle, ModeId } from '../src/index.ts';
import { seeded } from './helpers.ts';

declare module 'vitest' {
  interface ProvidedContext {
    /** Which of the five parts this worker plays. Set in vitest.config.ts. */
    part: number;
  }
}

const MODES: ModeId[] = ['cepat', 'normal', 'tuntas', 'klasik'];
const PER_PART = 2000;
const part = inject('part');

// AC-3.7. Ten thousand matches over five workers: every mode, two to four players, both styles. Then as many again,
// with sharp bots in one seat or more.
// playOut throws on an illegal move, on negative cash and on a match that does not end.
it.each([
  ['bot matches', false],
  ['matches with sharp bots', true],
] as [string, boolean][])(`${PER_PART} %s finish without an illegal move, a stall or negative cash`, (_, sharp) => {
  let finished = 0;
  for (let seed = part * PER_PART; seed < (part + 1) * PER_PART; seed++) {
    const rolls = seeded(seed);
    const players = ['a', 'b', 'c', 'd'].slice(0, 2 + (seed % 3));
    const styles = players.map((_, i): BotStyle => (sharp && i <= Math.floor(seed / 12) % players.length ? 'sharp' : (seed + i) % 2 ? 'careful' : 'bold'));
    const mode = MODES[Math.floor(seed / 3) % MODES.length]!;
    if (playOut(createMatch({ mode, players }, rolls), styles, rolls).step.type === 'over') finished++;
  }
  expect(finished).toBe(PER_PART);
}, 90_000);
